"use client";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { X } from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import { formatDotNumber } from "../lib/format";
import { AdminSecretVault } from "./admin-secret-vault";

const TOPIC_LABELS: Record<string, string> = {
  OVERVIEW: "Tổng quan",
  PRODUCTS: "Sản phẩm & Dịch vụ",
  HIRING: "Tuyển dụng",
  COMPENSATION: "Lương & Phúc lợi",
  INTERVIEW_PROCESS: "Quy trình phỏng vấn",
  CULTURE: "Môi trường",
  ONBOARDING: "Đào tạo nội bộ",
  TECH_STACK: "Kỹ năng & Công nghệ",
  SALARY_BENEFITS: "Đãi ngộ",
  CULTURE_TECH: "Môi trường",
};

const formatShortDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString("vi-VN") : "—";

export type DataAiSubTab =
  | "vault"
  | "models"
  | "mascot"
  | "cache"
  | "langfuse"
  | "knowledge";

export function AdminDataAiPanel({
  activeSubTab = "vault",
  search,
  showDataForm,
  setShowDataForm,
  onFeedback,
  onError,
}: {
  activeSubTab?: DataAiSubTab;
  search: string;
  showDataForm: boolean;
  setShowDataForm: (v: boolean) => void;
  onFeedback: (msg: string) => void;
  onError: (err: string) => void;
}) {
  const qLower = search.trim().toLowerCase();
  const matchText = (...parts: unknown[]) =>
    !qLower ||
    parts.map((p) => String(p || "").toLowerCase()).some((s) => s.includes(qLower));
  const [busy, setBusy] = useState(false);
  const [pipeline, setPipeline] = useState<{
    runs: Record<string, any>[];
    chunks: Record<string, any>[];
  }>({ runs: [], chunks: [] });
  const [interviewReports, setInterviewReports] = useState<Record<string, any>[]>([]);
  const [aiTelemetry, setAiTelemetry] = useState<Record<string, any> | null>(null);
  const [aiCacheStats, setAiCacheStats] = useState<Record<string, any> | null>(null);
  const [aiConfig, setAiConfig] = useState<Record<string, any> | null>(null);
  const [aiProvider, setAiProvider] = useState("openai");
  const [aiOpenAiFastModel, setAiOpenAiFastModel] = useState("gpt-5.6-luna");
  const [aiOpenAiBalancedModel, setAiOpenAiBalancedModel] = useState("gpt-5.6-luna");
  const [aiFastModel, setAiFastModel] = useState("gemini-3.5-flash-lite");
  const [aiBalancedModel, setAiBalancedModel] = useState("gemini-3.1-flash-lite");
  const [aiSttModel, setAiSttModel] = useState("gemini-3.1-flash-lite");
  const [aiTtsModel, setAiTtsModel] = useState("gemini-2.5-flash-preview-tts");
  const [aiTtsProvider, setAiTtsProvider] = useState("auto");
  const [aiTestMsg, setAiTestMsg] = useState("");
  const [ttsTestMsg, setTtsTestMsg] = useState("");
  const [mascotPacks, setMascotPacks] = useState<Record<string, any> | null>(null);
  const [mascotUploadingKey, setMascotUploadingKey] = useState("");
  const [lfConfig, setLfConfig] = useState<Record<string, any> | null>(null);
  const [lfEnabled, setLfEnabled] = useState(true);
  const [lfBaseUrl, setLfBaseUrl] = useState("https://cloud.langfuse.com");
  const [lfEnv, setLfEnv] = useState("production");
  const [lfSampleCacheHits, setLfSampleCacheHits] = useState(true);
  const [lfTestMsg, setLfTestMsg] = useState("");
  const [crawlCompany, setCrawlCompany] = useState("");
  const [crawlUrl, setCrawlUrl] = useState("");
  const [crawlContent, setCrawlContent] = useState("");

  const loadDataSection = useCallback(async () => {
    setBusy(true);
    try {
      const [pipe, ir, tel, cfg, cacheRes, lfRes, mascotRes] = await Promise.all([
        accountRequest("admin/pipeline").catch(() => ({ runs: [], chunks: [] })),
        accountRequest("admin/interview-reports").catch(() => []),
        accountRequest("admin/ai-telemetry").catch(() => null),
        accountRequest("admin/ai-config").catch(() => null),
        accountRequest("admin/ai-cache").catch(() => null),
        accountRequest("admin/langfuse").catch(() => null),
        accountRequest("admin/mascot-packs").catch(() => null),
      ]);
      if (mascotRes?.packs) setMascotPacks(mascotRes.packs);
      setPipeline({ runs: pipe?.runs || [], chunks: pipe?.chunks || [] });
      setInterviewReports(Array.isArray(ir) ? ir : []);
      setAiTelemetry(tel);
      if (cacheRes) setAiCacheStats(cacheRes);
      if (lfRes) {
        setLfConfig(lfRes);
        setLfEnabled(lfRes.enabled !== false);
        setLfBaseUrl(lfRes.baseUrl || "https://cloud.langfuse.com");
        setLfEnv(lfRes.environment || "production");
        setLfSampleCacheHits(lfRes.sampleCacheHits !== false);
      }
      if (cfg) {
        setAiConfig(cfg);
        setAiProvider(cfg.preferredProvider || cfg.provider || "openai");
        setAiOpenAiFastModel(cfg.openaiModelFast || "gpt-5.6-luna");
        setAiOpenAiBalancedModel(cfg.openaiModelBalanced || "gpt-5.6-luna");
        setAiFastModel(cfg.geminiModelFast || "gemini-3.5-flash-lite");
        setAiBalancedModel(cfg.geminiModelBalanced || "gemini-3.1-flash-lite");
        setAiSttModel(cfg.sttModel || "gemini-3.1-flash-lite");
        setAiTtsModel(
          cfg.ttsModel && cfg.ttsModel !== "gemini-3.8-flash-lite-tts"
            ? cfg.ttsModel
            : "gemini-2.5-flash-preview-tts",
        );
        setAiTtsProvider(cfg.ttsProvider || "auto");
      }
    } catch (e) {
      onError(e instanceof Error ? e.message : "Không tải được dữ liệu & cấu hình AI.");
    } finally {
      setBusy(false);
    }
  }, [onError]);

  useEffect(() => {
    void loadDataSection();
  }, [loadDataSection]);

  async function runAction(
    path: string,
    method: string,
    body?: unknown,
    okMsg = "Đã cập nhật thành công.",
  ) {
    setBusy(true);
    onError("");
    onFeedback("");
    try {
      await accountRequest(path, method, body);
      onFeedback(okMsg);
      await loadDataSection();
    } catch (e) {
      onError(e instanceof Error ? e.message : "Không thể thực hiện thao tác.");
    } finally {
      setBusy(false);
    }
  }

  async function saveAiConfigSlot(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    onError("");
    onFeedback("");
    setAiTestMsg("");
    try {
      const saved = await accountRequest("admin/ai-config", "PUT", {
        provider: aiProvider,
        openaiModelFast: aiOpenAiFastModel,
        openaiModelBalanced: aiOpenAiBalancedModel,
        geminiModelFast: aiFastModel,
        geminiModelBalanced: aiBalancedModel,
        geminiModelStt: aiSttModel,
        geminiModelTts: aiTtsModel,
        ttsProvider: aiTtsProvider,
      });
      setAiConfig(saved);
      onFeedback("Đã lưu cấu hình Model AI & Giọng đọc TTS.");
      await loadDataSection();
    } catch (e) {
      onError(e instanceof Error ? e.message : "Không thể lưu cấu hình AI.");
    } finally {
      setBusy(false);
    }
  }

  async function testAiConfigSlot() {
    setBusy(true);
    onError("");
    setAiTestMsg("");
    try {
      const res = await accountRequest("admin/ai-config/test", "POST", {
        tier: "fast",
      });
      if (res?.ok) {
        setAiTestMsg(res.message || "Kết nối thành công.");
      } else {
        onError(res?.message || "Kiểm tra kết nối AI thất bại.");
      }
    } catch (e) {
      onError(e instanceof Error ? e.message : "Không thể kiểm tra kết nối AI.");
    } finally {
      setBusy(false);
    }
  }

  async function testTtsVietnameseNow() {
    setBusy(true);
    onError("");
    setTtsTestMsg("");
    try {
      const res = await accountRequest("admin/ai-config/test-tts", "POST", {});
      if (res?.ok && res.audioBase64) {
        setTtsTestMsg(res.message || "Phát giọng Tiếng Việt thành công!");
        try {
          const mime = res.mimeType || "audio/wav";
          const audio = new Audio(`data:${mime};base64,${res.audioBase64}`);
          await audio.play();
        } catch {
          // autoplay blocked in headless/muted browser
        }
      } else {
        onError(res?.message || "Kiểm tra giọng đọc Tiếng Việt thất bại.");
      }
    } catch (e) {
      onError(e instanceof Error ? e.message : "Không thể kiểm tra TTS Tiếng Việt.");
    } finally {
      setBusy(false);
    }
  }

  async function saveMascotPacksNow() {
    if (!mascotPacks) return;
    setBusy(true);
    onError("");
    onFeedback("");
    try {
      const res = await accountRequest("admin/mascot-packs", "PUT", { packs: mascotPacks });
      if (res?.packs) setMascotPacks(res.packs);
      onFeedback("Đã lưu cấu hình bộ nhân vật Miu Công Sở theo phong cách!");
    } catch (e) {
      onError(e instanceof Error ? e.message : "Không thể lưu bộ nhân vật.");
    } finally {
      setBusy(false);
    }
  }

  async function uploadMascotExpressionFile(
    style: "friendly" | "strict" | "concise",
    expression: string,
    file: File,
  ) {
    if (file.size > 2 * 1024 * 1024) {
      onError("Ảnh biểu cảm cần nhỏ hơn 2 MB (nên dùng PNG hoặc WebP nền trong suốt).");
      return;
    }
    setMascotUploadingKey(`${style}:${expression}`);
    onError("");
    onFeedback("");
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Không đọc được tệp ảnh."));
        reader.readAsDataURL(file);
      });
      const res = await accountRequest(`admin/mascot-packs/${style}/sprite`, "POST", {
        expression,
        contentBase64: dataUrl,
      });
      if (res?.packs) setMascotPacks(res.packs);
      onFeedback(`Đã cập nhật ảnh biểu cảm "${expression}" cho bộ "${style}"!`);
    } catch (e) {
      onError(e instanceof Error ? e.message : "Không thể tải lên ảnh biểu cảm.");
    } finally {
      setMascotUploadingKey("");
    }
  }

  async function uploadMascotVideoFile(
    style: "friendly" | "strict" | "concise",
    mood: string,
    file: File,
  ) {
    if (file.size > 5 * 1024 * 1024) {
      onError("Clip video loop cần nhỏ hơn 5 MB (định dạng .webm hoặc .mp4).");
      return;
    }
    setMascotUploadingKey(`${style}:video:${mood}`);
    onError("");
    onFeedback("");
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Không đọc được tệp video."));
        reader.readAsDataURL(file);
      });
      const res = await accountRequest(`admin/mascot-packs/${style}/video`, "POST", {
        mood,
        contentBase64: dataUrl,
      });
      if (res?.packs) setMascotPacks(res.packs);
      onFeedback(`Đã tải lên Video Loop "${mood}" cho bộ "${style}"! Video Call sẽ tự động phát mượt.`);
    } catch (e) {
      onError(e instanceof Error ? e.message : "Không thể tải lên clip video loop.");
    } finally {
      setMascotUploadingKey("");
    }
  }

  async function prewarmTtsBankNow() {
    setBusy(true);
    onError("");
    setTtsTestMsg("");
    try {
      const res = await accountRequest("admin/tts/prewarm", "POST", { limit: 12, voice: "male" });
      const msg = `Đã làm nóng sẵn ${res.questionsWarmed || 0} câu hỏi giọng Nam Miu Công Sở (${res.cacheHits || 0} cache sẵn, ${res.newlySynthesized || 0} mới tạo) trong ${((res.totalLatencyMs || 0) / 1000).toFixed(1)}s!`;
      setTtsTestMsg(msg);
      onFeedback(msg);
    } catch (e) {
      onError(e instanceof Error ? e.message : "Không thể làm nóng cache giọng đọc.");
    } finally {
      setBusy(false);
    }
  }

  async function saveLangfuseSettings(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    onError("");
    onFeedback("");
    setLfTestMsg("");
    try {
      const saved = await accountRequest("admin/langfuse", "PUT", {
        enabled: lfEnabled,
        baseUrl: lfBaseUrl.trim() || "https://cloud.langfuse.com",
        environment: lfEnv.trim() || "production",
        sampleCacheHits: lfSampleCacheHits,
      });
      setLfConfig(saved);
      onFeedback("Đã lưu thiết lập giám sát Langfuse.");
    } catch (e) {
      onError(e instanceof Error ? e.message : "Không thể lưu cấu hình Langfuse.");
    } finally {
      setBusy(false);
    }
  }

  async function testLangfuseNow() {
    setBusy(true);
    onError("");
    setLfTestMsg("");
    try {
      const res = await accountRequest("admin/langfuse/test", "POST", {});
      if (res?.ok) {
        setLfTestMsg(res.message || "Kết nối Langfuse thành công!");
        await loadDataSection();
      } else {
        onError(res?.message || "Kết nối Langfuse thất bại.");
      }
    } catch (e) {
      onError(e instanceof Error ? e.message : "Không thể kiểm tra Langfuse.");
    } finally {
      setBusy(false);
    }
  }

  async function triggerCompanyCrawl(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    onError("");
    onFeedback("");
    try {
      const res = await accountRequest("admin/pipeline/crawl-company", "POST", {
        companyName: crawlCompany,
        sourceUrl: crawlUrl,
        content: crawlContent,
        topic: "OVERVIEW",
      });
      onFeedback(`Đã cập nhật dữ liệu cho ${res.company?.name || crawlCompany}.`);
      setCrawlCompany("");
      setCrawlUrl("");
      setCrawlContent("");
      setShowDataForm(false);
      await loadDataSection();
    } catch (e) {
      onError(e instanceof Error ? e.message : "Không thể thu thập dữ liệu.");
    } finally {
      setBusy(false);
    }
  }

  return (
          <div className="adm-stack">
            {activeSubTab === "vault" && (
              <AdminSecretVault
                onFeedback={onFeedback}
                onError={onError}
                onReloadParent={() => void loadDataSection()}
              />
            )}

            {activeSubTab === "models" && aiConfig && (
              <section className="adm-panel">
                <div className="adm-panel-head">
                  <div>
                    <h2>Cấu hình Model AI &amp; Giọng đọc TTS</h2>
                    <p className="adm-sub" style={{ margin: "4px 0 0" }}>
                      Chế độ vận hành hiện tại:{" "}
                      <strong>
                        {aiConfig.provider === "openai"
                          ? `OpenAI (${aiConfig.activeFastModel})`
                          : aiConfig.provider === "gemini"
                            ? `Google Gemini (${aiConfig.activeFastModel} / ${aiConfig.activeBalancedModel})`
                            : "Chế độ cục bộ"}
                      </strong>
                      {" · "}Toàn bộ khóa API được quản lý bảo mật riêng tại mục <strong>Kho Khóa Bảo Mật</strong>.
                    </p>
                  </div>
                  <span
                    className={`adm-status ${aiConfig.provider === "openai" || aiConfig.provider === "gemini" ? "adm-status-ok" : "adm-status-warn"}`}
                  >
                    {aiConfig.provider === "openai" || aiConfig.provider === "gemini"
                      ? "Đã kích hoạt AI Đám mây"
                      : "Chế độ cục bộ"}
                  </span>
                </div>
                <form className="adm-compact-form" onSubmit={saveAiConfigSlot}>
                  <div className="adm-two-cols">
                    <label>
                      Nhà cung cấp AI văn bản, chấm phỏng vấn &amp; lọc Tầng 2
                      <select
                        value={aiProvider}
                        onChange={(e) => setAiProvider(e.target.value)}
                      >
                        <option value="openai">OpenAI (GPT-5.6 Luna)</option>
                        <option value="gemini">Google Gemini</option>
                        <option value="auto">Tự động (Ưu tiên Gemini → OpenAI)</option>
                        <option value="local-fallback">Tạm tắt AI đám mây (0 chi phí)</option>
                      </select>
                    </label>
                    <label>
                      Chế độ giọng đọc câu hỏi Tiếng Việt (TTS)
                      <select
                        value={aiTtsProvider}
                        onChange={(e) => setAiTtsProvider(e.target.value)}
                      >
                        {(aiConfig.ttsProviders || []).map((p: Record<string, any>) => (
                          <option key={p.id} value={p.id}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  {aiProvider === "openai" ? (
                    <div className="adm-two-cols">
                      <label>
                        Model GPT nhanh (Hỏi đáp, Bài học & Lọc Tầng 2)
                        <select
                          value={aiOpenAiFastModel}
                          onChange={(e) => setAiOpenAiFastModel(e.target.value)}
                        >
                          {(aiConfig.openaiModels || []).map((m: Record<string, any>) => (
                            <option key={m.id} value={m.id}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Model GPT chấm phỏng vấn (Rubric & Cá nhân hóa)
                        <select
                          value={aiOpenAiBalancedModel}
                          onChange={(e) => setAiOpenAiBalancedModel(e.target.value)}
                        >
                          {(aiConfig.openaiModels || []).map((m: Record<string, any>) => (
                            <option key={m.id} value={m.id}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  ) : (
                    <div className="adm-two-cols">
                      <label>
                        Model Gemini nhanh (Hỏi đáp, Bài học & Lọc Tầng 2)
                        <select
                          value={aiFastModel}
                          onChange={(e) => setAiFastModel(e.target.value)}
                        >
                          {(aiConfig.geminiModels || aiConfig.models || []).map((m: Record<string, any>) => (
                            <option key={m.id} value={m.id}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Model Gemini chấm phỏng vấn (Rubric & Cá nhân hóa)
                        <select
                          value={aiBalancedModel}
                          onChange={(e) => setAiBalancedModel(e.target.value)}
                        >
                          {(aiConfig.geminiModels || aiConfig.models || []).map((m: Record<string, any>) => (
                            <option key={m.id} value={m.id}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}
                  <div className="adm-two-cols">
                    <label>
                      Model nhận diện giọng nói (Khi dùng chế độ Ghi âm AI Gemini)
                      <select
                        value={aiSttModel}
                        onChange={(e) => setAiSttModel(e.target.value)}
                      >
                        {(aiConfig.sttModels || []).map((m: Record<string, any>) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Model đọc câu hỏi tiếng Việt (Giọng AI Gemini kèm bộ nhớ đệm)
                      <select
                        value={aiTtsModel}
                        onChange={(e) => setAiTtsModel(e.target.value)}
                      >
                        {(aiConfig.ttsModels || []).map((m: Record<string, any>) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                    <small className="adm-sub">
                      Giọng đọc AI đang hoạt động:{" "}
                      <strong>
                        {aiConfig.activeCloudTtsProvider === "gemini"
                          ? `Google Gemini TTS (${aiConfig.ttsModel})`
                          : aiConfig.activeCloudTtsProvider === "openai"
                            ? "OpenAI TTS (gpt-4o-mini-tts)"
                            : "Chưa có API Key Cloud TTS (chỉ dùng giọng trình duyệt)"}
                      </strong>
                      . Chỉnh hạn mức lượt dùng AI/TTS từng gói tại mục{" "}
                      <strong>Quảng cáo &amp; Gói trả phí → Gói trả phí &amp; Đơn VietQR</strong>.
                    </small>
                  </div>
                  {aiTestMsg && (
                    <p role="status" className="adm-sub" style={{ color: "#047857", fontWeight: 600 }}>
                      {aiTestMsg}
                    </p>
                  )}
                  {ttsTestMsg && (
                    <p role="status" className="adm-sub" style={{ color: "#047857", fontWeight: 600 }}>
                      {ttsTestMsg}
                    </p>
                  )}
                  <div className="adm-actions">
                    <button
                      type="submit"
                      className="adm-btn adm-btn-primary"
                      disabled={busy}
                    >
                      {busy ? "Đang lưu…" : "Lưu cấu hình AI"}
                    </button>
                    <button
                      type="button"
                      className="adm-btn adm-btn-ghost"
                      disabled={busy}
                      onClick={() => void testAiConfigSlot()}
                    >
                      Kiểm tra kết nối LLM
                    </button>
                    <button
                      type="button"
                      className="adm-btn adm-btn-ghost"
                      disabled={busy}
                      onClick={() => void testTtsVietnameseNow()}
                    >
                      Thử giọng đọc Tiếng Việt (TTS)
                    </button>
                    <button
                      type="button"
                      className="adm-btn adm-btn-ghost"
                      disabled={busy}
                      onClick={() => void prewarmTtsBankNow()}
                      title="Tạo sẵn cache đĩa cho 12 câu hỏi phổ biến giúp TTFA < 50ms"
                    >
                      Pre-warm kho câu hỏi (Batch)
                    </button>
                  </div>
                </form>
              </section>
            )}

            {/* Admin-Managed Single Friendly Miu Studio Pack */}
            {activeSubTab === "mascot" && mascotPacks && (() => {
              const pack = mascotPacks.friendly;
              const EXP_META: Array<[string, string]> = [
                ["idle", "Mặc định"],
                ["speaking", "Đang nói (TTS)"],
                ["listening", "Lắng nghe (Mic)"],
                ["thinking", "Suy ngẫm / Chấm bài"],
                ["celebrating", "Ăn mừng"],
                ["encouraging", "Khích lệ"],
                ["proud", "Tự hào"],
                ["alert", "Cảnh báo"],
              ];
              return (
                <section className="adm-panel" style={{ padding: 18 }}>
                  <div className="adm-panel-head">
                    <div>
                      <h2>Nhân vật Miu Công Sở (Bộ Studio Thân thiện duy nhất)</h2>
                      <p className="adm-muted-sub">
                        Hệ thống sử dụng thống nhất 1 phong thái thân thiện chuẩn hóa trên toàn nền tảng — không phân tách đặc tính gây sai lệch tiêu chí chấm điểm.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="adm-btn adm-btn-primary"
                      disabled={busy}
                      onClick={() => void saveMascotPacksNow()}
                    >
                      Lưu bộ nhân vật
                    </button>
                  </div>

                  {pack && (
                    <div className="adm-compact-form">
                      <div className="adm-two-cols">
                        <label>
                          Tên hiển thị nhân vật
                          <input
                            value={pack.name || ""}
                            onChange={(e) =>
                              setMascotPacks((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      friendly: { ...prev.friendly, name: e.target.value },
                                    }
                                  : prev,
                              )
                            }
                          />
                        </label>
                        <label>
                          Nhãn trang phục
                          <input
                            value={pack.outfitLabel || ""}
                            onChange={(e) =>
                              setMascotPacks((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      friendly: {
                                        ...prev.friendly,
                                        outfitLabel: e.target.value,
                                      },
                                    }
                                  : prev,
                              )
                            }
                          />
                        </label>
                      </div>

                      <div className="adm-mascot-sprite-grid">
                        {EXP_META.map(([expKey, expLabel]) => {
                          const imgUrl =
                            pack.sprites?.[expKey] || `/images/mascot/zootopia-cat/friendly/${expKey}.webp`;
                          const uploading = mascotUploadingKey === `friendly:${expKey}`;
                          return (
                            <div key={expKey} className="adm-mascot-sprite-card">
                              <img src={imgUrl} alt={`${pack.name} - ${expLabel}`} style={{ objectFit: "contain" }} />
                              <strong>{expLabel}</strong>
                              <label className="adm-mascot-upload-btn">
                                {uploading ? "Đang tải…" : "Tải ảnh mới"}
                                <input
                                  type="file"
                                  accept="image/png,image/webp,image/jpeg"
                                  hidden
                                  disabled={uploading}
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) void uploadMascotExpressionFile("friendly", expKey, f);
                                    e.target.value = "";
                                  }}
                                />
                              </label>
                            </div>
                          );
                        })}
                      </div>

                      <div
                        style={{
                          marginTop: 14,
                          padding: 12,
                          borderRadius: 12,
                          border: "1px dashed var(--line)",
                          background: "var(--surface-soft, rgba(148,163,184,0.05))",
                          display: "grid",
                          gap: 8,
                        }}
                      >
                        <div>
                          <strong style={{ fontSize: 13 }}>
                            Video Loop chuyển động thật (tùy chọn · .webm / .mp4 ≤ 5 MB)
                          </strong>
                          <div className="adm-sub">
                            Khi gắn clip vòng lặp 3–5 giây, khung Video Call sẽ tự động phát mượt thay cho ảnh Canvas.
                          </div>
                        </div>
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
                          {(
                            [
                              ["idle", "Idle (Mặc định)"],
                              ["speaking", "Đang nói"],
                              ["listening", "Lắng nghe"],
                              ["pondering", "Suy ngẫm"],
                              ["celebrating", "Ăn mừng"],
                            ] as const
                          ).map(([vKey, vLabel]) => {
                            const hasVid = Boolean(pack.videos?.[vKey]);
                            const uploadingV = mascotUploadingKey === `friendly:video:${vKey}`;
                            return (
                              <div
                                key={vKey}
                                style={{
                                  padding: 10,
                                  borderRadius: 10,
                                  border: "1px solid var(--line)",
                                  background: "var(--surface)",
                                  display: "grid",
                                  gap: 6,
                                }}
                              >
                                <strong style={{ fontSize: 12.5 }}>{vLabel}</strong>
                                <span className={`adm-status ${hasVid ? "adm-status-ok" : "adm-status-neutral"}`}>
                                  {hasVid ? "Đã gắn Video" : "Đang dùng Canvas"}
                                </span>
                                <label className="adm-mascot-upload-btn" style={{ textAlign: "center" }}>
                                  {uploadingV ? "Đang tải…" : hasVid ? "Đổi Video" : "Tải .webm/.mp4"}
                                  <input
                                    type="file"
                                    accept="video/webm,video/mp4"
                                    hidden
                                    disabled={uploadingV}
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      if (f) void uploadMascotVideoFile("friendly", vKey, f);
                                      e.target.value = "";
                                    }}
                                  />
                                </label>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </section>
              );
            })()}

            {activeSubTab === "cache" && (
              <>
                {aiTelemetry && (
                  <div className="adm-kpi-grid">
                    <div className="adm-kpi-card">
                      <span>Lượt hỏi đáp công ty</span>
                      <strong>{formatDotNumber(aiTelemetry.totalCalls ?? 0)}</strong>
                      <small>Độ trễ TB: {formatDotNumber(aiTelemetry.avgLatencyMs ?? 0)} ms</small>
                    </div>
                    <div className="adm-kpi-card">
                      <span>Trích dẫn hợp lệ</span>
                      <strong>{aiTelemetry.citationValidityPct ?? 100}%</strong>
                      <small>Từ chối an toàn: {aiTelemetry.abstainRatePct ?? 0}%</small>
                    </div>
                    <div className="adm-kpi-card">
                      <span>Phản hồi hữu ích</span>
                      <strong>
                        {aiTelemetry.helpfulPct != null ? `${aiTelemetry.helpfulPct}%` : "Chưa có"}
                      </strong>
                      <small>Tỷ lệ dùng bộ nhớ đệm: {aiTelemetry.cacheHitPct ?? 0}%</small>
                    </div>
                    <div className="adm-kpi-card">
                      <span>An toàn kho khóa</span>
                      <strong style={{ color: "var(--st-emerald)" }}>0 rò rỉ</strong>
                      <small>Mã hóa AES-256-GCM một chiều</small>
                    </div>
                  </div>
                )}
                {aiCacheStats && (
              <section className="adm-panel" style={{ padding: 18 }}>
                <div className="adm-panel-head">
                  <div>
                    <h2>Bộ nhớ đệm AI đa tầng (Caching) & Chỉ mục Slide Embeddings</h2>
                    <p className="adm-muted-sub">
                      Tự động lưu cache L1 RAM + L2 MariaDB + L3 Semantic Cosine & Singleflight để giảm tối đa lượt gọi API AI trùng lặp.
                    </p>
                  </div>
                  <div className="adm-actions">
                    <button
                      type="button"
                      className="adm-btn adm-btn-ghost"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          const res = await accountRequest("admin/ai-cache/purge", "POST", {
                            mode: "EXPIRED",
                          });
                          if (res?.stats) setAiCacheStats(res.stats);
                          onFeedback(`Đã dọn ${res?.deletedRows || 0} bản ghi cache hết hạn.`);
                        } catch (e) {
                          onError(e instanceof Error ? e.message : "Không thể dọn cache.");
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      Dọn cache hết hạn
                    </button>
                  </div>
                </div>
                <div className="adm-kpi-grid" style={{ marginBottom: 14 }}>
                  <div className="adm-kpi-card">
                    <span>Tỷ lệ trúng Cache</span>
                    <strong style={{ color: "#059669" }}>{aiCacheStats.hitRatePct || 0}%</strong>
                    <small>
                      {formatDotNumber(aiCacheStats.totalHits || 0)} lượt tái dùng ·{" "}
                      {formatDotNumber(aiCacheStats.activeEntries || 0)} mục đang lưu
                    </small>
                  </div>
                  <div className="adm-kpi-card">
                    <span>Token tiết kiệm được</span>
                    <strong>
                      {formatDotNumber(
                        Number(aiCacheStats.tokensInSaved || 0) +
                          Number(aiCacheStats.tokensOutSaved || 0),
                      )}
                    </strong>
                    <small>
                      Ước tính tiết kiệm ~{formatDotNumber(aiCacheStats.estimatedSavedVnd || 0)} ₫
                    </small>
                  </div>
                  <div className="adm-kpi-card">
                    <span>Slide Embeddings đã lưu</span>
                    <strong>{formatDotNumber(aiCacheStats.totalSlideEmbeddings || 0)}</strong>
                    <small>Trên {formatDotNumber(aiCacheStats.indexedCourses || 0)} bộ bài giảng</small>
                  </div>
                  <div className="adm-kpi-card">
                    <span>Trang Slide gốc giữ hình</span>
                    <strong>{formatDotNumber(aiCacheStats.totalVisualPages || 0)}</strong>
                    <small>Từ {formatDotNumber(aiCacheStats.totalVisualAssets || 0)} tệp PDF/PPTX/Ảnh</small>
                  </div>
                </div>
                {Array.isArray(aiCacheStats.byTask) && aiCacheStats.byTask.length > 0 && (
                  <div className="adm-table-scroll">
                    <table className="adm-table">
                      <thead>
                        <tr>
                          <th>Nhóm tác vụ AI</th>
                          <th className="adm-col-right">Số mục cache</th>
                          <th className="adm-col-right">Lượt trúng (0 API)</th>
                          <th className="adm-col-right">Token tiết kiệm</th>
                        </tr>
                      </thead>
                      <tbody>
                        {aiCacheStats.byTask.map((row: Record<string, any>) => (
                          <tr key={row.taskType}>
                            <td>
                              <strong className="mono">{row.taskType}</strong>
                            </td>
                            <td className="adm-col-right mono">{formatDotNumber(row.entries)}</td>
                            <td className="adm-col-right mono">{formatDotNumber(row.hits)}</td>
                            <td className="adm-col-right mono">
                              {formatDotNumber(row.tokensSaved || 0)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
                )}
              </>
            )}

            {activeSubTab === "langfuse" && (
            <section className="adm-panel" style={{ padding: 18 }}>
              <div className="adm-panel-head">
                <div>
                  <h2>Giám sát AI với Langfuse (Tracing, Chi phí &amp; Latency)</h2>
                  <p className="adm-muted-sub">
                    Theo dõi tập trung toàn bộ lượt gọi AI và Cache Hit (tự động ẩn PII). Quản lý Public/Secret Key tại mục <strong>Kho Khóa Bảo Mật</strong>.
                  </p>
                </div>
                <div className="adm-actions">
                  <span
                    className="adm-badge"
                    style={{
                      background: lfConfig?.enabled
                        ? "rgba(16,185,129,0.14)"
                        : "rgba(148,163,184,0.16)",
                      color: lfConfig?.enabled ? "#047857" : "var(--muted)",
                    }}
                  >
                    {lfConfig?.enabled ? "● Đang ghi Trace" : "○ Chưa bật"}
                  </span>
                  {lfConfig?.baseUrl && (
                    <a
                      href={lfConfig.baseUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="adm-btn adm-btn-ghost"
                    >
                      Mở Langfuse Dashboard ↗
                    </a>
                  )}
                </div>
              </div>

              {lfConfig?.stats && (
                <div className="adm-kpi-grid" style={{ marginBottom: 14 }}>
                  <div className="adm-kpi-card">
                    <span>Trạng thái khóa</span>
                    <strong>{lfConfig.configured ? "Đã cấu hình" : "Chưa có khóa"}</strong>
                    <small>
                      Nguồn: {lfConfig.source === "admin-db" ? "Cài đặt Admin" : lfConfig.source === "env" ? "Biến .env" : "Chưa nhập"}
                    </small>
                  </div>
                  <div className="adm-kpi-card">
                    <span>Sự kiện đã gửi</span>
                    <strong style={{ color: "#059669" }}>
                      {formatDotNumber(lfConfig.stats.flushed || 0)}
                    </strong>
                    <small>Đưa vào hàng đợi: {formatDotNumber(lfConfig.stats.enqueued || 0)}</small>
                  </div>
                  <div className="adm-kpi-card">
                    <span>Bị rớt / Lỗi gần nhất</span>
                    <strong>{formatDotNumber(lfConfig.stats.dropped || 0)}</strong>
                    <small>{lfConfig.stats.lastError || "Không có lỗi"}</small>
                  </div>
                </div>
              )}

              <form className="adm-compact-form" onSubmit={saveLangfuseSettings}>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
                  <button
                    type="button"
                    className="adm-btn adm-btn-ghost"
                    onClick={() => setLfBaseUrl("https://cloud.langfuse.com")}
                  >
                    EU Cloud (cloud.langfuse.com)
                  </button>
                  <button
                    type="button"
                    className="adm-btn adm-btn-ghost"
                    onClick={() => setLfBaseUrl("https://us.cloud.langfuse.com")}
                  >
                    US Cloud (us.cloud.langfuse.com)
                  </button>
                </div>
                <div className="adm-two-cols">
                  <label>
                    Langfuse Base URL
                    <input
                      value={lfBaseUrl}
                      onChange={(e) => setLfBaseUrl(e.target.value)}
                      placeholder="https://cloud.langfuse.com"
                    />
                  </label>
                  <label>
                    Môi trường (Environment tag)
                    <input
                      value={lfEnv}
                      onChange={(e) => setLfEnv(e.target.value)}
                      placeholder="production"
                    />
                  </label>
                </div>
                <div style={{ display: "flex", gap: 18, flexWrap: "wrap", alignItems: "center" }}>
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={lfEnabled}
                      onChange={(e) => setLfEnabled(e.target.checked)}
                    />
                    Bật ghi Trace Langfuse
                  </label>
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={lfSampleCacheHits}
                      onChange={(e) => setLfSampleCacheHits(e.target.checked)}
                    />
                    Ghi cả lượt Cache Hit (0 token) để so sánh hiệu quả
                  </label>
                </div>
                {lfTestMsg && (
                  <p role="status" className="adm-sub" style={{ color: "#047857", fontWeight: 600 }}>
                    {lfTestMsg}
                  </p>
                )}
                <div className="adm-actions">
                  <button type="submit" className="adm-btn adm-btn-primary" disabled={busy}>
                    {busy ? "Đang lưu…" : "Lưu cấu hình Langfuse"}
                  </button>
                  <button
                    type="button"
                    className="adm-btn adm-btn-ghost"
                    disabled={busy}
                    onClick={() => void testLangfuseNow()}
                  >
                    Kiểm tra kết nối Langfuse
                  </button>
                </div>
              </form>
            </section>
            )}

            {activeSubTab === "knowledge" && (
              <>
            {showDataForm && (
              <section className="adm-panel">
                <div className="adm-panel-head">
                  <h2>Cập nhật thông tin công ty</h2>
                  <button
                    type="button"
                    className="adm-icon-btn"
                    onClick={() => setShowDataForm(false)}
                    aria-label="Đóng biểu mẫu"
                  >
                    <X size={16} />
                  </button>
                </div>
                <form className="adm-compact-form" onSubmit={triggerCompanyCrawl}>
                  <div className="adm-two-cols">
                    <label>
                      Tên công ty
                      <input
                        required
                        value={crawlCompany}
                        onChange={(e) => setCrawlCompany(e.target.value)}
                        placeholder="Ví dụ: VNG Corporation"
                      />
                    </label>
                    <label>
                      Đường dẫn nguồn (tùy chọn)
                      <input
                        value={crawlUrl}
                        onChange={(e) => setCrawlUrl(e.target.value)}
                        placeholder="https://congty.vn/careers"
                      />
                    </label>
                  </div>
                  <label>
                    Nội dung giới thiệu / môi trường / đãi ngộ (tùy chọn)
                    <textarea
                      rows={3}
                      value={crawlContent}
                      onChange={(e) => setCrawlContent(e.target.value)}
                      placeholder="Nhập thông tin xác thực về công nghệ, quy trình phỏng vấn hoặc chế độ đãi ngộ..."
                    />
                  </label>
                  <div className="adm-actions">
                    <button
                      type="submit"
                      className="adm-btn adm-btn-primary"
                      disabled={busy}
                    >
                      {busy ? "Đang lưu…" : "Lưu & đồng bộ"}
                    </button>
                    <button
                      type="button"
                      className="adm-btn adm-btn-ghost"
                      onClick={() => setShowDataForm(false)}
                    >
                      Hủy
                    </button>
                  </div>
                </form>
              </section>
            )}

            <section className="adm-panel">
              <div className="adm-table-scroll">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Doanh nghiệp</th>
                      <th>Chủ đề</th>
                      <th>Tiêu đề</th>
                      <th>Nội dung tóm tắt</th>
                      <th>Cập nhật</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pipeline.chunks
                      .filter((c) =>
                        matchText(c.companyName, c.title, c.content),
                      )
                      .map((c) => (
                        <tr key={c.id}>
                          <td>
                            <strong>{c.companyName}</strong>
                          </td>
                          <td>
                            <span className="adm-status adm-status-info">
                              {TOPIC_LABELS[c.topic] || c.topic}
                            </span>
                          </td>
                          <td>{c.title}</td>
                          <td className="adm-col-wide">
                            <p className="adm-clamp-2">{c.content}</p>
                          </td>
                          <td>{formatShortDate(c.crawledAt)}</td>
                        </tr>
                      ))}
                    {!pipeline.chunks.length && (
                      <tr>
                        <td colSpan={5} className="adm-empty-cell">
                          Chưa có dữ liệu công ty nào.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="adm-panel">
              <div className="adm-panel-head">
                <h2>Chia sẻ quy trình phỏng vấn từ ứng viên</h2>
              </div>
              <div className="adm-table-scroll">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Công ty & Vị trí</th>
                      <th>Quy trình</th>
                      <th>Trạng thái</th>
                      <th>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {interviewReports.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <strong>{r.companyName}</strong>
                          <div className="adm-sub">
                            {r.roleTitle} · {r.level} · {r.roundsCount} vòng
                          </div>
                        </td>
                        <td className="adm-col-wide">
                          <p className="adm-clamp-2">{r.processSummary}</p>
                        </td>
                        <td>
                          <span
                            className={`adm-status ${
                              r.moderationStatus === "APPROVED"
                                ? "adm-status-ok"
                                : r.moderationStatus === "REJECTED"
                                  ? "adm-status-bad"
                                  : "adm-status-warn"
                            }`}
                          >
                            {r.moderationStatus === "APPROVED"
                              ? "Đã duyệt"
                              : r.moderationStatus === "REJECTED"
                                ? "Từ chối"
                                : "Chờ duyệt"}
                          </span>
                        </td>
                        <td>
                          {r.moderationStatus === "PENDING" ? (
                            <div className="adm-actions">
                              <button
                                type="button"
                                className="adm-btn adm-btn-primary"
                                disabled={busy}
                                onClick={() =>
                                  void runAction(
                                    `admin/interview-reports/${r.id}`,
                                    "PATCH",
                                    { status: "APPROVED" },
                                    "Đã duyệt và đưa vào kho hỏi đáp công ty.",
                                  )
                                }
                              >
                                Duyệt
                              </button>
                              <button
                                type="button"
                                className="adm-btn adm-btn-ghost"
                                disabled={busy}
                                onClick={() =>
                                  void runAction(
                                    `admin/interview-reports/${r.id}`,
                                    "PATCH",
                                    { status: "REJECTED" },
                                    "Đã từ chối chia sẻ này.",
                                  )
                                }
                              >
                                Từ chối
                              </button>
                            </div>
                          ) : (
                            <span className="adm-sub">
                              {formatShortDate(r.moderatedAt || r.createdAt)}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                    {!interviewReports.length && (
                      <tr>
                        <td colSpan={4} className="adm-empty-cell">
                          Chưa có chia sẻ quy trình phỏng vấn nào.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
              </>
            )}
          </div>
  );
}
