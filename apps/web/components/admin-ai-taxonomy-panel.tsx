"use client";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { accountRequest } from "../lib/account";
import { formatDotNumber } from "../lib/format";
import { DotNumberInput } from "./dot-number-input";

type SubdomainItem = {
  id: string;
  domainId: string;
  code: string;
  name: string;
  description?: string | null;
  sortOrder: number;
  isActive: boolean;
};

type DomainItem = {
  id: string;
  code: string;
  name: string;
  shortLabel?: string | null;
  description?: string | null;
  sortOrder: number;
  isActive: boolean;
  jobCount: number;
  questionCount: number;
  subdomains: SubdomainItem[];
};

type McqOptionDraft = {
  id: string;
  text: string;
};

type ManualTestQuestionDraft = {
  key: string;
  questionFormat: "MCQ_SINGLE" | "MCQ_MULTI" | "ESSAY";
  questionText: string;
  mcqOptions: McqOptionDraft[];
  mcqCorrectOptions: string[];
  mcqExplanation: string;
  sampleAnswer?: string;
};

type AssignCandidate = {
  id: string;
  email: string;
  username: string | null;
  fullName: string;
  starTier: string;
};

type TestAttemptItem = {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  username: string;
  starTier: string;
  testId: string | null;
  testTitle: string;
  testFormat: string;
  level: string;
  attemptNumber: number;
  status: string;
  overallScore: number | null;
  passScore: number;
  passed: boolean;
  resultCode: string;
  totalTurns: number;
  answeredTurns: number;
  perfectTurns: number;
  durationSeconds: number;
  createdAt: string;
  updatedAt: string;
};

type TestHistoryResponse = {
  summary: {
    totalAttempts: number;
    completedAttempts: number;
    inProgressAttempts: number;
    passedAttempts: number;
    uniqueUsers: number;
    avgScore: number;
    passRatePct: number;
  };
  items: TestAttemptItem[];
  userLeaderboard: Array<{
    userId: string;
    fullName: string;
    email: string;
    username: string;
    starTier: string;
    totalAttempts: number;
    completedAttempts: number;
    passedAttempts: number;
    distinctTestsAttempted: number;
    distinctTestsPassed: number;
    avgScore: number;
    bestScore: number;
    lastAttemptAt: string;
  }>;
};

type AttemptDetailPayload = {
  session: Record<string, any>;
  turns: Array<Record<string, any>>;
};

const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"];

const TEST_FORMAT_LABELS: Record<string, string> = {
  MCQ: "Trắc nghiệm tích chọn",
  ESSAY: "Tự luận AI",
  MIXED: "Kết hợp MCQ + Tự luận",
};

const QUESTION_FORMAT_LABELS: Record<string, string> = {
  MCQ_SINGLE: "Trắc nghiệm (1 đáp án)",
  MCQ_MULTI: "Trắc nghiệm (Nhiều đáp án)",
  ESSAY: "Tự luận AI",
};

function defaultMcqOptions(): McqOptionDraft[] {
  return [
    { id: "A", text: "" },
    { id: "B", text: "" },
    { id: "C", text: "" },
    { id: "D", text: "" },
  ];
}

