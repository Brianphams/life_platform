"use client";

import { useRef, useState } from "react";
import {
  CheckCircle,
  CloudArrowUp,
  Eye,
  FileDoc,
  FilePdf,
  FilePpt,
  FileText,
  FileXls,
  Globe,
  Image as ImageIcon,
  NotePencil,
  Sparkle,
  Trash,
  WarningCircle,
} from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import { formatDotNumber } from "../lib/format";

export type AttachedSourceItem = {
  localId: string;
  fileName: string;
  sourceType: string;
  unitLabel: string;
  unitCount: number;
  charCount: number;
  excerpt: string;
  extractedText: string;
  method?: string;
  warnings: string[];
  assetSha256?: string;
  visualPages?: unknown[];
  included: boolean;
  status: "LOADING" | "READY" | "ERROR";
  error?: string;
};

type Props = {
  onCreated: (deckId: string) => void;
  onClose?: () => void;
};

const MAX_SOURCES = 8;
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const ACCEPT_EXTENSIONS =
  ".pdf,.pptx,.docx,.xlsx,.csv,.tsv,.md,.markdown,.txt,.html,.htm,.json,.png,.jpg,.jpeg,.webp";

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Không đọc được tệp ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function guessSourceTypeFromName(name: string): string {
  const ext = name.toLowerCase().split(".").pop() || "";
  if (ext === "pdf") return "PDF";
  if (ext === "pptx") return "PPTX";
  if (ext === "docx") return "DOCX";
  if (ext === "xlsx") return "XLSX";
  if (ext === "csv" || ext === "tsv") return "CSV";
  if (ext === "md" || ext === "markdown") return "MD";
  if (ext === "html" || ext === "htm") return "HTML";
  if (ext === "json") return "JSON";
  if (["png", "jpg", "jpeg", "webp"].includes(ext)) return "IMAGE";
  return "TXT";
}

function SourceTypeIcon({ type }: { type: string }) {
  const t = type.toUpperCase();
  if (t === "PDF") return <FilePdf size={16} weight="duotone" />;
  if (t === "PPTX") return <FilePpt size={16} weight="duotone" />;
  if (t === "DOCX") return <FileDoc size={16} weight="duotone" />;
  if (t === "XLSX" || t === "CSV") return <FileXls size={16} weight="duotone" />;
  if (t === "IMAGE") return <ImageIcon size={16} weight="duotone" />;
  if (t === "URL") return <Globe size={16} weight="duotone" />;
  return <FileText size={16} weight="duotone" />;
}

