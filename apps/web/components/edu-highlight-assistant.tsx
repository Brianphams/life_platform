"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import {
  ArrowCounterClockwise,
  BookmarkSimple,
  ChatCircleDots,
  CheckCircle,
  Copy,
  HighlighterCircle,
  Lightbulb,
  PaperPlaneRight,
  Sparkle,
  StopCircle,
  TextAa,
  Trash,
  X,
} from "@phosphor-icons/react";
import { accountRequest, accountSsePost } from "../lib/account";
import type { NodeProgressState } from "./knowledge-tree-view";

export type StudyHighlightRecord = {
  id: string;
  courseId: string;
  slideId?: string | null;
  nodeId?: string | null;
  selectedText: string;
  color: "YELLOW" | "GREEN" | "RED" | "BLUE";
  actionType: string;
  userQuestion?: string | null;
  aiAnswer?: string | null;
  note?: string | null;
  createdAt?: string;
};

export type HighlightAskAction =
  | "EXPLAIN"
  | "EXAMPLE"
  | "SIMPLIFY"
  | "ASK"
  | "QUIZ_CHECK";

type StreamTurn = {
  id: string;
  action: HighlightAskAction;
  selectedText: string;
  question: string;
  answer: string;
  streaming: boolean;
  stopped?: boolean;
  followUpSuggestions: string[];
  citedSlideId: string;
  citedSlideTitle: string;
  source: "AI" | "FALLBACK";
  model?: string;
  cached?: boolean;
  cacheLayer?: string;
};

/**
 * Renders inline <mark> highlights inside Slide text for saved StudyHighlightRecords.
 * Clicking a highlighted phrase re-opens its saved explanation/note immediately.
 */
export function renderTextWithHighlights(
  text: string,
  highlights: StudyHighlightRecord[] | undefined,
  onClickHighlight?: (hl: StudyHighlightRecord) => void,
): ReactNode {
  if (!text || !highlights || highlights.length === 0) return text;
  const candidates = highlights
    .filter((h) => h.selectedText && h.selectedText.trim().length >= 3)
    .sort((a, b) => b.selectedText.length - a.selectedText.length);
  if (candidates.length === 0) return text;

  const lower = text.toLowerCase();
  type MatchRange = { start: number; end: number; hl: StudyHighlightRecord };
  const ranges: MatchRange[] = [];

  for (const hl of candidates) {
    const needle = hl.selectedText.trim().toLowerCase();
    const pos = lower.indexOf(needle);
    if (pos < 0) continue;
    const end = pos + needle.length;
    const overlaps = ranges.some((r) => pos < r.end && end > r.start);
    if (!overlaps) {
      ranges.push({ start: pos, end, hl });
    }
  }

  if (ranges.length === 0) return text;
  ranges.sort((a, b) => a.start - b.start);

  const nodes: ReactNode[] = [];
  let cursor = 0;
  for (let i = 0; i < ranges.length; i++) {
    const r = ranges[i];
    if (r.start > cursor) {
      nodes.push(text.slice(cursor, r.start));
    }
    const piece = text.slice(r.start, r.end);
    nodes.push(
      <mark
        key={`${r.hl.id}-${i}`}
        className={`edu-hl-mark is-${r.hl.color.toLowerCase()}`}
        title={
          r.hl.aiAnswer
            ? "Bấm để xem lại giải thích AI & ghi chú"
            : "Bấm để xem ghi chú highlight"
        }
        onClick={(ev) => {
          ev.stopPropagation();
          onClickHighlight?.(r.hl);
        }}
      >
        {piece}
      </mark>,
    );
    cursor = r.end;
  }
  if (cursor < text.length) {
    nodes.push(text.slice(cursor));
  }
  return nodes;
}

/**
 * Safe inline markdown formatter (bold + inline code) using pure React elements (zero innerHTML).
 */
function renderInlineTokens(line: string, keyPrefix: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;
  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      parts.push(line.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(<strong key={`${keyPrefix}-b-${idx}`}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code key={`${keyPrefix}-c-${idx}`} className="edu-qa-code">
          {token.slice(1, -1)}
        </code>,
      );
    }
    lastIndex = match.index + token.length;
    idx++;
  }
  if (lastIndex < line.length) {
    parts.push(line.slice(lastIndex));
  }
  return parts;
}

