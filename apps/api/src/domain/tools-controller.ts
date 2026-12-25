import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import { Database, type Row } from "./database.js";
import { actor, companyAccess, found, role, type Request } from "./access.js";
import { requireAdminPermission } from "./rbac.js";
import { pick } from "./profile-controller.js";
import { randomUUID } from "node:crypto";

const ALLOWED_CV_TEMPLATES = [
  "classic",
  "modern",
  "compact",
  "studio-modern",
  "studio-split",
  "studio-executive",
  "studio-minimal",
  "studio-creative",
  "ats-harvard",
  "modern-sidebar",
  "executive-banner",
  "tech-portfolio",
  "creative-clean",
  "fresher-focus",
  "editorial-serif",
  "business-accent",
  "pastel-studio",
  "corporate-navy",
  "medical-care",
  "timeline-modern",
  "bold-header",
  "compact-pro",
];

@Controller("api/v1")
export class ToolsController {
  constructor(@Inject(Database) private readonly db: Database) {}
  @Get("public-highlights") async publicHighlights() {
    const [jobCountRow, companyCountRow, userCountRow, courseCountRow, featuredCompanies] =
      await Promise.all([
        this.db.one(
          "SELECT COUNT(*) AS total FROM jobs WHERE status='ACTIVE' AND (expires_at IS NULL OR expires_at>UTC_TIMESTAMP(3))",
        ),
        this.db.one(
          "SELECT COUNT(*) AS total FROM companies WHERE approval_status='APPROVED'",
        ),
        this.db.one(
          "SELECT COUNT(*) AS total FROM users WHERE deleted_at IS NULL AND suspended_at IS NULL",
        ),
        this.db.one(
          "SELECT COUNT(*) AS total FROM learning_courses WHERE is_public=1",
        ),
        this.db.all(
          `SELECT c.id, c.name, c.slug, c.industry, c.org_type AS orgType, c.address, c.description,
                  c.logo_url AS logoUrl, c.cover_url AS coverUrl, c.is_verified AS isVerified, c.size_range AS sizeRange,
                  (SELECT COUNT(*) FROM jobs j WHERE j.company_id=c.id AND j.status='ACTIVE' AND (j.expires_at IS NULL OR j.expires_at>UTC_TIMESTAMP(3))) AS openJobsCount,
                  (SELECT COUNT(*) FROM company_followers f WHERE f.company_id=c.id) AS followerCount
           FROM companies c
           WHERE c.approval_status='APPROVED'
           ORDER BY c.is_verified DESC, openJobsCount DESC, followerCount DESC, c.name ASC
           LIMIT 6`,
        ),
      ]);
    return {
      stats: {
        activeJobs: Number(jobCountRow?.total || 0),
        companies: Number(companyCountRow?.total || 0),
        members: Number(userCountRow?.total || 0),
        courses: Number(courseCountRow?.total || 0),
      },
      featuredCompanies: featuredCompanies.map((c) => ({
        ...c,
        isVerified: Boolean(c.isVerified),
        openJobsCount: Number(c.openJobsCount || 0),
        followerCount: Number(c.followerCount || 0),
      })),
    };
  }

