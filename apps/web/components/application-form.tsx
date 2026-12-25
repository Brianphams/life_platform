"use client";
import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import { accountRequest } from "../lib/account";

type Cv = { id: string; fileName: string; isPrimary: boolean };
type ApplyMode = "EXISTING_CV" | "UPLOAD_CV" | "INFO_ONLY";

const MAX_CV_BYTES = 3 * 1024 * 1024;

export function ApplicationForm({
  jobId,
  companyVerificationTier = "INSTANT",
}: {
  jobId: string;
  companyVerificationTier?: string;
}) {
  const [authChecked, setAuthChecked] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [cvs, setCvs] = useState<Cv[]>([]);
  const [mode, setMode] = useState<ApplyMode>("INFO_ONLY");
  const [selectedCvId, setSelectedCvId] = useState("");
  const [uploadingCv, setUploadingCv] = useState(false);

  // Pre-filled candidate information snapshot
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [headline, setHeadline] = useState("");
  const [yearsExperience, setYearsExperience] = useState("");
  const [expectedSalary, setExpectedSalary] = useState("");
  const [portfolioUrl, setPortfolioUrl] = useState("");
  const [coverLetter, setCoverLetter] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const meRes = await fetch("/api/v1/auth/me", { cache: "no-store" });
        if (!active) return;
        if (!meRes.ok) {
          setSignedIn(false);
          setAuthChecked(true);
          return;
        }
        const me = await meRes.json();
        if (!active) return;
        setSignedIn(true);
        if (me?.email) setEmail(String(me.email));

        const [cvRes, profRes] = await Promise.all([
          fetch("/api/v1/users/me/cv", { cache: "no-store" }).then((r) =>
            r.ok ? r.json() : [],
          ),
          fetch("/api/v1/users/me/profile", { cache: "no-store" }).then((r) =>
            r.ok ? r.json() : null,
          ),
        ]);
        if (!active) return;

        const cvList: Cv[] = Array.isArray(cvRes) ? cvRes : [];
        setCvs(cvList);
        if (cvList.length > 0) {
          const primary = cvList.find((c) => c.isPrimary) || cvList[0];
          setSelectedCvId(primary.id);
          setMode("EXISTING_CV");
        } else {
          setMode("UPLOAD_CV");
        }

        if (profRes && typeof profRes === "object") {
          if (profRes.fullName) setFullName(String(profRes.fullName));
          if (profRes.phone) setPhone(String(profRes.phone));
          if (profRes.headline) setHeadline(String(profRes.headline));
          if (profRes.website) setPortfolioUrl(String(profRes.website));
        }
      } catch {
        if (active) setSignedIn(false);
      } finally {
        if (active) setAuthChecked(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  async function handleFileSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setError("");
    setNotice("");
    const lower = file.name.toLowerCase();
    if (!lower.endsWith(".pdf") && !lower.endsWith(".docx")) {
      setError("Chỉ chấp nhận tệp CV định dạng PDF hoặc DOCX.");
      event.target.value = "";
      return;
    }
    if (file.size > MAX_CV_BYTES) {
      setError("Tệp CV vượt quá dung lượng tối đa 3 MB.");
      event.target.value = "";
      return;
    }
    setUploadingCv(true);
    try {
      const contentBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Không đọc được tệp CV."));
        reader.readAsDataURL(file);
      });
      const uploaded = await accountRequest("users/me/cv", "POST", {
        fileName: file.name,
        contentBase64,
      });
      const nextItem: Cv = {
        id: uploaded.id,
        fileName: uploaded.fileName || file.name,
        isPrimary: Boolean(uploaded.isPrimary),
      };
      setCvs((prev) => [nextItem, ...prev]);
      setSelectedCvId(nextItem.id);
      setMode("EXISTING_CV");
      setNotice(`Đã tải lên CV "${nextItem.fileName}" và chọn sẵn để ứng tuyển.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể tải tệp CV lên.");
    } finally {
      setUploadingCv(false);
      event.target.value = "";
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");

    const usingCv = mode === "EXISTING_CV" && Boolean(selectedCvId);
    if (mode === "UPLOAD_CV" && !selectedCvId) {
      setError(
        "Hãy chọn tệp CV để tải lên, hoặc chuyển sang tab 'Nộp thông tin trực tiếp' nếu bạn chưa có file CV.",
      );
      return;
    }
    if (!fullName.trim()) {
      setError("Vui lòng nhập họ tên để nhà tuyển dụng liên hệ.");
      return;
    }
    if (!usingCv && !phone.trim() && !email.trim()) {
      setError("Vui lòng cung cấp số điện thoại hoặc email liên hệ.");
      return;
    }

    setBusy(true);
    try {
      const candidateSnapshot = {
        fullName: fullName.trim(),
        phone: phone.trim() || undefined,
        email: email.trim() || undefined,
        headline: headline.trim() || undefined,
        yearsExperience: yearsExperience.trim() || undefined,
        expectedSalary: expectedSalary.trim() || undefined,
        portfolioUrl: portfolioUrl.trim() || undefined,
        notes: coverLetter.trim() || undefined,
      };

      const submissionMode = usingCv
        ? fullName.trim() || phone.trim()
          ? "CV_AND_INFO"
          : "CV_ONLY"
        : "INFO_ONLY";

      await accountRequest("applications", "POST", {
        jobId,
        cvFileId: usingCv ? selectedCvId : null,
        submissionMode,
        candidateSnapshot,
        coverLetter: coverLetter.trim() || null,
      });
      setDone(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể gửi hồ sơ.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div
        role="status"
        style={{
          padding: 14,
          borderRadius: 12,
          background: "rgba(16, 185, 129, 0.12)",
          border: "1px solid rgba(16, 185, 129, 0.35)",
          marginTop: 12,
        }}
      >
        <strong>Ứng tuyển thành công!</strong>
        <p style={{ margin: "6px 0 8px", fontSize: 13 }}>
          Hồ sơ của bạn đã được chuyển tới bộ phận tuyển dụng.
        </p>
        <Link href="/applications" className="button" style={{ display: "inline-block" }}>
          Theo dõi trạng thái hồ sơ →
        </Link>
      </div>
    );
  }

  if (!authChecked) {
    return <button disabled>Đang kiểm tra phiên đăng nhập…</button>;
  }

  if (!signedIn) {
    return (
      <div className="notice" style={{ marginTop: 10 }}>
        <p style={{ margin: "0 0 10px" }}>
          Đăng nhập để tải CV trực tiếp hoặc gửi thông tin ứng tuyển chỉ trong 30 giây.
        </p>
        <Link
          className="button"
          href={`/auth/sign-in?next=${encodeURIComponent(`/jobs/${jobId}`)}`}
        >
          Đăng nhập / Đăng ký để ứng tuyển
        </Link>
      </div>
    );
  }

  const isUnverifiedTier = companyVerificationTier === "INSTANT";

  return (
    <form className="apply-form" onSubmit={submit}>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="apply-notice">
          {notice}
        </p>
      )}

      <div
        role="tablist"
        aria-label="Cách thức ứng tuyển"
        className="apply-mode-tabs"
      >
        {cvs.length > 0 && (
          <button
            type="button"
            role="tab"
            aria-selected={mode === "EXISTING_CV"}
            className={`apply-mode-tab ${mode === "EXISTING_CV" ? "is-active" : ""}`}
            onClick={() => setMode("EXISTING_CV")}
          >
            Chọn CV ({cvs.length})
          </button>
        )}
        <button
          type="button"
          role="tab"
          aria-selected={mode === "UPLOAD_CV"}
          className={`apply-mode-tab ${mode === "UPLOAD_CV" ? "is-active" : ""}`}
          onClick={() => setMode("UPLOAD_CV")}
        >
          Tải CV mới
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "INFO_ONLY"}
          className={`apply-mode-tab ${mode === "INFO_ONLY" ? "is-active" : ""}`}
          onClick={() => setMode("INFO_ONLY")}
        >
          Nộp thông tin
        </button>
      </div>

      {mode === "EXISTING_CV" && cvs.length > 0 && (
        <label className="apply-field">
          <span>CV đính kèm</span>
          <select
            value={selectedCvId}
            onChange={(e) => setSelectedCvId(e.target.value)}
          >
            {cvs.map((cv) => (
              <option key={cv.id} value={cv.id}>
                {cv.fileName}
                {cv.isPrimary ? " (CV chính)" : ""}
              </option>
            ))}
          </select>
        </label>
      )}

      {mode === "UPLOAD_CV" && (
        <div className="apply-upload-box">
          <label className="apply-field">
            <span>Chọn file CV từ máy (PDF hoặc DOCX, tối đa 3 MB)</span>
            <input
              type="file"
              className="apply-file-input"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              disabled={uploadingCv}
              onChange={handleFileSelect}
            />
          </label>
          {uploadingCv && (
            <small className="apply-upload-hint">Đang tải và kiểm tra an toàn tệp CV…</small>
          )}
          <small className="apply-upload-hint">
            Chưa có file CV? Chuyển sang tab <strong>Nộp thông tin</strong> ở trên để ứng tuyển ngay.
          </small>
        </div>
      )}

      {mode === "INFO_ONLY" && (
        <p className="apply-info-note">
          Bạn có thể ứng tuyển trực tiếp bằng thông tin năng lực bên dưới mà không bắt buộc đính kèm file CV.
        </p>
      )}

      <label className="apply-field">
        <span>Họ và tên *</span>
        <input
          required
          maxLength={120}
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="Nguyễn Văn A"
        />
      </label>

      <div className="apply-form-grid-2">
        <label className="apply-field">
          <span>Số điện thoại {mode === "INFO_ONLY" ? "*" : ""}</span>
          <input
            maxLength={32}
            required={mode === "INFO_ONLY" && !email.trim()}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="09xx xxx xxx"
          />
        </label>
        <label className="apply-field">
          <span>Email liên hệ</span>
          <input
            type="email"
            maxLength={160}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="ten@email.com"
          />
        </label>
      </div>

      <label className="apply-field">
        <span>Vị trí / Chuyên môn nổi bật</span>
        <input
          maxLength={160}
          value={headline}
          onChange={(e) => setHeadline(e.target.value)}
          placeholder="VD: Backend Developer Node.js · 3 năm kinh nghiệm"
        />
      </label>

      <div className="apply-form-grid-2">
        <label className="apply-field">
          <span>Kinh nghiệm</span>
          <input
            maxLength={40}
            value={yearsExperience}
            onChange={(e) => setYearsExperience(e.target.value)}
            placeholder="VD: 2 năm"
          />
        </label>
        <label className="apply-field">
          <span>Mức lương mong muốn</span>
          <input
            maxLength={80}
            value={expectedSalary}
            onChange={(e) => setExpectedSalary(e.target.value)}
            placeholder="VD: 20 - 25 triệu"
          />
        </label>
      </div>

      <label className="apply-field">
        <span>Link Portfolio / LinkedIn / GitHub (tùy chọn)</span>
        <input
          type="text"
          inputMode="url"
          maxLength={400}
          value={portfolioUrl}
          onChange={(e) => setPortfolioUrl(e.target.value)}
          placeholder="https://github.com/..."
        />
      </label>

      <label className="apply-field">
        <span>Lời nhắn giới thiệu cho nhà tuyển dụng</span>
        <textarea
          rows={3}
          maxLength={4000}
          value={coverLetter}
          onChange={(e) => setCoverLetter(e.target.value)}
          placeholder="Tóm tắt ngắn gọn lý do bạn phù hợp với vị trí này…"
        />
      </label>

      {isUnverifiedTier && (
        <p className="apply-privacy-note">
          Bảo vệ quyền riêng tư: Đơn vị này chưa xác thực Email/MST nên số điện thoại và email của bạn sẽ được che ẩn một phần trên hệ thống. Tuyệt đối không đóng phí hay đặt cọc dưới mọi hình thức.
        </p>
      )}

      <button type="submit" className="apply-submit-btn" disabled={busy || uploadingCv}>
        {busy
          ? "Đang gửi hồ sơ…"
          : mode === "INFO_ONLY"
            ? "Gửi thông tin ứng tuyển"
            : "Nộp hồ sơ ứng tuyển"}
      </button>
    </form>
  );
}