function StreamingMarkdown({
  text,
  streaming,
}: {
  text: string;
  streaming: boolean;
}) {
  const lines = text.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keySuffix: number) => {
    if (!listItems.length) return;
    blocks.push(
      <ul key={`ul-${keySuffix}`} className="edu-qa-list">
        {listItems.map((item, i) => (
          <li key={i}>{renderInlineTokens(item, `li-${keySuffix}-${i}`)}</li>
        ))}
      </ul>,
    );
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList(idx);
      return;
    }
    if (/^[-*•]\s+/.test(trimmed)) {
      listItems.push(trimmed.replace(/^[-*•]\s+/, ""));
      return;
    }
    flushList(idx);
    if (/^#{1,3}\s+/.test(trimmed)) {
      blocks.push(
        <h4 key={`h-${idx}`} className="edu-qa-heading">
          {renderInlineTokens(trimmed.replace(/^#{1,3}\s+/, ""), `h-${idx}`)}
        </h4>,
      );
      return;
    }
    if (/^\*\*[^*]+\*\*:?$/.test(trimmed)) {
      blocks.push(
        <h4 key={`sh-${idx}`} className="edu-qa-heading">
          {trimmed.replace(/^\*\*|\*\*:?$/g, "")}
        </h4>,
      );
      return;
    }
    blocks.push(
      <p key={`p-${idx}`} className="edu-qa-para">
        {renderInlineTokens(trimmed, `p-${idx}`)}
      </p>,
    );
  });
  flushList(lines.length);

  return (
    <div className="edu-qa-markdown">
      {blocks.length > 0 ? (
        blocks
      ) : streaming ? (
        <p className="edu-qa-para edu-qa-thinking">Đang phân tích ngữ cảnh Slide…</p>
      ) : null}
      {streaming && <span className="edu-qa-cursor" aria-hidden="true" />}
    </div>
  );
}

const ACTION_LABELS: Record<HighlightAskAction, string> = {
  EXPLAIN: "Giải thích",
  EXAMPLE: "Ví dụ thực tế",
  SIMPLIFY: "Đơn giản hóa",
  ASK: "Hỏi trực tiếp",
  QUIZ_CHECK: "Tự kiểm nhanh",
};

const DEFAULT_PROMPTS: Record<HighlightAskAction, string> = {
  EXPLAIN: "Giải thích bản chất đoạn vừa bôi",
  EXAMPLE: "Cho ví dụ thực tế cho đoạn này",
  SIMPLIFY: "Đơn giản hóa lại cho dễ hiểu",
  ASK: "Hỏi AI về nội dung này",
  QUIZ_CHECK: "Tạo câu hỏi tự kiểm nhanh",
};

const COLOR_OPTIONS: Array<{
  code: StudyHighlightRecord["color"];
  label: string;
  hex: string;
}> = [
  { code: "YELLOW", label: "Vàng · Ghi nhớ", hex: "#eab308" },
  { code: "GREEN", label: "Xanh · Đã rõ", hex: "#10b981" },
  { code: "RED", label: "Đỏ · Cần ôn lại", hex: "#ef4444" },
  { code: "BLUE", label: "Lam · Tham khảo", hex: "#0284c7" },
];

type Props = {
  courseId: string;
  activeSlideId?: string | null;
  activeSlideTitle?: string;
  activeSlideOrder?: number;
  totalSlides?: number;
  activeNodeId?: string | null;
  containerRef: RefObject<HTMLElement | null>;
  highlights: StudyHighlightRecord[];
  activeInspectHighlight: StudyHighlightRecord | null;
  panelOpen: boolean;
  onOpenPanel: () => void;
  onClosePanel: () => void;
  onClearInspectHighlight: () => void;
  onHighlightsChanged: (
    next: StudyHighlightRecord[],
    nodeStates?: Record<string, NodeProgressState>,
  ) => void;
};

