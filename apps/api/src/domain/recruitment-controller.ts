import { createHash, randomInt, randomUUID } from "node:crypto";
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  ServiceUnavailableException,
} from "@nestjs/common";
import { Database, type Row } from "./database.js";
import { renderHmbLifeEmailHtml, sendRealEmail } from "./mailer.js";
import { actor, companyAccess, found, type Request } from "./access.js";
import {
  evaluateContentSafety,
  logSafetyEvent,
  stripInvisible,
} from "./content-safety.js";
import {
  evaluateJobScamSignals,
  extractEmailDomain,
  isFreeWebmailDomain,
  TtlCache,
} from "./ai-guardrails.js";
import { jaroWinkler, stripLegalAffixes } from "./knowledge-pipeline.js";
import { Recruitment } from "./recruitment.js";
import { pick } from "./profile-controller.js";
import {
  getOrgRegistrationPolicy,
  requireOrgPermission,
} from "./org-rbac.js";
import { resolveEffectiveVerificationStatus } from "./user-tiers.js";
import { equal } from "./identity.js";
import { logUploadSecurityBlock, scanMaliciousLinks } from "./upload-security.js";
import { screenApplicationNative } from "./hr-ai-screening.js";

const mstLookupCache = new TtlCache<Row>(24 * 60 * 60 * 1000, 500);

const companyFields = [
  "name",
  "ownerName",
  "directorName",
  "logoUrl",
  "coverUrl",
  "website",
  "industry",
  "domainId",
  "subdomainId",
  "orgType",
  "sizeRange",
  "foundedYear",
  "address",
  "description",
  "taxCode",
  "businessEmail",
  "contactPhone",
];
const jobFields = [
  "title",
  "description",
  "jobType",
  "level",
  "experienceLevel",
  "category",
  "domainId",
  "subdomainId",
  "isRemote",
  "isUrgent",
  "minSalary",
  "maxSalary",
  "salaryCurrency",
  "location",
  "requiredSkills",
  "mediaUrls",
  "status",
  "expiresAt",
];
function sanitizeJobMediaUrls(raw: unknown): string[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) throw new BadRequestException("Danh sách ảnh tin tuyển dụng không hợp lệ.");
  if (raw.length > 6) throw new BadRequestException("Mỗi tin tuyển dụng chỉ đính kèm tối đa 6 ảnh.");
  const out: string[] = [];
  for (const item of raw) {
    if (
      typeof item !== "string" ||
      !/^\/api\/v1\/files\/media\/[a-f0-9-]{36}\.(?:jpg|png|webp)$/i.test(item.trim())
    ) {
      throw new BadRequestException("Chỉ chấp nhận ảnh đã tải lên hợp lệ qua hệ thống HMB Life.");
    }
    if (!out.includes(item.trim())) out.push(item.trim());
  }
  return out;
}
function validateJob(input: Row) {
  for (const name of ["title", "description"])
    if (
      Object.hasOwn(input, name) &&
      (typeof input[name] !== "string" || !input[name].trim())
    )
      throw new BadRequestException(`Missing ${name}`);
  if (
    Object.hasOwn(input, "requiredSkills") &&
    (!Array.isArray(input.requiredSkills) ||
      input.requiredSkills.length > 50 ||
      input.requiredSkills.some(
        (skill: unknown) => typeof skill !== "string" || skill.length > 100,
      ))
  )
    throw new BadRequestException("Invalid skills");
  if (
    input.minSalary != null &&
    input.maxSalary != null &&
    input.minSalary > input.maxSalary
  )
    throw new BadRequestException("Invalid salary range");
  if (input.status && !["DRAFT", "ACTIVE", "CLOSED"].includes(input.status))
    throw new BadRequestException("Invalid job status");
}
function sanitizeSafeCompanyMediaUrl(raw: unknown, label: string): string | null {
  if (raw == null || raw === "") return null;
  if (typeof raw !== "string" || raw.trim().length > 512) {
    throw new BadRequestException(`${label} không hợp lệ.`);
  }
  const s = raw.trim();
  if (s.includes("..")) throw new BadRequestException(`${label} không hợp lệ.`);
  if (
    /^\/api\/v1\/files\/media\/[a-f0-9-]{36}\.(?:jpg|png|webp)$/i.test(s) ||
    /^\/images\/[a-z0-9/_.-]+\.(?:svg|png|jpg|jpeg|webp)$/i.test(s)
  ) {
    return s;
  }
  throw new BadRequestException(
    `${label} chỉ chấp nhận ảnh tải lên hệ thống HMB Life hoặc biểu trưng từ Thư viện.`,
  );
}

async function normalizeCompanyInput(db: Database, data: Row): Promise<Row> {
  const out: Row = { ...data };
  const nullableStrings = [
    "ownerName",
    "directorName",
    "industry",
    "sizeRange",
    "address",
    "description",
    "taxCode",
    "businessEmail",
    "contactPhone",
  ];
  for (const key of nullableStrings) {
    if (Object.hasOwn(out, key)) {
      const val = typeof out[key] === "string" ? out[key].trim() : out[key];
      out[key] = val === "" || val === undefined ? null : val;
    }
  }
  if (Object.hasOwn(out, "website")) {
    out.website = sanitizeSafeWebsite(out.website);
  }
  if (Object.hasOwn(out, "logoUrl")) {
    out.logoUrl = sanitizeSafeCompanyMediaUrl(out.logoUrl, "Logo công ty");
  }
  if (Object.hasOwn(out, "coverUrl")) {
    out.coverUrl = sanitizeSafeCompanyMediaUrl(out.coverUrl, "Ảnh bìa công ty");
  }
  if (Object.hasOwn(out, "foundedYear")) {
    if (out.foundedYear === "" || out.foundedYear === null || out.foundedYear === undefined) {
      out.foundedYear = null;
    } else {
      const yr = Math.round(Number(out.foundedYear));
      if (!Number.isFinite(yr) || yr < 1900 || yr > 2035) {
        throw new BadRequestException("Năm thành lập phải nằm trong khoảng 1900–2035.");
      }
      out.foundedYear = yr;
    }
  }
  if (Object.hasOwn(out, "domainId")) {
    const rawDom = typeof out.domainId === "string" ? out.domainId.trim() : "";
    if (!rawDom) {
      out.domainId = null;
    } else {
      const hit = await db.one("SELECT id FROM career_domains WHERE id=? LIMIT 1", [rawDom]).catch(() => null);
      out.domainId = hit ? String(hit.id) : null;
    }
  }
  if (Object.hasOwn(out, "subdomainId")) {
    const rawSub = typeof out.subdomainId === "string" ? out.subdomainId.trim() : "";
    if (!rawSub) {
      out.subdomainId = null;
    } else {
      const hit = await db.one("SELECT id FROM career_subdomains WHERE id=? LIMIT 1", [rawSub]).catch(() => null);
      out.subdomainId = hit ? String(hit.id) : null;
    }
  }
  return out;
}