export function StudyDeckCreator({ onCreated, onClose }: Props) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [title, setTitle] = useState("");
  const [skillName, setSkillName] = useState("");
  const [slideCount, setSlideCount] = useState<number>(7);
  const [style, setStyle] = useState<"CONCISE" | "PRESENTER">("PRESENTER");

  const [sourceMode, setSourceMode] = useState<"FILES" | "URL" | "NOTE">("FILES");
  const [dragging, setDragging] = useState(false);
  const [sources, setSources] = useState<AttachedSourceItem[]>([]);
  const [previewId, setPreviewId] = useState<string | null>(null);

  const [urlInput, setUrlInput] = useState("");
  const [urlBusy, setUrlBusy] = useState(false);
  const [pastedNote, setPastedNote] = useState("");

  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  async function processFiles(fileList: FileList | File[]) {
    setError("");
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const remainingSlots = MAX_SOURCES - sources.filter((s) => s.status !== "ERROR").length;
    if (remainingSlots <= 0) {
      setError(`Mỗi bộ Slide hỗ trợ tối đa ${MAX_SOURCES} nguồn tài liệu. Hãy gỡ bớt tệp cũ nếu muốn thêm.`);
      return;
    }

    const batch = incoming.slice(0, remainingSlots);
    if (incoming.length > remainingSlots) {
      setError(`Chỉ nhận thêm ${remainingSlots} tệp đầu tiên (tối đa ${MAX_SOURCES} nguồn/bộ).`);
    }

    // Auto-suggest title from first file if title is still empty
    if (!title.trim() && batch[0]) {
      const base = batch[0].name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
      if (base.length >= 3) setTitle(base.slice(0, 120));
    }

    const placeholders: AttachedSourceItem[] = batch.map((f, idx) => ({
      localId: `src-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      fileName: f.name,
      sourceType: guessSourceTypeFromName(f.name),
      unitLabel: "phần",
      unitCount: 0,
      charCount: 0,
      excerpt: "",
      extractedText: "",
      warnings: [],
      included: true,
      status: "LOADING",
    }));

    setSources((prev) => [...prev, ...placeholders]);

    // Extract files sequentially so rotating CSRF cookies never collide across concurrent POSTs
    const queue = batch.map((file, idx) => ({ file, localId: placeholders[idx].localId }));
    const worker = async () => {
      while (queue.length > 0) {
        const next = queue.shift();
        if (!next) break;
        const { file, localId } = next;
        try {
          if (file.size > MAX_FILE_BYTES) {
            throw new Error("Tệp vượt quá 8 MB. Hãy nén nhẹ hoặc tách nhỏ tệp.");
          }
          const contentBase64 = await readFileAsBase64(file);
          const res = await accountRequest("career-edu/study-decks/extract-source", "POST", {
            mode: "FILE",
            fileName: file.name,
            mimeType: file.type || "",
            contentBase64,
          });
          setSources((prev) =>
            prev.map((item) =>
              item.localId === localId
                ? {
                    ...item,
                    fileName: res.fileName || file.name,
                    sourceType: res.sourceType || item.sourceType,
                    unitLabel: res.unitLabel || "phần",
                    unitCount: Number(res.unitCount || 1),
                    charCount: Number(res.charCount || 0),
                    excerpt: String(res.excerpt || ""),
                    extractedText: String(res.extractedText || ""),
                    method: String(res.method || "NATIVE"),
                    warnings: Array.isArray(res.warnings) ? res.warnings : [],
                    assetSha256: typeof res.assetSha256 === "string" ? res.assetSha256 : undefined,
                    visualPages: Array.isArray(res.visualPages) ? res.visualPages : undefined,
                    status: "READY",
                    error: undefined,
                  }
                : item,
            ),
          );
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Không thể đọc nội dung tệp.";
          setSources((prev) =>
            prev.map((item) =>
              item.localId === localId
                ? { ...item, status: "ERROR", included: false, error: msg }
                : item,
            ),
          );
        }
      }
    };

    await worker();
  }

  async function handleAddUrl() {
    const cleaned = urlInput.trim();
    if (!cleaned) return;
    if (sources.filter((s) => s.status !== "ERROR").length >= MAX_SOURCES) {
      setError(`Tối đa ${MAX_SOURCES} nguồn tài liệu cho mỗi bộ Slide.`);
      return;
    }
    setUrlBusy(true);
    setError("");
    try {
      const res = await accountRequest("career-edu/study-decks/extract-source", "POST", {
        mode: "URL",
        url: cleaned,
      });
      const item: AttachedSourceItem = {
        localId: `url-${Date.now()}`,
        fileName: res.fileName || cleaned,
        sourceType: "URL",
        unitLabel: res.unitLabel || "trang web",
        unitCount: Number(res.unitCount || 1),
        charCount: Number(res.charCount || 0),
        excerpt: String(res.excerpt || ""),
        extractedText: String(res.extractedText || ""),
        method: "WEB_FETCH",
        warnings: Array.isArray(res.warnings) ? res.warnings : [],
        included: true,
        status: "READY",
      };
      setSources((prev) => [...prev, item]);
      if (!title.trim() && res.fileName) {
        setTitle(String(res.fileName).replace(/\s*\([^)]+\)$/, "").slice(0, 120));
      }
      setUrlInput("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể đọc nội dung từ liên kết web.");
    } finally {
      setUrlBusy(false);
    }
  }

  const activeReadySources = sources.filter((s) => s.status === "READY" && s.included);
  const loadingCount = sources.filter((s) => s.status === "LOADING").length;
  const totalChars =
    pastedNote.trim().length +
    activeReadySources.reduce((acc, s) => acc + s.extractedText.length, 0);
  const totalSelectedCount =
    activeReadySources.length + (pastedNote.trim().length >= 20 ? 1 : 0);
  const totalVisualPages = activeReadySources.reduce(
    (acc, s) => acc + (Array.isArray(s.visualPages) ? s.visualPages.length : 0),
    0,
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (loadingCount > 0) {
      setError("Đang đọc tài liệu tải lên, vui lòng đợi vài giây cho hoàn tất.");
      return;
    }
    if (title.trim().length < 3) {
      setError("Vui lòng nhập tiêu đề bộ Slide (tối thiểu 3 ký tự).");
      return;
    }
    if (totalChars < 80 && totalVisualPages === 0) {
      setError(
        "Hãy tải lên ít nhất 1 tệp tài liệu (PDF, PPTX, DOCX, XLSX, ảnh…) hoặc dán tối thiểu 80 ký tự ghi chú.",
      );
      return;
    }

    setCreating(true);
    try {
      const res = await accountRequest("career-edu/study-decks/generate", "POST", {
        title: title.trim(),
        skillName: skillName.trim() || title.trim(),
        slideCount: totalVisualPages > 0 ? totalVisualPages : slideCount,
        style,
        preserveVisualSlides: true,
        sourceText: pastedNote.trim(),
        sources: activeReadySources.map((s) => ({
          name: s.fileName,
          type: s.sourceType,
          text: s.extractedText,
          meta: `${s.unitCount} ${s.unitLabel}`,
          ...(s.assetSha256 ? { assetSha256: s.assetSha256 } : {}),
          ...(Array.isArray(s.visualPages) && s.visualPages.length > 0
            ? { visualPages: s.visualPages }
            : {}),
        })),
      });
      if (res?.id) {
        onCreated(String(res.id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chưa thể tạo bộ Slide lúc này.");
    } finally {
      setCreating(false);
    }
  }

  return (
    <form className="panel edu-deck-creator nlm-creator" onSubmit={handleSubmit}>
      <div className="edu-dc-head nlm-creator-head">
        <div>
          <h3>Studio Tạo bộ Slide trình chiếu & Cây kiến thức đa nguồn</h3>
          <p>
            Tải lên cùng lúc nhiều tệp (tối đa {MAX_SOURCES} nguồn: PDF, PowerPoint, Word, Excel/CSV, Markdown, ảnh slide hoặc liên kết web) — hệ thống sẽ tổng hợp thành bộ Slide 16:9 có lời thuyết minh, Cây điểm yếu và Trắc nghiệm giải thích chi tiết.
          </p>
        </div>
        {onClose && (
          <button type="button" className="ciq-toggle-btn" onClick={onClose}>
            Đóng
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="form-error" style={{ margin: 0 }}>
          {error}
        </p>
      )}

      {/* Source Input Mode Tabs */}
      <div className="nlm-source-tabs" role="tablist" aria-label="Loại nguồn tài liệu">
        <button
          type="button"
          role="tab"
          aria-selected={sourceMode === "FILES"}
          className={sourceMode === "FILES" ? "is-active" : ""}
          onClick={() => setSourceMode("FILES")}
        >
          <CloudArrowUp size={15} /> Tải nhiều tệp (PDF, PPTX, Word, Ảnh…)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={sourceMode === "URL"}
          className={sourceMode === "URL" ? "is-active" : ""}
          onClick={() => setSourceMode("URL")}
        >
          <Globe size={15} /> Thêm liên kết Web
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={sourceMode === "NOTE"}
          className={sourceMode === "NOTE" ? "is-active" : ""}
          onClick={() => setSourceMode("NOTE")}
        >
          <NotePencil size={15} /> Dán ghi chú trực tiếp
        </button>
      </div>

      {/* Mode 1: Drag & Drop Multi-File Zone */}
      {sourceMode === "FILES" && (
        <div
          className={`nlm-dropzone ${dragging ? "is-dragging" : ""}`}
          onDragOver={(ev) => {
            ev.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(ev) => {
            ev.preventDefault();
            setDragging(false);
            if (ev.dataTransfer.files?.length) {
              void processFiles(ev.dataTransfer.files);
            }
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={ACCEPT_EXTENSIONS}
            style={{ display: "none" }}
            onChange={(ev) => {
              if (ev.target.files?.length) {
                void processFiles(ev.target.files);
              }
              ev.target.value = "";
            }}
          />
          <CloudArrowUp size={28} weight="duotone" className="nlm-drop-icon" />
          <div className="nlm-drop-copy">
            <strong>Kéo thả nhiều tệp vào đây hoặc bấm để chọn từ máy</strong>
            <span>Tối đa {MAX_SOURCES} tệp · 8 MB / tệp · Hỗ trợ PDF scan & ảnh chụp slide bằng AI</span>
          </div>
          <div className="nlm-format-chips" aria-label="Định dạng hỗ trợ">
            <span className="nlm-fmt is-pdf">PDF</span>
            <span className="nlm-fmt is-pptx">PPTX</span>
            <span className="nlm-fmt is-docx">DOCX</span>
            <span className="nlm-fmt is-xlsx">XLSX / CSV</span>
            <span className="nlm-fmt is-txt">MD / TXT / HTML</span>
            <span className="nlm-fmt is-img">PNG / JPG / WEBP</span>
          </div>
          <button
            type="button"
            className="ciq-toggle-btn"
            onClick={() => fileInputRef.current?.click()}
          >
            Chọn nhiều tệp tài liệu
          </button>
        </div>
      )}

      {/* Mode 2: Add Public Website URL */}
      {sourceMode === "URL" && (
        <div className="nlm-url-box">
          <label htmlFor="nlm-url-input">Dán đường dẫn bài viết, tài liệu kỹ thuật hoặc blog công khai:</label>
          <div className="nlm-url-row">
            <input
              id="nlm-url-input"
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://example.com/bai-viet-kien-thuc"
              disabled={urlBusy}
            />
            <button
              type="button"
              className="mock-primary-btn"
              disabled={urlBusy || !urlInput.trim()}
              onClick={() => void handleAddUrl()}
            >
              {urlBusy ? "Đang đọc trang…" : "Thêm nguồn Web"}
            </button>
          </div>
        </div>
      )}

      {/* Mode 3: Direct Pasted Notes */}
      {sourceMode === "NOTE" && (
        <label className="edu-dc-textarea-field">
          <span>Dán ghi chú bài giảng, đề cương hoặc đoạn trích tài liệu (có thể kết hợp thêm cùng các tệp đã tải):</span>
          <textarea
            rows={5}
            maxLength={30000}
            value={pastedNote}
            onChange={(e) => setPastedNote(e.target.value)}
            placeholder="Dán nội dung ghi chú tại đây…"
          />
        </label>
      )}

      {/* Attached Sources Tray (NotebookLM style checkboxes + metadata + preview) */}
      {sources.length > 0 && (
        <div className="nlm-sources-tray" aria-label="Danh sách nguồn tài liệu đã nạp">
          <div className="nlm-tray-head">
            <strong>
              Nguồn tài liệu đã nạp ({activeReadySources.length}/{sources.length} đang chọn)
            </strong>
            <span className="mono">{formatDotNumber(totalChars)} ký tự</span>
          </div>
          <div className="nlm-source-list">
            {sources.map((src) => {
              const expanded = previewId === src.localId;
              return (
                <div
                  key={src.localId}
                  className={`nlm-source-card is-${src.status.toLowerCase()} ${!src.included ? "is-muted" : ""}`}
                >
                  <div className="nlm-source-main">
                    <input
                      type="checkbox"
                      aria-label={`Chọn nguồn ${src.fileName}`}
                      checked={src.included}
                      disabled={src.status !== "READY"}
                      onChange={(e) =>
                        setSources((prev) =>
                          prev.map((item) =>
                            item.localId === src.localId
                              ? { ...item, included: e.target.checked }
                              : item,
                          ),
                        )
                      }
                    />
                    <span className={`nlm-fmt is-${src.sourceType.toLowerCase()}`}>
                      <SourceTypeIcon type={src.sourceType} /> {src.sourceType}
                    </span>
                    <div className="nlm-source-info">
                      <span className="nlm-source-name" title={src.fileName}>
                        {src.fileName}
                      </span>
                      <span className="nlm-source-meta">
                        {src.status === "LOADING" ? (
                          "Đang trích xuất nội dung…"
                        ) : src.status === "ERROR" ? (
                          <span className="nlm-source-err">
                            <WarningCircle size={13} weight="fill" /> {src.error}
                          </span>
                        ) : (
                          <>
                            <CheckCircle size={13} weight="fill" style={{ color: "#059669" }} />{" "}
                            {formatDotNumber(src.unitCount)} {src.unitLabel} ·{" "}
                            {formatDotNumber(src.charCount)} ký tự
                            {src.method === "GEMINI_VISION" ? " · AI Vision OCR" : ""}
                            {Array.isArray(src.visualPages) && src.visualPages.length > 0
                              ? ` · Giữ nguyên ${src.visualPages.length} trang hình gốc`
                              : ""}
                          </>
                        )}
                      </span>
                    </div>
                    <div className="nlm-source-btns">
                      {src.status === "READY" && (
                        <button
                          type="button"
                          className="ciq-toggle-btn"
                          title="Xem trích đoạn nội dung đã đọc"
                          onClick={() => setPreviewId(expanded ? null : src.localId)}
                        >
                          <Eye size={14} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="ciq-toggle-btn"
                        aria-label={`Gỡ nguồn ${src.fileName}`}
                        onClick={() =>
                          setSources((prev) => prev.filter((item) => item.localId !== src.localId))
                        }
                      >
                        <Trash size={14} />
                      </button>
                    </div>
                  </div>
                  {src.warnings.length > 0 && src.status === "READY" && (
                    <p className="nlm-source-warn">{src.warnings[0]}</p>
                  )}
                  {expanded && src.excerpt && (
                    <p className="nlm-source-preview">{src.excerpt}…</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Deck Metadata & Presentation Preferences */}
      <div className="edu-dc-grid nlm-meta-grid">
        <label>
          <span>Tiêu đề bộ Slide</span>
          <input
            type="text"
            required
            minLength={3}
            maxLength={180}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="VD: Tổng hợp Kiến trúc Microservices & Quản trị Rủi ro"
          />
        </label>
        <label>
          <span>Kỹ năng / Chủ đề chính</span>
          <input
            type="text"
            maxLength={100}
            value={skillName}
            onChange={(e) => setSkillName(e.target.value)}
            placeholder="VD: System Design, Quản trị dự án…"
          />
        </label>
        {totalVisualPages === 0 && (
          <label>
            <span>Độ dài bộ Slide</span>
            <select
              value={slideCount}
              onChange={(e) => setSlideCount(Number(e.target.value))}
            >
              <option value={5}>Ngắn gọn (5 slide)</option>
              <option value={7}>Tiêu chuẩn (7 slide)</option>
              <option value={10}>Chuyên sâu (10 slide)</option>
            </select>
          </label>
        )}
        <label>
          <span>Phong cách trình chiếu</span>
          <select
            value={style}
            onChange={(e) => setStyle(e.target.value as "CONCISE" | "PRESENTER")}
          >
            <option value="PRESENTER">Thuyết trình kèm lời dẫn diễn giả</option>
            <option value="CONCISE">Học nhanh tổng hợp trọng tâm</option>
          </select>
        </label>
      </div>

      <div className="edu-dc-foot">
        <small style={{ color: "var(--muted)" }}>
          {totalVisualPages > 0
            ? `Khớp đúng ${totalVisualPages} trang Slide gốc (giữ nguyên hình ảnh, bố cục & cho phép bôi đen trực tiếp)`
            : totalSelectedCount > 0
              ? `Đã chọn ${formatDotNumber(totalSelectedCount)} nguồn · ${formatDotNumber(totalChars)} ký tự sẵn sàng phân tích`
              : "Tải lên PDF / PPTX / DOCX / XLSX / Ảnh hoặc dán ghi chú (≥ 80 ký tự)"}
        </small>
        <button
          type="submit"
          className="mock-primary-btn"
          disabled={
            creating ||
            loadingCount > 0 ||
            (totalChars < 80 && totalVisualPages === 0) ||
            title.trim().length < 3
          }
        >
          <Sparkle size={15} weight="fill" />
          {creating
            ? "AI đang thiết kế bộ Slide trình chiếu…"
            : `Tạo Slide & Cây kiến thức${totalSelectedCount > 0 ? ` (${totalSelectedCount} nguồn)` : ""}`}
        </button>
      </div>
    </form>
  );
}