export function EduHighlightAssistant({
  courseId,
  activeSlideId,
  activeSlideTitle,
  activeSlideOrder,
  totalSlides,
  activeNodeId,
  containerRef,
  highlights,
  activeInspectHighlight,
  panelOpen,
  onOpenPanel,
  onClosePanel,
  onClearInspectHighlight,
  onHighlightsChanged,
}: Props) {
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const threadScrollRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Floating selection toolbar state
  const [selectionBox, setSelectionBox] = useState<{
    text: string;
    context: string;
    top: number;
    left: number;
    flipped: boolean;
  } | null>(null);
  const [inlineAskOpen, setInlineAskOpen] = useState(false);
  const [inlineAskText, setInlineAskText] = useState("");

  // Docked Streaming Q&A Side Panel state
  const [stagedSnippet, setStagedSnippet] = useState("");
  const [stagedContext, setStagedContext] = useState("");
  const [turns, setTurns] = useState<StreamTurn[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [panelError, setPanelError] = useState("");
  const [composerInput, setComposerInput] = useState("");

  // Save highlight state (targets latest highlighted snippet or stagedSnippet)
  const [saveBoxOpen, setSaveBoxOpen] = useState(false);
  const [saveColor, setSaveColor] = useState<StudyHighlightRecord["color"]>("YELLOW");
  const [saveNote, setSaveNote] = useState("");
  const [savingHl, setSavingHl] = useState(false);
  const [savedNotice, setSavedNotice] = useState("");
  const [copiedId, setCopiedId] = useState("");

  const clearSelectionToolbar = useCallback(() => {
    setSelectionBox(null);
    setInlineAskOpen(false);
    setInlineAskText("");
  }, []);

  // Cancel stream cleanly on unmount or course change
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, [courseId]);

  // Smoothly auto-scroll thread as tokens stream in
  useEffect(() => {
    const el = threadScrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distanceFromBottom < 220 || streaming) {
      threadEndRef.current?.scrollIntoView({ behavior: "auto", block: "end" });
    }
  }, [turns, streaming]);

  // Re-open side panel with saved highlight when user clicks <mark> or notebook card
  useEffect(() => {
    if (!activeInspectHighlight) return;
    setStagedSnippet(activeInspectHighlight.selectedText);
    setStagedContext("");
    setSaveColor(activeInspectHighlight.color);
    setSaveNote(activeInspectHighlight.note || "");
    setPanelError("");
    setSavedNotice("");
    setSaveBoxOpen(true);
    if (activeInspectHighlight.aiAnswer) {
      setTurns([
        {
          id: activeInspectHighlight.id,
          action:
            (activeInspectHighlight.actionType as HighlightAskAction) || "EXPLAIN",
          selectedText: activeInspectHighlight.selectedText,
          question:
            activeInspectHighlight.userQuestion ||
            DEFAULT_PROMPTS[
              (activeInspectHighlight.actionType as HighlightAskAction) || "EXPLAIN"
            ],
          answer: activeInspectHighlight.aiAnswer,
          streaming: false,
          followUpSuggestions: [
            `Cho ví dụ thực tế về "${activeInspectHighlight.selectedText.slice(0, 40)}"`,
            "Đơn giản hóa lại cho dễ nhớ hơn",
            "Cho 1 tình huống tự kiểm nhanh về đoạn này",
          ],
          citedSlideId: activeInspectHighlight.slideId || activeSlideId || "",
          citedSlideTitle: "Highlight đã lưu",
          source: "AI",
        },
      ]);
    }
    onOpenPanel();
  }, [activeInspectHighlight, activeSlideId, onOpenPanel]);

  // Listen for text selection inside containerRef (Slide, Speaker Notes, Quiz, Flashcards)
  useEffect(() => {
    function inspectSelection() {
      const root = containerRef.current;
      if (!root) return;
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;

      const text = sel.toString().replace(/\s+/g, " ").trim();
      if (text.length < 2 || text.length > 520) return;

      const range = sel.getRangeAt(0);
      const ancestor = range.commonAncestorContainer;
      const hostEl =
        ancestor.nodeType === Node.ELEMENT_NODE
          ? (ancestor as HTMLElement)
          : ancestor.parentElement;
      if (!hostEl || !root.contains(hostEl)) return;

      if (
        hostEl.closest(
          "input, textarea, select, button, .edu-hl-toolbar, .edu-ai-dock",
        )
      ) {
        return;
      }

      const rect = range.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;

      const blockParent = hostEl.closest(
        "article, p, li, fieldset, .nlm-inline-notes, .edu-explain-box",
      );
      const context = (blockParent?.textContent || "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 620);

      const centerX = rect.left + rect.width / 2;
      const clampedX = Math.max(175, Math.min(window.innerWidth - 175, centerX));
      const flipped = rect.top < 110;
      const top = flipped ? rect.bottom + 10 : rect.top - 10;

      setSelectionBox({ text, context, top, left: clampedX, flipped });
      // Automatically stage the highlighted phrase into the adjacent AI side panel!
      setStagedSnippet(text);
      setStagedContext(context);
      setSavedNotice("");
      setInlineAskOpen(false);
      setInlineAskText("");
    }

    function onMouseUp(ev: MouseEvent) {
      if (toolbarRef.current?.contains(ev.target as Node)) return;
      window.setTimeout(inspectSelection, 15);
    }

    function onKeyUp(ev: KeyboardEvent) {
      if (ev.shiftKey || ev.key === "Shift") {
        window.setTimeout(inspectSelection, 20);
      }
      if (ev.key === "Escape") {
        clearSelectionToolbar();
      }
    }

    function onTouchEnd(ev: TouchEvent) {
      if (toolbarRef.current?.contains(ev.target as Node)) return;
      window.setTimeout(inspectSelection, 120);
    }

    function onMouseDown(ev: MouseEvent) {
      if (toolbarRef.current?.contains(ev.target as Node)) return;
      setSelectionBox(null);
      setInlineAskOpen(false);
    }

    document.addEventListener("mouseup", onMouseUp);
    document.addEventListener("keyup", onKeyUp);
    document.addEventListener("touchend", onTouchEnd);
    document.addEventListener("mousedown", onMouseDown);
    return () => {
      document.removeEventListener("mouseup", onMouseUp);
      document.removeEventListener("keyup", onKeyUp);
      document.removeEventListener("touchend", onTouchEnd);
      document.removeEventListener("mousedown", onMouseDown);
    };
  }, [clearSelectionToolbar, containerRef]);

  function stopCurrentStream() {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
    setTurns((prev) =>
      prev.map((t) => (t.streaming ? { ...t, streaming: false, stopped: true } : t)),
    );
  }

  async function askAiStreaming(opts: {
    selectedText?: string;
    context?: string;
    action: HighlightAskAction;
    userQuestion?: string;
  }) {
    const cleanSnippet = (opts.selectedText ?? "").trim();
    const cleanQuestion = (opts.userQuestion ?? "").trim();
    if (cleanSnippet.length < 2 && cleanQuestion.length < 2) return;

    // Abort any prior in-flight stream cleanly
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    onClearInspectHighlight();
    clearSelectionToolbar();
    onOpenPanel();
    if (cleanSnippet) {
      setStagedSnippet(cleanSnippet);
      if (opts.context !== undefined) setStagedContext(opts.context);
    }
    setPanelError("");
    setSavedNotice("");
    setStreaming(true);

    const turnId = `stream-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const displayQuestion = cleanQuestion || DEFAULT_PROMPTS[opts.action];

    const history = turns
      .filter((t) => !t.streaming && t.answer.trim().length > 0)
      .slice(-4)
      .flatMap((t) => [
        {
          role: "user" as const,
          text: t.selectedText
            ? `[Đoạn bôi: "${t.selectedText.slice(0, 120)}"] ${t.question}`
            : t.question,
        },
        { role: "assistant" as const, text: t.answer.slice(0, 340) },
      ]);

    const newTurn: StreamTurn = {
      id: turnId,
      action: opts.action,
      selectedText: cleanSnippet,
      question: displayQuestion,
      answer: "",
      streaming: true,
      followUpSuggestions: [],
      citedSlideId: activeSlideId || "",
      citedSlideTitle: activeSlideTitle || "",
      source: "AI",
    };

    setTurns((prev) => [...prev, newTurn]);

    try {
      await accountSsePost<
        { citedSlideId?: string; citedSlideTitle?: string; cached?: boolean; cacheLayer?: string | null },
        {
          fullText?: string;
          followUpSuggestions?: string[];
          citedSlideId?: string;
          citedSlideTitle?: string;
          source?: "AI" | "FALLBACK";
          model?: string;
          cached?: boolean;
          cacheLayer?: string;
        }
      >(
        `career-edu/courses/${courseId}/highlight-ask/stream`,
        {
          selectedText: cleanSnippet || undefined,
          action: opts.action,
          userQuestion: cleanQuestion || undefined,
          slideId: activeSlideId || undefined,
          contextText: opts.context ?? stagedContext,
          history,
        },
        {
          onMeta: (meta) => {
            setTurns((prev) =>
              prev.map((t) =>
                t.id === turnId
                  ? {
                      ...t,
                      citedSlideId: meta.citedSlideId || t.citedSlideId,
                      citedSlideTitle: meta.citedSlideTitle || t.citedSlideTitle,
                      cached: Boolean(meta.cached),
                      cacheLayer: meta.cacheLayer || undefined,
                    }
                  : t,
              ),
            );
          },
          onDelta: (chunk) => {
            setTurns((prev) =>
              prev.map((t) =>
                t.id === turnId ? { ...t, answer: t.answer + chunk } : t,
              ),
            );
          },
          onDone: (done) => {
            setTurns((prev) =>
              prev.map((t) =>
                t.id === turnId
                  ? {
                      ...t,
                      answer: t.answer.trim() ? t.answer : String(done.fullText || ""),
                      streaming: false,
                      followUpSuggestions: Array.isArray(done.followUpSuggestions)
                        ? done.followUpSuggestions
                        : [],
                      citedSlideId: done.citedSlideId || t.citedSlideId,
                      citedSlideTitle: done.citedSlideTitle || t.citedSlideTitle,
                      source: done.source === "FALLBACK" ? "FALLBACK" : "AI",
                      model: done.model,
                      cached: done.cached ?? t.cached,
                      cacheLayer: done.cacheLayer || t.cacheLayer,
                    }
                  : t,
              ),
            );
            if (cleanSnippet) {
              setSaveBoxOpen(true);
            }
          },
          onError: (msg) => {
            setPanelError(msg);
          },
        },
        controller.signal,
      );
    } catch (err) {
      if ((err as { name?: string })?.name !== "AbortError") {
        setPanelError(
          err instanceof Error
            ? err.message
            : "Chưa thể kết nối Gia sư AI lúc này. Vui lòng thử lại.",
        );
      }
      setTurns((prev) =>
        prev.map((t) => (t.id === turnId ? { ...t, streaming: false } : t)),
      );
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setStreaming(false);
      }
    }
  }

  async function quickSaveHighlight(params: {
    text: string;
    color: StudyHighlightRecord["color"];
    aiAnswer?: string;
    userQuestion?: string;
    actionType?: string;
    note?: string;
  }) {
    const clean = params.text.trim();
    if (clean.length < 2) return;
    setSavingHl(true);
    setPanelError("");
    setSavedNotice("");
    try {
      const res = await accountRequest(
        `career-edu/courses/${courseId}/highlights`,
        "POST",
        {
          selectedText: clean,
          color: params.color,
          slideId: activeSlideId || undefined,
          nodeId: activeNodeId || undefined,
          actionType: params.actionType || "HIGHLIGHT",
          userQuestion: params.userQuestion || undefined,
          aiAnswer: params.aiAnswer || undefined,
          note: params.note || undefined,
        },
      );
      if (Array.isArray(res.highlights)) {
        onHighlightsChanged(res.highlights, res.nodeStates);
      }
      setSavedNotice(
        params.color === "RED"
          ? "Đã lưu highlight đỏ & đồng bộ mốc cần ôn vào Cây kiến thức."
          : "Đã lưu đoạn tô sáng & lời giải thích vào Sổ tay bài học.",
      );
      clearSelectionToolbar();
      window.getSelection()?.removeAllRanges();
    } catch (err) {
      setPanelError(
        err instanceof Error ? err.message : "Không thể lưu đoạn highlight lúc này.",
      );
    } finally {
      setSavingHl(false);
    }
  }

  const latestTurn = turns[turns.length - 1] || null;
  const activeHighlightTarget = stagedSnippet || latestTurn?.selectedText || "";
  const alreadySavedCount = activeHighlightTarget
    ? highlights.filter(
        (h) =>
          h.selectedText.trim().toLowerCase() ===
          activeHighlightTarget.trim().toLowerCase(),
      ).length
    : 0;

  return (
    <>
      {/* 1. Floating Contextual Highlight Toolbar right above selected text */}
      {selectionBox && (
        <div
          ref={toolbarRef}
          className={`edu-hl-toolbar ${selectionBox.flipped ? "is-flipped" : ""}`}
          style={{
            top: `${selectionBox.top}px`,
            left: `${selectionBox.left}px`,
          }}
          role="toolbar"
          aria-label="Hỏi AI hoặc tô sáng đoạn vừa bôi đen"
          onMouseDown={(e) => {
            if ((e.target as HTMLElement).tagName !== "INPUT") {
              e.preventDefault();
            }
          }}
        >
          <div className="edu-hl-toolbar-row">
            <button
              type="button"
              className="edu-hl-act is-primary"
              onClick={() =>
                void askAiStreaming({
                  selectedText: selectionBox.text,
                  context: selectionBox.context,
                  action: "EXPLAIN",
                })
              }
            >
              <Sparkle size={14} weight="fill" /> Giải thích
            </button>
            <button
              type="button"
              className="edu-hl-act"
              onClick={() =>
                void askAiStreaming({
                  selectedText: selectionBox.text,
                  context: selectionBox.context,
                  action: "EXAMPLE",
                })
              }
            >
              <Lightbulb size={14} /> Ví dụ
            </button>
            <button
              type="button"
              className="edu-hl-act"
              onClick={() =>
                void askAiStreaming({
                  selectedText: selectionBox.text,
                  context: selectionBox.context,
                  action: "SIMPLIFY",
                })
              }
            >
              <TextAa size={14} /> Đơn giản hóa
            </button>
            <button
              type="button"
              className={`edu-hl-act ${inlineAskOpen ? "is-open" : ""}`}
              onClick={() => setInlineAskOpen((v) => !v)}
            >
              <ChatCircleDots size={14} /> Hỏi AI…
            </button>

            <span className="edu-hl-divider" aria-hidden="true" />

            <div className="edu-hl-color-dots" aria-label="Tô sáng nhanh">
              {COLOR_OPTIONS.slice(0, 3).map((c) => (
                <button
                  key={c.code}
                  type="button"
                  className="edu-hl-dot-btn"
                  title={`Tô sáng nhanh (${c.label})`}
                  aria-label={`Tô sáng ${c.label}`}
                  style={{ backgroundColor: c.hex }}
                  disabled={savingHl}
                  onClick={() =>
                    void quickSaveHighlight({
                      text: selectionBox.text,
                      color: c.code,
                      actionType: "HIGHLIGHT",
                    })
                  }
                />
              ))}
            </div>
          </div>

          {inlineAskOpen && (
            <form
              className="edu-hl-inline-ask"
              onSubmit={(e) => {
                e.preventDefault();
                if (!inlineAskText.trim()) return;
                void askAiStreaming({
                  selectedText: selectionBox.text,
                  context: selectionBox.context,
                  action: "ASK",
                  userQuestion: inlineAskText.trim(),
                });
              }}
            >
              <input
                type="text"
                autoFocus
                value={inlineAskText}
                onChange={(e) => setInlineAskText(e.target.value)}
                placeholder="Nhập câu hỏi về đoạn vừa bôi…"
                maxLength={300}
              />
              <button type="submit" className="edu-hl-act is-primary">
                <PaperPlaneRight size={14} /> Hỏi
              </button>
            </form>
          )}
        </div>
      )}

      {/* 2. Side-by-Side Docked Live Streaming AI Tutor & Highlight Q&A Panel */}
      {panelOpen && (
        <aside
          className="panel edu-ai-dock"
          role="complementary"
          aria-label="Khung Gia sư AI hỏi đáp theo đoạn bôi đen"
        >
          <header className="edu-ai-dock-head">
            <div className="edu-ai-dock-title">
              <Sparkle size={17} weight="fill" />
              <div>
                <strong>Gia sư AI · Hỏi & Giải thích</strong>
                {activeSlideTitle && (
                  <small>
                    {activeSlideOrder && totalSlides
                      ? `Slide ${activeSlideOrder}/${totalSlides} · `
                      : ""}
                    {activeSlideTitle}
                  </small>
                )}
              </div>
            </div>
            <div className="edu-ai-dock-head-actions">
              {turns.length > 0 && (
                <button
                  type="button"
                  className="adm-icon-btn"
                  title="Bắt đầu cuộc hỏi đáp mới"
                  aria-label="Xóa hội thoại hiện tại"
                  onClick={() => {
                    stopCurrentStream();
                    setTurns([]);
                    setPanelError("");
                    setSavedNotice("");
                    setSaveBoxOpen(false);
                  }}
                >
                  <ArrowCounterClockwise size={15} />
                </button>
              )}
              <button
                type="button"
                className="adm-icon-btn"
                title="Thu gọn khung Gia sư AI"
                aria-label="Đóng khung Gia sư AI"
                onClick={() => {
                  onClosePanel();
                  onClearInspectHighlight();
                }}
              >
                <X size={16} />
              </button>
            </div>
          </header>

          {/* Scrollable Live Q&A Thread */}
          <div ref={threadScrollRef} className="edu-ai-dock-thread">
            {turns.length === 0 ? (
              <div className="edu-ai-welcome">
                <div className="edu-ai-welcome-badge">
                  <HighlighterCircle size={18} weight="duotone" />
                  <span>Bôi đen bên trái hoặc hỏi trực tiếp</span>
                </div>
                <p>
                  Quét chọn bất kỳ thuật ngữ, câu chữ nào trên <strong>Slide</strong> hoặc{" "}
                  <strong>Bài kiểm tra</strong> để AI giải thích trực tiếp tại đây theo thời gian thực.
                </p>
                <div className="edu-ai-starter-list">
                  <span className="edu-ai-starter-label">Gợi ý nhanh cho Slide hiện tại:</span>
                  {[
                    {
                      label: "Tóm tắt trọng tâm Slide này trong 3 ý",
                      action: "EXPLAIN" as HighlightAskAction,
                    },
                    {
                      label: "Cho 1 ví dụ thực tế áp dụng tại doanh nghiệp",
                      action: "EXAMPLE" as HighlightAskAction,
                    },
                    {
                      label: "Điểm hay bị hỏi xoáy khi phỏng vấn là gì?",
                      action: "ASK" as HighlightAskAction,
                    },
                  ].map((item, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className="edu-hl-chip"
                      disabled={streaming}
                      onClick={() =>
                        void askAiStreaming({
                          selectedText: stagedSnippet || undefined,
                          action: item.action,
                          userQuestion: item.label,
                        })
                      }
                    >
                      <Sparkle size={13} weight="fill" /> {item.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              turns.map((turn) => (
                <div key={turn.id} className="edu-qa-turn">
                  {/* User Question Bubble */}
                  <div className="edu-qa-user">
                    <div className="edu-qa-user-meta">
                      <span className="edu-qa-tag">{ACTION_LABELS[turn.action]}</span>
                      <span>Bạn hỏi</span>
                    </div>
                    {turn.selectedText && (
                      <blockquote className="edu-qa-quote">
                        “{turn.selectedText}”
                      </blockquote>
                    )}
                    <p className="edu-qa-user-text">{turn.question}</p>
                  </div>

                  {/* AI Streaming Answer Bubble */}
                  <div className={`edu-qa-ai ${turn.streaming ? "is-streaming" : ""}`}>
                    <div className="edu-qa-ai-head">
                      <div className="edu-qa-ai-status">
                        {turn.streaming ? (
                          <>
                            <span className="edu-qa-live-dot" aria-hidden="true" />
                            <span>AI đang trả lời trực tiếp…</span>
                          </>
                        ) : (
                          <>
                            <Sparkle size={13} weight="fill" />
                            <span>
                              Gia sư AI
                              {turn.citedSlideTitle ? ` · ${turn.citedSlideTitle}` : ""}
                            </span>
                            {turn.cached && (
                              <span
                                className="edu-cache-pill"
                                title="Phản hồi từ bộ nhớ đệm AI (không tốn thêm lượt gọi API)"
                              >
                                Bộ nhớ đệm · 0 lượt gọi
                              </span>
                            )}
                          </>
                        )}
                      </div>

                      {turn.streaming ? (
                        <button
                          type="button"
                          className="edu-qa-mini-btn is-stop"
                          onClick={stopCurrentStream}
                        >
                          <StopCircle size={13} weight="fill" /> Dừng
                        </button>
                      ) : (
                        <div className="edu-qa-ai-actions">
                          <button
                            type="button"
                            className="edu-qa-mini-btn"
                            title="Sao chép lời giải thích"
                            onClick={() => {
                              navigator.clipboard?.writeText(turn.answer);
                              setCopiedId(turn.id);
                              window.setTimeout(() => setCopiedId(""), 1800);
                            }}
                          >
                            <Copy size={13} />
                            {copiedId === turn.id ? "Đã chép" : "Chép"}
                          </button>
                          {turn.selectedText && (
                            <button
                              type="button"
                              className="edu-qa-mini-btn"
                              onClick={() => {
                                setStagedSnippet(turn.selectedText);
                                setSaveBoxOpen((v) => !v);
                              }}
                            >
                              <BookmarkSimple size={13} /> Lưu
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <StreamingMarkdown text={turn.answer} streaming={turn.streaming} />

                    {turn.stopped && (
                      <small className="edu-qa-stopped-note">Đã dừng tạo phản hồi.</small>
                    )}

                    {/* Follow-up suggestions appear right under the latest finished answer */}
                    {!turn.streaming &&
                      turn.id === latestTurn?.id &&
                      turn.followUpSuggestions.length > 0 && (
                        <div className="edu-hl-followups">
                          <span>Hỏi tiếp nhanh:</span>
                          <div className="edu-hl-followup-chips">
                            {turn.followUpSuggestions.map((sugg, idx) => (
                              <button
                                key={idx}
                                type="button"
                                className="edu-hl-chip"
                                disabled={streaming}
                                onClick={() =>
                                  void askAiStreaming({
                                    selectedText: turn.selectedText || stagedSnippet || undefined,
                                    action: "ASK",
                                    userQuestion: sugg,
                                  })
                                }
                              >
                                {sugg}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                  </div>
                </div>
              ))
            )}

            {panelError && (
              <p role="alert" className="form-error" style={{ margin: 0 }}>
                {panelError}
              </p>
            )}

            {savedNotice && (
              <p role="status" className="company-rag-notice" style={{ margin: 0 }}>
                <CheckCircle size={15} weight="fill" /> {savedNotice}
              </p>
            )}

            {/* Collapsible Save Highlight + Note Card */}
            {saveBoxOpen && activeHighlightTarget && (
              <div className="edu-hl-save-box">
                <div className="edu-hl-save-top">
                  <strong>
                    <BookmarkSimple size={14} weight="fill" /> Lưu vào Sổ tay bôi đậm
                  </strong>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    {alreadySavedCount > 0 && (
                      <small style={{ color: "var(--accent)" }}>Đã có trong sổ tay</small>
                    )}
                    <button
                      type="button"
                      className="edu-qa-mini-btn"
                      aria-label="Ẩn khung lưu"
                      onClick={() => setSaveBoxOpen(false)}
                    >
                      <X size={12} />
                    </button>
                  </div>
                </div>
                <div className="edu-hl-color-picker">
                  {COLOR_OPTIONS.map((c) => (
                    <button
                      key={c.code}
                      type="button"
                      className={`edu-hl-color-pill ${saveColor === c.code ? "is-active" : ""}`}
                      onClick={() => setSaveColor(c.code)}
                    >
                      <span className="edu-hl-swatch" style={{ backgroundColor: c.hex }} />
                      {c.label.split("·")[0].trim()}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={saveNote}
                  onChange={(e) => setSaveNote(e.target.value)}
                  placeholder="Thêm ghi chú riêng (tùy chọn)…"
                  maxLength={400}
                />
                <button
                  type="button"
                  className="mock-primary-btn"
                  disabled={savingHl || !activeHighlightTarget.trim()}
                  onClick={() =>
                    void quickSaveHighlight({
                      text: activeHighlightTarget,
                      color: saveColor,
                      actionType: latestTurn?.action || "HIGHLIGHT",
                      userQuestion: latestTurn?.question,
                      aiAnswer: latestTurn?.answer || undefined,
                      note: saveNote.trim() || undefined,
                    })
                  }
                >
                  <BookmarkSimple size={15} weight="fill" />
                  {savingHl
                    ? "Đang lưu…"
                    : saveColor === "RED"
                      ? "Lưu highlight đỏ & Đưa vào Cây điểm yếu"
                      : "Lưu highlight & Lời giải thích"}
                </button>
              </div>
            )}

            <div ref={threadEndRef} />
          </div>

          {/* Pinned Bottom Composer + Active Staged Highlight Pill */}
          <div className="edu-ai-dock-composer">
            {stagedSnippet && (
              <div className="edu-ai-staged-box">
                <div className="edu-ai-staged-top">
                  <span className="edu-ai-staged-quote" title={stagedSnippet}>
                    <HighlighterCircle size={13} weight="fill" /> “{stagedSnippet}”
                  </span>
                  <button
                    type="button"
                    className="edu-ai-staged-clear"
                    aria-label="Bỏ đoạn đang bôi"
                    onClick={() => {
                      setStagedSnippet("");
                      setStagedContext("");
                    }}
                  >
                    <X size={12} />
                  </button>
                </div>
                <div className="edu-ai-staged-actions">
                  {(
                    [
                      ["EXPLAIN", "Giải thích"],
                      ["EXAMPLE", "Ví dụ"],
                      ["SIMPLIFY", "Đơn giản hóa"],
                      ["QUIZ_CHECK", "Tự kiểm"],
                    ] as Array<[HighlightAskAction, string]>
                  ).map(([act, lbl]) => (
                    <button
                      key={act}
                      type="button"
                      className="edu-qa-mini-btn"
                      disabled={streaming}
                      onClick={() =>
                        void askAiStreaming({
                          selectedText: stagedSnippet,
                          context: stagedContext,
                          action: act,
                        })
                      }
                    >
                      {lbl}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="edu-qa-mini-btn"
                    onClick={() => setSaveBoxOpen((v) => !v)}
                  >
                    <BookmarkSimple size={12} /> Lưu
                  </button>
                </div>
              </div>
            )}

            <form
              className="edu-hl-chat-form"
              onSubmit={(e) => {
                e.preventDefault();
                const q = composerInput.trim();
                if (!q || streaming) return;
                setComposerInput("");
                void askAiStreaming({
                  selectedText: stagedSnippet || undefined,
                  context: stagedContext || undefined,
                  action: "ASK",
                  userQuestion: q,
                });
              }}
            >
              <input
                ref={inputRef}
                type="text"
                value={composerInput}
                onChange={(e) => setComposerInput(e.target.value)}
                placeholder={
                  stagedSnippet
                    ? "Hỏi AI về đoạn đang bôi…"
                    : "Hỏi bất kỳ điều gì về Slide hiện tại…"
                }
                maxLength={320}
                disabled={streaming}
              />
              {streaming ? (
                <button
                  type="button"
                  className="edu-qa-stop-submit"
                  title="Dừng luồng trả lời"
                  aria-label="Dừng trả lời"
                  onClick={stopCurrentStream}
                >
                  <StopCircle size={16} weight="fill" />
                </button>
              ) : (
                <button
                  type="submit"
                  className="mock-primary-btn"
                  aria-label="Gửi câu hỏi"
                  disabled={!composerInput.trim()}
                >
                  <PaperPlaneRight size={14} />
                </button>
              )}
            </form>
          </div>
        </aside>
      )}
    </>
  );
}

/**
 * Clean persisted Highlights & AI Explanations Notebook Panel inside Edu Studio.
 */
export function EduHighlightsNotebook({
  courseId,
  highlights,
  slides,
  onJumpToSlide,
  onInspectHighlight,
  onHighlightsChanged,
}: {
  courseId: string;
  highlights: StudyHighlightRecord[];
  slides: Array<{ id: string; order: number; title: string }>;
  onJumpToSlide: (slideId: string) => void;
  onInspectHighlight: (hl: StudyHighlightRecord) => void;
  onHighlightsChanged: (next: StudyHighlightRecord[]) => void;
}) {
  const [deletingId, setDeletingId] = useState("");

  async function removeHighlight(id: string) {
    setDeletingId(id);
    try {
      const res = await accountRequest(
        `career-edu/courses/${courseId}/highlights/${id}`,
        "DELETE",
      );
      if (Array.isArray(res.highlights)) {
        onHighlightsChanged(res.highlights);
      }
    } finally {
      setDeletingId("");
    }
  }

  if (highlights.length === 0) {
    return (
      <div className="edu-hl-empty">
        <HighlighterCircle size={28} weight="duotone" />
        <strong>Chưa có đoạn bôi đậm nào trong khóa học này</strong>
        <p>
          Hãy bôi đen bất kỳ thuật ngữ, câu chữ nào trên Slide, Lời diễn giả hoặc Bài kiểm tra để hỏi AI giải thích trực tiếp bên cạnh và lưu lại tại đây.
        </p>
      </div>
    );
  }

  return (
    <div className="edu-hl-notebook-list">
      {highlights.map((hl) => {
        const slide = slides.find((s) => s.id === hl.slideId);
        return (
          <article key={hl.id} className={`edu-hl-nb-card is-${hl.color.toLowerCase()}`}>
            <div className="edu-hl-nb-top">
              <span className={`edu-hl-nb-badge is-${hl.color.toLowerCase()}`}>
                {hl.color === "RED"
                  ? "Cần ôn lại"
                  : hl.color === "GREEN"
                    ? "Đã hiểu rõ"
                    : hl.color === "BLUE"
                      ? "Tham khảo"
                      : "Ghi nhớ"}
              </span>
              {slide && (
                <button
                  type="button"
                  className="edu-cite-btn"
                  onClick={() => onJumpToSlide(slide.id)}
                >
                  Slide {slide.order}: {slide.title} →
                </button>
              )}
              <button
                type="button"
                className="ciq-toggle-btn"
                aria-label="Xóa highlight"
                disabled={deletingId === hl.id}
                onClick={() => void removeHighlight(hl.id)}
              >
                <Trash size={14} />
              </button>
            </div>

            <blockquote className="edu-hl-nb-quote">“{hl.selectedText}”</blockquote>

            {hl.aiAnswer && <p className="edu-hl-nb-answer">{hl.aiAnswer}</p>}
            {hl.note && (
              <p className="edu-hl-nb-note">
                <strong>Ghi chú:</strong> {hl.note}
              </p>
            )}

            <div className="edu-hl-nb-foot">
              <button
                type="button"
                className="ciq-toggle-btn"
                onClick={() => onInspectHighlight(hl)}
              >
                <Sparkle size={14} /> Mở lại & Hỏi sâu thêm
              </button>
            </div>
          </article>
        );
      })}
    </div>
  );
}