function formatDurationSec(sec: number): string {
  const s = Math.max(0, Math.round(sec || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m <= 0) return `${rem}s`;
  return `${m}p ${rem}s`;
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 16);
  return d.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export type AiTaxonomySubTab =
  | "taxonomy"
  | "tests"
  | "questions"
  | "history"
  | "governance";

export function AdminAiTaxonomyPanel({
  activeSubTab,
  myPermissions,
  isRootAdmin,
  onFeedback,
  onError,
}: {
  activeSubTab?: AiTaxonomySubTab;
  myPermissions: string[];
  isRootAdmin: boolean;
  onFeedback: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const canTaxonomy =
    isRootAdmin ||
    myPermissions.includes("TAXONOMY_MANAGE") ||
    myPermissions.includes("EDU_MANAGE");
  const canAiContent =
    isRootAdmin ||
    myPermissions.includes("AI_CONTENT_MANAGE") ||
    myPermissions.includes("EDU_MANAGE");
  const canGovernance =
    isRootAdmin ||
    myPermissions.includes("SYSTEM_SETTINGS") ||
    myPermissions.includes("AI_CONFIG");

  const [subTab, setSubTab] = useState<AiTaxonomySubTab>(
    activeSubTab || (canTaxonomy ? "taxonomy" : canAiContent ? "tests" : "governance"),
  );

  useEffect(() => {
    if (activeSubTab) setSubTab(activeSubTab);
  }, [activeSubTab]);
  const [busy, setBusy] = useState(false);

  // Taxonomy state
  const [domains, setDomains] = useState<DomainItem[]>([]);
  const [domCode, setDomCode] = useState("");
  const [domName, setDomName] = useState("");
  const [domShort, setDomShort] = useState("");
  const [subDomainId, setSubDomainId] = useState("");
  const [subCode, setSubCode] = useState("");
  const [subName, setSubName] = useState("");

  // AI Tests state
  const [tests, setTests] = useState<Record<string, any>[]>([]);
  const [testTitle, setTestTitle] = useState("");
  const [testDesc, setTestDesc] = useState("");
  const [testDomainId, setTestDomainId] = useState("");
  const [testSubId, setTestSubId] = useState("");
  const [testLevel, setTestLevel] = useState("MID");
  const [testFormat, setTestFormat] = useState<"MCQ" | "ESSAY" | "MIXED">("MCQ");
  const [testDuration, setTestDuration] = useState(15);
  const [testPassScore, setTestPassScore] = useState(70);
  const [testLimit, setTestLimit] = useState(10);
  const [testManualQuestions, setTestManualQuestions] = useState<ManualTestQuestionDraft[]>([]);
  const [bulkManualLines, setBulkManualLines] = useState("");
  const [showBulkPaste, setShowBulkPaste] = useState(false);
  const [azotaBusy, setAzotaBusy] = useState(false);
  const [azotaWarnings, setAzotaWarnings] = useState<string[]>([]);

  // Assign Test modal state ("Tự giao đề cho thành viên")
  const [assignTarget, setAssignTarget] = useState<{ id: string; title: string } | null>(null);
  const [assignQuery, setAssignQuery] = useState("");
  const [assignCandidates, setAssignCandidates] = useState<AssignCandidate[]>([]);
  const [assignSelectedIds, setAssignSelectedIds] = useState<string[]>([]);
  const [assignManualRecipients, setAssignManualRecipients] = useState("");
  const [assignDueDate, setAssignDueDate] = useState("");
  const [assignNote, setAssignNote] = useState("");
  const [assignBusy, setAssignBusy] = useState(false);

  // AI Questions state
  const [questions, setQuestions] = useState<Record<string, any>[]>([]);
  const [qFilterDomain, setQFilterDomain] = useState("");
  const [qFilterTestId, setQFilterTestId] = useState("");
  const [qText, setQText] = useState("");
  const [qRoleGroup, setQRoleGroup] = useState("");
  const [qDomainId, setQDomainId] = useState("");
  const [qSubId, setQSubId] = useState("");
  const [qTestId, setQTestId] = useState("");
  const [qLevel, setQLevel] = useState("MID");
  const [qType, setQType] = useState("DOMAIN");
  const [qFormat, setQFormat] = useState<"MCQ_SINGLE" | "MCQ_MULTI" | "ESSAY">("MCQ_SINGLE");
  const [qMcqOptions, setQMcqOptions] = useState<McqOptionDraft[]>(defaultMcqOptions);
  const [qMcqCorrect, setQMcqCorrect] = useState<string[]>(["A"]);
  const [qMcqExplanation, setQMcqExplanation] = useState("");
  const [qIntent, setQIntent] = useState("");
  const [qFramework, setQFramework] = useState("STAR (Bối cảnh - Nhiệm vụ - Hành động - Kết quả đo lường)");
  const [qRubricBelow, setQRubricBelow] = useState("");
  const [qRubricMeets, setQRubricMeets] = useState("");
  const [qRubricExceeds, setQRubricExceeds] = useState("");

  // Test Attempts History state (REQ-02)
  const [historyData, setHistoryData] = useState<TestHistoryResponse | null>(null);
  const [histTestId, setHistTestId] = useState("");
  const [histResult, setHistResult] = useState("");
  const [histSearch, setHistSearch] = useState("");
  const [histViewMode, setHistViewMode] = useState<"attempts" | "users">("attempts");
  const [attemptDetail, setAttemptDetail] = useState<AttemptDetailPayload | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // AI Governance state
  const [gov, setGov] = useState<Record<string, any> | null>(null);

  const loadData = useCallback(async () => {
    setBusy(true);
    try {
      const qParams = new URLSearchParams();
      if (qFilterDomain) qParams.set("domainId", qFilterDomain);
      if (qFilterTestId) qParams.set("testId", qFilterTestId);
      const qQuery = qParams.toString() ? `?${qParams.toString()}` : "";

      const [taxRes, testsRes, qRes, govRes] = await Promise.all([
        canTaxonomy || canAiContent
          ? accountRequest("admin/taxonomy").catch(() => [])
          : Promise.resolve([]),
        canAiContent ? accountRequest("admin/ai-tests").catch(() => []) : Promise.resolve([]),
        canAiContent
          ? accountRequest(`admin/ai-questions${qQuery}`).catch(() => [])
          : Promise.resolve([]),
        accountRequest("admin/ai-governance").catch(() => null),
      ]);
      const domList = Array.isArray(taxRes) ? taxRes : [];
      setDomains(domList);
      if (domList[0] && !subDomainId) setSubDomainId(domList[0].id);
      setTests(Array.isArray(testsRes) ? testsRes : []);
      setQuestions(Array.isArray(qRes) ? qRes : []);
      if (govRes) setGov(govRes);
    } finally {
      setBusy(false);
    }
  }, [canTaxonomy, canAiContent, qFilterDomain, qFilterTestId, subDomainId]);

  const loadHistory = useCallback(async () => {
    if (!canAiContent) return;
    setBusy(true);
    try {
      const sp = new URLSearchParams();
      if (histTestId) sp.set("testId", histTestId);
      if (histResult) sp.set("result", histResult);
      if (histSearch.trim()) sp.set("q", histSearch.trim());
      const res = (await accountRequest(
        `admin/ai-test-attempts${sp.toString() ? `?${sp.toString()}` : ""}`,
      )) as TestHistoryResponse;
      if (res && res.summary) setHistoryData(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không tải được lịch sử làm bài.");
    } finally {
      setBusy(false);
    }
  }, [canAiContent, histTestId, histResult, histSearch, onError]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (subTab === "history") {
      void loadHistory();
    }
  }, [subTab, loadHistory]);

  async function openAttemptDetail(sessionId: string) {
    setDetailLoading(true);
    onError("");
    try {
      const data = (await accountRequest(
        `admin/ai-test-attempts/${sessionId}`,
      )) as AttemptDetailPayload;
      setAttemptDetail(data);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không tải được chi tiết bài làm.");
    } finally {
      setDetailLoading(false);
    }
  }

  function exportHistoryCsv() {
    if (!historyData) return;
    const escape = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows =
      histViewMode === "attempts"
        ? [
            [
              "Thí sinh",
              "Email",
              "Bài kiểm tra",
              "Định dạng",
              "Lần làm",
              "Điểm",
              "Điểm đạt",
              "Kết quả",
              "Câu đã trả lời",
              "Thời gian làm (giây)",
              "Ngày giờ",
            ],
            ...historyData.items.map((i) => [
              i.fullName,
              i.email,
              i.testTitle,
              TEST_FORMAT_LABELS[i.testFormat] || i.testFormat,
              `#${i.attemptNumber}`,
              i.overallScore ?? "",
              i.passScore,
              i.resultCode === "PASS"
                ? "Đạt"
                : i.resultCode === "FAIL"
                  ? "Chưa đạt"
                  : "Đang làm",
              `${i.answeredTurns}/${i.totalTurns}`,
              i.durationSeconds,
              formatDateTime(i.createdAt),
            ]),
          ]
        : [
            [
              "Thí sinh",
              "Email",
              "Hạng tích",
              "Tổng lượt làm",
              "Số đề đã làm",
              "Số đề Đạt",
              "Điểm TB",
              "Điểm cao nhất",
              "Lần làm gần nhất",
            ],
            ...historyData.userLeaderboard.map((u) => [
              u.fullName,
              u.email,
              u.starTier,
              u.totalAttempts,
              u.distinctTestsAttempted,
              u.distinctTestsPassed,
              u.avgScore,
              u.bestScore,
              formatDateTime(u.lastAttemptAt),
            ]),
          ];
    const csv = "\uFEFF" + rows.map((r) => r.map(escape).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `hmb-life-lich-su-lam-bai-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function addDomain(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    onError("");
    try {
      await accountRequest("admin/taxonomy/domains", "POST", {
        code: domCode.trim(),
        name: domName.trim(),
        shortLabel: domShort.trim() || domName.trim(),
      });
      setDomCode("");
      setDomName("");
      setDomShort("");
      onFeedback("Đã thêm Lĩnh vực lớn mới.");
      await loadData();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không thể thêm lĩnh vực.");
    } finally {
      setBusy(false);
    }
  }

  async function addSubdomain(e: FormEvent) {
    e.preventDefault();
    if (!subDomainId) return;
    setBusy(true);
    onError("");
    try {
      await accountRequest("admin/taxonomy/subdomains", "POST", {
        domainId: subDomainId,
        code: subCode.trim(),
        name: subName.trim(),
      });
      setSubCode("");
      setSubName("");
      onFeedback("Đã thêm Đầu mục chuyên môn mới.");
      await loadData();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không thể thêm đầu mục chuyên môn.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleDomainActive(d: DomainItem) {
    setBusy(true);
    try {
      await accountRequest(`admin/taxonomy/domains/${d.id}`, "PATCH", {
        isActive: !d.isActive,
      });
      onFeedback(`Đã ${d.isActive ? "ẩn" : "kích hoạt"} lĩnh vực "${d.name}".`);
      await loadData();
    } finally {
      setBusy(false);
    }
  }

  async function toggleSubdomainActive(s: SubdomainItem) {
    setBusy(true);
    try {
      await accountRequest(`admin/taxonomy/subdomains/${s.id}`, "PATCH", {
        isActive: !s.isActive,
      });
      onFeedback(`Đã ${s.isActive ? "ẩn" : "kích hoạt"} đầu mục "${s.name}".`);
      await loadData();
    } finally {
      setBusy(false);
    }
  }

  function addInlineManualQuestion(fmt?: "MCQ_SINGLE" | "MCQ_MULTI" | "ESSAY") {
    const chosenFmt = fmt || (testFormat === "ESSAY" ? "ESSAY" : "MCQ_SINGLE");
    setTestManualQuestions((prev) => [
      ...prev,
      {
        key: `mq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        questionFormat: chosenFmt,
        questionText: "",
        mcqOptions: defaultMcqOptions(),
        mcqCorrectOptions: ["A"],
        mcqExplanation: "",
      },
    ]);
  }

  function applyAzotaParsedResult(res: Record<string, any>) {
    const parsedQs = Array.isArray(res?.questions) ? res.questions : [];
    if (!parsedQs.length) {
      onError("Không nhận diện được câu hỏi nào từ tệp hoặc văn bản đã nhập.");
      return;
    }
    const drafted: ManualTestQuestionDraft[] = parsedQs.map((q: Record<string, any>, idx: number) => {
      const fmt =
        q.questionFormat === "MCQ_SINGLE" || q.questionFormat === "MCQ_MULTI"
          ? q.questionFormat
          : "ESSAY";
      const opts: McqOptionDraft[] =
        Array.isArray(q.mcqOptions) && q.mcqOptions.length >= 2
          ? q.mcqOptions.map((o: Record<string, any>) => ({
              id: String(o.id || "A"),
              text: String(o.text || ""),
            }))
          : defaultMcqOptions();
      const corrects: string[] =
        Array.isArray(q.mcqCorrectOptions) && q.mcqCorrectOptions.length > 0
          ? q.mcqCorrectOptions.map((x: unknown) => String(x))
          : ["A"];
      return {
        key: `mq-azota-${Date.now()}-${idx}`,
        questionFormat: fmt,
        questionText: String(q.questionText || ""),
        mcqOptions: opts,
        mcqCorrectOptions: corrects,
        mcqExplanation: String(q.mcqExplanation || ""),
        sampleAnswer: String(q.sampleAnswer || ""),
      };
    });
    setTestManualQuestions((prev) => [...prev, ...drafted]);
    const allCount = testManualQuestions.length + drafted.length;
    setTestLimit(Math.min(30, Math.max(2, allCount)));
    const hasMcq = drafted.some((d) => d.questionFormat !== "ESSAY");
    const hasEssay = drafted.some((d) => d.questionFormat === "ESSAY");
    if (hasMcq && hasEssay) setTestFormat("MIXED");
    else if (hasMcq) setTestFormat("MCQ");
    else setTestFormat("ESSAY");
    setAzotaWarnings(Array.isArray(res?.warnings) ? res.warnings.map(String) : []);
    onFeedback(
      `Đã nhận diện nhanh ${drafted.length} câu hỏi (${Number(res?.mcqCount || 0)} trắc nghiệm · ${Number(res?.essayCount || 0)} tự luận) từ bộ đề soạn sẵn!`,
    );
  }

  async function handleAzotaFileUpload(file: File | null) {
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      onError("File bộ đề cần nhỏ hơn 3 MB (.docx hoặc .txt).");
      return;
    }
    setAzotaBusy(true);
    setAzotaWarnings([]);
    onError("");
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Không đọc được file từ máy."));
        reader.readAsDataURL(file);
      });
      const res = await accountRequest("interview/import-azota", "POST", {
        fileName: file.name,
        contentBase64: dataUrl,
      });
      applyAzotaParsedResult(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không phân tích được tệp bộ đề.");
    } finally {
      setAzotaBusy(false);
    }
  }

  async function importBulkManualLines() {
    if (!bulkManualLines.trim()) {
      onError("Vui lòng dán nội dung bộ đề (trắc nghiệm hoặc hỏi đáp sẵn).");
      return;
    }
    setAzotaBusy(true);
    setAzotaWarnings([]);
    onError("");
    try {
      const res = await accountRequest("interview/import-azota", "POST", {
        rawText: bulkManualLines,
      });
      applyAzotaParsedResult(res);
      setBulkManualLines("");
      setShowBulkPaste(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không thể tách bộ câu hỏi từ văn bản đã dán.");
    } finally {
      setAzotaBusy(false);
    }
  }

  const loadAssignCandidates = useCallback(async (q = "") => {
    try {
      const sp = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
      const list = await accountRequest(`admin/ai-tests/candidates${sp}`);
      setAssignCandidates(Array.isArray(list) ? list : []);
    } catch {
      setAssignCandidates([]);
    }
  }, []);

  useEffect(() => {
    if (!assignTarget) return;
    const t = window.setTimeout(() => {
      void loadAssignCandidates(assignQuery);
    }, 200);
    return () => window.clearTimeout(t);
  }, [assignTarget, assignQuery, loadAssignCandidates]);

  async function submitAssignTest(e: FormEvent) {
    e.preventDefault();
    if (!assignTarget) return;
    const manualTokens = assignManualRecipients
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const recipients = [...new Set([...assignSelectedIds, ...manualTokens])];
    if (!recipients.length) {
      onError("Vui lòng chọn ít nhất 1 thành viên hoặc nhập email / @username để giao đề.");
      return;
    }
    setAssignBusy(true);
    onError("");
    try {
      const res = await accountRequest(`admin/ai-tests/${assignTarget.id}/assign`, "POST", {
        recipients,
        dueDate: assignDueDate.trim() || undefined,
        note: assignNote.trim() || undefined,
      });
      const missingMsg =
        Array.isArray(res?.notFound) && res.notFound.length
          ? ` (Không tìm thấy: ${res.notFound.join(", ")})`
          : "";
      onFeedback(
        `Đã giao đề "${assignTarget.title}" cho ${res?.assignedCount || 0} thành viên.${missingMsg}`,
      );
      setAssignTarget(null);
      setAssignSelectedIds([]);
      setAssignManualRecipients("");
      setAssignDueDate("");
      setAssignNote("");
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không thể giao đề kiểm tra.");
    } finally {
      setAssignBusy(false);
    }
  }

  async function createTest(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    onError("");
    try {
      const dom = domains.find((d) => d.id === testDomainId);
      const preparedManual = testManualQuestions
        .filter((mq) => mq.questionText.trim().length > 0)
        .map((mq) => {
          const isMcq = mq.questionFormat !== "ESSAY";
          const opts = mq.mcqOptions
            .map((o) => ({ id: o.id, text: o.text.trim() }))
            .filter((o) => o.text.length > 0);
          return {
            questionText: mq.questionText.trim(),
            questionFormat: mq.questionFormat,
            mcqOptions: isMcq ? opts : undefined,
            mcqCorrectOptions: isMcq ? mq.mcqCorrectOptions : undefined,
            mcqExplanation: mq.mcqExplanation.trim() || undefined,
            answerFramework:
              !isMcq && mq.sampleAnswer?.trim()
                ? `Trả lời mẫu: ${mq.sampleAnswer.trim()}`
                : undefined,
          };
        });

      const res = await accountRequest("admin/ai-tests", "POST", {
        title: testTitle.trim(),
        description: testDesc.trim() || undefined,
        domainId: testDomainId || undefined,
        subdomainId: testSubId || undefined,
        industry: dom?.code || "TECH_PRODUCT",
        level: testLevel,
        testFormat,
        durationMinutes: Number(testDuration) || 20,
        passScore: Number(testPassScore) || 70,
        questionLimit:
          preparedManual.length > 0 ? preparedManual.length : Number(testLimit) || 5,
        manualQuestions: preparedManual.length > 0 ? preparedManual : undefined,
      });
      setTestTitle("");
      setTestDesc("");
      setTestManualQuestions([]);
      onFeedback(
        preparedManual.length > 0
          ? `Đã tạo Bài kiểm tra thủ công kèm ${res?.manualQuestionCount ?? preparedManual.length} câu hỏi (không dùng AI gen). Bạn có thể bấm "Giao đề" ngay!`
          : "Đã tạo Bài kiểm tra mới. Bạn có thể thêm câu hỏi thủ công hoặc bấm Giao đề ngay.",
      );
      await loadData();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không thể tạo bài kiểm tra.");
    } finally {
      setBusy(false);
    }
  }

  async function updateTestStatus(id: string, patch: Record<string, unknown>, msg: string) {
    setBusy(true);
    try {
      await accountRequest(`admin/ai-tests/${id}`, "PATCH", patch);
      onFeedback(msg);
      await loadData();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không thể cập nhật bài kiểm tra.");
    } finally {
      setBusy(false);
    }
  }

  function toggleCorrectOption(letter: string) {
    if (qFormat === "MCQ_SINGLE") {
      setQMcqCorrect([letter]);
    } else {
      setQMcqCorrect((prev) =>
        prev.includes(letter) ? prev.filter((x) => x !== letter) : [...prev, letter].sort(),
      );
    }
  }

  function addMcqOptionSlot() {
    if (qMcqOptions.length >= 6) return;
    const used = new Set(qMcqOptions.map((o) => o.id));
    const nextLetter = OPTION_LETTERS.find((c) => !used.has(c));
    if (!nextLetter) return;
    setQMcqOptions((prev) => [...prev, { id: nextLetter, text: "" }]);
  }

  function removeMcqOptionSlot(letter: string) {
    if (qMcqOptions.length <= 2) return;
    setQMcqOptions((prev) => prev.filter((o) => o.id !== letter));
    setQMcqCorrect((prev) => prev.filter((x) => x !== letter));
  }

  async function createQuestion(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    onError("");
    try {
      const dom = domains.find((d) => d.id === qDomainId);
      const isMcq = qFormat !== "ESSAY";
      const cleanedOptions = qMcqOptions
        .map((o) => ({ id: o.id, text: o.text.trim() }))
        .filter((o) => o.text.length > 0);
      if (isMcq && cleanedOptions.length < 2) {
        throw new Error("Câu hỏi trắc nghiệm cần điền ít nhất 2 đáp án không trống.");
      }
      const validIds = new Set(cleanedOptions.map((o) => o.id));
      const validCorrect = qMcqCorrect.filter((c) => validIds.has(c));
      if (qFormat === "MCQ_SINGLE" && validCorrect.length !== 1) {
        throw new Error("Vui lòng tích chọn chính xác 1 đáp án đúng (đã điền nội dung).");
      }
      if (qFormat === "MCQ_MULTI" && validCorrect.length < 1) {
        throw new Error("Vui lòng tích chọn ít nhất 1 đáp án đúng (đã điền nội dung).");
      }

      await accountRequest("admin/ai-questions", "POST", {
        questionText: qText.trim(),
        roleGroup: qRoleGroup.trim() || dom?.shortLabel || "Chuyên môn",
        domainId: qDomainId || undefined,
        subdomainId: qSubId || undefined,
        testId: qTestId || undefined,
        industry: dom?.code || "TECH_PRODUCT",
        level: qLevel,
        questionType: qType,
        questionFormat: qFormat,
        mcqOptions: isMcq ? cleanedOptions : undefined,
        mcqCorrectOptions: isMcq ? validCorrect : undefined,
        mcqExplanation: qMcqExplanation.trim() || undefined,
        intent: qIntent.trim() || undefined,
        answerFramework: isMcq ? undefined : qFramework.trim() || undefined,
        rubric: isMcq
          ? undefined
          : {
              below: qRubricBelow.trim() || undefined,
              meets: qRubricMeets.trim() || undefined,
              exceeds: qRubricExceeds.trim() || undefined,
            },
      });
      setQText("");
      setQIntent("");
      setQMcqOptions(defaultMcqOptions());
      setQMcqCorrect(["A"]);
      setQMcqExplanation("");
      setQRubricBelow("");
      setQRubricMeets("");
      setQRubricExceeds("");
      onFeedback("Đã thêm Câu hỏi vào Ngân hàng Luyện AI.");
      await loadData();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không thể thêm câu hỏi.");
    } finally {
      setBusy(false);
    }
  }

  async function updateQuestion(id: string, patch: Record<string, unknown>, msg: string) {
    setBusy(true);
    try {
      await accountRequest(`admin/ai-questions/${id}`, "PATCH", patch);
      onFeedback(msg);
      await loadData();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không thể cập nhật câu hỏi.");
    } finally {
      setBusy(false);
    }
  }

  async function saveGovernance(e: FormEvent) {
    e.preventDefault();
    if (!gov) return;
    setBusy(true);
    onError("");
    try {
      const saved = await accountRequest("admin/ai-governance", "PUT", {
        allowCompanyAiTests: false,
        aiEmergencyFallback: Boolean(gov.aiEmergencyFallback),
        requireEmailVerifiedForLlm: Boolean(gov.requireEmailVerifiedForLlm),
        strictManualOrgApproval: Boolean(gov.strictManualOrgApproval),
        maxHourlyLlmCalls: Number(gov.maxHourlyLlmCalls || 180),
        maxDailyLlmCalls: Number(gov.maxDailyLlmCalls || 1500),
      });
      setGov((prev) => ({ ...(prev || {}), ...saved }));
      onFeedback("Đã lưu chính sách kiểm soát & công tắc an toàn AI.");
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không lưu được chính sách AI.");
    } finally {
      setBusy(false);
    }
  }

  const testActiveDomain = domains.find((d) => d.id === testDomainId) || null;
  const qActiveDomain = domains.find((d) => d.id === qDomainId) || null;

  return (
    <section className="adm-panel">
      {!activeSubTab && (
      <div className="adm-filter-bar">
        {canTaxonomy && (
          <button
            type="button"
            className={`adm-pill-tab ${subTab === "taxonomy" ? "active" : ""}`}
            onClick={() => setSubTab("taxonomy")}
          >
            Lĩnh vực 2 tầng ({domains.length})
          </button>
        )}
        {canAiContent && (
          <>
            <button
              type="button"
              className={`adm-pill-tab ${subTab === "tests" ? "active" : ""}`}
              onClick={() => setSubTab("tests")}
            >
              Bài kiểm tra ({tests.length})
            </button>
            <button
              type="button"
              className={`adm-pill-tab ${subTab === "questions" ? "active" : ""}`}
              onClick={() => setSubTab("questions")}
            >
              Ngân hàng Câu hỏi ({questions.length})
            </button>
            <button
              type="button"
              className={`adm-pill-tab ${subTab === "history" ? "active" : ""}`}
              onClick={() => setSubTab("history")}
            >
              Lịch sử làm bài
              {historyData ? ` (${historyData.summary.totalAttempts})` : ""}
            </button>
          </>
        )}
        <button
          type="button"
          className={`adm-pill-tab ${subTab === "governance" ? "active" : ""}`}
          onClick={() => setSubTab("governance")}
        >
          Kiểm soát & Kill-Switch AI
        </button>
      </div>
      )}

      {/* SUBTAB 1: 2-TIER TAXONOMY */}
      {subTab === "taxonomy" && canTaxonomy && (
        <div className="adm-panel-body">
          <div className="adm-two-cols">
            <form onSubmit={addDomain} className="adm-form-card">
              <strong>+ Thêm Ngành lớn (Cấp 1)</strong>
              <input
                required
                placeholder="Mã ngành (VD: IT_TECH, LEGAL)"
                value={domCode}
                onChange={(e) => setDomCode(e.target.value)}
              />
              <input
                required
                placeholder="Tên đầy đủ (VD: Công nghệ thông tin & Phần mềm)"
                value={domName}
                onChange={(e) => setDomName(e.target.value)}
              />
              <input
                placeholder="Tên ngắn hiển thị chip (VD: IT / Công nghệ)"
                value={domShort}
                onChange={(e) => setDomShort(e.target.value)}
              />
              <button type="submit" className="adm-btn adm-btn-primary" disabled={busy}>
                Thêm Lĩnh vực lớn
              </button>
            </form>

            <form onSubmit={addSubdomain} className="adm-form-card">
              <strong>+ Thêm Đầu mục chuyên môn (Cấp 2)</strong>
              <select
                value={subDomainId}
                onChange={(e) => setSubDomainId(e.target.value)}
                required
              >
                <option value="">-- Chọn Ngành lớn --</option>
                {domains.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.code})
                  </option>
                ))}
              </select>
              <input
                required
                placeholder="Mã chuyên môn (VD: DEV_BE, BA, QA_QC)"
                value={subCode}
                onChange={(e) => setSubCode(e.target.value)}
              />
              <input
                required
                placeholder="Tên đầu mục (VD: Business Analyst (BA))"
                value={subName}
                onChange={(e) => setSubName(e.target.value)}
              />
              <button type="submit" className="adm-btn adm-btn-primary" disabled={busy}>
                Thêm Đầu mục nhỏ
              </button>
            </form>
          </div>

          <div style={{ display: "grid", gap: 10 }}>
            {domains.map((d) => (
              <div
                key={d.id}
                style={{
                  padding: 14,
                  borderRadius: 12,
                  border: "1px solid var(--line)",
                  opacity: d.isActive ? 1 : 0.6,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <div>
                    <strong>{d.name}</strong>{" "}
                    <code style={{ fontSize: 12 }}>{d.code}</code> ·{" "}
                    <span className="adm-sub">
                      {d.jobCount} tin · {d.questionCount} câu hỏi AI · {d.subdomains.length} đầu mục nhỏ
                    </span>
                  </div>
                  <button
                    type="button"
                    className="adm-btn adm-btn-ghost"
                    disabled={busy}
                    onClick={() => void toggleDomainActive(d)}
                  >
                    {d.isActive ? "Ẩn ngành" : "Kích hoạt lại"}
                  </button>
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
                  {d.subdomains.map((s) => (
                    <span
                      key={s.id}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "4px 10px",
                        borderRadius: 999,
                        fontSize: 12.5,
                        border: "1px solid var(--line)",
                        background: s.isActive ? "var(--surface-soft, rgba(148,163,184,0.08))" : "transparent",
                        textDecoration: s.isActive ? "none" : "line-through",
                      }}
                    >
                      {s.name}
                      <button
                        type="button"
                        onClick={() => void toggleSubdomainActive(s)}
                        style={{
                          border: "none",
                          background: "transparent",
                          cursor: "pointer",
                          fontSize: 11,
                          color: "var(--muted)",
                          padding: 0,
                        }}
                        title={s.isActive ? "Ẩn đầu mục" : "Bật đầu mục"}
                      >
                        {s.isActive ? "×" : "+"}
                      </button>
                    </span>
                  ))}
                  {!d.subdomains.length && (
                    <small className="adm-sub">Chưa có đầu mục nhỏ nào.</small>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SUBTAB 2: AI PRACTICE TESTS */}
      {subTab === "tests" && canAiContent && (
        <div className="adm-panel-body">
          <form onSubmit={createTest} className="adm-form-card">
            <strong>+ Tạo Bài kiểm tra chuyên môn (Hỗ trợ Trắc nghiệm tích chọn & Tự luận AI)</strong>
            <div className="adm-two-cols">
              <input
                required
                placeholder="Tên bài kiểm tra (VD: Trắc nghiệm kiến thức Backend Node.js & SQL)"
                value={testTitle}
                onChange={(e) => setTestTitle(e.target.value)}
              />
              <select
                value={testFormat}
                onChange={(e) => setTestFormat(e.target.value as "MCQ" | "ESSAY" | "MIXED")}
              >
                <option value="MCQ">Trắc nghiệm tích chọn (Chấm tức thì · 0 chi phí AI)</option>
                <option value="ESSAY">Tự luận (Chấm & nhận xét bằng AI)</option>
                <option value="MIXED">Kết hợp (Trắc nghiệm + Tự luận AI)</option>
              </select>
            </div>
            <div className="adm-two-cols">
              <select
                value={testDomainId}
                onChange={(e) => {
                  setTestDomainId(e.target.value);
                  setTestSubId("");
                }}
              >
                <option value="">-- Lĩnh vực lớn --</option>
                {domains.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <select
                value={testSubId}
                onChange={(e) => setTestSubId(e.target.value)}
                disabled={!testActiveDomain}
              >
                <option value="">-- Đầu mục chuyên môn --</option>
                {(testActiveDomain?.subdomains || []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 8 }}>
              <label style={{ fontSize: 12.5 }}>
                Cấp bậc
                <select
                  value={testLevel}
                  onChange={(e) => setTestLevel(e.target.value)}
                >
                  <option value="FRESHER">Fresher / Thực tập</option>
                  <option value="JUNIOR">Junior</option>
                  <option value="MID">Mid-Level</option>
                  <option value="SENIOR">Senior / Lead</option>
                  <option value="MANAGER">Manager</option>
                </select>
              </label>
              <label style={{ fontSize: 12.5 }}>
                Thời lượng (phút)
                <input
                  type="number"
                  min={5}
                  max={180}
                  value={testDuration}
                  onChange={(e) => setTestDuration(Number(e.target.value))}
                />
              </label>
              <label style={{ fontSize: 12.5 }}>
                Điểm đạt (/100)
                <input
                  type="number"
                  min={30}
                  max={100}
                  value={testPassScore}
                  onChange={(e) => setTestPassScore(Number(e.target.value))}
                />
              </label>
              <label style={{ fontSize: 12.5 }}>
                Số câu hỏi
                <input
                  type="number"
                  min={2}
                  max={30}
                  value={testLimit}
                  onChange={(e) => setTestLimit(Number(e.target.value))}
                />
              </label>
            </div>
            <textarea
              rows={2}
              placeholder="Mô tả mục tiêu đánh giá của bài kiểm tra…"
              value={testDesc}
              onChange={(e) => setTestDesc(e.target.value)}
            />

            {/* INLINE MANUAL QUESTION AUTHORING (ZERO AI GEN) */}
            <div
              style={{
                display: "grid",
                gap: 10,
                padding: 12,
                borderRadius: 10,
                border: "1px dashed var(--line)",
                background: "var(--surface-soft, rgba(148,163,184,0.05))",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                  flexWrap: "wrap",
                }}
              >
                <div>
                  <strong style={{ fontSize: 13 }}>
                    ✍️ Tự soạn hoặc nhập file đề soạn sẵn kiểu Azota ({testManualQuestions.length} câu · Không cần AI gen)
                  </strong>
                  <div className="adm-sub">
                    Hỗ trợ tải file Word (.docx) có <u>gạch chân</u> hoặc <span style={{ color: "#dc2626", fontWeight: 600 }}>bôi đỏ</span> đáp án đúng, file .txt (*A. / Đáp án: B), hoặc câu hỏi + trả lời mẫu sẵn.
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                  <label
                    className="adm-btn adm-btn-primary"
                    style={{ cursor: azotaBusy ? "wait" : "pointer", margin: 0 }}
                  >
                    {azotaBusy ? "Đang tách đề…" : "📄 Nhập file Word / TXT"}
                    <input
                      type="file"
                      accept=".docx,.txt,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                      style={{ display: "none" }}
                      disabled={azotaBusy}
                      onChange={(e) => {
                        const f = e.target.files?.[0] || null;
                        e.target.value = "";
                        void handleAzotaFileUpload(f);
                      }}
                    />
                  </label>
                  <a
                    href="/api/v1/interview/azota-template?format=docx"
                    download="mau-de-azota-hmb-life.docx"
                    className="adm-btn adm-btn-ghost"
                  >
                    ⬇ File mẫu Word (.docx)
                  </a>
                  <a
                    href="/api/v1/interview/azota-template?format=txt"
                    download="mau-de-azota-hmb-life.txt"
                    className="adm-btn adm-btn-ghost"
                  >
                    ⬇ File mẫu (.txt)
                  </a>
                  <button
                    type="button"
                    className="adm-btn adm-btn-ghost"
                    onClick={() => addInlineManualQuestion("MCQ_SINGLE")}
                  >
                    + Câu Trắc nghiệm
                  </button>
                  <button
                    type="button"
                    className="adm-btn adm-btn-ghost"
                    onClick={() => addInlineManualQuestion("ESSAY")}
                  >
                    + Câu Tự luận
                  </button>
                  <button
                    type="button"
                    className="adm-btn adm-btn-ghost"
                    onClick={() => setShowBulkPaste((v) => !v)}
                  >
                    Dán đề nhanh
                  </button>
                </div>
              </div>

              {azotaWarnings.length > 0 && (
                <div
                  style={{
                    padding: "8px 10px",
                    borderRadius: 8,
                    background: "rgba(245,158,11,0.12)",
                    border: "1px solid rgba(245,158,11,0.35)",
                    fontSize: 12,
                    color: "#b45309",
                  }}
                >
                  {azotaWarnings.map((w, i) => (
                    <div key={i}>• {w}</div>
                  ))}
                </div>
              )}

              {showBulkPaste && (
                <div style={{ display: "grid", gap: 6 }}>
                  <textarea
                    rows={6}
                    placeholder={`Dán đề trắc nghiệm hoặc hỏi đáp sẵn:\nCâu 1: Nội dung câu hỏi?\nA. Lựa chọn 1\n*B. Lựa chọn đúng (đánh dấu * hoặc ghi Đáp án: B)\nC. Lựa chọn 3\nD. Lựa chọn 4\nGiải thích: Lý do chọn B...\n\nCâu 2: Câu hỏi tự luận?\nTrả lời mẫu: Các ý chính cần đạt...`}
                    value={bulkManualLines}
                    onChange={(e) => setBulkManualLines(e.target.value)}
                  />
                  <div>
                    <button
                      type="button"
                      className="adm-btn adm-btn-primary"
                      disabled={azotaBusy}
                      onClick={() => void importBulkManualLines()}
                    >
                      {azotaBusy ? "Đang tách câu hỏi…" : "Tách tự động & chèn vào đề"}
                    </button>
                  </div>
                </div>
              )}

              {testManualQuestions.map((mq, idx) => (
                <div
                  key={mq.key}
                  style={{
                    padding: 10,
                    borderRadius: 9,
                    border: "1px solid var(--line)",
                    background: "var(--surface)",
                    display: "grid",
                    gap: 8,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                      flexWrap: "wrap",
                    }}
                  >
                    <strong style={{ fontSize: 12.5 }}>Câu #{idx + 1}</strong>
                    <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      <select
                        value={mq.questionFormat}
                        style={{ width: "auto", padding: "4px 8px", fontSize: 12 }}
                        onChange={(e) => {
                          const nextFmt = e.target.value as "MCQ_SINGLE" | "MCQ_MULTI" | "ESSAY";
                          setTestManualQuestions((prev) =>
                            prev.map((item) =>
                              item.key === mq.key
                                ? {
                                    ...item,
                                    questionFormat: nextFmt,
                                    mcqCorrectOptions:
                                      nextFmt === "MCQ_SINGLE" && item.mcqCorrectOptions.length > 1
                                        ? [item.mcqCorrectOptions[0]]
                                        : item.mcqCorrectOptions,
                                  }
                                : item,
                            ),
                          );
                        }}
                      >
                        <option value="MCQ_SINGLE">Trắc nghiệm (1 đáp án)</option>
                        <option value="MCQ_MULTI">Trắc nghiệm (Nhiều đáp án)</option>
                        <option value="ESSAY">Tự luận</option>
                      </select>
                      <button
                        type="button"
                        className="adm-btn adm-btn-ghost"
                        onClick={() =>
                          setTestManualQuestions((prev) => prev.filter((item) => item.key !== mq.key))
                        }
                      >
                        Xóa
                      </button>
                    </div>
                  </div>

                  <input
                    placeholder={`Nội dung câu hỏi #${idx + 1} *`}
                    value={mq.questionText}
                    onChange={(e) =>
                      setTestManualQuestions((prev) =>
                        prev.map((item) =>
                          item.key === mq.key ? { ...item, questionText: e.target.value } : item,
                        ),
                      )
                    }
                  />

                  {mq.questionFormat === "ESSAY" && (
                    <textarea
                      rows={2}
                      placeholder="Câu trả lời mẫu / Gợi ý chấm điểm (tùy chọn)…"
                      value={mq.sampleAnswer || ""}
                      onChange={(e) =>
                        setTestManualQuestions((prev) =>
                          prev.map((item) =>
                            item.key === mq.key
                              ? { ...item, sampleAnswer: e.target.value }
                              : item,
                          ),
                        )
                      }
                    />
                  )}

                  {mq.questionFormat !== "ESSAY" && (
                    <div style={{ display: "grid", gap: 6 }}>
                      {mq.mcqOptions.map((opt) => {
                        const checked = mq.mcqCorrectOptions.includes(opt.id);
                        return (
                          <div
                            key={opt.id}
                            style={{
                              display: "grid",
                              gridTemplateColumns: "auto 1fr",
                              gap: 6,
                              alignItems: "center",
                            }}
                          >
                            <label
                              className="adm-check-inline"
                              style={{
                                margin: 0,
                                padding: "4px 8px",
                                borderRadius: 6,
                                border: `1px solid ${checked ? "#10b981" : "var(--line)"}`,
                                background: checked ? "rgba(16,185,129,0.12)" : "transparent",
                              }}
                            >
                              <input
                                type={mq.questionFormat === "MCQ_SINGLE" ? "radio" : "checkbox"}
                                name={`inline-mcq-${mq.key}`}
                                checked={checked}
                                onChange={() =>
                                  setTestManualQuestions((prev) =>
                                    prev.map((item) => {
                                      if (item.key !== mq.key) return item;
                                      const nextCorrect =
                                        item.questionFormat === "MCQ_SINGLE"
                                          ? [opt.id]
                                          : item.mcqCorrectOptions.includes(opt.id)
                                            ? item.mcqCorrectOptions.filter((x) => x !== opt.id)
                                            : [...item.mcqCorrectOptions, opt.id].sort();
                                      return { ...item, mcqCorrectOptions: nextCorrect };
                                    }),
                                  )
                                }
                              />
                              <b>{opt.id}</b>
                            </label>
                            <input
                              placeholder={`Đáp án ${opt.id}…`}
                              value={opt.text}
                              onChange={(e) =>
                                setTestManualQuestions((prev) =>
                                  prev.map((item) =>
                                    item.key === mq.key
                                      ? {
                                          ...item,
                                          mcqOptions: item.mcqOptions.map((o) =>
                                            o.id === opt.id ? { ...o, text: e.target.value } : o,
                                          ),
                                        }
                                      : item,
                                  ),
                                )
                              }
                            />
                          </div>
                        );
                      })}
                      <input
                        placeholder="Giải thích đáp án (tùy chọn — hiện sau khi thí sinh nộp bài)…"
                        value={mq.mcqExplanation}
                        onChange={(e) =>
                          setTestManualQuestions((prev) =>
                            prev.map((item) =>
                              item.key === mq.key
                                ? { ...item, mcqExplanation: e.target.value }
                                : item,
                            ),
                          )
                        }
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div>
              <button type="submit" className="adm-btn adm-btn-primary" disabled={busy}>
                {testManualQuestions.length > 0
                  ? `Tạo đề thủ công (${testManualQuestions.length} câu)`
                  : "Tạo bài kiểm tra"}
              </button>
            </div>
          </form>

          <div className="adm-table-scroll">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Bài kiểm tra</th>
                  <th>Định dạng / Lĩnh vực</th>
                  <th>Cấu hình & Lượt làm</th>
                  <th>Trạng thái</th>
                  <th className="adm-col-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {tests.map((t) => {
                  const fmt = String(t.testFormat || "ESSAY").toUpperCase();
                  return (
                    <tr key={t.id}>
                      <td>
                        <div className="adm-cell-primary">
                          <strong>{t.title}</strong>
                          <span>{t.description || "Không có mô tả"}</span>
                        </div>
                      </td>
                      <td>
                        <span
                          className={`adm-status ${
                            fmt === "MCQ"
                              ? "adm-status-ok"
                              : fmt === "MIXED"
                                ? "adm-status-info"
                                : "adm-status-neutral"
                          }`}
                        >
                          {TEST_FORMAT_LABELS[fmt] || fmt}
                        </span>
                        <div className="adm-sub" style={{ marginTop: 4 }}>
                          {[t.domainName, t.subdomainName].filter(Boolean).join(" → ") || t.industry} · {t.level}
                        </div>
                      </td>
                      <td className="mono">
                        <div>
                          {t.durationMinutes}p · {t.questionLimit} câu (gắn {t.questionCount}
                          {t.mcqQuestionCount ? `, ${t.mcqQuestionCount} MCQ` : ""}) · Đạt ≥ {t.passScore}
                        </div>
                        <div className="adm-sub">
                          {formatDotNumber(t.attemptCount || 0)} lượt làm · Tỷ lệ đạt{" "}
                          <b>{t.passRatePct ?? 0}%</b>
                        </div>
                      </td>
                      <td>
                        <span
                          className={`adm-status ${
                            t.moderationStatus === "APPROVED" && t.isActive
                              ? "adm-status-ok"
                              : t.moderationStatus === "PENDING_REVIEW"
                                ? "adm-status-warn"
                                : "adm-status-err"
                          }`}
                        >
                          {!t.isActive ? "TẠM ẨN" : t.moderationStatus}
                        </span>
                      </td>
                      <td className="adm-col-right">
                        <div className="adm-actions">
                          <button
                            type="button"
                            className="adm-btn adm-btn-primary"
                            onClick={() => {
                              setAssignTarget({ id: t.id, title: t.title });
                              setAssignQuery("");
                              setAssignSelectedIds([]);
                              setAssignManualRecipients("");
                            }}
                          >
                            Giao đề
                          </button>
                          <button
                            type="button"
                            className="adm-btn adm-btn-ghost"
                            onClick={() => {
                              setHistTestId(t.id);
                              setSubTab("history");
                            }}
                          >
                            Lịch sử
                          </button>
                          <button
                            type="button"
                            className="adm-btn adm-btn-ghost"
                            onClick={() => {
                              setQTestId(t.id);
                              setQFilterTestId(t.id);
                              setQFormat(fmt === "ESSAY" ? "ESSAY" : "MCQ_SINGLE");
                              setSubTab("questions");
                            }}
                          >
                            + Câu hỏi
                          </button>
                          <button
                            type="button"
                            className="adm-btn adm-btn-ghost"
                            disabled={busy}
                            onClick={() =>
                              void updateTestStatus(
                                t.id,
                                { isActive: !t.isActive },
                                t.isActive ? "Đã tạm ẩn bài kiểm tra." : "Đã bật lại bài kiểm tra.",
                              )
                            }
                          >
                            {t.isActive ? "Tạm ẩn" : "Bật lại"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!tests.length && (
                  <tr>
                    <td colSpan={5} className="adm-empty-cell">
                      Chưa có bài kiểm tra nào.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* ASSIGN TEST TO USERS MODAL */}
          {assignTarget && (
            <div
              className="adm-modal-backdrop"
              role="dialog"
              aria-modal="true"
              aria-label="Giao đề kiểm tra cho thành viên"
              onClick={() => setAssignTarget(null)}
            >
              <form
                className="adm-modal"
                style={{ maxWidth: 620, display: "grid", gap: 12 }}
                onClick={(e) => e.stopPropagation()}
                onSubmit={submitAssignTest}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                  <div>
                    <h3 style={{ margin: 0 }}>Giao đề kiểm tra trực tiếp</h3>
                    <small className="adm-sub">Đề: <b>{assignTarget.title}</b></small>
                  </div>
                  <button
                    type="button"
                    className="adm-btn adm-btn-ghost"
                    onClick={() => setAssignTarget(null)}
                  >
                    Đóng ✕
                  </button>
                </div>

                <input
                  placeholder="Tìm thành viên theo tên, @username hoặc email…"
                  value={assignQuery}
                  onChange={(e) => setAssignQuery(e.target.value)}
                />

                <div
                  style={{
                    maxHeight: 200,
                    overflowY: "auto",
                    border: "1px solid var(--line)",
                    borderRadius: 10,
                    padding: 8,
                    display: "grid",
                    gap: 6,
                  }}
                >
                  {assignCandidates.map((u) => {
                    const picked = assignSelectedIds.includes(u.id);
                    return (
                      <label
                        key={u.id}
                        className="adm-check-inline"
                        style={{
                          margin: 0,
                          padding: "6px 8px",
                          borderRadius: 8,
                          background: picked ? "rgba(16,185,129,0.1)" : "transparent",
                          cursor: "pointer",
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={picked}
                          onChange={() =>
                            setAssignSelectedIds((prev) =>
                              prev.includes(u.id)
                                ? prev.filter((x) => x !== u.id)
                                : [...prev, u.id],
                            )
                          }
                        />
                        <span>
                          <strong>{u.fullName}</strong>{" "}
                          <small className="adm-sub">
                            {u.username ? `@${u.username} · ` : ""}
                            {u.email}
                          </small>
                        </span>
                      </label>
                    );
                  })}
                  {!assignCandidates.length && (
                    <small className="adm-sub">Không tìm thấy thành viên khớp từ khóa.</small>
                  )}
                </div>

                <textarea
                  rows={2}
                  placeholder="Hoặc nhập thêm email / @username (cách nhau bằng dấu phẩy hoặc xuống dòng)…"
                  value={assignManualRecipients}
                  onChange={(e) => setAssignManualRecipients(e.target.value)}
                />

                <div className="adm-two-cols">
                  <input
                    placeholder="Hạn hoàn thành (VD: 20/12/2026)"
                    value={assignDueDate}
                    onChange={(e) => setAssignDueDate(e.target.value)}
                  />
                  <input
                    placeholder="Lời nhắn / ghi chú giao đề…"
                    value={assignNote}
                    onChange={(e) => setAssignNote(e.target.value)}
                  />
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                  <button
                    type="button"
                    className="adm-btn adm-btn-ghost"
                    onClick={() => setAssignTarget(null)}
                  >
                    Hủy
                  </button>
                  <button type="submit" className="adm-btn adm-btn-primary" disabled={assignBusy}>
                    {assignBusy
                      ? "Đang gửi đề…"
                      : `Giao đề ngay (${assignSelectedIds.length} đã tích)`}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 3: AI QUESTION BANK (WITH MCQ OPTION BUILDER) */}
      {subTab === "questions" && canAiContent && (
        <div className="adm-panel-body">
          <form onSubmit={createQuestion} className="adm-form-card">
            <strong>+ Thêm Câu hỏi mới (Trắc nghiệm tích chọn hoặc Tự luận)</strong>
            <div className="adm-two-cols">
              <label style={{ fontSize: 12.5 }}>
                Dạng câu hỏi *
                <select
                  value={qFormat}
                  onChange={(e) => {
                    const next = e.target.value as "MCQ_SINGLE" | "MCQ_MULTI" | "ESSAY";
                    setQFormat(next);
                    if (next === "MCQ_SINGLE" && qMcqCorrect.length > 1) {
                      setQMcqCorrect([qMcqCorrect[0]]);
                    }
                  }}
                >
                  <option value="MCQ_SINGLE">Trắc nghiệm · Chọn 1 đáp án đúng (Radio)</option>
                  <option value="MCQ_MULTI">Trắc nghiệm · Chọn nhiều đáp án đúng (Checkbox)</option>
                  <option value="ESSAY">Tự luận (Chấm & nhận xét bằng AI)</option>
                </select>
              </label>
              <label style={{ fontSize: 12.5 }}>
                Gắn vào Bài kiểm tra
                <select
                  value={qTestId}
                  onChange={(e) => {
                    const tid = e.target.value;
                    setQTestId(tid);
                    const matched = tests.find((t) => t.id === tid);
                    if (matched) {
                      if (matched.domainId) setQDomainId(matched.domainId);
                      if (matched.subdomainId) setQSubId(matched.subdomainId);
                      if (matched.level) setQLevel(matched.level);
                      if (matched.testFormat === "MCQ") setQFormat("MCQ_SINGLE");
                      else if (matched.testFormat === "ESSAY") setQFormat("ESSAY");
                    }
                  }}
                >
                  <option value="">(Không gắn riêng bài kiểm tra)</option>
                  {tests.map((t) => (
                    <option key={t.id} value={t.id}>
                      [{TEST_FORMAT_LABELS[t.testFormat || "ESSAY"] || t.testFormat}] {t.title}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="adm-two-cols">
              <select
                value={qDomainId}
                onChange={(e) => {
                  setQDomainId(e.target.value);
                  setQSubId("");
                }}
              >
                <option value="">-- Lĩnh vực lớn --</option>
                {domains.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <select
                value={qSubId}
                onChange={(e) => setQSubId(e.target.value)}
                disabled={!qActiveDomain}
              >
                <option value="">-- Đầu mục chuyên môn --</option>
                {(qActiveDomain?.subdomains || []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
              <select value={qLevel} onChange={(e) => setQLevel(e.target.value)}>
                <option value="FRESHER">Fresher</option>
                <option value="JUNIOR">Junior</option>
                <option value="MID">Mid-Level</option>
                <option value="SENIOR">Senior</option>
                <option value="MANAGER">Manager</option>
              </select>
              <select value={qType} onChange={(e) => setQType(e.target.value)}>
                <option value="DOMAIN">Chuyên môn</option>
                <option value="BEHAVIORAL">Hành vi (STAR)</option>
                <option value="CASE">Tình huống</option>
                <option value="ROLEPLAY">Đóng vai</option>
                <option value="CULTURE">Văn hóa</option>
              </select>
              <input
                placeholder="Nhóm vai trò (VD: Backend DEV)"
                value={qRoleGroup}
                onChange={(e) => setQRoleGroup(e.target.value)}
              />
            </div>

            <textarea
              required
              minLength={qFormat === "ESSAY" ? 10 : 6}
              rows={3}
              placeholder="Nội dung câu hỏi *"
              value={qText}
              onChange={(e) => setQText(e.target.value)}
            />

            {/* INTERACTIVE MCQ OPTION BUILDER */}
            {qFormat !== "ESSAY" ? (
              <div
                style={{
                  display: "grid",
                  gap: 8,
                  padding: 12,
                  borderRadius: 10,
                  border: "1px dashed var(--line)",
                  background: "var(--surface-soft, rgba(148,163,184,0.05))",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <strong style={{ fontSize: 13 }}>
                    Các phương án trả lời ({qFormat === "MCQ_SINGLE" ? "Tích chọn 1 đáp án đúng" : "Tích chọn các đáp án đúng"})
                  </strong>
                  {qMcqOptions.length < 6 && (
                    <button
                      type="button"
                      className="adm-btn adm-btn-ghost"
                      onClick={addMcqOptionSlot}
                    >
                      + Thêm đáp án ({OPTION_LETTERS[qMcqOptions.length]})
                    </button>
                  )}
                </div>

                {qMcqOptions.map((opt) => {
                  const isChecked = qMcqCorrect.includes(opt.id);
                  return (
                    <div
                      key={opt.id}
                      style={{
                        display: "grid",
                        gridTemplateColumns: "auto 1fr auto",
                        gap: 8,
                        alignItems: "center",
                      }}
                    >
                      <label
                        className="adm-check-inline"
                        style={{
                          padding: "6px 10px",
                          borderRadius: 8,
                          border: `1px solid ${isChecked ? "#10b981" : "var(--line)"}`,
                          background: isChecked ? "rgba(16,185,129,0.12)" : "transparent",
                          cursor: "pointer",
                          fontWeight: 700,
                          margin: 0,
                        }}
                        title="Đánh dấu là đáp án đúng"
                      >
                        <input
                          type={qFormat === "MCQ_SINGLE" ? "radio" : "checkbox"}
                          name="mcq-correct-option"
                          checked={isChecked}
                          onChange={() => toggleCorrectOption(opt.id)}
                        />
                        <span>{opt.id}</span>
                      </label>
                      <input
                        placeholder={`Nhập nội dung đáp án ${opt.id}…`}
                        value={opt.text}
                        onChange={(e) =>
                          setQMcqOptions((prev) =>
                            prev.map((o) =>
                              o.id === opt.id ? { ...o, text: e.target.value } : o,
                            ),
                          )
                        }
                      />
                      {qMcqOptions.length > 2 && (
                        <button
                          type="button"
                          className="adm-btn adm-btn-ghost"
                          title="Xóa phương án này"
                          onClick={() => removeMcqOptionSlot(opt.id)}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  );
                })}

                <textarea
                  rows={2}
                  placeholder="Giải thích đáp án đúng (chỉ hiển thị sau khi thí sinh nộp bài)…"
                  value={qMcqExplanation}
                  onChange={(e) => setQMcqExplanation(e.target.value)}
                />
              </div>
            ) : (
              <>
                <div className="adm-two-cols">
                  <input
                    placeholder="Mục đích đánh giá (Intent)"
                    value={qIntent}
                    onChange={(e) => setQIntent(e.target.value)}
                  />
                  <input
                    placeholder="Khung gợi ý trả lời (Framework)"
                    value={qFramework}
                    onChange={(e) => setQFramework(e.target.value)}
                  />
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 8 }}>
                  <input
                    placeholder="Rubric Chưa đạt (Below)"
                    value={qRubricBelow}
                    onChange={(e) => setQRubricBelow(e.target.value)}
                  />
                  <input
                    placeholder="Rubric Đạt chuẩn (Meets)"
                    value={qRubricMeets}
                    onChange={(e) => setQRubricMeets(e.target.value)}
                  />
                  <input
                    placeholder="Rubric Xuất sắc (Exceeds)"
                    value={qRubricExceeds}
                    onChange={(e) => setQRubricExceeds(e.target.value)}
                  />
                </div>
              </>
            )}

            <div>
              <button type="submit" className="adm-btn adm-btn-primary" disabled={busy}>
                Thêm câu hỏi vào Ngân hàng
              </button>
            </div>
          </form>

          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span className="adm-sub">Lọc câu hỏi:</span>
            <select
              value={qFilterDomain}
              onChange={(e) => setQFilterDomain(e.target.value)}
              style={{ width: "auto" }}
            >
              <option value="">Tất cả lĩnh vực</option>
              {domains.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <select
              value={qFilterTestId}
              onChange={(e) => setQFilterTestId(e.target.value)}
              style={{ width: "auto" }}
            >
              <option value="">Tất cả bài kiểm tra</option>
              {tests.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </div>

          <div className="adm-table-scroll">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Câu hỏi</th>
                  <th>Dạng / Đáp án</th>
                  <th>Lĩnh vực / Bài test</th>
                  <th>Trạng thái</th>
                  <th className="adm-col-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {questions.slice(0, 80).map((q) => {
                  const qf = String(q.questionFormat || "ESSAY").toUpperCase();
                  return (
                    <tr key={q.id}>
                      <td className="adm-col-wide">
                        <div className="adm-cell-primary">
                          <strong>{q.questionText}</strong>
                          <span>{q.roleGroup} · {q.questionType} · {q.level}</span>
                        </div>
                      </td>
                      <td>
                        <span
                          className={`adm-status ${
                            qf === "ESSAY" ? "adm-status-neutral" : "adm-status-ok"
                          }`}
                        >
                          {QUESTION_FORMAT_LABELS[qf] || qf}
                        </span>
                        {qf !== "ESSAY" && Array.isArray(q.mcqCorrectOptions) && (
                          <div className="adm-sub" style={{ marginTop: 4 }}>
                            Đáp án đúng: <b>{q.mcqCorrectOptions.join(", ")}</b> (
                            {Array.isArray(q.mcqOptions) ? q.mcqOptions.length : 0} phương án)
                          </div>
                        )}
                      </td>
                      <td>
                        {[q.domainName || q.industry, q.subdomainName].filter(Boolean).join(" → ")}
                        {q.testTitle && <div className="adm-sub">Đề: {q.testTitle}</div>}
                      </td>
                      <td>
                        <span
                          className={`adm-status ${
                            q.moderationStatus === "APPROVED" && q.isActive
                              ? "adm-status-ok"
                              : q.moderationStatus === "PENDING_REVIEW"
                                ? "adm-status-warn"
                                : "adm-status-err"
                          }`}
                        >
                          {!q.isActive ? "ĐÃ ẨN" : q.moderationStatus}
                        </span>
                      </td>
                      <td className="adm-col-right">
                        <div className="adm-actions">
                          <button
                            type="button"
                            className="adm-btn adm-btn-ghost"
                            disabled={busy}
                            onClick={() =>
                              void updateQuestion(
                                q.id,
                                { isActive: !q.isActive },
                                q.isActive ? "Đã ẩn câu hỏi." : "Đã bật lại câu hỏi.",
                              )
                            }
                          >
                            {q.isActive ? "Ẩn" : "Bật"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUBTAB 4: ADMIN TEST ATTEMPTS HISTORY (REQ-02) */}
      {subTab === "history" && canAiContent && (
        <div className="adm-panel-body">
          {/* KPI Cards */}
          <div className="adm-kpi-grid">
            <div className="adm-kpi-card">
              <span>Tổng lượt làm bài</span>
              <strong>{formatDotNumber(historyData?.summary.totalAttempts || 0)}</strong>
              <small>
                {formatDotNumber(historyData?.summary.completedAttempts || 0)} hoàn thành ·{" "}
                {formatDotNumber(historyData?.summary.inProgressAttempts || 0)} đang làm
              </small>
            </div>
            <div className="adm-kpi-card">
              <span>Số người tham gia</span>
              <strong>{formatDotNumber(historyData?.summary.uniqueUsers || 0)}</strong>
              <small>Thành viên duy nhất làm bài kiểm tra</small>
            </div>
            <div className="adm-kpi-card">
              <span>Điểm trung bình</span>
              <strong>{historyData?.summary.avgScore ?? 0}/100</strong>
              <small>Tính trên các lượt đã nộp bài</small>
            </div>
            <div className="adm-kpi-card">
              <span>Tỷ lệ Đạt chuẩn</span>
              <strong style={{ color: "#059669" }}>
                {historyData?.summary.passRatePct ?? 0}%
              </strong>
              <small>
                {formatDotNumber(historyData?.summary.passedAttempts || 0)} lượt vượt điểm đạt
              </small>
            </div>
          </div>

          {/* Filter & Action Toolbar */}
          <div
            style={{
              display: "flex",
              gap: 8,
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <select
                value={histTestId}
                onChange={(e) => setHistTestId(e.target.value)}
                style={{ width: "auto", minWidth: 180 }}
              >
                <option value="">Tất cả bài kiểm tra</option>
                {tests.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
              <select
                value={histResult}
                onChange={(e) => setHistResult(e.target.value)}
                style={{ width: "auto" }}
              >
                <option value="">Mọi kết quả</option>
                <option value="PASS">Đạt chuẩn</option>
                <option value="FAIL">Chưa đạt</option>
                <option value="IN_PROGRESS">Đang làm dở</option>
              </select>
              <input
                placeholder="Tìm tên, email, tên đề…"
                value={histSearch}
                onChange={(e) => setHistSearch(e.target.value)}
                style={{ width: 210 }}
              />
            </div>

            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button
                type="button"
                className={`adm-pill-tab ${histViewMode === "attempts" ? "active" : ""}`}
                onClick={() => setHistViewMode("attempts")}
              >
                Từng lượt làm ({historyData?.items.length || 0})
              </button>
              <button
                type="button"
                className={`adm-pill-tab ${histViewMode === "users" ? "active" : ""}`}
                onClick={() => setHistViewMode("users")}
              >
                Theo thí sinh ({historyData?.userLeaderboard.length || 0})
              </button>
              <button
                type="button"
                className="adm-btn adm-btn-ghost"
                disabled={!historyData || busy}
                onClick={exportHistoryCsv}
              >
                Xuất CSV
              </button>
            </div>
          </div>

          {histViewMode === "attempts" ? (
            <div className="adm-table-scroll">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>Thí sinh</th>
                    <th>Bài kiểm tra</th>
                    <th>Lần làm</th>
                    <th>Điểm số</th>
                    <th>Kết quả</th>
                    <th>Thời gian</th>
                    <th className="adm-col-right">Chi tiết</th>
                  </tr>
                </thead>
                <tbody>
                  {(historyData?.items || []).map((row) => (
                    <tr key={row.id}>
                      <td>
                        <div className="adm-cell-primary">
                          <strong>{row.fullName}</strong>
                          <span>
                            {row.username ? `@${row.username} · ` : ""}
                            {row.email}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className="adm-cell-primary">
                          <strong>{row.testTitle}</strong>
                          <span>
                            {TEST_FORMAT_LABELS[row.testFormat] || row.testFormat} ·{" "}
                            {row.answeredTurns}/{row.totalTurns} câu
                          </span>
                        </div>
                      </td>
                      <td className="mono">#{row.attemptNumber}</td>
                      <td className="mono">
                        <strong>
                          {row.overallScore !== null ? `${row.overallScore}/100` : "—"}
                        </strong>
                        <div className="adm-sub">Đạt ≥ {row.passScore}</div>
                      </td>
                      <td>
                        <span
                          className={`adm-status ${
                            row.resultCode === "PASS"
                              ? "adm-status-ok"
                              : row.resultCode === "FAIL"
                                ? "adm-status-err"
                                : "adm-status-warn"
                          }`}
                        >
                          {row.resultCode === "PASS"
                            ? "Đạt chuẩn"
                            : row.resultCode === "FAIL"
                              ? "Chưa đạt"
                              : "Đang làm"}
                        </span>
                      </td>
                      <td>
                        <div>{formatDateTime(row.createdAt)}</div>
                        <div className="adm-sub">{formatDurationSec(row.durationSeconds)}</div>
                      </td>
                      <td className="adm-col-right">
                        <button
                          type="button"
                          className="adm-btn adm-btn-ghost"
                          disabled={detailLoading}
                          onClick={() => void openAttemptDetail(row.id)}
                        >
                          Xem bài làm
                        </button>
                      </td>
                    </tr>
                  ))}
                  {(!historyData || !historyData.items.length) && (
                    <tr>
                      <td colSpan={7} className="adm-empty-cell">
                        Chưa có lượt làm bài kiểm tra nào khớp bộ lọc.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="adm-table-scroll">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>Thí sinh</th>
                    <th>Tổng lượt làm</th>
                    <th>Số đề Đạt / Đã làm</th>
                    <th>Điểm TB</th>
                    <th>Điểm cao nhất</th>
                    <th>Lần làm gần nhất</th>
                  </tr>
                </thead>
                <tbody>
                  {(historyData?.userLeaderboard || []).map((u) => (
                    <tr key={u.userId}>
                      <td>
                        <div className="adm-cell-primary">
                          <strong>{u.fullName}</strong>
                          <span>
                            {u.username ? `@${u.username} · ` : ""}
                            {u.email}
                          </span>
                        </div>
                      </td>
                      <td className="mono">
                        <strong>{u.totalAttempts}</strong> ({u.completedAttempts} hoàn thành)
                      </td>
                      <td className="mono">
                        <strong style={{ color: "#059669" }}>{u.distinctTestsPassed}</strong> /{" "}
                        {u.distinctTestsAttempted} đề
                      </td>
                      <td className="mono">
                        <strong>{u.avgScore}/100</strong>
                      </td>
                      <td className="mono">{u.bestScore}/100</td>
                      <td>{formatDateTime(u.lastAttemptAt)}</td>
                    </tr>
                  ))}
                  {(!historyData || !historyData.userLeaderboard.length) && (
                    <tr>
                      <td colSpan={6} className="adm-empty-cell">
                        Chưa có dữ liệu thí sinh làm bài.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* ATTEMPT DETAIL MODAL */}
          {attemptDetail && (
            <div
              className="adm-modal-backdrop"
              role="dialog"
              aria-modal="true"
              aria-label="Chi tiết bài làm kiểm tra"
              onClick={() => setAttemptDetail(null)}
            >
              <div
                className="adm-modal"
                style={{ maxWidth: 760, maxHeight: "88vh", overflowY: "auto" }}
                onClick={(e) => e.stopPropagation()}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: 12,
                    marginBottom: 14,
                  }}
                >
                  <div>
                    <h3 style={{ margin: 0 }}>{attemptDetail.session.testTitle}</h3>
                    <p className="adm-sub" style={{ margin: "4px 0 0" }}>
                      Thí sinh: <b>{attemptDetail.session.fullName}</b> ({attemptDetail.session.email}) ·{" "}
                      Điểm: <b>{attemptDetail.session.overallScore ?? "—"}/100</b> (Chuẩn ≥{" "}
                      {attemptDetail.session.passScore}) ·{" "}
                      <strong
                        style={{
                          color: attemptDetail.session.passed ? "#059669" : "#dc2626",
                        }}
                      >
                        {attemptDetail.session.passed ? "ĐẠT CHUẨN" : "CHƯA ĐẠT"}
                      </strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    className="adm-btn adm-btn-ghost"
                    onClick={() => setAttemptDetail(null)}
                  >
                    Đóng ✕
                  </button>
                </div>

                <div style={{ display: "grid", gap: 12 }}>
                  {attemptDetail.turns.map((t) => {
                    const isMcq =
                      t.questionFormat === "MCQ_SINGLE" || t.questionFormat === "MCQ_MULTI";
                    const selected: string[] = Array.isArray(t.selectedOptions)
                      ? t.selectedOptions
                      : [];
                    const correct: string[] = Array.isArray(t.mcqCorrectOptions)
                      ? t.mcqCorrectOptions
                      : [];
                    return (
                      <div
                        key={t.id}
                        style={{
                          padding: 12,
                          borderRadius: 10,
                          border: "1px solid var(--line)",
                          display: "grid",
                          gap: 6,
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                          <strong>
                            Câu {t.turnOrder}: {t.questionText}
                          </strong>
                          <span
                            className={`adm-status ${
                              typeof t.score === "number" && t.score >= 70
                                ? "adm-status-ok"
                                : "adm-status-err"
                            }`}
                          >
                            {typeof t.score === "number" ? `${t.score}/100` : "Chưa nộp"}
                          </span>
                        </div>

                        {isMcq && Array.isArray(t.mcqOptions) ? (
                          <div style={{ display: "grid", gap: 4, fontSize: 13 }}>
                            {t.mcqOptions.map((opt: any) => {
                              const id = String(opt.id).toUpperCase();
                              const picked = selected.includes(id);
                              const ok = correct.includes(id);
                              return (
                                <div
                                  key={id}
                                  style={{
                                    padding: "5px 9px",
                                    borderRadius: 6,
                                    background: ok
                                      ? "rgba(16,185,129,0.12)"
                                      : picked
                                        ? "rgba(239,68,68,0.1)"
                                        : "transparent",
                                    border: `1px solid ${
                                      ok
                                        ? "rgba(16,185,129,0.45)"
                                        : picked
                                          ? "rgba(239,68,68,0.4)"
                                          : "var(--line)"
                                    }`,
                                  }}
                                >
                                  <b>{id}.</b> {opt.text}{" "}
                                  {picked && <strong> [Thí sinh chọn]</strong>}
                                  {ok && <strong style={{ color: "#059669" }}> ✓ Đáp án đúng</strong>}
                                </div>
                              );
                            })}
                            {t.mcqExplanation && (
                              <small className="adm-sub">Giải thích: {t.mcqExplanation}</small>
                            )}
                          </div>
                        ) : (
                          <div style={{ fontSize: 13 }}>
                            <div>
                              <strong>Bài làm:</strong> {t.userAnswer || "(Chưa trả lời)"}
                            </div>
                            {t.evaluation?.summary && (
                              <div className="adm-sub" style={{ marginTop: 4 }}>
                                <strong>Nhận xét AI:</strong> {t.evaluation.summary}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 5: AI GOVERNANCE & KILL-SWITCH */}
      {subTab === "governance" && gov && (
        <div className="adm-panel-body">
          <form
            onSubmit={saveGovernance}
            className="adm-stack"
            style={{ maxWidth: 820 }}
          >
            <div className="adm-form-card">
              <strong>Công tắc Điều hành Toàn sàn & Phòng thủ Hậu-Bypass (Admin Nguồn)</strong>
              <div style={{ fontSize: 13, color: "var(--muted)" }}>
                Ngân sách LLM trực tiếp: <b>{gov.budgetLive?.hourCount || 0}</b>/{gov.maxHourlyLlmCalls} lượt/giờ ·{" "}
                <b>{gov.budgetLive?.dayCount || 0}</b>/{gov.maxDailyLlmCalls} lượt/ngày.
              </div>

              <div
                role="note"
                style={{
                  padding: "11px 14px",
                  borderRadius: 10,
                  border: "1px solid color-mix(in srgb, var(--accent) 32%, var(--line))",
                  background: "color-mix(in srgb, var(--accent) 8%, var(--surface))",
                  fontSize: 13,
                  lineHeight: 1.5,
                }}
              >
                <strong>Chính sách Độc quyền Bộ câu hỏi &amp; Bài kiểm tra AI (Đã khóa cố định):</strong>{" "}
                Chỉ Quản trị viên HMB Life được phép thêm và phát hành bộ câu hỏi / đề kiểm tra Luyện AI.
                Doanh nghiệp không thể tự đăng tải — mọi bộ đề riêng của đối tác phải qua xác thực pháp lý và ký hợp tác chính thức với HMB Life.
              </div>

              <label className="adm-check-inline">
                <input
                  type="checkbox"
                  disabled={!canGovernance}
                  checked={Boolean(gov.aiEmergencyFallback)}
                  onChange={(e) =>
                    setGov((p) => (p ? { ...p, aiEmergencyFallback: e.target.checked } : p))
                  }
                />
                <span style={{ color: gov.aiEmergencyFallback ? "#dc2626" : undefined, fontWeight: 600 }}>
                  KILL-SWITCH KHẨN CẤP: Chuyển toàn bộ chấm điểm Luyện AI sang Local Rubric (ngắt gọi API LLM khi có sự cố/tấn công)
                </span>
              </label>

              <label className="adm-check-inline">
                <input
                  type="checkbox"
                  disabled={!canGovernance}
                  checked={Boolean(gov.requireEmailVerifiedForLlm)}
                  onChange={(e) =>
                    setGov((p) => (p ? { ...p, requireEmailVerifiedForLlm: e.target.checked } : p))
                  }
                />
                <span>
                  Chỉ cho tài khoản đã xác minh Email sử dụng chấm điểm LLM (tài khoản mới dùng chấm Local Rubric miễn phí)
                </span>
              </label>

              <label className="adm-check-inline">
                <input
                  type="checkbox"
                  disabled={!canGovernance}
                  checked={Boolean(gov.strictManualOrgApproval)}
                  onChange={(e) =>
                    setGov((p) => (p ? { ...p, strictManualOrgApproval: e.target.checked } : p))
                  }
                />
                <span>
                  Chế độ khẩn cấp: Bắt buộc Admin duyệt thủ công mọi doanh nghiệp mới (tắt chế độ đăng tin nhanh 60s)
                </span>
              </label>

              <div className="adm-two-cols">
                <label style={{ fontSize: 13 }}>
                  Trần gọi LLM mỗi giờ (Circuit Breaker)
                  <DotNumberInput
                    disabled={!canGovernance}
                    value={gov.maxHourlyLlmCalls}
                    onValueChange={(num) =>
                      setGov((p) => (p ? { ...p, maxHourlyLlmCalls: Math.max(0, num ?? 0) } : p))
                    }
                  />
                </label>
                <label style={{ fontSize: 13 }}>
                  Trần gọi LLM mỗi ngày (Circuit Breaker)
                  <DotNumberInput
                    disabled={!canGovernance}
                    value={gov.maxDailyLlmCalls}
                    onValueChange={(num) =>
                      setGov((p) => (p ? { ...p, maxDailyLlmCalls: Math.max(0, num ?? 0) } : p))
                    }
                  />
                </label>
              </div>

              {canGovernance ? (
                <div>
                  <button type="submit" className="adm-btn adm-btn-primary" disabled={busy}>
                    Lưu chính sách Kiểm soát AI
                  </button>
                </div>
              ) : (
                <small className="adm-sub">
                  Chỉ Admin Nguồn (SYSTEM_SETTINGS / AI_CONFIG) mới có quyền thay đổi công tắc này.
                </small>
              )}
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
