"use client";
import { useState, type FormEvent } from "react";
import { LockSimple, Plus, Trash, UploadSimple } from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import {
  INTERNAL_TOPIC_LABELS,
  type InternalDocItem,
  type WorkspaceOverview,
} from "./workspace-types";

export function WorkspaceLmsTab({
  selectedId,
  overview,
  internalDocs,
  onReloadWorkspace,
  onNotice,
  onError,
}: {
  selectedId: string;
  overview: WorkspaceOverview;
  internalDocs: InternalDocItem[];
  onReloadWorkspace: () => Promise<void>;
  onNotice: (msg: string) => void;
  onError: (err: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [docTitle, setDocTitle] = useState("");
  const [docTopic, setDocTopic] = useState("ONBOARDING");
  const [docContent, setDocContent] = useState("");
  const [showNewOnboarding, setShowNewOnboarding] = useState(false);
  const [obIdentifier, setObIdentifier] = useState("");
  const [obJobTitle, setObJobTitle] = useState("");
  const [courseTitle, setCourseTitle] = useState("");
  const [courseSkill, setCourseSkill] = useState("Quy trình Kỹ thuật");
  const [courseSummary, setCourseSummary] = useState("");

  async function handleInternalDocFile(file: File | null) {
    if (!file) return;
    if (file.size > 400_000) {
      onError("Tệp văn bản tối đa 400 KB (.txt hoặc .md).");
      return;
    }
    const text = await file.text();
    if (!docTitle.trim()) setDocTitle(file.name.replace(/\.(txt|md)$/i, ""));
    setDocContent(text.slice(0, 20_000));
  }

  async function uploadInternalHandbook(e: FormEvent) {
    e.preventDefault();
    if (!selectedId || !docTitle.trim() || docContent.trim().length < 25) return;
    setBusy(true);
    onError("");
    onNotice("");
    try {
      const res = await accountRequest(
        `workspace/companies/${selectedId}/internal-docs`,
        "POST",
        {
          title: docTitle.trim(),
          topic: docTopic,
          content: docContent.trim(),
        },
      );
      setDocTitle("");
      setDocContent("");
      onNotice(
        `Đã lưu tài liệu hội nhập nội bộ (${res.chunksIndexed || 1} mục) vào kho bảo mật.`,
      );
      await onReloadWorkspace();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không thể tải tài liệu nội bộ.");
    } finally {
      setBusy(false);
    }
  }

  async function removeInternalDoc(docId: string) {
    if (!selectedId) return;
    setBusy(true);
    onError("");
    try {
      await accountRequest(
        `workspace/companies/${selectedId}/internal-docs/${docId}`,
        "DELETE",
      );
      onNotice("Đã gỡ mục tài liệu khỏi trợ lý hội nhập nội bộ.");
      await onReloadWorkspace();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không thể gỡ mục tài liệu.");
    } finally {
      setBusy(false);
    }
  }

  async function launchEmployeeOnboarding(e: FormEvent) {
    e.preventDefault();
    if (!selectedId || !obIdentifier.trim()) return;
    setBusy(true);
    onError("");
    onNotice("");
    try {
      await accountRequest(
        `workspace/companies/${selectedId}/onboardings`,
        "POST",
        {
          identifier: obIdentifier.trim(),
          jobTitle: obJobTitle.trim() || "Nhân sự mới",
        },
      );
      setObIdentifier("");
      setObJobTitle("");
      setShowNewOnboarding(false);
      onNotice("Đã khởi tạo lộ trình hội nhập 30-60-90 ngày cho nhân sự mới.");
      await onReloadWorkspace();
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : "Không thể mở lộ trình hội nhập cho nhân sự này.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function createInternalLmsCourse(e: FormEvent) {
    e.preventDefault();
    if (!selectedId || !courseTitle.trim()) return;
    setBusy(true);
    try {
      await accountRequest(`workspace/companies/${selectedId}/courses`, "POST", {
        title: courseTitle.trim(),
        skillName: courseSkill.trim(),
        summary: courseSummary.trim(),
        isPublic: false,
      });
      setCourseTitle("");
      setCourseSummary("");
      onNotice("Đã xuất bản Khóa học Đào tạo nội bộ cho nhân sự mới.");
      await onReloadWorkspace();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không thể tạo khóa học nội bộ.");
    } finally {
      setBusy(false);
    }
  }

  return (
              <div className="admin-stack">
                <section className="panel ws-internal-panel">
                  <div className="ws-internal-head">
                    <div>
                      <span className="ob-lock-badge">
                        <LockSimple size={13} weight="fill" /> Chỉ dành riêng cho nhân sự mới & thành viên công ty — tách biệt hoàn toàn với trang công khai
                      </span>
                      <h2>Kho Tài liệu & Sổ tay Hội nhập Nội bộ</h2>
                      <p style={{ color: "var(--muted)", fontSize: 13.5, margin: "4px 0 0" }}>
                        Đăng tải sổ tay nhân viên, nội quy chấm công, chính sách thử việc hoặc quy trình nghiệp vụ.
                        Nhân sự mới thuộc lộ trình 30–60–90 ngày có thể tra cứu trực tiếp qua trợ lý hội nhập.
                      </p>
                    </div>
                    <span className="ob-doc-count">
                      {internalDocs.length} mục đang hoạt động
                    </span>
                  </div>

                  <div className="admin-grid-two" style={{ marginTop: 14 }}>
                    <form className="account-form" onSubmit={uploadInternalHandbook}>
                      <label>
                        Tên tài liệu / Sổ tay nội bộ *
                        <input
                          required
                          value={docTitle}
                          onChange={(e) => setDocTitle(e.target.value)}
                          placeholder="VD: Sổ tay Nhân sự mới 2026 — Thử việc, Chấm công & Thiết bị"
                          maxLength={160}
                        />
                      </label>
                      <label>
                        Nhóm nội dung nội bộ
                        <select value={docTopic} onChange={(e) => setDocTopic(e.target.value)}>
                          {Object.entries(INTERNAL_TOPIC_LABELS).map(([k, label]) => (
                            <option key={k} value={k}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Tải tệp văn bản (.txt, .md) hoặc dán trực tiếp nội dung bên dưới
                        <span className="ws-file-upload-row">
                          <UploadSimple size={15} />
                          <input
                            type="file"
                            accept=".txt,.md,text/plain,text/markdown"
                            onChange={(e) =>
                              void handleInternalDocFile(e.target.files?.[0] || null)
                            }
                          />
                        </span>
                      </label>
                      <label>
                        Nội dung tài liệu hội nhập (hỗ trợ tiêu đề # / ## theo mục) *
                        <textarea
                          required
                          rows={6}
                          value={docContent}
                          onChange={(e) => setDocContent(e.target.value)}
                          placeholder={
                            "# Chính sách thử việc & Chấm công\nThời gian thử việc 60 ngày hưởng 85%-90% lương...\n\n# Thiết bị & Tài khoản nội bộ\nNgày đầu tiên IT bàn giao laptop và cấp tài khoản..."
                          }
                          maxLength={30000}
                        />
                      </label>
                      <button
                        type="submit"
                        className="btn btn-primary"
                        disabled={busy || docTitle.trim().length < 3 || docContent.trim().length < 30}
                      >
                        <LockSimple size={15} weight="fill" /> Lưu vào Kho Hội nhập Nội bộ
                      </button>
                    </form>

                    <div>
                      <h3 style={{ marginTop: 0, fontSize: 15 }}>
                        Danh mục tài liệu nội bộ hiện có ({internalDocs.length})
                      </h3>
                      {!internalDocs.length ? (
                        <div className="tf-empty" style={{ padding: 20 }}>
                          <p style={{ margin: 0 }}>
                            Chưa có tài liệu hội nhập nội bộ nào. Hãy thêm sổ tay nhân sự để kích hoạt
                            trợ lý giải đáp riêng cho nhân viên mới của {overview.company.name}.
                          </p>
                        </div>
                      ) : (
                        <div className="ws-internal-list">
                          {internalDocs.map((d) => (
                            <article key={d.id} className="ws-internal-item">
                              <div className="ws-internal-item-top">
                                <span className="ciq-badge is-level">
                                  {INTERNAL_TOPIC_LABELS[d.topic] || "Nội bộ"}
                                </span>
                                <button
                                  type="button"
                                  className="ws-doc-del-btn"
                                  disabled={busy}
                                  onClick={() => void removeInternalDoc(d.id)}
                                  title="Gỡ khỏi trợ lý nội bộ"
                                >
                                  <Trash size={14} /> Gỡ
                                </button>
                              </div>
                              <strong>{d.title}</strong>
                              <p>
                                {String(d.content || "")
                                  .replace(/^\[[^\]]+\]\s*/, "")
                                  .slice(0, 190)}
                                {String(d.content || "").length > 190 ? "…" : ""}
                              </p>
                            </article>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </section>

                <div className="admin-grid-two">
                  <section className="panel">
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 8,
                        flexWrap: "wrap",
                        marginBottom: 10,
                      }}
                    >
                      <h2 style={{ margin: 0 }}>Nhân sự Mới Đang Hội nhập 30-60-90 Ngày</h2>
                      <button
                        type="button"
                        className="ciq-toggle-btn"
                        onClick={() => setShowNewOnboarding((v) => !v)}
                      >
                        <Plus size={14} /> Mở lộ trình mới
                      </button>
                    </div>

                    {showNewOnboarding && (
                      <form
                        className="account-form"
                        style={{
                          marginBottom: 14,
                          padding: 12,
                          borderRadius: 10,
                          border: "1px solid var(--line)",
                          background: "var(--canvas)",
                        }}
                        onSubmit={launchEmployeeOnboarding}
                      >
                        <label>
                          Email hoặc @tên người dùng của nhân sự mới *
                          <input
                            required
                            value={obIdentifier}
                            onChange={(e) => setObIdentifier(e.target.value)}
                            placeholder="VD: nhanvien@congty.vn hoặc @username"
                          />
                        </label>
                        <label>
                          Vị trí đảm nhận *
                          <input
                            required
                            value={obJobTitle}
                            onChange={(e) => setObJobTitle(e.target.value)}
                            placeholder="VD: Chuyên viên Kinh doanh B2B"
                          />
                        </label>
                        <button type="submit" className="btn btn-primary" disabled={busy}>
                          Khởi tạo lộ trình 30-60-90 ngày
                        </button>
                      </form>
                    )}

                    {!overview.onboardings.length ? (
                      <p style={{ color: "var(--muted)" }}>
                        Khi ứng viên chấp nhận Offer (trạng thái chuyển sang
                        HIRED) hoặc HR mở lộ trình mới, hồ sơ hội nhập 30-60-90 ngày sẽ xuất hiện
                        tại đây.
                      </p>
                    ) : (
                      <div className="admin-table-list">
                        {overview.onboardings.map((o) => (
                          <article key={o.id} className="admin-item-row">
                            <div>
                              <strong>
                                {o.fullName}{" "}
                                {o.username && (
                                  <span className="inline-handle">
                                    @{o.username}
                                  </span>
                                )}
                              </strong>
                              <p>
                                Vị trí: {o.jobTitle} · Giai đoạn:{" "}
                                <strong>{o.status}</strong> · Hoàn thành:{" "}
                                <strong>{o.progress}%</strong>
                              </p>
                            </div>
                          </article>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="panel">
                    <h2>Soạn Khóa Đào tạo Nội bộ Sau Nhận việc (LMS)</h2>
                    <form className="account-form" onSubmit={createInternalLmsCourse}>
                      <label>
                        Tiêu đề khóa học nội bộ
                        <input
                          required
                          value={courseTitle}
                          onChange={(e) => setCourseTitle(e.target.value)}
                          placeholder="VD: Quy chuẩn Kiến trúc & Bảo mật Nội bộ"
                        />
                      </label>
                      <label>
                        Chủ đề / Kỹ năng
                        <input
                          value={courseSkill}
                          onChange={(e) => setCourseSkill(e.target.value)}
                        />
                      </label>
                      <label>
                        Nội dung tóm tắt & hướng dẫn
                        <textarea
                          rows={3}
                          value={courseSummary}
                          onChange={(e) => setCourseSummary(e.target.value)}
                          placeholder="Tài liệu dành riêng cho thành viên công ty và nhân sự mới trúng tuyển..."
                        />
                      </label>
                      <button type="submit" className="btn btn-primary" disabled={busy}>
                        Xuất bản Khóa học Nội bộ
                      </button>
                    </form>
                  </section>
                </div>
              </div>
  );
}