function sanitizeSafeWebsite(raw: unknown): string | null {
  if (raw == null || raw === "") return null;
  if (typeof raw !== "string" || raw.trim().length > 512) {
    throw new BadRequestException("Website công ty không hợp lệ.");
  }
  const rawTrimmed = raw.trim();
  const trimmed =
    /^[a-z][a-z0-9+.-]*:\/\//i.test(rawTrimmed)
      ? rawTrimmed
      : `https://${rawTrimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new BadRequestException("Website công ty phải là liên kết HTTP(S) hợp lệ.");
  }
  if (
    !["https:", "http:"].includes(parsed.protocol) ||
    parsed.username ||
    parsed.password ||
    !parsed.hostname.includes(".")
  ) {
    throw new BadRequestException("Website công ty chỉ chấp nhận giao thức http:// hoặc https://.");
  }
  return parsed.href;
}

function sanitizePublicCompany(value: Row): Row {
  const {
    slug: _slug,
    taxCode: _taxCode,
    businessEmail: _businessEmail,
    contactPhone: _contactPhone,
    domainOtpHash: _otpHash,
    domainOtpEmail: _otpEmail,
    domainOtpExpiresAt: _otpExp,
    domainOtpAttempts: _otpAtt,
    rejectionReason: _rejectionReason,
    approvedBy: _approvedBy,
    ...publicCompany
  } = value;
  let safeWebsite: string | null = null;
  if (typeof publicCompany.website === "string" && publicCompany.website.trim()) {
    try {
      const u = new URL(publicCompany.website.trim());
      if (["https:", "http:"].includes(u.protocol) && !u.username && !u.password) {
        safeWebsite = u.href;
      }
    } catch {
      safeWebsite = null;
    }
  }
  return { ...publicCompany, website: safeWebsite };
}

function sha256Hex(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

function computeJobAuthenticityScore(
  company: Row,
  input: Row,
  scamRisk: "CLEAN" | "SOFT_WARNING" | "BLOCK",
): number {
  let score = 20;
  const tier = String(company.verificationTier || "INSTANT");
  if (company.isVerified || tier === "BUSINESS_VERIFIED") score += 45;
  else if (tier === "DOMAIN_VERIFIED") score += 35;
  else if (tier === "TRUSTED_RECRUITER") score += 25;
  else score += 10;

  if (typeof input.description === "string" && input.description.trim().length >= 160)
    score += 12;
  if (input.minSalary != null || input.maxSalary != null) score += 10;
  if (typeof input.location === "string" && input.location.trim().length >= 3) score += 8;
  if (Array.isArray(input.requiredSkills) && input.requiredSkills.length >= 2) score += 5;
  if (scamRisk === "SOFT_WARNING") score -= 25;
  return Math.max(5, Math.min(100, score));
}

@Controller("api/v1")
export class RecruitmentController {
  constructor(@Inject(Database) private readonly db: Database) {}
  private service() {
    return new Recruitment(this.db);
  }
  private async assertNoBrandImpersonation(
    cleanName: string,
    userId: string,
    isAdmin: boolean,
    excludeCompanyId?: string,
  ) {
    if (isAdmin) return;
    const candidateNorm = stripLegalAffixes(cleanName);
    if (candidateNorm.length < 3) return;
    const verifiedRows = await this.db
      .all(
        "SELECT id, name FROM companies WHERE (is_verified=1 OR verification_tier IN ('DOMAIN_VERIFIED','BUSINESS_VERIFIED')) AND approval_status='APPROVED' LIMIT 500",
      )
      .catch(() => []);
    for (const row of verifiedRows) {
      if (excludeCompanyId && row.id === excludeCompanyId) continue;
      const existingNorm = stripLegalAffixes(String(row.name || ""));
      if (!existingNorm || existingNorm.length < 3) continue;
      const sim = jaroWinkler(candidateNorm, existingNorm);
      if (sim >= 0.88) {
        const isMember = await this.db.record("company_members", {
          companyId: row.id,
          userId,
        });
        if (!isMember) {
          throw new ConflictException(
            `Tên doanh nghiệp gần giống với tổ chức đã xác thực "${row.name}". Nếu bạn thuộc doanh nghiệp này, vui lòng liên hệ quản trị viên công ty để được mời vào hoặc xác thực bằng email tên miền công ty.`,
          );
        }
      }
    }
  }

  private async assertNotInScamBlocklist(params: {
    taxCode?: string | null;
    email?: string | null;
    phone?: string | null;
    jdHash?: string | null;
  }) {
    const checks: [string, string][] = [];
    if (params.taxCode) checks.push(["TAX_CODE", params.taxCode.trim()]);
    if (params.email) {
      const domain = extractEmailDomain(params.email);
      if (domain) checks.push(["EMAIL_DOMAIN", domain]);
    }
    if (params.phone) checks.push(["PHONE", params.phone.replace(/\s+/g, "").trim()]);
    if (params.jdHash) checks.push(["JD_HASH", params.jdHash]);
    for (const [kind, val] of checks) {
      const hit = await this.db
        .one("SELECT reason FROM scam_blocklist WHERE kind=? AND value=? LIMIT 1", [
          kind,
          val,
        ])
        .catch(() => null);
      if (hit) {
        throw new BadRequestException(
          "Thông tin hoặc nội dung này nằm trong danh sách cảnh báo an toàn và không được phép đăng tải.",
        );
      }
    }
  }

  private async companyResponseMetrics(companyId: string) {
    const row = await this.db
      .one(
        `SELECT
           COUNT(a.id) AS totalApps,
           SUM(CASE WHEN a.first_contacted_at IS NOT NULL OR a.status IN ('HR_REVIEW','INTERVIEW','OFFER','HIRED','REJECTED') THEN 1 ELSE 0 END) AS respondedApps,
           AVG(CASE WHEN a.first_contacted_at IS NOT NULL THEN TIMESTAMPDIFF(HOUR, a.applied_at, a.first_contacted_at) ELSE NULL END) AS avgHours
         FROM applications a
         JOIN jobs j ON j.id = a.job_id
         WHERE j.company_id = ?`,
        [companyId],
      )
      .catch(() => null);
    const totalApps = Number(row?.totalApps || 0);
    const respondedApps = Number(row?.respondedApps || 0);
    return {
      totalApplications: totalApps,
      responseRatePct:
        totalApps > 0 ? Math.round((respondedApps / totalApps) * 100) : null,
      avgResponseHours:
        row?.avgHours != null ? Math.round(Number(row.avgHours) * 10) / 10 : null,
    };
  }

  @Get("taxonomy/domains") async listTaxonomyDomains() {
    const [domains, subdomains] = await Promise.all([
      this.db
        .all(
          "SELECT id, code, name, short_label AS shortLabel, description, sort_order AS sortOrder FROM career_domains WHERE is_active=1 ORDER BY sort_order ASC, name ASC",
        )
        .catch(() => []),
      this.db
        .all(
          "SELECT id, domain_id AS domainId, code, name, description, sort_order AS sortOrder FROM career_subdomains WHERE is_active=1 ORDER BY sort_order ASC, name ASC",
        )
        .catch(() => []),
    ]);
    const subsByDomain = new Map<string, Row[]>();
    for (const sub of subdomains) {
      const list = subsByDomain.get(String(sub.domainId)) || [];
      list.push(sub);
      subsByDomain.set(String(sub.domainId), list);
    }
    return domains.map((d) => ({
      ...d,
      subdomains: subsByDomain.get(String(d.id)) || [],
    }));
  }

  @Get("companies/lookup-tax-code") async lookupTaxCode(
    @Req() request: Request,
    @Query("taxCode") rawTaxCode = "",
  ) {
    await actor(this.db, request);
    const taxCode = String(rawTaxCode || "").replace(/[^0-9-]/g, "").trim();
    if (!/^\d{10}(?:-\d{3})?$/.test(taxCode)) {
      throw new BadRequestException(
        "Mã số thuế Việt Nam cần gồm 10 số (hoặc 13 số dạng xxxxxxxxxx-xxx).",
      );
    }
    const cached = mstLookupCache.get(taxCode);
    if (cached) return cached;

    try {
      const res = await fetch(
        `https://api.vietqr.io/v2/business/${encodeURIComponent(taxCode)}`,
        {
          headers: { Accept: "application/json" },
          signal: AbortSignal.timeout(4500),
        },
      );
      if (!res.ok) {
        return {
          found: false,
          taxCode,
          message:
            "Không kết nối được cổng tra cứu MST lúc này. Bạn có thể nhập thủ công thông tin doanh nghiệp.",
        };
      }
      const payload = (await res.json()) as {
        code?: string;
        data?: {
          id?: string;
          name?: string;
          internationalName?: string;
          shortName?: string;
          address?: string;
          representative?: string;
        };
      };
      if (payload?.code === "00" && payload?.data?.name) {
        const result = {
          found: true,
          taxCode: payload.data.id || taxCode,
          name: String(payload.data.name).trim(),
          shortName: payload.data.shortName ? String(payload.data.shortName).trim() : null,
          internationalName: payload.data.internationalName
            ? String(payload.data.internationalName).trim()
            : null,
          address: payload.data.address ? String(payload.data.address).trim() : null,
          directorName: payload.data.representative
            ? String(payload.data.representative).trim()
            : null,
        };
        mstLookupCache.set(taxCode, result);
        return result;
      }
      return {
        found: false,
        taxCode,
        message: "Không tìm thấy doanh nghiệp hoạt động với mã số thuế này.",
      };
    } catch {
      return {
        found: false,
        taxCode,
        message:
          "Cổng tra cứu MST tạm thời phản hồi chậm. Bạn có thể điền trực tiếp thông tin doanh nghiệp.",
      };
    }
  }

  @Post("companies/:id/verify-domain/request")
  async requestCompanyDomainOtp(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    await requireOrgPermission(this.db, user, id, "ORG_PROFILE_EDIT");
    const company = await found(this.db, "companies", { id });
    const workEmail = String(input.businessEmail || input.email || company.businessEmail || "")
      .trim()
      .toLowerCase();
    if (!workEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(workEmail)) {
      throw new BadRequestException("Vui lòng nhập email công ty hợp lệ.");
    }
    if (isFreeWebmailDomain(workEmail)) {
      throw new BadRequestException(
        "Xác thực tên miền yêu cầu email công ty riêng (VD: hr@tencongty.vn), không hỗ trợ Gmail/Yahoo/Outlook miễn phí.",
      );
    }
    await this.assertNotInScamBlocklist({ email: workEmail });

    const domain = extractEmailDomain(workEmail);
    const otp = String(randomInt(100000, 1000000));
    const otpHash = sha256Hex(`${id}:${workEmail}:${otp}`);
    const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();

    await this.db.write(
      "companies",
      {
        businessEmail: workEmail,
        domainOtpHash: otpHash,
        domainOtpEmail: workEmail,
        domainOtpExpiresAt: expiresAt,
        domainOtpAttempts: 0,
      },
      { id },
    );

    const rendered = renderHmbLifeEmailHtml({
      eyebrow: "Xác thực Doanh nghiệp 10 giây",
      heading: `Mã OTP xác thực tên miền cho ${company.name}`,
      intro: `Nhập mã OTP 6 số bên dưới trên HMB Life để xác thực email công ty (${workEmail}) và tự động mở rộng hạn mức tin tuyển dụng cho ${company.name}.`,
      otpCode: otp,
      expiryMinutes: 10,
    });

    const delivery = await sendRealEmail(this.db, {
      to: workEmail,
      subject: `[HMB Life] Mã OTP xác thực doanh nghiệp ${company.name}`,
      html: rendered.html,
      text: rendered.text,
      template: "COMPANY_DOMAIN_OTP",
      meta: { companyId: id, domain },
    });

    if (!delivery.delivered) {
      // Roll back un-delivered OTP hash
      await this.db
        .write(
          "companies",
          { domainOtpHash: null, domainOtpExpiresAt: null, domainOtpAttempts: 0 },
          { id },
        )
        .catch(() => {});
      throw new ServiceUnavailableException(
        delivery.error ||
          "Chưa thể gửi email OTP xác thực tên miền. Quản trị viên cần cấu hình SMTP hoặc Resend API trong /admin → Dữ liệu & API AI.",
      );
    }

    return {
      ok: true,
      domain,
      maskedEmail: workEmail.replace(/(^..).*(@.*$)/, "$1***$2"),
      expiresInMinutes: 10,
      provider: delivery.provider,
      message: `Đã gửi mã OTP 6 số tới ${workEmail}. Nhập mã để tự động xác thực ngay trong 10 giây.`,
    };
  }

  @Post("companies/:id/verify-domain/confirm")
  async confirmCompanyDomainOtp(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    await requireOrgPermission(this.db, user, id, "ORG_PROFILE_EDIT");
    const otp = String(input.otp || "").replace(/\s+/g, "").trim();
    if (!/^\d{6}$/.test(otp)) {
      throw new BadRequestException("Mã OTP phải gồm đúng 6 chữ số.");
    }
    const company = await found(this.db, "companies", { id });
    if (!company.domainOtpHash || !company.domainOtpEmail || !company.domainOtpExpiresAt) {
      throw new BadRequestException("Chưa có yêu cầu mã OTP nào. Vui lòng gửi lại mã.");
    }
    if (Date.parse(String(company.domainOtpExpiresAt)) <= Date.now()) {
      throw new BadRequestException("Mã OTP đã hết hạn. Vui lòng yêu cầu mã mới.");
    }
    if (Number(company.domainOtpAttempts || 0) >= 5) {
      throw new BadRequestException(
        "Bạn đã nhập sai OTP quá 5 lần. Vui lòng yêu cầu gửi lại mã mới.",
      );
    }

    const expectedHash = sha256Hex(`${id}:${company.domainOtpEmail}:${otp}`);
    if (!equal(expectedHash, String(company.domainOtpHash))) {
      await this.db.write(
        "companies",
        { domainOtpAttempts: Number(company.domainOtpAttempts || 0) + 1 },
        { id },
      );
      throw new BadRequestException("Mã OTP chưa chính xác.");
    }

    const domain = extractEmailDomain(String(company.domainOtpEmail));
    const hasTaxCode =
      typeof company.taxCode === "string" &&
      /^\d{10}(?:-\d{3})?$/.test(company.taxCode.trim());
    const nextTier = hasTaxCode ? "BUSINESS_VERIFIED" : "DOMAIN_VERIFIED";
    const nextMaxJobs = hasTaxCode ? 100 : 12;

    const updated = await this.db.write(
      "companies",
      {
        approvalStatus: "APPROVED",
        isVerified: hasTaxCode ? true : company.isVerified,
        verificationTier: nextTier,
        verifiedDomain: domain,
        maxActiveJobs: Math.max(Number(company.maxActiveJobs || 2), nextMaxJobs),
        domainOtpHash: null,
        domainOtpExpiresAt: null,
        domainOtpAttempts: 0,
      },
      { id },
    );

    return {
      ok: true,
      verificationTier: nextTier,
      verifiedDomain: domain,
      isVerified: Boolean(updated.isVerified),
      maxActiveJobs: updated.maxActiveJobs,
      message: hasTaxCode
        ? "Đã tự động xác thực Pháp lý Doanh nghiệp (Email tên miền + MST)!"
        : `Đã tự động xác thực Email Công ty (@${domain})! Hạn mức tin mở tăng lên 12 tin.`,
    };
  }

  @Get("companies/:id") async company(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const value = await found(this.db, "companies", { id });
    if (value.approvalStatus && value.approvalStatus !== "APPROVED") {
      const user = await actor(this.db, request).catch(() => null);
      if (!user) throw new NotFoundException();
      await companyAccess(this.db, user, id).catch(() => {
        throw new NotFoundException();
      });
    }
    const [jobs, follower, metrics] = await Promise.all([
      this.db.all(
        "SELECT id,title,location,job_type,level,is_remote,min_salary,max_salary,salary_currency,status,authenticity_score,published_at,expires_at FROM jobs WHERE company_id=? AND status='ACTIVE' AND scam_confirmed=0 AND published_at<=UTC_TIMESTAMP(3) AND (expires_at IS NULL OR expires_at>UTC_TIMESTAMP(3)) ORDER BY published_at DESC,id DESC LIMIT 100",
        [id],
      ),
      this.db.one(
        "SELECT COUNT(*) total FROM company_followers WHERE company_id=?",
        [id],
      ),
      this.companyResponseMetrics(id),
    ]);
    return {
      ...sanitizePublicCompany(value),
      jobs: jobs.map((job) => this.db.map("jobs", job)),
      jobsCount: jobs.length,
      followerCount: Number(follower?.total || 0),
      ...metrics,
    };
  }
  @Get("jobs/:id") async job(@Req() request: Request, @Param("id") id: string) {
    const job = await found(this.db, "jobs", { id }),
      user = await actor(this.db, request).catch(() => null);
    if (
      job.status !== "ACTIVE" ||
      job.scamConfirmed ||
      !job.publishedAt ||
      Date.parse(job.publishedAt) > Date.now()
    ) {
      if (!user)
        throw new BadRequestException(
          "Tin tuyển dụng không còn được công khai.",
        );
      await companyAccess(this.db, user, job.companyId);
    }
    const [company, metrics, creator] = await Promise.all([
      found(this.db, "companies", { id: job.companyId }),
      this.companyResponseMetrics(job.companyId),
      this.db.one(
        "SELECT u.username, p.full_name AS fullName FROM users u LEFT JOIN user_profiles p ON p.user_id=u.id WHERE u.id=? LIMIT 1",
        [job.createdBy],
      ),
    ]);
    return {
      ...job,
      poster: creator
        ? { username: creator.username || null, fullName: creator.fullName || null }
        : null,
      company: {
        id: company.id,
        name: company.name,
        ownerName: company.ownerName || null,
        directorName: company.directorName || null,
        sizeRange: company.sizeRange || null,
        website: sanitizePublicCompany(company).website,
        industry: company.industry,
        address: company.address,
        description: company.description,
        isVerified: Boolean(company.isVerified),
        verificationTier: company.verificationTier || "INSTANT",
        verifiedDomain: company.verifiedDomain || null,
        ...metrics,
      },
    };
  }
  @Get("companies") async companies(
    @Req() request: Request,
    @Query("mine") mine?: string,
  ) {
    if (mine === "true") {
      const user = await actor(this.db, request);
      if (user.role === "ADMIN") {
        return this.db.records("companies", "1", [], "ORDER BY name ASC LIMIT 200");
      }
      return this.db.records(
        "companies",
        "id IN (SELECT company_id FROM company_members WHERE user_id=?)",
        [user.id],
        "ORDER BY name ASC LIMIT 200",
      );
    }
    const rows = await this.db.records(
      "companies",
      "approval_status='APPROVED'",
      [],
      "ORDER BY is_verified DESC, name ASC LIMIT 100",
    );
    return rows.map((row) => sanitizePublicCompany(row));
  }
  @Post("companies") async createCompany(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    if (typeof input.name !== "string" || !input.name.trim())
      throw new BadRequestException("Tên công ty là bắt buộc.");
    const companyText = [input.name, typeof input.description === "string" ? input.description : ""]
      .filter(Boolean)
      .join("\n");
    const safety = await evaluateContentSafety({
      scope: "COMPANY",
      text: companyText,
      db: this.db,
      userId: user.id,
      isAdmin: user.role === "ADMIN",
    });
    if (!safety.allowed) {
      await logSafetyEvent(this.db, {
        userId: user.id,
        scope: "COMPANY",
        result: safety,
        rawText: companyText,
      });
      throw new BadRequestException(safety.reason);
    }
    const cleanName = stripInvisible(input.name).replace(/\s+/g, " ").trim();
    await this.assertNoBrandImpersonation(
      cleanName,
      user.id,
      user.role === "ADMIN",
    );
    await this.assertNotInScamBlocklist({
      taxCode: typeof input.taxCode === "string" ? input.taxCode : null,
      email: typeof input.businessEmail === "string" ? input.businessEmail : null,
      phone: typeof input.contactPhone === "string" ? input.contactPhone : null,
    });
    const policy = await getOrgRegistrationPolicy(this.db);
    const govSetting = await this.db
      .one("SELECT setting_value FROM platform_settings WHERE setting_key='ai_governance_policy' LIMIT 1")
      .catch(() => null);
    let govVal: Row = {};
    if (govSetting?.setting_value) {
      if (typeof govSetting.setting_value === "string") {
        try {
          govVal = JSON.parse(govSetting.setting_value) as Row;
        } catch {
          govVal = {};
        }
      } else if (typeof govSetting.setting_value === "object") {
        govVal = govSetting.setting_value as Row;
      }
    }
    const strictManual = Boolean(govVal.strictManualOrgApproval);
    const verStatus = resolveEffectiveVerificationStatus(user);
    // Clean approval policy:
    // - Admins & users granted `canCreateCompany` always open immediately.
    // - If `strictManualOrgApproval` is ON -> always PENDING_APPROVAL for non-admins.
    // - Otherwise follow Admin's Org Registration Policy:
    //   * requireAdminApproval = false -> APPROVED
    //   * requireAdminApproval = true  -> APPROVED only if autoApproveFullVerified && FULL_VERIFIED, else PENDING_APPROVAL
    const isAdminOrGranted = user.role === "ADMIN" || Boolean(user.canCreateCompany);
    const autoApprovedByPolicy =
      !strictManual &&
      (!policy.requireAdminApproval ||
        (policy.autoApproveFullVerified && verStatus === "FULL_VERIFIED"));
    const hasInstantOrgGrant = isAdminOrGranted || autoApprovedByPolicy;
    const approvalStatus = hasInstantOrgGrant ? "APPROVED" : "PENDING_APPROVAL";

    const rawOrgType = String(input.orgType || "ENTERPRISE").toUpperCase();
    const orgType = ["ENTERPRISE", "AGENCY", "SCHOOL_ORG", "STARTUP"].includes(
      rawOrgType,
    )
      ? rawOrgType
      : "ENTERPRISE";

    const pickedCompany = await normalizeCompanyInput(
      this.db,
      pick(input, companyFields),
    );

    const created = await this.db.transaction(async (db) => {
      const slugBase = cleanName
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[đĐ]/g, "d")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 40);
      const company = await db.write("companies", {
        ...pickedCompany,
        name: cleanName,
        orgType,
        isVerified: false,
        verificationTier: "INSTANT",
        maxActiveJobs: 2,
        domainOtpAttempts: 0,
        aiTestPrivilegeBlocked: false,
        approvalStatus,
        approvedBy: hasInstantOrgGrant ? user.id : null,
        approvedAt: hasInstantOrgGrant ? new Date().toISOString() : null,
        slug: `${slugBase || "company"}-${randomUUID().slice(0, 8)}`,
      });
      await db.write("company_members", {
        companyId: company.id,
        userId: user.id,
        role: "OWNER",
        department: "Ban Điều hành",
      });
      await db
        .write("company_wallets", {
          companyId: company.id,
          balanceVnd: 0,
          frozenVnd: 0,
          totalDepositedVnd: 0,
          totalSpentVnd: 0,
          planTier: "STARTER",
          cvCredits: 10,
        })
        .catch(async () => {
          await db.run(
            `INSERT IGNORE INTO company_wallets (company_id, balance_vnd, total_deposited_vnd, total_spent_vnd, plan_tier, cv_credits, updated_at)
             VALUES (?, 0, 0, 0, 'STARTER', 10, UTC_TIMESTAMP(3))`,
            [company.id],
          );
        });
      for (const mediaField of ["logoUrl", "coverUrl"] as const) {
        const u = pickedCompany[mediaField];
        if (typeof u === "string" && u.startsWith("/api/v1/files/media/")) {
          const storageKey = u.slice("/api/v1/files/media/".length);
          await db
            .run(
              "UPDATE stored_files SET visibility='PUBLIC' WHERE storage_key=? AND owner_id=?",
              [storageKey, user.id],
            )
            .catch(() => {});
        }
      }
      return company;
    });
    if (!hasInstantOrgGrant) {
      const admins = await this.db
        .all("SELECT id FROM users WHERE role='ADMIN' AND deleted_at IS NULL LIMIT 10")
        .catch(() => []);
      for (const a of admins) {
        await this.db
          .write("notifications", {
            userId: a.id,
            type: "ORG_APPROVAL_REQUEST",
            title: `Yêu cầu đăng ký tổ chức mới: ${cleanName}`,
            body: `Tổ chức "${cleanName}" (${orgType}) đang chờ Quản trị viên phê duyệt hoạt động.`,
            data: { companyId: created.id, url: "/admin" },
          })
          .catch(() => {});
      }
    }
    if (safety.action === "FLAG" || safety.action === "HOLD") {
      await logSafetyEvent(this.db, {
        userId: user.id,
        scope: "COMPANY",
        result: safety,
        rawText: companyText,
        targetId: created.id,
      });
      await this.db
        .write("moderation_reports", {
          reporterId: user.id,
          targetType: "COMPANY",
          targetId: created.id,
          category: safety.categories[0] || "SPAM",
          severity: safety.severity,
          source: safety.tier === "TIER2" ? "AI_FLAG" : "AUTO_FILTER",
          reason: `Thông tin doanh nghiệp "${cleanName}" bị gắn cờ tự động`,
          details: safety.aiExplanation || safety.reason,
          aiTriage: safety.calledAi
            ? {
                tier: safety.tier,
                model: safety.aiModel,
                riskScore: safety.riskScore,
                explanation: safety.aiExplanation,
              }
            : null,
        })
        .catch(() => {});
    }
    return created;
  }
  @Patch("companies/:id") async updateCompany(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    await requireOrgPermission(this.db, user, id, "ORG_PROFILE_EDIT");
    const data = await normalizeCompanyInput(this.db, pick(input, companyFields));
    if (Object.hasOwn(data, "name")) {
      const cleanName = typeof data.name === "string" ? stripInvisible(data.name).replace(/\s+/g, " ").trim() : "";
      if (cleanName.length < 2) {
        throw new BadRequestException("Tên công ty cần ít nhất 2 ký tự.");
      }
      data.name = cleanName;
    }
    if (Object.keys(data).length === 0) {
      return found(this.db, "companies", { id });
    }
    const text = [
      typeof data.name === "string" ? data.name : "",
      typeof data.description === "string" ? data.description : "",
    ]
      .filter(Boolean)
      .join("\n");
    if (text.trim()) {
      const safety = await evaluateContentSafety({
        scope: "COMPANY",
        text,
        db: this.db,
        userId: user.id,
        isAdmin: user.role === "ADMIN",
      });
      if (!safety.allowed) {
        await logSafetyEvent(this.db, {
          userId: user.id,
          scope: "COMPANY",
          result: safety,
          rawText: text,
          targetId: id,
        });
        throw new BadRequestException(safety.reason);
      }
    }
    for (const mediaField of ["logoUrl", "coverUrl"] as const) {
      const u = data[mediaField];
      if (typeof u === "string" && u.startsWith("/api/v1/files/media/")) {
        const storageKey = u.slice("/api/v1/files/media/".length);
        await this.db
          .run(
            "UPDATE stored_files SET visibility='PUBLIC' WHERE storage_key=? AND owner_id=?",
            [storageKey, user.id],
          )
          .catch(() => {});
      }
    }
    return this.db.write("companies", data, { id });
  }
  @Get("companies/:id/members") async members(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const user = await actor(this.db, request);
    await companyAccess(this.db, user, id);
    return this.db.all(
      "SELECT cm.company_id AS companyId, cm.user_id AS userId, cm.role, cm.department, cm.joined_at AS joinedAt, u.email, u.username, p.full_name AS fullName, p.headline, p.avatar_url AS avatarUrl FROM company_members cm JOIN users u ON u.id = cm.user_id LEFT JOIN user_profiles p ON p.user_id = u.id WHERE cm.company_id = ? ORDER BY FIELD(cm.role, 'OWNER', 'ADMIN', 'HR_MANAGER', 'RECRUITER', 'INTERVIEWER', 'TRAINER'), p.full_name",
      [id],
    );
  }
  @Post("companies/:id/members") async addMember(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    await companyAccess(this.db, user, id, true);
    const member = await found(this.db, "users", { id: input.userId });
    const nextRole = input.role || "RECRUITER";
    if (
      member.deletedAt ||
      !["ADMIN", "HR_MANAGER", "RECRUITER", "INTERVIEWER", "TRAINER"].includes(
        nextRole,
      )
    )
      throw new BadRequestException("Vai trò thành viên công ty không hợp lệ.");
    return this.db.write("company_members", {
      companyId: id,
      userId: member.id,
      role: nextRole,
      department:
        typeof input.department === "string"
          ? input.department.slice(0, 120)
          : null,
    });
  }
  @Get("companies/:id/analytics") async analytics(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const user = await actor(this.db, request);
    await companyAccess(this.db, user, id);
    const [jobs, applications, scores] = await Promise.all([
      this.db.all(
        "SELECT status,COUNT(*) total FROM jobs WHERE company_id=? GROUP BY status",
        [id],
      ),
      this.db.all(
        "SELECT a.status,COUNT(*) total FROM applications a JOIN jobs j ON j.id=a.job_id WHERE j.company_id=? GROUP BY a.status",
        [id],
      ),
      this.db.one(
        "SELECT AVG(s.overall_score) averageScore FROM ai_screening_results s JOIN applications a ON a.id=s.application_id JOIN jobs j ON j.id=a.job_id WHERE j.company_id=?",
        [id],
      ),
    ]);
    return { jobs, applications, scores };
  }
  @Get("recruiter/jobs") async ownJobs(@Req() request: Request) {
    const user = await actor(this.db, request);
    if (user.role === "ADMIN") {
      return this.db.records(
        "jobs",
        "1",
        [],
        "ORDER BY published_at DESC,id LIMIT 100",
      );
    }
    return this.db.records(
      "jobs",
      "company_id IN (SELECT company_id FROM company_members WHERE user_id=?)",
      [user.id],
      "ORDER BY published_at DESC,id LIMIT 100",
    );
  }
  @Post("jobs/:id/save") async saveJob(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const user = await actor(this.db, request, true);
    await found(this.db, "jobs", { id });
    return (
      (await this.db.record("saved_jobs", { userId: user.id, jobId: id })) ||
      this.db.write("saved_jobs", { userId: user.id, jobId: id })
    );
  }
  @Delete("jobs/:id/save") async unsaveJob(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const user = await actor(this.db, request, true);
    await this.db.delete("saved_jobs", { userId: user.id, jobId: id });
    return { ok: true };
  }
  /**
   * Unified 60-Second Quick Job Post:
   * Allows any member (company owner, internal HR, or independent recruiter hiring for a client)
   * to post directly without forcing a separate multi-step organization approval wall first.
   */
  @Post("jobs/quick") async quickCreateJob(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    let companyId =
      typeof input.companyId === "string" && input.companyId.trim()
        ? input.companyId.trim()
        : "";

    if (!companyId) {
      const rawCompanyName = String(input.companyName || "").trim();
      if (!rawCompanyName) {
        throw new BadRequestException(
          "Vui lòng chọn công ty có sẵn hoặc nhập tên đơn vị đang tuyển dụng.",
        );
      }
      const createdOrg = await this.createCompany(request, {
        name: rawCompanyName,
        ownerName: input.ownerName,
        directorName: input.directorName,
        sizeRange: input.sizeRange,
        industry: input.industry || input.category,
        domainId: input.domainId,
        subdomainId: input.subdomainId,
        taxCode: input.taxCode,
        businessEmail: input.businessEmail,
        contactPhone: input.contactPhone,
        address: input.companyAddress || input.location,
        website: input.website,
        orgType: input.orgType || "ENTERPRISE",
      });
      companyId = String(createdOrg.id);
    }

    return this.createJob(request, {
      ...input,
      companyId,
      status: input.status || "ACTIVE",
    });
  }

  @Post("jobs") async createJob(@Req() request: Request, @Body() input: Row) {
    const user = await actor(this.db, request, true);
    await requireOrgPermission(this.db, user, input.companyId, "ORG_JOBS_MANAGE");
    const company = await found(this.db, "companies", { id: input.companyId });
    if (company.approvalStatus && company.approvalStatus !== "APPROVED") {
      throw new BadRequestException(
        company.approvalStatus === "REJECTED"
          ? "Hồ sơ đăng ký tổ chức này đã bị từ chối. Vui lòng liên hệ Quản trị viên."
          : "Hồ sơ đăng ký tổ chức đang chờ Quản trị viên phê duyệt trước khi đăng tin tuyển dụng.",
      );
    }
    validateJob(input);

    // Enforce Trust-Tier Active Job Quota (Cấp 0: 2 tin, Cấp 1: 6, Cấp 2: 12, Cấp 3: 100)
    if (user.role !== "ADMIN" && (input.status || "ACTIVE") === "ACTIVE") {
      const activeCountRow = await this.db.one(
        "SELECT COUNT(*) AS total FROM jobs WHERE company_id=? AND status='ACTIVE' AND scam_confirmed=0",
        [company.id],
      );
      const maxAllowed = Math.max(2, Number(company.maxActiveJobs || 2));
      if (Number(activeCountRow?.total || 0) >= maxAllowed) {
        throw new BadRequestException(
          `Đơn vị hiện đang đạt hạn mức ${maxAllowed} tin tuyển dụng đang mở ở cấp hiện tại. Hãy xác thực nhanh bằng Email công ty (10 giây) hoặc Mã số thuế để mở thêm hạn mức.`,
        );
      }
    }

    const jobText = `${String(input.title || "")}\n${String(input.description || "")}`;
    const linkScan = await scanMaliciousLinks(jobText, { db: this.db });
    if (!linkScan.safe) {
      await logUploadSecurityBlock(this.db, {
        userId: user.id,
        endpoint: "POST /api/v1/jobs",
        fileName: String(input.title || "").slice(0, 80),
        result: linkScan,
      });
      throw new BadRequestException(
        `Nội dung tin tuyển dụng chứa liên kết không an toàn: ${linkScan.reason}`,
      );
    }
    const mediaUrls = sanitizeJobMediaUrls(input.mediaUrls);
    const jdHash = sha256Hex(jobText.toLowerCase().replace(/\s+/g, " ").trim());
    await this.assertNotInScamBlocklist({ jdHash });

    const scamEval = evaluateJobScamSignals(
      String(input.title || ""),
      String(input.description || ""),
      String(company.name || ""),
    );
    if (scamEval.riskLevel === "BLOCK" && user.role !== "ADMIN") {
      throw new BadRequestException(scamEval.reason);
    }

    const safety = await evaluateContentSafety({
      scope: "JOB",
      text: jobText,
      db: this.db,
      userId: user.id,
      isAdmin: user.role === "ADMIN",
    });
    if (!safety.allowed) {
      await logSafetyEvent(this.db, {
        userId: user.id,
        scope: "JOB",
        result: safety,
        rawText: jobText,
      });
      throw new BadRequestException(safety.reason);
    }
    const autoHeld = safety.action === "HOLD";
    const authenticityScore = computeJobAuthenticityScore(
      company,
      input,
      scamEval.riskLevel,
    );
    const softWarningNote =
      scamEval.riskLevel === "SOFT_WARNING"
        ? scamEval.reason
        : null;

    const created = await this.db.write("jobs", {
      ...pick(input, jobFields),
      ...(mediaUrls !== undefined ? { mediaUrls } : {}),
      ...(input.isUrgent !== undefined ? { isUrgent: Boolean(input.isUrgent) } : {}),
      status: autoHeld ? "DRAFT" : input.status || "ACTIVE",
      companyId: company.id,
      createdBy: user.id,
      requiredSkills: input.requiredSkills || [],
      authenticityScore,
      softWarningNote,
      publishedAt:
        !autoHeld && (input.status || "ACTIVE") === "ACTIVE"
          ? new Date().toISOString()
          : null,
    });
    if (
      safety.action === "FLAG" ||
      safety.action === "HOLD" ||
      scamEval.riskLevel === "SOFT_WARNING"
    ) {
      await logSafetyEvent(this.db, {
        userId: user.id,
        scope: "JOB",
        result: safety,
        rawText: jobText,
        targetId: created.id,
      });
      await this.db
        .write("moderation_reports", {
          reporterId: user.id,
          targetType: "JOB",
          targetId: created.id,
          category: safety.categories[0] || "SCAM_JOB",
          severity: scamEval.riskLevel === "SOFT_WARNING" ? "HIGH" : safety.severity,
          source: safety.tier === "TIER2" ? "AI_FLAG" : "AUTO_FILTER",
          autoHidden: autoHeld,
          reason:
            scamEval.riskLevel === "SOFT_WARNING"
              ? `Cảnh báo rủi ro lừa đảo tự động: ${scamEval.flags.join(", ")}`
              : `Tin tuyển dụng "${String(input.title || "").slice(0, 80)}" bị bộ lọc gắn cờ`,
          details: scamEval.reason || safety.aiExplanation || safety.reason,
          aiTriage: safety.calledAi
            ? {
                tier: safety.tier,
                model: safety.aiModel,
                riskScore: safety.riskScore,
                explanation: safety.aiExplanation,
              }
            : null,
        })
        .catch(() => {});
    }
    return {
      ...created,
      companyVerificationTier: company.verificationTier || "INSTANT",
      autoHeld,
    };
  }
  @Patch("jobs/:id") async updateJob(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const data = pick(input, jobFields);
    const existingJob = await found(this.db, "jobs", { id });
    await requireOrgPermission(this.db, user, existingJob.companyId, "ORG_JOBS_MANAGE");
    const company = await found(this.db, "companies", { id: existingJob.companyId });
    if (
      data.status === "ACTIVE" &&
      company.approvalStatus &&
      company.approvalStatus !== "APPROVED"
    ) {
      throw new BadRequestException(
        "Hồ sơ tổ chức cần được Quản trị viên phê duyệt trước khi công khai tin tuyển dụng.",
      );
    }

    const activatingFromNonActive =
      data.status === "ACTIVE" && existingJob.status !== "ACTIVE";
    if (activatingFromNonActive && user.role !== "ADMIN") {
      const pendingHold = await this.db.one(
        "SELECT id FROM moderation_reports WHERE target_type='JOB' AND target_id=? AND status='PENDING' AND auto_hidden=1 LIMIT 1",
        [id],
      );
      if (pendingHold) {
        throw new BadRequestException(
          "Tin tuyển dụng đang được đội ngũ kiểm duyệt rà soát, chưa thể tự mở công khai.",
        );
      }
    }

    if (Object.hasOwn(data, "mediaUrls")) {
      data.mediaUrls = sanitizeJobMediaUrls(data.mediaUrls);
    }
    if (Object.hasOwn(data, "isUrgent")) {
      data.isUrgent = Boolean(data.isUrgent);
    }

    if (
      typeof data.title === "string" ||
      typeof data.description === "string" ||
      activatingFromNonActive
    ) {
      const checkText = `${String(data.title ?? existingJob.title ?? "")}\n${String(data.description ?? existingJob.description ?? "")}`;
      const linkScan = await scanMaliciousLinks(checkText, { db: this.db });
      if (!linkScan.safe) {
        await logUploadSecurityBlock(this.db, {
          userId: user.id,
          endpoint: "PATCH /api/v1/jobs/:id",
          fileName: String(data.title ?? existingJob.title ?? "").slice(0, 80),
          result: linkScan,
        });
        throw new BadRequestException(
          `Nội dung tin tuyển dụng chứa liên kết không an toàn: ${linkScan.reason}`,
        );
      }
      const safety = await evaluateContentSafety({
        scope: "JOB",
        text: checkText,
        db: this.db,
        userId: user.id,
        isAdmin: user.role === "ADMIN",
      });
      if (!safety.allowed || safety.action === "HOLD") {
        await logSafetyEvent(this.db, {
          userId: user.id,
          scope: "JOB",
          result: safety,
          rawText: checkText,
          targetId: id,
        });
        throw new BadRequestException(
          safety.reason || "Tin tuyển dụng không đạt tiêu chuẩn an toàn để hiển thị công khai.",
        );
      }
    }
    return this.db.transaction(async (db) => {
      const job = await found(db, "jobs", { id }, true);
      await requireOrgPermission(db, user, job.companyId, "ORG_JOBS_MANAGE");
      validateJob({ ...job, ...data });
      if (data.status === "ACTIVE" && !job.publishedAt)
        data.publishedAt = new Date().toISOString();
      return db.write("jobs", data, { id });
    });
  }
  @Get("applications/me") async mine(@Req() request: Request) {
    const user = await actor(this.db, request);
    const rows = await this.db.records(
      "applications",
      "candidate_id=?",
      [user.id],
      "ORDER BY applied_at DESC,id LIMIT 100",
    );
    return this.service().detailsMany(
      user,
      rows.map((application) => String(application.id)),
    );
  }
  @Get("applications/job/:id") async applicants(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const user = await actor(this.db, request),
      job = await found(this.db, "jobs", { id });
    await companyAccess(this.db, user, job.companyId);
    const rows = await this.db.records(
      "applications",
      "job_id=?",
      [id],
      "ORDER BY applied_at DESC,id LIMIT 100",
    );
    return this.service().detailsMany(
      user,
      rows.map((application) => String(application.id)),
    );
  }
  @Get("applications/:id") async details(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    return this.service().details(await actor(this.db, request), id);
  }
  @Post("applications") async apply(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    return this.service().apply(await actor(this.db, request, true), input);
  }
  @Delete("applications/:id") async withdraw(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    return this.service().withdraw(await actor(this.db, request, true), id);
  }
  @Post("applications/:id/reapply") async reapply(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    return this.service().reapply(await actor(this.db, request, true), id);
  }
  @Patch("applications/:id/status") async status(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const extra: Row = {};
    if (
      input.status === "REJECTED" &&
      typeof input.rejectionReason === "string"
    ) {
      extra.rejectionReason = input.rejectionReason.slice(0, 120);
    }
    return this.service().change(
      await actor(this.db, request, true),
      id,
      input.status,
      input.note,
      extra,
    );
  }
  @Post("applications/:id/offer") async offer(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    return this.service().offer(await actor(this.db, request, true), id, input);
  }
  @Post("applications/:id/offer/respond") async respond(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    return this.service().respond(
      await actor(this.db, request, true),
      id,
      input,
    );
  }
  @Post("applications/:id/schedule-interview") async interview(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    if (
      typeof input.interviewAt !== "string" ||
      !(Date.parse(input.interviewAt) > Date.now())
    )
      throw new BadRequestException("Lịch phỏng vấn phải ở tương lai.");
    const iso = new Date(input.interviewAt).toISOString();
    return this.service().change(
      await actor(this.db, request, true),
      id,
      "INTERVIEW",
      "Interview: " + iso + " " + String(input.note || "").slice(0, 2000),
      { interviewScheduledAt: iso },
    );
  }
  @Post("applications/:id/rescreen") async rescreen(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row = {},
  ) {
    const user = await actor(this.db, request, true);
    await this.service().application(user, id, true);
    return screenApplicationNative(this.db, id, {
      force: Boolean(input?.force ?? true),
      requestedBy: user.id,
    });
  }

  @Post("applications/:id/ai-screen") async aiScreenOne(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row = {},
  ) {
    const user = await actor(this.db, request, true);
    await this.service().application(user, id, true);
    return screenApplicationNative(this.db, id, {
      force: Boolean(input?.force),
      requestedBy: user.id,
    });
  }

  @Post("jobs/:jobId/ai-screen-batch") async aiScreenBatch(
    @Req() request: Request,
    @Param("jobId") jobId: string,
    @Body() input: Row = {},
  ) {
    const user = await actor(this.db, request, true);
    const job = await found(this.db, "jobs", { id: jobId });
    await companyAccess(this.db, user, job.companyId);

    const requestedIds = Array.isArray(input?.applicationIds)
      ? input.applicationIds.filter((x): x is string => typeof x === "string" && x.length <= 40)
      : [];
    const force = Boolean(input?.force);

    const allApps = await this.db.records(
      "applications",
      "job_id=? AND status NOT IN ('WITHDRAWN')",
      [jobId],
      "ORDER BY applied_at DESC LIMIT 80",
    );
    const existingScores = await this.db.all(
      `SELECT s.application_id AS appId
       FROM ai_screening_results s
       JOIN applications a ON a.id = s.application_id
       WHERE a.job_id = ?`,
      [jobId],
    );
    const screenedSet = new Set(existingScores.map((r) => String(r.appId)));

    const targets = allApps
      .filter((a) => {
        if (requestedIds.length > 0) return requestedIds.includes(String(a.id));
        return force || !screenedSet.has(String(a.id));
      })
      .slice(0, 20);

    const results: Row[] = [];
    const concurrency = 3;
    for (let i = 0; i < targets.length; i += concurrency) {
      const slice = targets.slice(i, i + concurrency);
      const batchOut = await Promise.all(
        slice.map((app) =>
          screenApplicationNative(this.db, String(app.id), {
            force,
            requestedBy: user.id,
          }).catch((err) => ({
            applicationId: app.id,
            error: err instanceof Error ? err.message : "Chưa sàng lọc được.",
          })),
        ),
      );
      results.push(...batchOut);
    }

    return {
      jobId,
      screenedCount: results.filter((r) => !r.error).length,
      totalRequested: targets.length,
      results,
    };
  }

  @Patch("jobs/:jobId/applications/bulk-status") async bulkUpdateApplicantStatus(
    @Req() request: Request,
    @Param("jobId") jobId: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const job = await found(this.db, "jobs", { id: jobId });
    await companyAccess(this.db, user, job.companyId);
    const nextStatus = String(input.status || "").toUpperCase();
    if (!["HR_REVIEW", "INTERVIEW", "REJECTED"].includes(nextStatus)) {
      throw new BadRequestException("Trạng thái hàng loạt chỉ hỗ trợ HR_REVIEW, INTERVIEW hoặc REJECTED.");
    }
    const ids = Array.isArray(input.applicationIds)
      ? input.applicationIds.filter((x): x is string => typeof x === "string").slice(0, 40)
      : [];
    if (!ids.length) {
      throw new BadRequestException("Vui lòng chọn ít nhất 1 ứng viên.");
    }
    let updatedCount = 0;
    const skipped: string[] = [];
    for (const appId of ids) {
      try {
        await this.service().change(user, appId, nextStatus, input.note || "Cập nhật hàng loạt từ bộ lọc HR");
        updatedCount += 1;
      } catch {
        skipped.push(appId);
      }
    }
    return { ok: true, updatedCount, skippedCount: skipped.length };
  }

  /**
   * Victim Incident Support Claim (Anti-Farm & Anti-Collusion guarded):
   * Only applicants who actually interacted with a job may open a support/evidence request.
   * ZERO automatic credit/cash payout.
   */
  @Get("safety/claims/mine") async myIncidentClaims(@Req() request: Request) {
    const user = await actor(this.db, request);
    return this.db.all(
      `SELECT c.id, c.job_id AS jobId, c.company_id AS companyId, c.impact_level AS impactLevel,
              c.description, c.status, c.goodwill_granted AS goodwillGranted,
              c.resolution_note AS resolutionNote, c.created_at AS createdAt,
              j.title AS jobTitle, co.name AS companyName
       FROM job_incident_claims c
       LEFT JOIN jobs j ON j.id = c.job_id
       LEFT JOIN companies co ON co.id = c.company_id
       WHERE c.claimant_user_id = ?
       ORDER BY c.created_at DESC
       LIMIT 50`,
      [user.id],
    );
  }

  @Post("safety/claims") async submitIncidentClaim(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const jobId = String(input.jobId || "").trim();
    const description = String(input.description || "").trim();
    if (!jobId || description.length < 15) {
      throw new BadRequestException(
        "Vui lòng chọn tin tuyển dụng và mô tả chi tiết sự việc (tối thiểu 15 ký tự).",
      );
    }
    const job = await found(this.db, "jobs", { id: jobId });
    const existingApp = await this.db.record("applications", {
      jobId,
      candidateId: user.id,
    });
    if (!existingApp) {
      throw new BadRequestException(
        "Chỉ tài khoản đã thực sự nộp hồ sơ vào tin tuyển dụng này mới có thể gửi yêu cầu hỗ trợ sự cố.",
      );
    }
    const duplicate = await this.db.record("job_incident_claims", {
      jobId,
      claimantUserId: user.id,
    });
    if (duplicate) {
      throw new ConflictException(
        "Bạn đã gửi yêu cầu hỗ trợ cho tin tuyển dụng này trước đó.",
      );
    }

    const rawImpact = String(input.impactLevel || "").toUpperCase();
    const impactLevel = [
      "CONTACT_SPAM",
      "DATA_EXPOSURE",
      "INFO_EXPOSED",
      "TIME_LOSS",
      "FINANCIAL_LOSS",
    ].includes(rawImpact)
      ? rawImpact
      : "DATA_EXPOSURE";

    const collusionFlags: string[] = [];
    if (String(job.createdBy) === String(user.id)) {
      collusionFlags.push("SELF_POSTED_JOB");
    }
    const userAgeDays = user.createdAt
      ? (Date.now() - Date.parse(String(user.createdAt))) / 86_400_000
      : 0;
    if (userAgeDays < 3) {
      collusionFlags.push("BRAND_NEW_CLAIMANT_ACCOUNT");
    }
    const company = await this.db.record("companies", { id: job.companyId });
    if (!company?.isVerified && String(company?.verificationTier || "INSTANT") === "INSTANT") {
      collusionFlags.push("UNVERIFIED_TIER0_JOB_NO_GOODWILL");
    }

    const rawEvidence = Array.isArray(input.evidenceUrls)
      ? input.evidenceUrls
          .filter((u: unknown) => typeof u === "string" && /^https?:\/\//i.test(u.trim()))
          .slice(0, 6)
      : [];

    const created = await this.db.write("job_incident_claims", {
      jobId,
      companyId: job.companyId,
      claimantUserId: user.id,
      applicationId: existingApp.id,
      impactLevel,
      description: description.slice(0, 2000),
      evidenceUrls: rawEvidence,
      collusionFlags,
      status: "OPEN",
    });

    return {
      ...created,
      message:
        "Đã ghi nhận yêu cầu hỗ trợ sự cố. Đội ngũ An toàn HMB Life sẽ xác minh bằng chứng và phản hồi sớm nhất.",
    };
  }
}