  @Get("search") async search(
    @Query() query: Record<string, string>,
    @Req() request: Request,
  ) {
    const term = String(query.q || query.query || "").trim();
    const type = String(query.type || "all").toLowerCase();
    const limitValue = Number(query.limit || 12);
    const limit = Number.isSafeInteger(limitValue)
      ? Math.max(1, Math.min(30, limitValue))
      : 12;
    const allowedTypes = [
      "all",
      "jobs",
      "people",
      "companies",
      "posts",
      "groups",
      "courses",
    ];
    if (term.length > 120 || !allowedTypes.includes(type))
      throw new BadRequestException("Từ khóa hoặc loại tìm kiếm không hợp lệ.");

    const emptyCounts = {
      all: 0,
      people: 0,
      companies: 0,
      jobs: 0,
      posts: 0,
      groups: 0,
      courses: 0,
    };
    const output: Row = {
      people: [],
      jobs: [],
      companies: [],
      posts: [],
      groups: [],
      courses: [],
      counts: emptyCounts,
    };
    if (!term) return output;

    const viewer = await actor(this.db, request).catch(() => null);
    const viewerId = viewer?.id || null;
    const escaped = term.replace(/[\\%_]/g, "\\$&");
    const like = `%${escaped}%`;
    const handleLike = `%${escaped.replace(/^@+/, "").toLowerCase()}%`;

    const jobsWhere =
      "j.status='ACTIVE' AND COALESCE(j.scam_confirmed,0)=0 AND (j.expires_at IS NULL OR j.expires_at>UTC_TIMESTAMP(3)) AND (j.title LIKE ? OR j.description LIKE ? OR j.location LIKE ? OR j.category LIKE ? OR c.name LIKE ?)";
    const jobsArgs = [like, like, like, like, like];

    const companiesWhere =
      "c.approval_status='APPROVED' AND (c.name LIKE ? OR c.industry LIKE ? OR c.description LIKE ? OR c.address LIKE ?)";
    const companiesArgs = [like, like, like, like];

    const postsWhere = viewerId
      ? "p.visibility='PUBLIC' AND p.deleted_at IS NULL AND u.deleted_at IS NULL AND (p.content LIKE ? OR up.full_name LIKE ? OR u.username LIKE ?) AND NOT EXISTS (SELECT 1 FROM connections b WHERE b.status='BLOCKED' AND ((b.requester_id=? AND b.addressee_id=u.id) OR (b.requester_id=u.id AND b.addressee_id=?)))"
      : "p.visibility='PUBLIC' AND p.deleted_at IS NULL AND u.deleted_at IS NULL AND (p.content LIKE ? OR up.full_name LIKE ? OR u.username LIKE ?)";
    const postsArgs = viewerId
      ? [like, like, handleLike, viewerId, viewerId]
      : [like, like, handleLike];

    const peopleWhere = viewerId
      ? "u.deleted_at IS NULL AND u.suspended_at IS NULL AND COALESCE(s.profile_visibility,'PUBLIC')='PUBLIC' AND NOT EXISTS (SELECT 1 FROM connections b WHERE b.status='BLOCKED' AND ((b.requester_id=? AND b.addressee_id=u.id) OR (b.requester_id=u.id AND b.addressee_id=?))) AND (p.full_name LIKE ? OR p.headline LIKE ? OR p.location LIKE ? OR p.about LIKE ? OR u.username LIKE ?)"
      : "u.deleted_at IS NULL AND u.suspended_at IS NULL AND COALESCE(s.profile_visibility,'PUBLIC')='PUBLIC' AND (p.full_name LIKE ? OR p.headline LIKE ? OR p.location LIKE ? OR p.about LIKE ? OR u.username LIKE ?)";
    const peopleArgs = viewerId
      ? [viewerId, viewerId, like, like, like, like, handleLike]
      : [like, like, like, like, handleLike];

    const coursesWhere =
      "is_public=1 AND (title LIKE ? OR skill_name LIKE ? OR category LIKE ? OR summary LIKE ?)";
    const coursesArgs = [like, like, like, like];

    // Always compute exact live counts across categories for the Facebook-style sidebar
    const [
      peopleCountRow,
      companiesCountRow,
      jobsCountRow,
      postsCountRow,
      groupsCountRow,
      coursesCountRow,
    ] = await Promise.all([
      this.db.one(
        `SELECT COUNT(*) AS total FROM user_profiles p JOIN users u ON u.id=p.user_id LEFT JOIN privacy_settings s ON s.user_id=u.id WHERE ${peopleWhere}`,
        peopleArgs,
      ),
      this.db.one(
        `SELECT COUNT(*) AS total FROM companies c WHERE ${companiesWhere}`,
        companiesArgs,
      ),
      this.db.one(
        `SELECT COUNT(*) AS total FROM jobs j JOIN companies c ON c.id=j.company_id WHERE ${jobsWhere}`,
        jobsArgs,
      ),
      this.db.one(
        `SELECT COUNT(*) AS total FROM posts p JOIN users u ON u.id=p.author_id LEFT JOIN user_profiles up ON up.user_id=u.id WHERE ${postsWhere}`,
        postsArgs,
      ),
      viewerId
        ? this.db.one(
            `SELECT COUNT(*) AS total FROM conversations c JOIN conversation_participants cp ON cp.conversation_id=c.id WHERE c.type='GROUP' AND cp.user_id=? AND COALESCE(c.title,'') LIKE ?`,
            [viewerId, like],
          )
        : Promise.resolve({ total: 0 }),
      this.db.one(
        `SELECT COUNT(*) AS total FROM learning_courses WHERE ${coursesWhere}`,
        coursesArgs,
      ),
    ]);

    const counts = {
      people: Number(peopleCountRow?.total || 0),
      companies: Number(companiesCountRow?.total || 0),
      jobs: Number(jobsCountRow?.total || 0),
      posts: Number(postsCountRow?.total || 0),
      groups: Number(groupsCountRow?.total || 0),
      courses: Number(coursesCountRow?.total || 0),
      all: 0,
    };
    counts.all =
      counts.people +
      counts.companies +
      counts.jobs +
      counts.posts +
      counts.groups +
      counts.courses;
    output.counts = counts;

    const sectionLimit = type === "all" ? Math.min(limit, 6) : limit;
    const queries: Promise<void>[] = [];

    if (["all", "people"].includes(type)) {
      queries.push(
        (async () => {
          const rows = await this.db.all(
            `SELECT u.id, u.username, u.is_verified, u.verification_status, u.star_tier,
                    p.public_slug, p.full_name, p.headline, p.about, p.location, p.avatar_url, p.cover_url,
                    (SELECT COUNT(*) FROM user_follows f WHERE f.followed_id=u.id) AS follower_count,
                    (SELECT COUNT(*) FROM posts po WHERE po.author_id=u.id AND po.visibility='PUBLIC' AND po.deleted_at IS NULL) AS post_count,
                    ${viewerId ? `EXISTS(SELECT 1 FROM user_follows uf WHERE uf.follower_id=? AND uf.followed_id=u.id) AS is_following, (u.id=?) AS is_self` : `0 AS is_following, 0 AS is_self`}
             FROM user_profiles p
             JOIN users u ON u.id=p.user_id
             LEFT JOIN privacy_settings s ON s.user_id=u.id
             WHERE ${peopleWhere}
             ORDER BY (LOWER(COALESCE(u.username,''))=?) DESC, u.is_verified DESC, follower_count DESC, p.full_name ASC
             LIMIT ${sectionLimit}`,
            viewerId
              ? [viewerId, viewerId, ...peopleArgs, term.replace(/^@+/, "").toLowerCase()]
              : [...peopleArgs, term.replace(/^@+/, "").toLowerCase()],
          );
          output.people = rows.map((r) => ({
            ...r,
            is_verified: Boolean(r.is_verified),
            is_following: Boolean(r.is_following),
            is_self: Boolean(r.is_self),
            follower_count: Number(r.follower_count || 0),
            post_count: Number(r.post_count || 0),
          }));
        })(),
      );
    }

    if (["all", "companies"].includes(type)) {
      queries.push(
        (async () => {
          const rows = await this.db.all(
            `SELECT c.id, c.name, c.slug, c.industry, c.org_type, c.description, c.website,
                    c.logo_url, c.cover_url, c.address, c.address AS location, c.is_verified, c.size_range,
                    (SELECT COUNT(*) FROM jobs j WHERE j.company_id=c.id AND j.status='ACTIVE' AND COALESCE(j.scam_confirmed,0)=0 AND (j.expires_at IS NULL OR j.expires_at>UTC_TIMESTAMP(3))) AS open_jobs_count,
                    (SELECT COUNT(*) FROM company_followers f WHERE f.company_id=c.id) AS follower_count
             FROM companies c
             WHERE ${companiesWhere}
             ORDER BY c.is_verified DESC, open_jobs_count DESC, c.name ASC
             LIMIT ${sectionLimit}`,
            companiesArgs,
          );
          output.companies = rows.map((c) => ({
            ...c,
            is_verified: Boolean(c.is_verified),
            open_jobs_count: Number(c.open_jobs_count || 0),
            follower_count: Number(c.follower_count || 0),
          }));
        })(),
      );
    }

    if (["all", "jobs"].includes(type)) {
      queries.push(
        (async () => {
          const rows = await this.db.all(
            `SELECT j.id, j.title, j.location, j.job_type, j.level, j.category, j.is_remote,
                    j.min_salary, j.max_salary, j.salary_currency, j.required_skills, j.published_at,
                    c.id AS company_id, c.name AS company_name, c.logo_url AS company_logo_url, c.is_verified AS company_verified,
                    (SELECT ac.id FROM ad_campaigns ac WHERE ac.target_job_id=j.id AND ac.kind='BOOST_JOB' AND ac.status='ACTIVE' AND (ac.start_at IS NULL OR ac.start_at<=UTC_TIMESTAMP(3)) AND (ac.end_at IS NULL OR ac.end_at>=UTC_TIMESTAMP(3)) ORDER BY (ac.delivery_mode='MANUAL_HOT') DESC, ac.pinned_priority DESC LIMIT 1) AS ad_campaign_id,
                    (SELECT ac.delivery_mode FROM ad_campaigns ac WHERE ac.target_job_id=j.id AND ac.kind='BOOST_JOB' AND ac.status='ACTIVE' AND (ac.start_at IS NULL OR ac.start_at<=UTC_TIMESTAMP(3)) AND (ac.end_at IS NULL OR ac.end_at>=UTC_TIMESTAMP(3)) ORDER BY (ac.delivery_mode='MANUAL_HOT') DESC, ac.pinned_priority DESC LIMIT 1) AS ad_delivery_mode,
                    (SELECT ac.pinned_priority FROM ad_campaigns ac WHERE ac.target_job_id=j.id AND ac.kind='BOOST_JOB' AND ac.status='ACTIVE' AND (ac.start_at IS NULL OR ac.start_at<=UTC_TIMESTAMP(3)) AND (ac.end_at IS NULL OR ac.end_at>=UTC_TIMESTAMP(3)) ORDER BY (ac.delivery_mode='MANUAL_HOT') DESC, ac.pinned_priority DESC LIMIT 1) AS ad_pinned_priority
             FROM jobs j
             JOIN companies c ON c.id=j.company_id
             WHERE ${jobsWhere}
             ORDER BY (ad_delivery_mode='MANUAL_HOT' OR COALESCE(ad_pinned_priority,0)>0) DESC, (ad_campaign_id IS NOT NULL) DESC, j.published_at DESC
             LIMIT ${sectionLimit}`,
            jobsArgs,
          );
          output.jobs = rows.map((j) => {
            let parsedSkills: string[] = [];
            try {
              parsedSkills = Array.isArray(j.required_skills)
                ? j.required_skills
                : typeof j.required_skills === "string"
                  ? JSON.parse(j.required_skills)
                  : [];
            } catch {
              parsedSkills = [];
            }
            const isSponsored = Boolean(j.ad_campaign_id);
            const isVipAd =
              isSponsored &&
              (String(j.ad_delivery_mode || "").toUpperCase() === "MANUAL_HOT" ||
                Number(j.ad_pinned_priority || 0) > 0);
            return {
              ...j,
              is_remote: Boolean(j.is_remote),
              company_verified: Boolean(j.company_verified),
              required_skills: parsedSkills,
              is_sponsored: isSponsored,
              is_vip_ad: isVipAd,
            };
          });
        })(),
      );
    }

    if (["all", "posts"].includes(type)) {
      queries.push(
        (async () => {
          const rows = await this.db.all(
            `SELECT p.id, p.content, p.media_urls, p.like_count, p.comment_count, p.created_at,
                    u.id AS author_id, u.username, u.is_verified, u.verification_status, u.star_tier,
                    up.public_slug, up.full_name, up.headline, up.avatar_url
             FROM posts p
             JOIN users u ON u.id=p.author_id
             LEFT JOIN user_profiles up ON up.user_id=u.id
             WHERE ${postsWhere}
             ORDER BY p.created_at DESC
             LIMIT ${sectionLimit}`,
            postsArgs,
          );
          output.posts = rows.map((p) => {
            let mediaUrls: string[] = [];
            try {
              mediaUrls = Array.isArray(p.media_urls)
                ? p.media_urls
                : typeof p.media_urls === "string"
                  ? JSON.parse(p.media_urls)
                  : [];
            } catch {
              mediaUrls = [];
            }
            return {
              ...p,
              is_verified: Boolean(p.is_verified),
              like_count: Number(p.like_count || 0),
              comment_count: Number(p.comment_count || 0),
              media_urls: mediaUrls,
            };
          });
        })(),
      );
    }

    if (["all", "groups"].includes(type) && viewerId) {
      queries.push(
        (async () => {
          const rows = await this.db.all(
            `SELECT c.id, c.title, c.last_message_at,
                    (SELECT COUNT(*) FROM conversation_participants p2 WHERE p2.conversation_id=c.id) AS member_count
             FROM conversations c
             JOIN conversation_participants cp ON cp.conversation_id=c.id
             WHERE c.type='GROUP' AND cp.user_id=? AND COALESCE(c.title,'') LIKE ?
             ORDER BY COALESCE(c.last_message_at, '1970-01-01') DESC
             LIMIT ${sectionLimit}`,
            [viewerId, like],
          );
          output.groups = await Promise.all(
            rows.map(async (g) => {
              const members = await this.db.all(
                `SELECT u.username, up.full_name, up.avatar_url
                 FROM conversation_participants cp
                 JOIN users u ON u.id=cp.user_id
                 LEFT JOIN user_profiles up ON up.user_id=u.id
                 WHERE cp.conversation_id=?
                 LIMIT 4`,
                [g.id],
              );
              return {
                ...g,
                member_count: Number(g.member_count || 0),
                members,
              };
            }),
          );
        })(),
      );
    }

    if (["all", "courses"].includes(type)) {
      queries.push(
        (async () => {
          const rows = await this.db.all(
            `SELECT id, title, slug, category, skill_name, duration_minutes, level, summary
             FROM learning_courses
             WHERE ${coursesWhere}
             ORDER BY created_at DESC
             LIMIT ${sectionLimit}`,
            coursesArgs,
          );
          output.courses = rows.map((c) => ({
            ...c,
            duration_minutes: Number(c.duration_minutes || 15),
          }));
        })(),
      );
    }

    await Promise.all(queries);
    return output;
  }
  @Get("external-jobs/saved/ids") async externalSavedIds(
    @Req() request: Request,
  ) {
    const user = await actor(this.db, request);
    return (
      await this.db.records(
        "saved_external_jobs",
        "user_id=?",
        [user.id],
        "ORDER BY created_at DESC LIMIT 500",
      )
    ).map((row) => row.externalJobId);
  }
  @Get("external-jobs") async externalJobs(
    @Query() query: Record<string, string>,
    @Req() request: Request,
  ) {
    const pageValue = Number(query.page || 1),
      limitValue = Number(query.limit || 20),
      page = Number.isSafeInteger(pageValue)
        ? Math.max(1, Math.min(100000, pageValue))
        : 1,
      limit = Number.isSafeInteger(limitValue)
        ? Math.max(1, Math.min(50, limitValue))
        : 20;
    const where = ["is_active=1"],
      args: unknown[] = [];
    for (const [key, column, max] of [
      ["source", "source", 40],
      ["location", "location", 100],
    ] as const) {
      const value = query[key]?.trim();
      if (!value) continue;
      if (value.length > max)
        throw new BadRequestException("Bộ lọc việc làm không hợp lệ.");
      where.push(`\`${column}\` LIKE ?`);
      args.push(`%${value}%`);
    }
    const keyword = (query.q || query.keyword || "").trim();
    if (keyword) {
      if (keyword.length > 120)
        throw new BadRequestException("Từ khóa quá dài.");
      where.push("(title LIKE ? OR company LIKE ? OR jd LIKE ?)");
      args.push(`%${keyword}%`, `%${keyword}%`, `%${keyword}%`);
    }
    const level = query.level?.trim();
    if (level) {
      if (level.length > 50)
        throw new BadRequestException("Cấp bậc không hợp lệ.");
      where.push("title LIKE ?");
      args.push(`%${level}%`);
    }
    if (["true", "1"].includes(query.savedOnly || query.saved || "")) {
      const user = await actor(this.db, request);
      where.push(
        "id IN (SELECT external_job_id FROM saved_external_jobs WHERE user_id=?)",
      );
      args.push(user.id);
    }
    const sql = where.join(" AND ");
    const count = await this.db.one(
      `SELECT COUNT(*) AS total FROM external_jobs WHERE ${sql}`,
      args,
    );
    const total = Number(count?.total || 0),
      offset = (page - 1) * limit;
    const items = await this.db.records(
      "external_jobs",
      sql,
      args,
      `ORDER BY crawled_at DESC,id DESC LIMIT ${limit} OFFSET ${offset}`,
    );
    return {
      items,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      cached: false,
      total,
      page,
      limit,
    };
  }
  @Get("external-jobs/:id/summary") async externalSummary(
    @Param("id") id: string,
  ) {
    const job = await found(this.db, "external_jobs", { id });
    const description =
      typeof job.jd === "string"
        ? job.jd
            .replace(/<[^>]*>/g, " ")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 1200)
        : null;
    return {
      id: job.id,
      source: job.source,
      title: job.title,
      company: job.company,
      location: job.location,
      salary: job.salary,
      url: job.url,
      skills: job.skills,
      description,
      requirements: null,
      highlights: Array.isArray(job.skills) ? job.skills.slice(0, 6) : [],
      hasDetail: !!job.jd,
      summary: description || job.title,
    };
  }
  @Get("external-jobs/:id") async externalDetail(@Param("id") id: string) {
    return found(this.db, "external_jobs", { id });
  }
  @Post("external-jobs/:id/save") async saveExternal(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const user = await actor(this.db, request, true);
    await found(this.db, "external_jobs", { id });
    const key = { userId: user.id, externalJobId: id };
    if (!(await this.db.record("saved_external_jobs", key)))
      await this.db.write("saved_external_jobs", key);
    return { saved: true };
  }
  @Delete("external-jobs/:id/save") async unsaveExternal(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const user = await actor(this.db, request, true);
    await this.db.delete("saved_external_jobs", {
      userId: user.id,
      externalJobId: id,
    });
    return { saved: false };
  }
  @Post("external-jobs/:id/screen") async screenExternal(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const job = await found(this.db, "external_jobs", { id });
    let cv = typeof input.cv === "string" ? input.cv : "";
    if (input.cvFileId) {
      const file = await found(this.db, "cv_files", {
        id: input.cvFileId,
        userId: user.id,
      });
      cv = typeof file.extractedText === "string" ? file.extractedText : "";
    }
    if (!cv.trim())
      throw new BadRequestException("Chưa có nội dung CV để phân tích.");
    if (cv.length > 200000)
      throw new BadRequestException("CV vượt quá giới hạn cho phép.");
    const response = await fetch(
      `${process.env.AI_SERVICE_URL || "http://127.0.0.1:8000"}/screening/cv`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          job_id: job.id,
          jd: String(job.jd || job.title).slice(0, 50000),
          company: job.company,
          skills: Array.isArray(job.skills) ? job.skills : [],
          cv,
        }),
        signal: AbortSignal.timeout(
          Number(process.env.AI_TIMEOUT_SECONDS || 10) * 1000,
        ),
      },
    );
    if (!response.ok)
      throw new BadRequestException(
        "Dịch vụ AI chưa thể phân tích CV lúc này.",
      );
    return response.json();
  }
  @Post(["external-jobs/crawl", "external-jobs/sync"]) async crawlExternal(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    role(user, ["ADMIN"]);
    const keywords = input.keywords ?? ["developer"];
    if (
      !Array.isArray(keywords) ||
      keywords.length > 10 ||
      keywords.some(
        (item) => typeof item !== "string" || !item.trim() || item.length > 60,
      )
    )
      throw new BadRequestException(
        "Tối đa 10 từ khóa, mỗi từ khóa không quá 60 ký tự.",
      );
    const taskId = randomUUID();
    await this.db.run(
      "INSERT INTO task_queue(id,kind,payload) VALUES(?,?,?)",
      [
        taskId,
        "CRAWL",
        JSON.stringify({ keywords: keywords.map((item: string) => item.trim()) }),
      ],
    );
    return { taskId, status: "queued" };
  }
  @Get("users/me/goals") async goals(@Req() request: Request) {
    const user = await actor(this.db, request);
    return this.db.records(
      "career_goals",
      "user_id=?",
      [user.id],
      "ORDER BY updated_at DESC,created_at DESC LIMIT 100",
    );
  }
  @Post("users/me/goals") async createGoal(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const title = typeof input.title === "string" ? input.title.trim() : "",
      targetRole =
        typeof input.targetRole === "string" ? input.targetRole.trim() : "";
    if (!title || title.length > 300 || !targetRole || targetRole.length > 160)
      throw new BadRequestException(
        "Tên mục tiêu và vị trí mong muốn là bắt buộc.",
      );
    const milestones = this.goalMilestones(input.milestones, targetRole);
    const progress = milestones.length
      ? Math.round(
          (milestones.filter((milestone) => milestone.completed).length /
            milestones.length) *
            100,
        )
      : 0;
    return this.db.write("career_goals", {
      id: randomUUID(),
      userId: user.id,
      title,
      targetRole,
      targetSalary: this.optionalGoalText(input.targetSalary, 120),
      targetCompany: this.optionalGoalText(input.targetCompany, 160),
      deadline: this.goalDate(input.deadline),
      status: progress === 100 ? "COMPLETED" : "IN_PROGRESS",
      progress,
      milestones,
      skillGaps: [],
      aiAdvice: [
        `Rà soát các kỹ năng thường xuất hiện trong tin tuyển dụng cho vị trí ${targetRole}.`,
        "Chia mục tiêu thành các bước nhỏ có thời hạn và cập nhật tiến độ thường xuyên.",
      ],
    });
  }
  @Patch("users/me/goals/:id") async updateGoal(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const goal = await found(this.db, "career_goals", { id, userId: user.id });
    const data = pick(input, [
      "title",
      "targetRole",
      "targetSalary",
      "targetCompany",
      "deadline",
      "milestones",
    ]);
    if (data.title !== undefined) {
      if (
        typeof data.title !== "string" ||
        !data.title.trim() ||
        data.title.length > 300
      )
        throw new BadRequestException("Tên mục tiêu không hợp lệ.");
      data.title = data.title.trim();
    }
    if (data.targetRole !== undefined) {
      if (
        typeof data.targetRole !== "string" ||
        !data.targetRole.trim() ||
        data.targetRole.length > 160
      )
        throw new BadRequestException("Vị trí mong muốn không hợp lệ.");
      data.targetRole = data.targetRole.trim();
    }
    for (const [key, max] of [
      ["targetSalary", 120],
      ["targetCompany", 160],
    ] as const) {
      if (data[key] !== undefined)
        data[key] = this.optionalGoalText(data[key], max);
    }
    if (data.deadline !== undefined)
      data.deadline = this.goalDate(data.deadline);
    if (data.milestones !== undefined) {
      const milestones = this.goalMilestones(data.milestones, goal.targetRole);
      const progress = milestones.length
        ? Math.round(
            (milestones.filter((item) => item.completed).length /
              milestones.length) *
              100,
          )
        : 0;
      data.milestones = milestones;
      data.progress = progress;
      data.status = progress === 100 ? "COMPLETED" : "IN_PROGRESS";
    }
    return this.db.write("career_goals", data, { id, userId: user.id });
  }
  @Delete("users/me/goals/:id") async deleteGoal(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const user = await actor(this.db, request, true);
    await found(this.db, "career_goals", { id, userId: user.id });
    await this.db.delete("career_goals", { id, userId: user.id });
    return { ok: true };
  }
  private optionalGoalText(value: unknown, max: number) {
    if (value == null || value === "") return null;
    if (typeof value !== "string" || value.trim().length > max)
      throw new BadRequestException("Thông tin mục tiêu không hợp lệ.");
    return value.trim();
  }
  private goalDate(value: unknown) {
    if (value == null || value === "") return null;
    if (
      typeof value !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      !Number.isFinite(Date.parse(`${value}T00:00:00Z`))
    )
      throw new BadRequestException("Ngày hoàn thành không hợp lệ.");
    return value;
  }
  private goalMilestones(value: unknown, targetRole: string) {
    const source = value == null ? [] : value;
    if (!Array.isArray(source) || source.length > 30)
      throw new BadRequestException("Danh sách cột mốc không hợp lệ.");
    const milestones = source.map((item) => {
      const title =
        typeof item === "string"
          ? item.trim()
          : typeof item?.title === "string"
            ? item.title.trim()
            : "";
      if (typeof title !== "string" || !title || title.length > 300)
        throw new BadRequestException("Tên cột mốc không hợp lệ.");
      return {
        id: typeof item?.id === "string" ? item.id.slice(0, 80) : randomUUID(),
        title,
        completed: item?.completed === true,
        category:
          typeof item?.category === "string"
            ? item.category.slice(0, 60)
            : "SKILL",
        dueDate: this.goalDate(item?.dueDate),
      };
    });
    if (milestones.length) return milestones;
    return [
      {
        id: randomUUID(),
        title: `Cập nhật CV cho vị trí ${targetRole}`,
        completed: false,
        category: "CAREER",
        dueDate: null,
      },
      {
        id: randomUUID(),
        title: "Xác định và luyện tập kỹ năng còn thiếu",
        completed: false,
        category: "SKILL",
        dueDate: null,
      },
      {
        id: randomUUID(),
        title: "Ứng tuyển và theo dõi kết quả",
        completed: false,
        category: "APPLICATION",
        dueDate: null,
      },
    ];
  }
  @Get("users/me/generated-cv") async generated(@Req() request: Request) {
    const user = await actor(this.db, request);
    return this.db.records(
      "generated_cvs",
      "user_id=?",
      [user.id],
      "ORDER BY is_primary DESC,updated_at DESC LIMIT 30",
    );
  }
  @Post("users/me/generated-cv") async create(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    if (
      typeof input.title !== "string" ||
      !input.title.trim() ||
      input.title.length > 120 ||
      !input.data ||
      typeof input.data !== "object" ||
      Array.isArray(input.data) ||
      JSON.stringify(input.data).length > 250000
    )
      throw new BadRequestException("CV không hợp lệ.");
    if (input.templateId && !ALLOWED_CV_TEMPLATES.includes(input.templateId))
      throw new BadRequestException("Mẫu CV không hợp lệ.");
    return this.db.transaction(async (db) => {
      if (input.isPrimary)
        await db.run("UPDATE generated_cvs SET is_primary=0 WHERE user_id=?", [
          user.id,
        ]);
      return db.write("generated_cvs", {
        userId: user.id,
        title: input.title.trim(),
        data: input.data,
        templateId: input.templateId || "studio-split",
        isPrimary: input.isPrimary === true,
      });
    });
  }
  @Get("users/me/generated-cv/:id") async detail(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const user = await actor(this.db, request);
    return found(this.db, "generated_cvs", { id, userId: user.id });
  }
  @Patch("users/me/generated-cv/:id") async update(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true),
      old = await found(this.db, "generated_cvs", { id, userId: user.id });
    const data = pick(input, ["title", "data", "templateId", "isPrimary"]);
    if (
      data.title !== undefined &&
      (typeof data.title !== "string" ||
        !data.title.trim() ||
        data.title.length > 120)
    )
      throw new BadRequestException("Tiêu đề CV không hợp lệ.");
    if (
      data.data !== undefined &&
      (!data.data ||
        typeof data.data !== "object" ||
        Array.isArray(data.data) ||
        JSON.stringify(data.data).length > 250000)
    )
      throw new BadRequestException("Dữ liệu CV không hợp lệ.");
    if (
      data.templateId !== undefined &&
      !ALLOWED_CV_TEMPLATES.includes(data.templateId)
    )
      throw new BadRequestException("Mẫu CV không hợp lệ.");
    return this.db.transaction(async (db) => {
      if (data.isPrimary === true)
        await db.run("UPDATE generated_cvs SET is_primary=0 WHERE user_id=?", [
          user.id,
        ]);
      return db.write("generated_cvs", data, { id: old.id, userId: user.id });
    });
  }
  @Delete("users/me/generated-cv/:id") async remove(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const user = await actor(this.db, request, true);
    await found(this.db, "generated_cvs", { id, userId: user.id });
    await this.db.delete("generated_cvs", { id, userId: user.id });
    return { ok: true };
  }
  @Get("users/me/saved-jobs/ids") async savedIds(@Req() request: Request) {
    const user = await actor(this.db, request);
    return (
      await this.db.records("saved_jobs", "user_id=?", [user.id], "LIMIT 500")
    ).map((row) => row.jobId);
  }
  @Get("tasks/:id") async task(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const user = await actor(this.db, request);
    const task = await this.db.one(
      "SELECT id,kind,payload,status,attempts,last_error FROM task_queue WHERE id=?",
      [id],
    );
    if (!task) throw new BadRequestException("Không tìm thấy tác vụ.");
    if (task.kind === "SCREEN") {
      const payload =
        typeof task.payload === "string"
          ? JSON.parse(task.payload)
          : task.payload;
      const application = await found(this.db, "applications", {
        id: payload.applicationId,
      });
      if (application.candidateId !== user.id) {
        const job = await found(this.db, "jobs", { id: application.jobId });
        await companyAccess(this.db, user, job.companyId);
      }
    } else role(user, ["ADMIN"]);
    return {
      id: task.id,
      status: task.status,
      attempts: Number(task.attempts),
      error: task.last_error,
    };
  }
  @Get("users/me/saved-jobs") async saved(@Req() request: Request) {
    const user = await actor(this.db, request),
      rows = await this.db.records(
        "saved_jobs",
        "user_id=?",
        [user.id],
        "ORDER BY created_at DESC LIMIT 100",
      );
    return Promise.all(
      rows.map(async (row) => ({
        ...row,
        job: await this.db.one(
          "SELECT j.id,j.title,j.location,j.job_type,j.level,j.is_remote,j.min_salary,j.max_salary,j.salary_currency,j.status,j.published_at,j.expires_at,c.id company_id,c.name company_name FROM jobs j JOIN companies c ON c.id=j.company_id WHERE j.id=?",
          [row.jobId],
        ),
      })),
    );
  }
  @Post("job-alerts") async alert(@Req() request: Request, @Body() input: Row) {
    const user = await actor(this.db, request, true);
    if (
      input.frequency &&
      !["INSTANT", "DAILY", "WEEKLY"].includes(input.frequency)
    )
      throw new BadRequestException("Tần suất thông báo không hợp lệ.");
    if (
      input.keyword != null &&
      (typeof input.keyword !== "string" || input.keyword.length > 120)
    )
      throw new BadRequestException("Từ khóa không hợp lệ.");
    if (
      input.filters != null &&
      (typeof input.filters !== "object" ||
        Array.isArray(input.filters) ||
        JSON.stringify(input.filters).length > 2000)
    )
      throw new BadRequestException("Bộ lọc không hợp lệ.");
    return this.db.write("job_alerts", {
      userId: user.id,
      keyword: input.keyword || null,
      filters: input.filters || {},
      frequency: input.frequency || "DAILY",
      isActive: input.isActive !== false,
    });
  }
  @Get("job-alerts") async alerts(@Req() request: Request) {
    const user = await actor(this.db, request);
    return this.db.records(
      "job_alerts",
      "user_id=?",
      [user.id],
      "ORDER BY created_at DESC LIMIT 100",
    );
  }
  @Patch("job-alerts/:id") async updateAlert(
    @Req() request: Request,
    @Param("id") id: string,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    await found(this.db, "job_alerts", { id, userId: user.id });
    if (
      input.frequency !== undefined &&
      !["INSTANT", "DAILY", "WEEKLY"].includes(input.frequency)
    )
      throw new BadRequestException("Tần suất thông báo không hợp lệ.");
    if (
      input.filters !== undefined &&
      (typeof input.filters !== "object" ||
        input.filters === null ||
        Array.isArray(input.filters) ||
        JSON.stringify(input.filters).length > 2000)
    )
      throw new BadRequestException("Bộ lọc không hợp lệ.");
    return this.db.write(
      "job_alerts",
      pick(input, ["keyword", "filters", "frequency", "isActive"]),
      { id, userId: user.id },
    );
  }
  @Delete("job-alerts/:id") async deleteAlert(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const user = await actor(this.db, request, true);
    await found(this.db, "job_alerts", { id, userId: user.id });
    await this.db.delete("job_alerts", { id, userId: user.id });
    return { ok: true };
  }
  @Get("moderation/recovery-requests") async recoveryRequests(
    @Req() request: Request,
  ) {
    const user = await actor(this.db, request);
    requireAdminPermission(user, "MODERATION_REPORTS");
    return this.db.records(
      "password_recovery_requests",
      "1",
      [],
      "ORDER BY created_at DESC LIMIT 500",
    );
  }
  @Patch("moderation/recovery-requests/:id") async resolveRecovery(
    @Req() request: Request,
    @Param("id") id: string,
  ) {
    const user = await actor(this.db, request, true);
    requireAdminPermission(user, "MODERATION_REPORTS");
    await found(this.db, "password_recovery_requests", { id });
    return this.db.transaction(async db => {
      const updated = await db.write("password_recovery_requests", { status: "RESOLVED" }, { id });
      await db.run("INSERT INTO admin_audit_log(id,actor_id,action,target_type,target_id) VALUES(?,?,?,?,?)", [randomUUID(), user.id, "RECOVERY_RESOLVE", "RECOVERY", id]);
      return updated;
    });
  }
}
