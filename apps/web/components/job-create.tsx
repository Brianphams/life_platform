"use client";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { accountRequest } from "../lib/account";
import { formatVnd } from "../lib/format";
import { DotNumberInput } from "./dot-number-input";

type Company = {
  id: string;
  name: string;
  verificationTier?: string;
  maxActiveJobs?: number;
};

type TaxonomySubdomain = { id: string; code: string; name: string };
type TaxonomyDomain = {
  id: string;
  code: string;
  name: string;
  shortLabel?: string | null;
  subdomains: TaxonomySubdomain[];
};

const SIZE_OPTIONS = [
  "1 - 15 nhân sự",
  "16 - 50 nhân sự",
  "51 - 200 nhân sự",
  "201 - 500 nhân sự",
  "500+ nhân sự",
];

export function JobCreate() {
  const router = useRouter();
  const [companies, setCompanies] = useState<Company[]>([]);
  const [domains, setDomains] = useState<TaxonomyDomain[]>([]);
  const [ready, setReady] = useState(false);

  // Unified Zero-Friction Mode: choose existing company OR inline hiring entity (works for Company HR & Freelance HR alike!)
  const [useNewCompany, setUseNewCompany] = useState(false);
  const [selectedCompanyId, setSelectedCompanyId] = useState("");

  // Quick company / legal details (when inline)
  const [companyName, setCompanyName] = useState("");
  const [taxCode, setTaxCode] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [directorName, setDirectorName] = useState("");
  const [sizeRange, setSizeRange] = useState("16 - 50 nhân sự");
  const [businessEmail, setBusinessEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [companyAddress, setCompanyAddress] = useState("");
  const [mstStatus, setMstStatus] = useState("");
  const [lookingUpMst, setLookingUpMst] = useState(false);

  // Job fields
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("Hồ Chí Minh");
  const [jobType, setJobType] = useState("FULL_TIME");
  const [level, setLevel] = useState("MID");
  const [domainId, setDomainId] = useState("");
  const [subdomainId, setSubdomainId] = useState("");
  const [requiredSkills, setRequiredSkills] = useState("");
  const [salaryNegotiable, setSalaryNegotiable] = useState(false);
  const [minSalaryStr, setMinSalaryStr] = useState("");
  const [maxSalaryStr, setMaxSalaryStr] = useState("");
  const [isRemote, setIsRemote] = useState(false);
  const [isUrgent, setIsUrgent] = useState(false);
  const [mediaUrls, setMediaUrls] = useState<string[]>([]);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);

  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([
      accountRequest("companies?mine=true").catch(() => []),
      fetch("/api/v1/taxonomy/domains", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : []))
        .catch(() => []),
    ])
      .then(([compList, domList]) => {
        const comps: Company[] = Array.isArray(compList) ? compList : [];
        setCompanies(comps);
        if (comps.length > 0) {
          setSelectedCompanyId(comps[0].id);
          setUseNewCompany(false);
        } else {
          setUseNewCompany(true);
        }
        if (Array.isArray(domList)) setDomains(domList);
      })
      .finally(() => setReady(true));
  }, []);

  const activeDomain = domains.find((d) => d.id === domainId) || null;

  async function handleLookupMst() {
    const clean = taxCode.replace(/[^0-9-]/g, "").trim();
    if (!clean) {
      setMstStatus("Nhập mã số thuế 10 hoặc 13 chữ số trước khi tra cứu.");
      return;
    }
    setLookingUpMst(true);
    setMstStatus("");
    try {
      const res = await accountRequest(
        `companies/lookup-tax-code?taxCode=${encodeURIComponent(clean)}`,
      );
      if (res?.found) {
        if (res.name) setCompanyName(String(res.name));
        if (res.address) setCompanyAddress(String(res.address));
        if (res.directorName) setDirectorName(String(res.directorName));
        setMstStatus("Đã tự động điền thông tin pháp lý từ Mã số thuế!");
      } else {
        setMstStatus(res?.message || "Không tìm thấy MST này, bạn có thể tự nhập thông tin.");
      }
    } catch (cause) {
      setMstStatus(cause instanceof Error ? cause.message : "Tra cứu MST tạm thời không phản hồi.");
    } finally {
      setLookingUpMst(false);
    }
  }

  async function handlePhotoUpload(files: FileList | null) {
    if (!files || files.length === 0) return;
    const remaining = Math.max(0, 6 - mediaUrls.length);
    if (remaining <= 0) {
      setError("Mỗi tin tuyển dụng chỉ hỗ trợ tối đa 6 hình ảnh.");
      return;
    }
    setUploadingPhotos(true);
    setError("");
    const uploaded: string[] = [];
    try {
      for (const file of Array.from(files).slice(0, remaining)) {
        if (!/^image\/(?:jpeg|png|webp)$/i.test(file.type)) {
          throw new Error(`Tệp "${file.name}" không hợp lệ (chỉ nhận JPG, PNG hoặc WebP).`);
        }
        if (file.size > 2 * 1024 * 1024) {
          throw new Error(`Ảnh "${file.name}" vượt quá 2 MB. Vui lòng chọn ảnh gọn hơn.`);
        }
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ""));
          reader.onerror = () => reject(new Error("Không đọc được tệp ảnh."));
          reader.readAsDataURL(file);
        });
        const res = await accountRequest("files/media", "POST", {
          fileName: file.name,
          contentBase64: dataUrl,
        });
        if (res?.url) uploaded.push(String(res.url));
      }
      if (uploaded.length) {
        setMediaUrls((prev) => [...prev, ...uploaded].slice(0, 6));
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Chưa tải được hình ảnh.");
    } finally {
      setUploadingPhotos(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const skills = requiredSkills
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const selectedDomain = domains.find((d) => d.id === domainId);
      const selectedSub = selectedDomain?.subdomains.find((s) => s.id === subdomainId);
      const categoryLabel = selectedSub
        ? `${selectedDomain?.shortLabel || selectedDomain?.name} · ${selectedSub.name}`
        : selectedDomain?.name || "";

      const payload: Record<string, unknown> = {
        title: title.trim(),
        description: description.trim(),
        location: location.trim() || null,
        jobType,
        level,
        category: categoryLabel || null,
        domainId: domainId || null,
        subdomainId: subdomainId || null,
        isRemote,
        isUrgent,
        mediaUrls,
        minSalary: salaryNegotiable ? null : Number(minSalaryStr) || null,
        maxSalary: salaryNegotiable ? null : Number(maxSalaryStr) || null,
        salaryCurrency: "VND",
        requiredSkills: skills,
        status: "ACTIVE",
      };

      let job;
      if (!useNewCompany && selectedCompanyId) {
        job = await accountRequest("jobs", "POST", {
          ...payload,
          companyId: selectedCompanyId,
        });
      } else {
        job = await accountRequest("jobs/quick", "POST", {
          ...payload,
          companyName: companyName.trim(),
          taxCode: taxCode.trim() || undefined,
          ownerName: ownerName.trim() || undefined,
          directorName: directorName.trim() || undefined,
          sizeRange: sizeRange || undefined,
          businessEmail: businessEmail.trim() || undefined,
          contactPhone: contactPhone.trim() || undefined,
          companyAddress: companyAddress.trim() || undefined,
          industry: selectedDomain?.name || undefined,
        });
      }
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("hmb:auth-refresh"));
      }
      router.push(`/jobs/${job.id}`);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Không thể đăng tin tuyển dụng.",
      );
      setBusy(false);
    }
  }

  if (!ready) {
    return (
      <section className="account-page">
        <p role="status">Đang chuẩn bị biểu mẫu đăng tin…</p>
      </section>
    );
  }

  return (
    <section className="account-page">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
        <div>
          <p className="eyebrow">ĐĂNG TIN NHANH 60 GIÂY · KHÔNG CẦN DUYỆT THỦ CÔNG</p>
          <h1>Đăng tin tuyển dụng</h1>
          <p style={{ color: "var(--muted)", marginTop: 4 }}>
            Dùng chung cho doanh nghiệp, nhân sự HR nội bộ hoặc cộng tác viên tuyển dụng. Tin sạch được hiển thị ngay lập tức; xác thực Email công ty hoặc MST trong <Link href="/workspace">Không gian Doanh nghiệp</Link> để mở rộng hạn mức và nhận huy hiệu Xác thực.
          </p>
        </div>
      </div>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <form className="account-form" onSubmit={submit}>
        <div
          className="panel"
          style={{ padding: 14, marginBottom: 12, display: "grid", gap: 12 }}
        >
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
            <strong>1. Đơn vị tuyển dụng</strong>
            {companies.length > 0 && (
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  className={!useNewCompany ? "button" : "secondary"}
                  style={{ fontSize: 12, padding: "6px 10px" }}
                  onClick={() => setUseNewCompany(false)}
                >
                  Chọn trang có sẵn ({companies.length})
                </button>
                <button
                  type="button"
                  className={useNewCompany ? "button" : "secondary"}
                  style={{ fontSize: 12, padding: "6px 10px" }}
                  onClick={() => setUseNewCompany(true)}
                >
                  + Đăng cho đơn vị khác
                </button>
              </div>
            )}
          </div>

          {!useNewCompany && companies.length > 0 ? (
            <label>
              Trang công ty / đơn vị
              <select
                value={selectedCompanyId}
                onChange={(e) => setSelectedCompanyId(e.target.value)}
                required
              >
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.verificationTier === "BUSINESS_VERIFIED"
                      ? " (✓ Đã xác thực DN)"
                      : c.verificationTier === "DOMAIN_VERIFIED"
                        ? " (✓ Đã xác thực Email)"
                        : ""}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <>
              <div className="form-columns">
                <label>
                  Mã số thuế (tùy chọn — tra cứu tự điền)
                  <div style={{ display: "flex", gap: 6 }}>
                    <input
                      value={taxCode}
                      onChange={(e) => setTaxCode(e.target.value)}
                      placeholder="VD: 0316889922"
                      maxLength={32}
                    />
                    <button
                      type="button"
                      className="secondary"
                      disabled={lookingUpMst}
                      onClick={() => void handleLookupMst()}
                      style={{ whiteSpace: "nowrap" }}
                    >
                      {lookingUpMst ? "Đang tra…" : "Tra cứu MST"}
                    </button>
                  </div>
                  {mstStatus && (
                    <small style={{ color: "var(--muted)", marginTop: 4, display: "block" }}>
                      {mstStatus}
                    </small>
                  )}
                </label>

                <label>
                  Tên doanh nghiệp / Đơn vị tuyển dụng *
                  <input
                    required={useNewCompany}
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="VD: Công ty TNHH Công nghệ ABC"
                    maxLength={180}
                  />
                </label>
              </div>

              <div className="form-columns">
                <label>
                  Tên chủ sở hữu / Người đại diện
                  <input
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    placeholder="VD: Nguyễn Văn A"
                    maxLength={120}
                  />
                </label>
                <label>
                  Tên Giám đốc / Tổng Giám đốc
                  <input
                    value={directorName}
                    onChange={(e) => setDirectorName(e.target.value)}
                    placeholder="VD: Trần Thị B"
                    maxLength={120}
                  />
                </label>
              </div>

              <div className="form-columns">
                <label>
                  Quy mô nhân sự
                  <select
                    value={sizeRange}
                    onChange={(e) => setSizeRange(e.target.value)}
                  >
                    {SIZE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Email công ty (khuyến nghị để xác thực nhanh 10s)
                  <input
                    type="email"
                    value={businessEmail}
                    onChange={(e) => setBusinessEmail(e.target.value)}
                    placeholder="hr@tencongty.vn"
                    maxLength={160}
                  />
                </label>
                <label>
                  SĐT liên hệ nội bộ (ẩn công khai, chỉ Admin xem)
                  <input
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder="09xx xxx xxx"
                    maxLength={32}
                  />
                </label>
                <label>
                  Địa chỉ trụ sở / văn phòng
                  <input
                    value={companyAddress}
                    onChange={(e) => setCompanyAddress(e.target.value)}
                    placeholder="Quận 1, TP. Hồ Chí Minh"
                    maxLength={250}
                  />
                </label>
              </div>
            </>
          )}
        </div>

        <strong style={{ display: "block", marginBottom: 6 }}>2. Nội dung vị trí tuyển dụng</strong>

        <label>
          Chức danh tuyển dụng *
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={180}
            required
            placeholder="VD: Senior Backend Engineer (Node.js / MySQL)"
          />
        </label>

        <div className="form-columns">
          <label>
            Lĩnh vực lớn (Ngành)
            <select
              value={domainId}
              onChange={(e) => {
                setDomainId(e.target.value);
                setSubdomainId("");
              }}
            >
              <option value="">-- Chọn lĩnh vực --</option>
              {domains.map((dom) => (
                <option key={dom.id} value={dom.id}>
                  {dom.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Đầu mục chuyên môn nhỏ
            <select
              value={subdomainId}
              onChange={(e) => setSubdomainId(e.target.value)}
              disabled={!activeDomain || !activeDomain.subdomains.length}
            >
              <option value="">
                {activeDomain ? "-- Chọn chuyên môn --" : "Chọn lĩnh vực lớn trước"}
              </option>
              {(activeDomain?.subdomains || []).map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label>
          Mô tả công việc & yêu cầu ứng viên *
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={8}
            required
            maxLength={20000}
            placeholder="Mô tả rõ trách nhiệm chính, yêu cầu kinh nghiệm, quyền lợi và quy trình phỏng vấn…"
          />
        </label>

        <div className="form-columns">
          <label>
            Địa điểm làm việc
            <input
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              maxLength={160}
              placeholder="Hồ Chí Minh, Hà Nội…"
            />
          </label>
          <label>
            Loại hình
            <select value={jobType} onChange={(e) => setJobType(e.target.value)}>
              <option value="FULL_TIME">Toàn thời gian</option>
              <option value="PART_TIME">Bán thời gian</option>
              <option value="CONTRACT">Hợp đồng / Freelance</option>
              <option value="INTERNSHIP">Thực tập</option>
            </select>
          </label>
          <label>
            Cấp bậc
            <select value={level} onChange={(e) => setLevel(e.target.value)}>
              <option value="ENTRY">Fresher / Mới vào nghề</option>
              <option value="MID">Junior / Mid-level</option>
              <option value="SENIOR">Senior / Chuyên gia</option>
              <option value="LEAD">Lead / Quản lý</option>
            </select>
          </label>
        </div>

        <label>
          Kỹ năng yêu cầu (phân tách bằng dấu phẩy)
          <input
            value={requiredSkills}
            onChange={(e) => setRequiredSkills(e.target.value)}
            maxLength={1000}
            placeholder="VD: Node.js, TypeScript, MySQL, REST API"
          />
        </label>

        <label className="check-row">
          <input
            type="checkbox"
            checked={salaryNegotiable}
            onChange={(e) => setSalaryNegotiable(e.target.checked)}
          />{" "}
          Lương thỏa thuận (không hiển thị con số cố định)
        </label>

        {!salaryNegotiable && (
          <div className="form-columns">
            <label>
              Lương tối thiểu (VND)
              <DotNumberInput
                placeholder="VD: 20.000.000"
                value={minSalaryStr}
                onValueChange={(_num, rawDigits) => setMinSalaryStr(rawDigits)}
              />
              {Number(minSalaryStr) > 0 && (
                <small className="salary-dot-preview">
                  Hiển thị: {formatVnd(minSalaryStr)}
                </small>
              )}
            </label>
            <label>
              Lương tối đa (VND)
              <DotNumberInput
                placeholder="VD: 35.000.000"
                value={maxSalaryStr}
                onValueChange={(_num, rawDigits) => setMaxSalaryStr(rawDigits)}
              />
              {Number(maxSalaryStr) > 0 && (
                <small className="salary-dot-preview">
                  Hiển thị: {formatVnd(maxSalaryStr)}
                </small>
              )}
            </label>
          </div>
        )}

        <label className="check-row">
          <input
            type="checkbox"
            checked={isRemote}
            onChange={(e) => setIsRemote(e.target.checked)}
          />{" "}
          Có thể làm việc từ xa (Remote / Hybrid)
        </label>

        <label className="check-row">
          <input
            type="checkbox"
            checked={isUrgent}
            onChange={(e) => setIsUrgent(e.target.checked)}
          />{" "}
          Đánh dấu <strong>Tuyển GẤP</strong> (hiển thị nhãn GẤP nổi bật trên thẻ tin)
        </label>

        <div className="job-photo-uploader">
          <div className="job-photo-uploader-head">
            <div>
              <strong>Hình ảnh văn phòng / Banner tuyển dụng (tối đa 6 ảnh)</strong>
              <p>
                Giúp ứng viên nhìn rõ môi trường làm việc, đội ngũ &amp; phúc lợi (JPG, PNG, WebP ≤ 2 MB/ảnh · tự động quét bảo mật).
              </p>
            </div>
            <label className="secondary job-photo-pick-btn">
              {uploadingPhotos ? "Đang tải ảnh…" : `+ Thêm ảnh (${mediaUrls.length}/6)`}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                disabled={uploadingPhotos || mediaUrls.length >= 6}
                style={{ display: "none" }}
                onChange={(e) => {
                  void handlePhotoUpload(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
          {mediaUrls.length > 0 && (
            <div className="job-photo-preview-grid">
              {mediaUrls.map((url, idx) => (
                <div key={url} className="job-photo-preview-item">
                  <img src={url} alt={`Ảnh tuyển dụng ${idx + 1}`} />
                  <button
                    type="button"
                    className="job-photo-remove-btn"
                    onClick={() => setMediaUrls((prev) => prev.filter((u) => u !== url))}
                    aria-label="Xóa ảnh"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <button disabled={busy || uploadingPhotos}>
          {busy ? "Đang đăng tin…" : "Đăng tin tuyển dụng ngay"}
        </button>
      </form>
    </section>
  );
}
