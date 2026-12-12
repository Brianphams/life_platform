"use client";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import {
  ArrowArcLeft,
  ArrowArcRight,
  ArrowCounterClockwise,
  ArrowDown,
  ArrowsInLineVertical,
  ArrowsLeftRight,
  ArrowUp,
  CaretDown,
  Check,
  CheckCircle,
  Copy,
  CornersOut,
  DotsSixVertical,
  Eye,
  EyeSlash,
  FilePlus,
  Files,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
  Plus,
  Printer,
  Ruler,
  Sparkle,
  Trash,
  UploadSimple,
  UserCircle,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { accountRequest } from "../../lib/account";
import { uploadImage } from "../../lib/media";
import {
  A4_HEIGHT_PX,
  A4_WIDTH_PX,
  ACCENTS,
  ALL_KINDS,
  BULLET_STARTERS,
  blankDocument,
  clampLayoutValue,
  defaultLabel,
  hasContent,
  KIND_META,
  LAYOUT_LIMITS,
  moveSection,
  moveToColumn,
  newItem,
  newSection,
  normalizeDocument,
  profileToDocument,
  reorderSection,
  resolveLayout,
  scoreDocument,
  sectionTitle,
  TEMPLATE_FILTERS,
  TEMPLATES,
  templateMeta,
  type CvDocument,
  type CvItem,
  type CvLayout,
  type CvProfile,
  type CvSection,
  type SectionKind,
  type TemplateFilter,
  type TemplateId,
} from "./model";
import { applySample, SAMPLE_ROLES, sampleDocument, sampleRole } from "./samples";
import { CvTemplate, type CvActions, type DropPos } from "./templates";

type SavedCv = {
  id: string;
  title: string;
  templateId: string;
  isPrimary: boolean;
  data: unknown;
  updatedAt?: string;
};

type Hist = {
  past: CvDocument[];
  present: CvDocument;
  future: CvDocument[];
  lastAt: number;
  lastKey: string;
};

type HistAction =
  | {
      type: "edit";
      mutate: (doc: CvDocument) => void;
      coalesce: boolean;
      now: number;
      mergeKey?: string;
    }
  | { type: "replace"; doc: CvDocument }
  | { type: "reset"; doc: CvDocument }
  | { type: "undo" }
  | { type: "redo" };

function histReducer(state: Hist, action: HistAction): Hist {
  switch (action.type) {
    case "edit": {
      const next = structuredClone(state.present);
      action.mutate(next);
      const mergeByKey = !!action.mergeKey && state.lastKey === action.mergeKey;
      const mergeByTime = action.coalesce && !action.mergeKey && action.now - state.lastAt < 900;
      if (mergeByKey || mergeByTime)
        return {
          ...state,
          present: next,
          future: [],
          lastAt: action.now,
          lastKey: action.mergeKey || "",
        };
      return {
        past: [...state.past, state.present].slice(-80),
        present: next,
        future: [],
        lastAt: action.coalesce || action.mergeKey ? action.now : 0,
        lastKey: action.mergeKey || "",
      };
    }
    case "replace":
      return {
        past: [...state.past, state.present].slice(-80),
        present: action.doc,
        future: [],
        lastAt: 0,
        lastKey: "",
      };
    case "reset":
      return { past: [], present: action.doc, future: [], lastAt: 0, lastKey: "" };
    case "undo": {
      if (!state.past.length) return state;
      return {
        past: state.past.slice(0, -1),
        present: state.past[state.past.length - 1],
        future: [state.present, ...state.future],
        lastAt: 0,
        lastKey: "",
      };
    }
    case "redo": {
      if (!state.future.length) return state;
      return {
        past: [...state.past, state.present],
        present: state.future[0],
        future: state.future.slice(1),
        lastAt: 0,
        lastKey: "",
      };
    }
  }
}

type Tab = "design" | "content" | "layout" | "review";
type DesignSub = "templates" | "style";

const FONT_OPTIONS: [CvDocument["theme"]["font"], string][] = [
  ["sans", "Hiện đại"],
  ["serif", "Cổ điển"],
  ["mono", "Kỹ thuật"],
];
const PHOTO_OPTIONS: [CvDocument["theme"]["photo"], string][] = [
  ["circle", "Tròn"],
  ["rounded", "Bo góc"],
  ["none", "Ẩn"],
];

function Slider({
  label,
  value,
  defaultValue,
  min,
  max,
  step,
  unit = "",
  format,
  onChange,
  onReset,
}: {
  label: string;
  value: number;
  defaultValue: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  format?: (v: number) => string;
  onChange: (value: number, mergeKey: string) => void;
  onReset: () => void;
}) {
  const keyRef = useRef("");
  const changed = Math.abs(value - defaultValue) > 0.001;
  const display = format ? format(value) : `${value}${unit}`;
  return (
    <div className="cvx-slider">
      <div className="cvx-slider-head">
        <span>{label}</span>
        <div>
          <strong className={changed ? "is-custom" : ""}>{display}</strong>
          {changed && (
            <button
              type="button"
              className="cvx-mini-btn"
              title="Đặt lại mặc định"
              aria-label={`Đặt lại ${label}`}
              onClick={onReset}
            >
              <ArrowCounterClockwise size={13} />
            </button>
          )}
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onPointerDown={() => {
          keyRef.current = `sl-${label}-${Date.now()}`;
        }}
        onKeyDown={() => {
          if (!keyRef.current) keyRef.current = `sl-${label}-${Date.now()}`;
        }}
        onBlur={() => {
          keyRef.current = "";
        }}
        onChange={(e) => {
          const mk = keyRef.current || `sl-${label}-${Date.now()}`;
          keyRef.current = mk;
          onChange(Number(e.target.value), mk);
        }}
      />
    </div>
  );
}

function Seg<T extends string>({
  value,
  options,
  onChange,
  disabled,
}: {
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <div className="cvx-seg" role="group">
      {options.map(([key, label]) => (
        <button
          key={key}
          type="button"
          disabled={disabled}
          aria-pressed={value === key}
          className={value === key ? "is-active" : ""}
          onClick={() => onChange(key)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

const TemplateThumb = memo(function TemplateThumb({
  doc,
  width,
}: {
  doc: CvDocument;
  width: number;
}) {
  const scale = width / A4_WIDTH_PX;
  return (
    <div className="cvx-thumb-canvas" style={{ width, height: Math.round(A4_HEIGHT_PX * scale) }}>
      <div className="cvx-thumb-scale" style={{ transform: `scale(${scale})`, width: A4_WIDTH_PX }}>
        <CvTemplate doc={doc} />
      </div>
    </div>
  );
});

function TagInput({
  value,
  onChange,
  placeholder,
}: {
  value: string[];
  onChange: (tags: string[]) => void;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState("");
  const add = (raw: string) => {
    const parts = raw
      .split(/[,\n]/)
      .map((p) => p.trim())
      .filter(Boolean)
      .filter((p) => !value.includes(p));
    if (parts.length) onChange([...value, ...parts].slice(0, 40));
    setDraft("");
  };
  return (
    <div className="cvx-tags">
      {value.map((tag, index) => (
        <span key={`${tag}-${index}`} className="cvx-tag">
          {tag}
          <button
            type="button"
            aria-label={`Xóa ${tag}`}
            onClick={() => onChange(value.filter((_, i) => i !== index))}
          >
            <X size={11} weight="bold" />
          </button>
        </span>
      ))}
      <input
        value={draft}
        placeholder={value.length ? "" : placeholder || "Nhập rồi nhấn Enter"}
        onChange={(e) => {
          const v = e.target.value;
          if (v.includes(",")) add(v);
          else setDraft(v);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            add(draft);
          } else if (e.key === "Backspace" && !draft && value.length) {
            onChange(value.slice(0, -1));
          }
        }}
        onBlur={() => draft.trim() && add(draft)}
        onPaste={(e) => {
          const text = e.clipboardData.getData("text/plain");
          if (/[,\n]/.test(text)) {
            e.preventDefault();
            add(text);
          }
        }}
      />
    </div>
  );
}

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="cvx-field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

function Modal({
  title,
  onClose,
  children,
  footer,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="cvx-modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`cvx-modal${wide ? " is-wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="cvx-modal-head">
          <h2>{title}</h2>
          <button type="button" className="cvx-icon-btn" aria-label="Đóng" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <div className="cvx-modal-body">{children}</div>
        {footer && <div className="cvx-modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

const INITIAL_DOC = blankDocument();
const INITIAL_TITLE = "CV của tôi";

export default function CvEditor() {
  const [list, setList] = useState<SavedCv[]>([]);
  const [cvId, setCvId] = useState<string | null>(null);
  const [title, setTitle] = useState(INITIAL_TITLE);
  const [hist, dispatch] = useReducer(histReducer, {
    past: [],
    present: INITIAL_DOC,
    future: [],
    lastAt: 0,
    lastKey: "",
  });
  const doc = hist.present;
  const meta = templateMeta(doc.templateId);
  const layout = useMemo(() => resolveLayout(doc), [doc]);

  const [loaded, setLoaded] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "dirty" | "saving" | "saved" | "error">("idle");
  const [tab, setTab] = useState<Tab>("content");
  const [designSub, setDesignSub] = useState<DesignSub>("templates");
  const [openId, setOpenId] = useState<string>("profile");
  const [scrollKey, setScrollKey] = useState(0);
  const [templateFilter, setTemplateFilter] = useState<TemplateFilter>("all");
  const [showGuides, setShowGuides] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [startOpen, setStartOpen] = useState(false);
  const [sampleOpen, setSampleOpen] = useState(false);
  const [mobileView, setMobileView] = useState<"edit" | "preview">("edit");
  const [zoom, setZoom] = useState<"fit" | number>("fit");
  const [stageWidth, setStageWidth] = useState(900);
  const [sheetHeight, setSheetHeight] = useState(A4_HEIGHT_PX);
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ id: string; pos: DropPos } | null>(null);
  const [canvasDrag, setCanvasDrag] = useState<string | null>(null);
  const layoutDragRef = useRef<string | null>(null);

  const savedRef = useRef(JSON.stringify({ title: INITIAL_TITLE, doc: INITIAL_DOC }));
  const latestRef = useRef({ title, doc, cvId, count: 0 });
  latestRef.current = { title, doc, cvId, count: list.length };
  const savingRef = useRef(false);
  const pendingRef = useRef(false);
  const panelScrollRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 3200);
  }, []);

  const edit = useCallback(
    (mutate: (d: CvDocument) => void, coalesce = false, mergeKey?: string) =>
      dispatch({ type: "edit", mutate, coalesce, now: Date.now(), mergeKey }),
    [],
  );

  const section = (d: CvDocument, id: string) => d.sections.find((s) => s.id === id);
  const itemOf = (d: CvDocument, sectionId: string, itemId: string) =>
    section(d, sectionId)?.items.find((it) => it.id === itemId);

  const updateItem = useCallback(
    (sectionId: string, itemId: string, mutate: (item: CvItem) => void, coalesce = true) =>
      edit((d) => {
        const it = itemOf(d, sectionId, itemId);
        if (it) mutate(it);
      }, coalesce),
    [edit],
  );

  const persist = useCallback(async () => {
    if (savingRef.current) {
      pendingRef.current = true;
      return;
    }
    const { title: t, doc: d, cvId: id, count } = latestRef.current;
    const snapshot = JSON.stringify({ title: t, doc: d });
    if (snapshot === savedRef.current) return;
    savingRef.current = true;
    setSaveState("saving");
    try {
      const payload = { title: t.trim() || INITIAL_TITLE, templateId: d.templateId, data: d };
      const saved: SavedCv = id
        ? await accountRequest(`users/me/generated-cv/${id}`, "PATCH", payload)
        : await accountRequest("users/me/generated-cv", "POST", { ...payload, isPrimary: count === 0 });
      savedRef.current = snapshot;
      if (!id) {
        latestRef.current.cvId = saved.id;
        setCvId(saved.id);
      }
      setList((prev) => [saved, ...prev.filter((row) => row.id !== saved.id)]);
      setSaveState("saved");
    } catch (cause) {
      setSaveState("error");
      setError(cause instanceof Error ? cause.message : "Không lưu được CV.");
    } finally {
      savingRef.current = false;
      if (pendingRef.current) {
        pendingRef.current = false;
        void persist();
      }
    }
  }, []);

  const snapshot = useMemo(() => JSON.stringify({ title, doc }), [title, doc]);
  useEffect(() => {
    if (!loaded || snapshot === savedRef.current) return;
    setSaveState("dirty");
    const timer = window.setTimeout(() => void persist(), 1200);
    return () => window.clearTimeout(timer);
  }, [snapshot, loaded, persist]);

  const openRow = useCallback((row: SavedCv) => {
    const normalized = normalizeDocument(row.data);
    savedRef.current = JSON.stringify({ title: row.title, doc: normalized });
    dispatch({ type: "reset", doc: normalized });
    setTitle(row.title);
    setCvId(row.id);
    setSaveState("saved");
    setOpenId("profile");
    setMenuOpen(false);
    setConfirmDelete(false);
  }, []);

  useEffect(() => {
    let active = true;
    accountRequest("users/me/generated-cv")
      .then((rows) => {
        if (!active) return;
        const arr: SavedCv[] = Array.isArray(rows) ? rows : [];
        setList(arr);
        if (arr.length) openRow(arr.find((r) => r.isPrimary) || arr[0]);
        else setStartOpen(true);
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Không tải được CV."))
      .finally(() => active && setLoaded(true));
    return () => {
      active = false;
    };
  }, [openRow]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      const key = e.key.toLowerCase();
      if (key === "z" && !e.shiftKey) {
        e.preventDefault();
        dispatch({ type: "undo" });
      } else if ((key === "z" && e.shiftKey) || key === "y") {
        e.preventDefault();
        dispatch({ type: "redo" });
      } else if (key === "s") {
        e.preventDefault();
        void persist();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [persist]);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) {
        setMenuOpen(false);
        setConfirmDelete(false);
      }
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [menuOpen]);

  useEffect(() => {
    const stage = stageRef.current;
    const sheet = sheetRef.current;
    if (!stage || !sheet || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      setStageWidth(stage.clientWidth);
      setSheetHeight(sheet.offsetHeight);
    });
    observer.observe(stage);
    observer.observe(sheet);
    return () => observer.disconnect();
  }, [mobileView]);

  useEffect(() => {
    if (!scrollKey) return;
    const frame = requestAnimationFrame(() => {
      const container = panelScrollRef.current;
      const el = document.getElementById(`cvx-acc-${openId}`);
      if (container && el) container.scrollTo({ top: el.offsetTop - 12, behavior: "smooth" });
    });
    return () => cancelAnimationFrame(frame);
  }, [scrollKey, openId]);

  const focusSection = useCallback((id: string) => {
    setTab("content");
    setOpenId(id);
    setScrollKey(Date.now());
  }, []);

  const canvasActions: CvActions = useMemo(
    () => ({
      select: (id) => focusSection(id),
      move: (id, dir) => edit((d) => moveSection(d, id, dir)),
      hide: (id) =>
        edit((d) => {
          const s = section(d, id);
          if (s) s.visible = false;
        }),
      addItem: (id) => {
        edit((d) => {
          const s = section(d, id);
          if (s) s.items.push(newItem({ bullets: KIND_META[s.kind].bullets ? [""] : [] }));
        });
        focusSection(id);
      },
      reorder: (dragged, targetId, pos) => edit((d) => reorderSection(d, dragged, targetId, pos)),
      toColumn: (dragged, column) =>
        edit((d) => {
          if (templateMeta(d.templateId).twoColumn) moveToColumn(d, dragged, column);
          else {
            const from = d.sections.findIndex((s) => s.id === dragged);
            if (from >= 0) d.sections.push(...d.sections.splice(from, 1));
          }
        }),
      setLayout: (patch, mergeKey) =>
        edit(
          (d) => {
            const cur = { ...(d.theme.layout || {}) };
            for (const [k, v] of Object.entries(patch) as [keyof CvLayout, number | undefined][]) {
              if (typeof v === "number" && Number.isFinite(v)) cur[k] = clampLayoutValue(k, v);
            }
            d.theme.layout = cur;
          },
          true,
          mergeKey,
        ),
      resetLayoutKey: (key) =>
        edit((d) => {
          if (d.theme.layout) {
            delete d.theme.layout[key];
            if (!Object.keys(d.theme.layout).length) delete d.theme.layout;
          }
          if (key === "fontSize") d.theme.fontSize = "md";
          if (key === "sectionGap" || key === "itemGap") d.theme.spacing = "normal";
        }),
      setSectionGap: (id, gapTop, mergeKey) =>
        edit(
          (d) => {
            const s = section(d, id);
            if (!s) return;
            if (gapTop === undefined) delete s.gapTop;
            else s.gapTop = Math.max(0, Math.min(120, Math.round(gapTop)));
          },
          true,
          mergeKey,
        ),
      setProfile: (field, value) => edit((d) => void (d.profile[field] = value), true),
      setSectionTitle: (id, value) =>
        edit((d) => {
          const s = section(d, id);
          if (s) s.title = value === defaultLabel(s.kind, d.locale) ? "" : value;
        }, true),
      setSectionText: (id, value) =>
        edit((d) => {
          const s = section(d, id);
          if (s) s.text = value;
        }, true),
      setItemField: (sectionId, itemId, field, value) =>
        edit((d) => {
          const it = itemOf(d, sectionId, itemId);
          if (it) it[field] = value;
        }, true),
      setBullet: (sectionId, itemId, index, value) =>
        edit((d) => {
          const it = itemOf(d, sectionId, itemId);
          if (it) it.bullets[index] = value;
        }, true),
    }),
    [edit, focusSection],
  );

  const pages = Math.max(1, Math.ceil((sheetHeight - 2) / A4_HEIGHT_PX));
  const fitScale = Math.min(1, Math.max(0.3, (stageWidth - 48) / A4_WIDTH_PX));
  const scale = zoom === "fit" ? fitScale : zoom;
  const review = useMemo(() => scoreDocument(doc, pages), [doc, pages]);
  const thumbBase = useMemo(() => {
    const src = hasContent(doc) ? doc : sampleDocument(doc, "sales");
    return {
      ...src,
      theme: { ...src.theme, fontSize: "md" as const, spacing: "normal" as const, layout: undefined },
      sections: src.sections.map((s) => (s.gapTop === undefined ? s : { ...s, gapTop: undefined })),
    };
  }, [doc.profile, doc.sections, doc.locale, doc.theme.font, doc.theme.photo]);

  const hasCustomLayout =
    !!(doc.theme.layout && Object.keys(doc.theme.layout).length) ||
    doc.theme.fontSize !== "md" ||
    doc.theme.spacing !== "normal" ||
    doc.sections.some((s) => s.gapTop !== undefined);

  function resetAllLayout() {
    edit((d) => {
      delete d.theme.layout;
      d.theme.fontSize = "md";
      d.theme.spacing = "normal";
      for (const s of d.sections) delete s.gapTop;
    });
    notify("Đã đặt lại giãn cách và lề về mặc định của mẫu.");
  }

  function fitOnePage() {
    const sheet = sheetRef.current;
    const h0 = sheet?.offsetHeight || sheetHeight;
    if (h0 <= A4_HEIGHT_PX + 2) {
      notify("CV hiện đã vừa gọn trong 1 trang A4.");
      return;
    }
    const fitKey = `fit-${Date.now()}`;
    const cur = resolveLayout(latestRef.current.doc);
    const ratio = A4_HEIGHT_PX / h0;
    const k = Math.max(0.58, Math.min(0.95, ratio * 0.96));
    let next: Partial<CvLayout> = {
      sectionGap: clampLayoutValue("sectionGap", Math.min(cur.sectionGap, Math.round(cur.sectionGap * k))),
      itemGap: clampLayoutValue("itemGap", Math.min(cur.itemGap, Math.round(cur.itemGap * k))),
      marginY: clampLayoutValue("marginY", Math.max(7, Math.round(cur.marginY * (0.5 + 0.5 * k)))),
      marginX: clampLayoutValue("marginX", Math.max(8, Math.round(cur.marginX * (0.65 + 0.35 * k)))),
      lineHeight: clampLayoutValue("lineHeight", Math.max(1.22, cur.lineHeight - (1 - k) * 0.75)),
      fontSize: clampLayoutValue("fontSize", Math.max(11, cur.fontSize - (1 - k) * 4.5)),
    };

    const applyPass = (patch: Partial<CvLayout>) => {
      edit(
        (d) => {
          d.theme.layout = { ...(d.theme.layout || {}), ...patch };
          for (const s of d.sections) delete s.gapTop;
        },
        true,
        fitKey,
      );
    };

    applyPass(next);

    let step = 0;
    const refine = () => {
      const h = sheetRef.current?.offsetHeight || 0;
      if (h <= A4_HEIGHT_PX + 2) {
        notify("Đã tự căn bố cục vừa 1 trang A4. Có thể Hoàn tác nếu cần.");
        return;
      }
      step += 1;
      const now = resolveLayout(latestRef.current.doc);
      const canTighten =
        now.sectionGap > 7 ||
        now.itemGap > 4 ||
        now.marginY > 7 ||
        now.marginX > 8 ||
        now.lineHeight > 1.2 ||
        now.fontSize > 10.5;
      if (step > 5 || !canTighten) {
        notify("Đã thu gọn tối đa ở mức dễ đọc. Bạn có thể rút gọn thêm nội dung để vừa 1 trang.");
        return;
      }
      next = {
        sectionGap: clampLayoutValue("sectionGap", now.sectionGap - 2),
        itemGap: clampLayoutValue("itemGap", now.itemGap - 1),
        marginY: clampLayoutValue("marginY", Math.max(7, now.marginY - 1)),
        marginX: clampLayoutValue("marginX", Math.max(8, now.marginX - 1)),
        lineHeight: clampLayoutValue("lineHeight", Math.max(1.2, now.lineHeight - 0.05)),
        fontSize: clampLayoutValue("fontSize", Math.max(10.5, now.fontSize - 0.5)),
      };
      applyPass(next);
      requestAnimationFrame(() => requestAnimationFrame(refine));
    };
    requestAnimationFrame(() => requestAnimationFrame(refine));
  }

  async function startNew(next: CvDocument, nextTitle: string) {
    await persist();
    savedRef.current = "";
    dispatch({ type: "reset", doc: next });
    setTitle(nextTitle);
    setCvId(null);
    latestRef.current.cvId = null;
    setStartOpen(false);
    setOpenId("profile");
    setTab("content");
  }

  async function duplicateCv() {
    setBusy(true);
    try {
      await persist();
      const created: SavedCv = await accountRequest("users/me/generated-cv", "POST", {
        title: `${title} (bản sao)`,
        templateId: doc.templateId,
        data: doc,
      });
      setList((prev) => [created, ...prev]);
      openRow(created);
      notify("Đã tạo bản sao CV.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không nhân bản được CV.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteCv() {
    if (!cvId) return;
    setBusy(true);
    try {
      await accountRequest(`users/me/generated-cv/${cvId}`, "DELETE");
      const rest = list.filter((row) => row.id !== cvId);
      setList(rest);
      if (rest.length) openRow(rest[0]);
      else {
        savedRef.current = JSON.stringify({ title: INITIAL_TITLE, doc: INITIAL_DOC });
        dispatch({ type: "reset", doc: INITIAL_DOC });
        setTitle(INITIAL_TITLE);
        setCvId(null);
        setStartOpen(true);
      }
      setMenuOpen(false);
      setConfirmDelete(false);
      notify("Đã xóa CV.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không xóa được CV.");
    } finally {
      setBusy(false);
    }
  }

  async function fetchProfileData() {
    return accountRequest("users/me/profile");
  }

  async function fillFromProfile() {
    setBusy(true);
    try {
      const data = await fetchProfileData();
      dispatch({ type: "replace", doc: profileToDocument(data, doc) });
      notify("Đã điền thông tin từ hồ sơ. Có thể Hoàn tác nếu cần.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không lấy được hồ sơ.");
    } finally {
      setBusy(false);
    }
  }

  async function changePhoto(file?: File) {
    if (!file) return;
    setBusy(true);
    try {
      const url = await uploadImage(file);
      edit((d) => {
        d.profile.photoUrl = url;
        if (d.theme.photo === "none") d.theme.photo = "circle";
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không tải được ảnh.");
    } finally {
      setBusy(false);
    }
  }

  async function useProfilePhoto() {
    setBusy(true);
    try {
      const data = await fetchProfileData();
      const url = data?.profile?.avatarUrl;
      if (!url) throw new Error("Hồ sơ của bạn chưa có ảnh đại diện.");
      edit((d) => void (d.profile.photoUrl = url));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không lấy được ảnh hồ sơ.");
    } finally {
      setBusy(false);
    }
  }

  function chooseTemplate(id: TemplateId) {
    edit((d) => {
      const previous = templateMeta(d.templateId);
      if (d.theme.accent === previous.accent) d.theme.accent = templateMeta(id).accent;
      d.templateId = id;
    });
  }

  function addSection(kind: SectionKind) {
    const created = newSection(kind, {
      items:
        kind === "summary"
          ? []
          : kind === "skills"
            ? [newItem({ title: "Kỹ năng" })]
            : [newItem({ bullets: KIND_META[kind].bullets ? [""] : [] })],
    });
    edit((d) => void d.sections.push(created));
    focusSection(created.id);
  }

  function addItem(s: CvSection) {
    const created = newItem({ bullets: KIND_META[s.kind].bullets ? [""] : [] });
    edit((d) => void section(d, s.id)?.items.push(created));
  }

  function moveItem(sectionId: string, index: number, dir: -1 | 1) {
    edit((d) => {
      const s = section(d, sectionId);
      if (!s) return;
      const target = index + dir;
      if (target < 0 || target >= s.items.length) return;
      [s.items[index], s.items[target]] = [s.items[target], s.items[index]];
    });
  }

  function endLayoutDrag() {
    layoutDragRef.current = null;
    setDragId(null);
    setDropTarget(null);
  }

  function renderLayoutRow(s: CvSection, index: number, siblings: CvSection[]) {
    const other = s.column === "main" ? "side" : "main";
    const swapWith = (dir: -1 | 1) => {
      const sibling = siblings[index + dir];
      if (sibling) edit((d) => reorderSection(d, s.id, sibling.id, dir < 0 ? "before" : "after"));
    };
    return (
      <div
        key={s.id}
        className={`cvx-layout-row${dragId === s.id ? " is-dragging" : ""}${s.visible ? "" : " is-hidden"}`}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", s.id);
          layoutDragRef.current = s.id;
          setDragId(s.id);
        }}
        onDragEnd={endLayoutDrag}
        onDragOver={(e) => {
          const from = layoutDragRef.current || dragId;
          if (!from || from === s.id) return;
          e.preventDefault();
          const rect = e.currentTarget.getBoundingClientRect();
          const pos: DropPos = e.clientY < rect.top + rect.height / 2 ? "before" : "after";
          if (dropTarget?.id !== s.id || dropTarget.pos !== pos) setDropTarget({ id: s.id, pos });
        }}
        onDrop={(e) => {
          e.preventDefault();
          const from = layoutDragRef.current || dragId;
          if (from && from !== s.id) {
            const rect = e.currentTarget.getBoundingClientRect();
            const pos = dropTarget?.id === s.id ? dropTarget.pos : e.clientY < rect.top + rect.height / 2 ? "before" : "after";
            edit((d) => reorderSection(d, from, s.id, pos));
          }
          endLayoutDrag();
        }}
      >
        {dropTarget?.id === s.id && <span className={`cvx-drop-line is-${dropTarget.pos}`} aria-hidden="true" />}
        <DotsSixVertical size={18} className="cvx-grip" />
        <span className="cvx-layout-name">{sectionTitle(s, doc.locale)}</span>
        <div className="cvx-row-tools">
          <button type="button" className="cvx-mini-btn" title="Đưa lên" aria-label="Đưa lên" disabled={index === 0} onClick={() => swapWith(-1)}>
            <ArrowUp size={15} />
          </button>
          <button type="button" className="cvx-mini-btn" title="Đưa xuống" aria-label="Đưa xuống" disabled={index === siblings.length - 1} onClick={() => swapWith(1)}>
            <ArrowDown size={15} />
          </button>
          {meta.twoColumn && (
            <button type="button" className="cvx-mini-btn" title={other === "side" ? "Chuyển sang cột phụ" : "Chuyển sang cột chính"} aria-label="Chuyển cột" onClick={() => edit((d) => moveToColumn(d, s.id, other))}>
              <ArrowsLeftRight size={15} />
            </button>
          )}
          <button type="button" className="cvx-mini-btn" title={s.visible ? "Ẩn" : "Hiện"} aria-label={s.visible ? "Ẩn" : "Hiện"} onClick={() => edit((d) => void (section(d, s.id)!.visible = !s.visible))}>
            {s.visible ? <Eye size={15} /> : <EyeSlash size={15} />}
          </button>
          <button type="button" className="cvx-mini-btn is-danger" title="Xóa mục" aria-label="Xóa mục" onClick={() => { edit((d) => void (d.sections = d.sections.filter((x) => x.id !== s.id))); notify("Đã xóa mục. Có thể Hoàn tác nếu cần."); }}>
            <Trash size={15} />
          </button>
        </div>
      </div>
    );
  }

  function renderColumnDrop(column: CvSection["column"]) {
    if (!dragId) return null;
    return (
      <div
        className={`cvx-layout-drop${dropTarget?.id === `col:${column}` ? " is-over" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          if (dropTarget?.id !== `col:${column}`) setDropTarget({ id: `col:${column}`, pos: "after" });
        }}
        onDragLeave={() => setDropTarget(null)}
        onDrop={(e) => {
          e.preventDefault();
          const from = layoutDragRef.current || dragId;
          if (from) edit((d) => moveToColumn(d, from, column));
          endLayoutDrag();
        }}
      >
        Thả vào đây
      </div>
    );
  }

  function downloadPdf() {
    const previous = document.title;
    document.title = title.trim() || INITIAL_TITLE;
    const restore = () => {
      document.title = previous;
      window.removeEventListener("afterprint", restore);
    };
    window.addEventListener("afterprint", restore);
    notify("Chọn “Lưu dưới dạng PDF” trong hộp thoại in.");
    window.setTimeout(() => window.print(), 50);
  }

  const saveLabel =
    saveState === "saving"
      ? "Đang lưu…"
      : saveState === "dirty"
        ? "Chưa lưu"
        : saveState === "error"
          ? "Lưu thất bại"
          : saveState === "saved"
            ? "Đã lưu"
            : "";

  const profileFields: [keyof CvProfile, string, string][] = [
    ["email", "Email", "ban@email.com"],
    ["phone", "Số điện thoại", "0912 345 678"],
    ["location", "Địa điểm", "TP. Hồ Chí Minh"],
    ["website", "Website / Portfolio", "tenban.com"],
    ["linkedin", "LinkedIn", "linkedin.com/in/tenban"],
    ["github", "GitHub", "github.com/tenban"],
  ];

  function renderItemEditor(s: CvSection, item: CvItem, index: number) {
    const k = KIND_META[s.kind];
    const set = <K extends keyof CvItem>(key: K, value: CvItem[K], coalesce = true) =>
      updateItem(s.id, item.id, (it) => void (it[key] = value), coalesce);

    if (s.kind === "skills")
      return (
        <div key={item.id} className="cvx-item">
          <div className="cvx-item-head">
            <input
              className="cvx-item-title-input"
              value={item.title}
              placeholder="Tên nhóm (VD: Ngôn ngữ lập trình)"
              onChange={(e) => set("title", e.target.value)}
            />
            <ItemTools index={index} total={s.items.length} onMove={(dir) => moveItem(s.id, index, dir)} onRemove={() => edit((d) => void (section(d, s.id)!.items = section(d, s.id)!.items.filter((it) => it.id !== item.id)))} />
          </div>
          <TagInput value={item.tags} onChange={(tags) => set("tags", tags, false)} placeholder="VD: React, TypeScript — nhấn Enter để thêm" />
        </div>
      );

    if (s.kind === "languages")
      return (
        <div key={item.id} className="cvx-item">
          <div className="cvx-item-head">
            <strong>{item.title || "Ngôn ngữ mới"}</strong>
            <ItemTools index={index} total={s.items.length} onMove={(dir) => moveItem(s.id, index, dir)} onRemove={() => edit((d) => void (section(d, s.id)!.items = section(d, s.id)!.items.filter((it) => it.id !== item.id)))} />
          </div>
          <div className="cvx-grid2">
            <Field label="Ngôn ngữ">
              <input value={item.title} placeholder="Tiếng Anh" onChange={(e) => set("title", e.target.value)} />
            </Field>
            <Field label="Trình độ">
              <input value={item.subtitle} placeholder="IELTS 7.0" onChange={(e) => set("subtitle", e.target.value)} />
            </Field>
          </div>
          <Field label="Mức độ thành thạo">
            <div className="cvx-level">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" className={item.level >= n ? "is-on" : ""} aria-label={`Mức ${n}`} onClick={() => set("level", item.level === n ? 0 : n, false)} />
              ))}
            </div>
          </Field>
        </div>
      );

    return (
      <div key={item.id} className="cvx-item">
        <div className="cvx-item-head">
          <strong>{item.title || item.subtitle || k.addLabel.replace("Thêm ", "").replace(/^./, (c) => c.toUpperCase())}</strong>
          <ItemTools index={index} total={s.items.length} onMove={(dir) => moveItem(s.id, index, dir)} onRemove={() => edit((d) => void (section(d, s.id)!.items = section(d, s.id)!.items.filter((it) => it.id !== item.id)))} />
        </div>
        <div className="cvx-grid2">
          <Field label={k.title}>
            <input value={item.title} onChange={(e) => set("title", e.target.value)} />
          </Field>
          <Field label={k.subtitle}>
            <input value={item.subtitle} onChange={(e) => set("subtitle", e.target.value)} />
          </Field>
        </div>
        {k.dates !== "none" && (
          <div className="cvx-grid2">
            {k.dates === "range" && (
              <Field label="Bắt đầu">
                <input type="month" value={/^\d{4}-\d{2}$/.test(item.start) ? item.start : ""} onChange={(e) => set("start", e.target.value, false)} />
              </Field>
            )}
            <Field label={k.dates === "range" ? "Kết thúc" : "Thời gian"}>
              <input type="month" disabled={item.current} value={/^\d{4}-\d{2}$/.test(item.end) ? item.end : ""} onChange={(e) => set("end", e.target.value, false)} />
            </Field>
          </div>
        )}
        {k.dates === "range" && (
          <label className="cvx-check">
            <input type="checkbox" checked={item.current} onChange={(e) => set("current", e.target.checked, false)} />
            <span>{s.kind === "education" ? "Đang học" : "Hiện tại vẫn đang tham gia"}</span>
          </label>
        )}
        {(k.location || k.link) && (
          <div className="cvx-grid2">
            {k.location && (
              <Field label="Địa điểm">
                <input value={item.location} onChange={(e) => set("location", e.target.value)} />
              </Field>
            )}
            {k.link && (
              <Field label="Đường dẫn">
                <input value={item.link} placeholder="github.com/..." onChange={(e) => set("link", e.target.value)} />
              </Field>
            )}
          </div>
        )}
        {k.tags && (
          <Field label={k.tags}>
            <TagInput value={item.tags} onChange={(tags) => set("tags", tags, false)} />
          </Field>
        )}
        {k.bullets && (
          <div className="cvx-field">
            <span>{k.bullets}</span>
            <BulletEditor
              bullets={item.bullets}
              onChange={(bullets, coalesce) => set("bullets", bullets, coalesce)}
            />
          </div>
        )}
      </div>
    );
  }

  function renderSectionEditor(s: CvSection) {
    if (s.kind === "summary") {
      const words = s.text.trim().split(/\s+/).filter(Boolean).length;
      return (
        <Field label="Nội dung" hint={`${words} từ · nên từ 30 đến 90 từ`}>
          <textarea
            rows={6}
            value={s.text}
            placeholder="Tóm tắt kinh nghiệm, thế mạnh nổi bật và mục tiêu nghề nghiệp."
            onChange={(e) => edit((d) => void (section(d, s.id)!.text = e.target.value), true)}
          />
        </Field>
      );
    }
    return (
      <>
        {s.items.map((item, index) => renderItemEditor(s, item, index))}
        <button type="button" className="cvx-add-btn" onClick={() => addItem(s)}>
          <Plus size={15} /> {KIND_META[s.kind].addLabel}
        </button>
      </>
    );
  }

  const addableKinds = ALL_KINDS.filter(
    (kind) => kind === "custom" || !doc.sections.some((s) => s.kind === kind),
  );

  return (
    <div className="cvx-app" data-mobile-view={mobileView}>
      <header className="cvx-topbar">
        <div className="cvx-topbar-left">
          <div className="cvx-menu-anchor" ref={menuRef}>
            <button type="button" className="cvx-btn cvx-btn-ghost" aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)}>
              <Files size={17} /> CV của tôi <span className="cvx-count">{list.length}</span>
              <CaretDown size={13} />
            </button>
            {menuOpen && (
              <div className="cvx-menu">
                <div className="cvx-menu-list">
                  {list.map((row) => (
                    <button key={row.id} type="button" className={row.id === cvId ? "is-active" : ""} onClick={() => void persist().then(() => openRow(row))}>
                      <span>{row.title}</span>
                      {row.id === cvId && <Check size={14} weight="bold" />}
                    </button>
                  ))}
                  {!list.length && <p className="cvx-menu-empty">Chưa có CV nào được lưu.</p>}
                </div>
                <div className="cvx-menu-actions">
                  <button type="button" onClick={() => { setMenuOpen(false); setStartOpen(true); }}>
                    <FilePlus size={16} /> Tạo CV mới
                  </button>
                  <button type="button" disabled={busy} onClick={() => void duplicateCv()}>
                    <Copy size={16} /> Nhân bản CV này
                  </button>
                  {cvId && (
                    <button type="button" disabled={busy} className="is-danger" onClick={() => (confirmDelete ? void deleteCv() : setConfirmDelete(true))}>
                      <Trash size={16} /> {confirmDelete ? "Bấm lần nữa để xóa" : "Xóa CV này"}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
          <input
            className="cvx-title-input"
            aria-label="Tên CV"
            value={title}
            maxLength={120}
            onChange={(e) => setTitle(e.target.value)}
          />
          {saveLabel && (
            <span className={`cvx-save cvx-save-${saveState}`}>
              {saveState === "saved" && <CheckCircle size={14} weight="fill" />}
              {saveState === "error" && <WarningCircle size={14} weight="fill" />}
              {saveLabel}
            </span>
          )}
        </div>
        <div className="cvx-topbar-right">
          <button type="button" className="cvx-icon-btn" title="Hoàn tác (Ctrl+Z)" aria-label="Hoàn tác" disabled={!hist.past.length} onClick={() => dispatch({ type: "undo" })}>
            <ArrowArcLeft size={18} />
          </button>
          <button type="button" className="cvx-icon-btn" title="Làm lại (Ctrl+Y)" aria-label="Làm lại" disabled={!hist.future.length} onClick={() => dispatch({ type: "redo" })}>
            <ArrowArcRight size={18} />
          </button>
          <span className="cvx-divider" />
          <button type="button" className="cvx-btn cvx-btn-primary" onClick={downloadPdf}>
            <Printer size={17} /> Tải PDF
          </button>
        </div>
      </header>

      <div className="cvx-mobile-switch">
        <button type="button" className={mobileView === "edit" ? "is-active" : ""} onClick={() => setMobileView("edit")}>Chỉnh sửa</button>
        <button type="button" className={mobileView === "preview" ? "is-active" : ""} onClick={() => setMobileView("preview")}>Xem trước</button>
      </div>

      {(toast || error) && (
        <div className={`cvx-toast${error ? " is-error" : ""}`} role={error ? "alert" : "status"}>
          <span>{error || toast}</span>
          <button type="button" aria-label="Đóng" onClick={() => { setError(""); setToast(""); }}>
            <X size={14} />
          </button>
        </div>
      )}

      <div className="cvx-body">
        <aside className="cvx-panel">
          <nav className="cvx-tabs" aria-label="Công cụ CV">
            {([
              ["content", "Nội dung"],
              ["design", "Mẫu & Giao diện"],
              ["layout", "Bố cục"],
              ["review", "Đánh giá"],
            ] as [Tab, string][]).map(([key, label]) => (
              <button key={key} type="button" className={tab === key ? "is-active" : ""} onClick={() => { setTab(key); panelScrollRef.current?.scrollTo({ top: 0 }); }}>
                {label}
                {key === "review" && (
                  <span className={`cvx-tab-badge${review.score >= 85 ? " is-good" : review.score >= 60 ? " is-mid" : ""}`}>{review.score}</span>
                )}
              </button>
            ))}
          </nav>

          <div className="cvx-panel-scroll" ref={panelScrollRef}>
            {tab === "design" && (
              <div className="cvx-stack">
                <div className="cvx-subtabs" role="tablist">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={designSub === "templates"}
                    className={designSub === "templates" ? "is-active" : ""}
                    onClick={() => {
                      setDesignSub("templates");
                      panelScrollRef.current?.scrollTo({ top: 0 });
                    }}
                  >
                    Mẫu CV ({TEMPLATES.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={designSub === "style"}
                    className={designSub === "style" ? "is-active" : ""}
                    onClick={() => {
                      setDesignSub("style");
                      panelScrollRef.current?.scrollTo({ top: 0 });
                    }}
                  >
                    Tùy chỉnh & Giãn cách
                  </button>
                </div>

                {designSub === "templates" ? (
                  <>
                    <div className="cvx-filter">
                      {TEMPLATE_FILTERS.map(([key, label]) => (
                        <button key={key} type="button" className={templateFilter === key ? "is-active" : ""} onClick={() => setTemplateFilter(key)}>
                          {label}
                        </button>
                      ))}
                    </div>
                    <div className="cvx-thumbs">
                      {TEMPLATES.filter((t) => templateFilter === "all" || t.tags.includes(templateFilter)).map((t) => (
                        <button key={t.id} type="button" className={`cvx-thumb${doc.templateId === t.id ? " is-active" : ""}`} onClick={() => chooseTemplate(t.id)}>
                          <TemplateThumb doc={{ ...thumbBase, templateId: t.id, theme: { ...thumbBase.theme, accent: doc.templateId === t.id ? doc.theme.accent : t.accent } }} width={164} />
                          <span className="cvx-thumb-meta">
                            <strong>{t.name}</strong>
                            <small>{t.description}</small>
                          </span>
                          {doc.templateId === t.id && <span className="cvx-thumb-check"><Check size={13} weight="bold" /></span>}
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="cvx-quick">
                      <button type="button" className="cvx-btn cvx-btn-ghost" onClick={fitOnePage}>
                        <ArrowsInLineVertical size={16} /> Căn vừa 1 trang
                      </button>
                      <button type="button" className="cvx-btn cvx-btn-ghost" disabled={!hasCustomLayout} onClick={resetAllLayout}>
                        <ArrowCounterClockwise size={16} /> Đặt lại mặc định
                      </button>
                    </div>
                    <p className="cvx-muted">
                      Mẹo: Bạn cũng có thể kéo trực tiếp khoảng trống giữa các mục, đường chia cột, lề trang và góc ảnh ngay trên tờ CV.
                    </p>

                    <div className="cvx-group">
                      <span className="cvx-group-label">Màu chủ đạo</span>
                      <div className="cvx-swatches">
                        {ACCENTS.map((hex) => (
                          <button key={hex} type="button" aria-label={`Màu ${hex}`} className={doc.theme.accent === hex ? "is-active" : ""} style={{ background: hex }} onClick={() => edit((d) => void (d.theme.accent = hex))} />
                        ))}
                        <label className="cvx-swatch-custom" title="Màu tùy chọn">
                          <input type="color" value={doc.theme.accent} onChange={(e) => edit((d) => void (d.theme.accent = e.target.value), true)} />
                        </label>
                      </div>
                    </div>

                    <div className="cvx-group">
                      <span className="cvx-group-label">Phông chữ</span>
                      <Seg value={doc.theme.font} options={FONT_OPTIONS} onChange={(v) => edit((d) => void (d.theme.font = v))} />
                    </div>

                    <div className="cvx-style-card">
                      <span className="cvx-group-label">Chữ & Giãn dòng</span>
                      <Slider
                        label="Cỡ chữ"
                        value={layout.fontSize}
                        defaultValue={meta.defaults.fontSize}
                        {...LAYOUT_LIMITS.fontSize}
                        unit="px"
                        onChange={(v, mk) => canvasActions.setLayout({ fontSize: v }, mk)}
                        onReset={() => canvasActions.resetLayoutKey("fontSize")}
                      />
                      <Slider
                        label="Giãn dòng"
                        value={layout.lineHeight}
                        defaultValue={meta.defaults.lineHeight}
                        {...LAYOUT_LIMITS.lineHeight}
                        format={(v) => v.toFixed(2)}
                        onChange={(v, mk) => canvasActions.setLayout({ lineHeight: v }, mk)}
                        onReset={() => canvasActions.resetLayoutKey("lineHeight")}
                      />
                    </div>

                    <div className="cvx-style-card">
                      <span className="cvx-group-label">Khoảng cách & Lề trang</span>
                      <Slider
                        label="Khoảng cách giữa các mục"
                        value={layout.sectionGap}
                        defaultValue={meta.defaults.sectionGap}
                        {...LAYOUT_LIMITS.sectionGap}
                        unit="px"
                        onChange={(v, mk) => canvasActions.setLayout({ sectionGap: v }, mk)}
                        onReset={() => canvasActions.resetLayoutKey("sectionGap")}
                      />
                      <Slider
                        label="Khoảng cách giữa các dòng mục"
                        value={layout.itemGap}
                        defaultValue={meta.defaults.itemGap}
                        {...LAYOUT_LIMITS.itemGap}
                        unit="px"
                        onChange={(v, mk) => canvasActions.setLayout({ itemGap: v }, mk)}
                        onReset={() => canvasActions.resetLayoutKey("itemGap")}
                      />
                      <Slider
                        label="Lề trên / dưới"
                        value={layout.marginY}
                        defaultValue={meta.defaults.marginY}
                        {...LAYOUT_LIMITS.marginY}
                        unit="mm"
                        onChange={(v, mk) => canvasActions.setLayout({ marginY: v }, mk)}
                        onReset={() => canvasActions.resetLayoutKey("marginY")}
                      />
                      <Slider
                        label="Lề trái / phải"
                        value={layout.marginX}
                        defaultValue={meta.defaults.marginX}
                        {...LAYOUT_LIMITS.marginX}
                        unit="mm"
                        onChange={(v, mk) => canvasActions.setLayout({ marginX: v }, mk)}
                        onReset={() => canvasActions.resetLayoutKey("marginX")}
                      />
                    </div>

                    {meta.twoColumn && (
                      <div className="cvx-style-card">
                        <span className="cvx-group-label">Tỉ lệ cột</span>
                        <Slider
                          label="Độ rộng cột phụ"
                          value={layout.sideWidth}
                          defaultValue={meta.defaults.sideWidth}
                          {...LAYOUT_LIMITS.sideWidth}
                          format={(v) => `${v}% / ${100 - v}%`}
                          onChange={(v, mk) => canvasActions.setLayout({ sideWidth: v }, mk)}
                          onReset={() => canvasActions.resetLayoutKey("sideWidth")}
                        />
                        {meta.defaults.columnGap > 0 && (
                          <Slider
                            label="Khoảng trống giữa 2 cột"
                            value={layout.columnGap}
                            defaultValue={meta.defaults.columnGap}
                            {...LAYOUT_LIMITS.columnGap}
                            unit="mm"
                            onChange={(v, mk) => canvasActions.setLayout({ columnGap: v }, mk)}
                            onReset={() => canvasActions.resetLayoutKey("columnGap")}
                          />
                        )}
                      </div>
                    )}

                    <div className="cvx-group-row">
                      <div className="cvx-group">
                        <span className="cvx-group-label">Ảnh đại diện</span>
                        <Seg value={doc.theme.photo} options={PHOTO_OPTIONS} disabled={!meta.photo} onChange={(v) => edit((d) => void (d.theme.photo = v))} />
                        {!meta.photo && <small className="cvx-muted">Mẫu này không dùng ảnh.</small>}
                      </div>
                      <div className="cvx-group">
                        <span className="cvx-group-label">Ngôn ngữ tiêu đề</span>
                        <Seg value={doc.locale} options={[["vi", "Tiếng Việt"], ["en", "English"]]} onChange={(v) => edit((d) => void (d.locale = v))} />
                      </div>
                    </div>

                    {meta.photo && doc.theme.photo !== "none" && (
                      <div className="cvx-style-card">
                        <Slider
                          label="Kích thước ảnh"
                          value={layout.photoSize}
                          defaultValue={meta.defaults.photoSize}
                          {...LAYOUT_LIMITS.photoSize}
                          unit="px"
                          onChange={(v, mk) => canvasActions.setLayout({ photoSize: v }, mk)}
                          onReset={() => canvasActions.resetLayoutKey("photoSize")}
                        />
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {tab === "content" && (
              <div className="cvx-stack">
                <div className="cvx-quick">
                  <button type="button" className="cvx-btn cvx-btn-ghost" disabled={busy} onClick={() => void fillFromProfile()}>
                    <UserCircle size={17} /> Điền từ hồ sơ
                  </button>
                  <button type="button" className="cvx-btn cvx-btn-ghost" onClick={() => setSampleOpen(true)}>
                    <Sparkle size={17} /> Nội dung mẫu
                  </button>
                </div>

                <div id="cvx-acc-profile" className={`cvx-acc${openId === "profile" ? " is-open" : ""}`}>
                  <button type="button" className="cvx-acc-head" onClick={() => setOpenId(openId === "profile" ? "" : "profile")}>
                    <span>Thông tin cá nhân</span>
                    <CaretDown size={14} className="cvx-caret" />
                  </button>
                  {openId === "profile" && (
                    <div className="cvx-acc-body">
                      <div className="cvx-photo-row">
                        {doc.profile.photoUrl ? (
                          <img src={doc.profile.photoUrl} alt="Ảnh đại diện" className="cvx-photo-preview" />
                        ) : (
                          <div className="cvx-photo-preview is-empty"><UserCircle size={30} /></div>
                        )}
                        <div className="cvx-photo-actions">
                          <input ref={photoInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="visually-hidden" onChange={(e) => { void changePhoto(e.target.files?.[0]); e.target.value = ""; }} />
                          <button type="button" className="cvx-btn cvx-btn-ghost" disabled={busy} onClick={() => photoInputRef.current?.click()}>
                            <UploadSimple size={16} /> Tải ảnh
                          </button>
                          <button type="button" className="cvx-btn cvx-btn-ghost" disabled={busy} onClick={() => void useProfilePhoto()}>
                            <UserCircle size={16} /> Ảnh hồ sơ
                          </button>
                          {doc.profile.photoUrl && (
                            <button type="button" className="cvx-link-btn" onClick={() => edit((d) => void (d.profile.photoUrl = ""))}>
                              Gỡ ảnh
                            </button>
                          )}
                        </div>
                      </div>
                      <Field label="Họ và tên">
                        <input value={doc.profile.fullName} onChange={(e) => edit((d) => void (d.profile.fullName = e.target.value), true)} />
                      </Field>
                      <Field label="Vị trí ứng tuyển">
                        <input value={doc.profile.headline} placeholder="VD: Chuyên viên Kinh doanh, Kế toán, Kỹ sư…" onChange={(e) => edit((d) => void (d.profile.headline = e.target.value), true)} />
                      </Field>
                      <div className="cvx-grid2">
                        {profileFields.map(([key, label, placeholder]) => (
                          <Field key={key} label={label}>
                            <input value={doc.profile[key]} placeholder={placeholder} onChange={(e) => edit((d) => void (d.profile[key] = e.target.value), true)} />
                          </Field>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {doc.sections.map((s) => (
                  <div key={s.id} id={`cvx-acc-${s.id}`} className={`cvx-acc${openId === s.id ? " is-open" : ""}${s.visible ? "" : " is-hidden"}`}>
                    <div className="cvx-acc-head-row">
                      <button type="button" className="cvx-acc-head" onClick={() => setOpenId(openId === s.id ? "" : s.id)}>
                        <span>{sectionTitle(s, doc.locale)}</span>
                        {s.kind !== "summary" && <em className="cvx-acc-count">{s.items.length}</em>}
                        <CaretDown size={14} className="cvx-caret" />
                      </button>
                      <button type="button" className="cvx-mini-btn" title={s.visible ? "Ẩn khỏi CV" : "Hiện trên CV"} aria-label={s.visible ? "Ẩn khỏi CV" : "Hiện trên CV"} onClick={() => edit((d) => void (section(d, s.id)!.visible = !s.visible))}>
                        {s.visible ? <Eye size={16} /> : <EyeSlash size={16} />}
                      </button>
                    </div>
                    {openId === s.id && (
                      <div className="cvx-acc-body">
                        <Field label="Tên mục">
                          <input value={sectionTitle(s, doc.locale)} onChange={(e) => canvasActions.setSectionTitle(s.id, e.target.value)} />
                        </Field>
                        {renderSectionEditor(s)}
                      </div>
                    )}
                  </div>
                ))}

                <button type="button" className="cvx-add-btn" onClick={() => setTab("layout")}>
                  <Plus size={15} /> Thêm mục khác
                </button>
              </div>
            )}

            {tab === "layout" && (
              <div className="cvx-stack">
                <p className="cvx-muted">Kéo thả để sắp xếp, ngay tại đây hoặc trực tiếp trên CV.</p>
                {meta.twoColumn ? (
                  (["main", "side"] as const).map((column) => {
                    const rows = doc.sections.filter((s) => s.column === column);
                    return (
                      <div key={column} className="cvx-group">
                        <span className="cvx-group-label">{column === "main" ? "Cột chính" : "Cột phụ"}</span>
                        <div className="cvx-layout-list">
                          {rows.map((s, index) => renderLayoutRow(s, index, rows))}
                          {!rows.length && !dragId && <p className="cvx-layout-empty">Chưa có mục nào</p>}
                          {renderColumnDrop(column)}
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="cvx-layout-list">
                    {doc.sections.map((s, index) => renderLayoutRow(s, index, doc.sections))}
                  </div>
                )}
                <div className="cvx-group">
                  <span className="cvx-group-label">Thêm mục</span>
                  <div className="cvx-add-kinds">
                    {addableKinds.map((kind) => (
                      <button key={kind} type="button" onClick={() => addSection(kind)}>
                        <Plus size={13} /> {defaultLabel(kind, doc.locale)}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {tab === "review" && (
              <div className="cvx-stack">
                <div className="cvx-score">
                  <div className="cvx-score-ring" style={{ background: `conic-gradient(var(--accent) ${review.score * 3.6}deg, var(--line) 0)` }}>
                    <span>{review.score}</span>
                  </div>
                  <div>
                    <strong>{review.score >= 85 ? "CV rất tốt" : review.score >= 60 ? "Gần hoàn thiện" : "Cần bổ sung thêm"}</strong>
                    <p className="cvx-muted">Hoàn thành các mục dưới đây để CV thuyết phục hơn.</p>
                  </div>
                </div>
                <div className="cvx-checks">
                  {review.checks.map((c) => (
                    <div key={c.id} className={`cvx-check-item${c.ok ? " is-ok" : ""}`}>
                      {c.ok ? <CheckCircle size={18} weight="fill" /> : <WarningCircle size={18} weight="fill" />}
                      <div>
                        <span>{c.label}</span>
                        {!c.ok && c.hint && <small>{c.hint}</small>}
                      </div>
                      {!c.ok && (
                        <button type="button" className="cvx-link-btn" onClick={() => focusSection(c.target)}>
                          Sửa
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </aside>

        <section className="cvx-stage" aria-label="Xem trước CV">
          <div className="cvx-stage-toolbar">
            <div className="cvx-stage-left">
              <span className={`cvx-pages${pages > 2 ? " is-warn" : ""}`}>
                {pages} trang A4
              </span>
              {pages > 1 && (
                <button type="button" className="cvx-btn cvx-btn-ghost" onClick={fitOnePage}>
                  <ArrowsInLineVertical size={15} /> Căn vừa 1 trang
                </button>
              )}
            </div>
            <div className="cvx-stage-right">
              <button
                type="button"
                className={`cvx-btn cvx-btn-ghost${showGuides ? " is-active" : ""}`}
                aria-pressed={showGuides}
                title="Hiện các đường kéo lề, cột và khoảng cách mục trực tiếp trên trang CV"
                onClick={() => setShowGuides((v) => !v)}
              >
                <Ruler size={16} /> Đường căn
              </button>
              <div className="cvx-zoom">
                <button type="button" className="cvx-mini-btn" title="Thu nhỏ" aria-label="Thu nhỏ" onClick={() => setZoom(Math.max(0.4, Math.round((scale - 0.1) * 10) / 10))}>
                  <MagnifyingGlassMinus size={16} />
                </button>
                <span>{Math.round(scale * 100)}%</span>
                <button type="button" className="cvx-mini-btn" title="Phóng to" aria-label="Phóng to" onClick={() => setZoom(Math.min(1.5, Math.round((scale + 0.1) * 10) / 10))}>
                  <MagnifyingGlassPlus size={16} />
                </button>
                <span className="cvx-zoom-sep" />
                <button type="button" className={`cvx-mini-btn${zoom === "fit" ? " is-active" : ""}`} title="Vừa khung" aria-label="Vừa khung" onClick={() => setZoom("fit")}>
                  <CornersOut size={16} />
                </button>
              </div>
            </div>
          </div>
          <div className="cvx-stage-scroll" ref={stageRef} onClick={(e) => e.target === e.currentTarget && setOpenId("")}>
            <div className="cvx-sheet-frame" style={{ width: A4_WIDTH_PX * scale, height: Math.max(sheetHeight, A4_HEIGHT_PX) * scale }}>
              <div className="cvx-sheet-scale" style={{ transform: `scale(${scale})`, width: A4_WIDTH_PX }}>
                <div ref={sheetRef} className={`cvx-sheet${canvasDrag ? " is-dragging" : ""}`}>
                  <CvTemplate
                    doc={doc}
                    editable
                    activeId={openId || null}
                    actions={canvasActions}
                    dragId={canvasDrag}
                    onDrag={setCanvasDrag}
                    scale={scale}
                    showGuides={showGuides}
                  />
                </div>
                {Array.from({ length: pages - 1 }, (_, i) => (
                  <div key={i} className="cvx-pagebreak" style={{ top: A4_HEIGHT_PX * (i + 1) }}>
                    <span>Trang {i + 2}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </div>

      {startOpen && (
        <StartModal
          canClose={list.length > 0 || hasContent(doc)}
          onClose={() => setStartOpen(false)}
          onCreate={async (templateId, start, roleId) => {
            setBusy(true);
            try {
              let next = blankDocument(templateId);
              let nextTitle = INITIAL_TITLE;
              if (start === "sample") {
                next = sampleDocument(next, roleId);
                nextTitle = sampleRole(roleId).build().title;
              } else if (start === "profile") {
                next = profileToDocument(await fetchProfileData(), next);
                if (next.profile.headline) nextTitle = `CV ${next.profile.headline}`;
              }
              await startNew(next, nextTitle);
            } catch (cause) {
              setError(cause instanceof Error ? cause.message : "Không tạo được CV.");
            } finally {
              setBusy(false);
            }
          }}
          busy={busy}
        />
      )}

      {sampleOpen && (
        <SampleModal
          doc={doc}
          onClose={() => setSampleOpen(false)}
          onApply={(roleId) => {
            dispatch({ type: "replace", doc: applySample(doc, roleId) });
            setSampleOpen(false);
            notify("Đã áp dụng nội dung mẫu. Có thể Hoàn tác nếu cần.");
          }}
        />
      )}
    </div>
  );
}

function ItemTools({
  index,
  total,
  onMove,
  onRemove,
}: {
  index: number;
  total: number;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
}) {
  return (
    <div className="cvx-row-tools">
      <button type="button" className="cvx-mini-btn" title="Đưa lên" aria-label="Đưa lên" disabled={index === 0} onClick={() => onMove(-1)}>
        <ArrowUp size={14} />
      </button>
      <button type="button" className="cvx-mini-btn" title="Đưa xuống" aria-label="Đưa xuống" disabled={index === total - 1} onClick={() => onMove(1)}>
        <ArrowDown size={14} />
      </button>
      <button type="button" className="cvx-mini-btn is-danger" title="Xóa" aria-label="Xóa" onClick={onRemove}>
        <Trash size={14} />
      </button>
    </div>
  );
}

function BulletEditor({
  bullets,
  onChange,
}: {
  bullets: string[];
  onChange: (bullets: string[], coalesce: boolean) => void;
}) {
  const [starters, setStarters] = useState(false);
  const refs = useRef<(HTMLTextAreaElement | null)[]>([]);
  const focusAt = (index: number) =>
    requestAnimationFrame(() => refs.current[index]?.focus());
  const onKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>, index: number) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      const next = [...bullets];
      next.splice(index + 1, 0, "");
      onChange(next, false);
      focusAt(index + 1);
    } else if (event.key === "Backspace" && !bullets[index] && bullets.length > 1) {
      event.preventDefault();
      onChange(bullets.filter((_, i) => i !== index), false);
      focusAt(Math.max(0, index - 1));
    }
  };
  return (
    <div className="cvx-bullets">
      {bullets.map((bullet, index) => (
        <div key={index} className="cvx-bullet">
          <span className="cvx-bullet-dot">•</span>
          <textarea
            ref={(el) => {
              refs.current[index] = el;
            }}
            rows={2}
            value={bullet}
            placeholder="Mô tả công việc và kết quả, nên có số liệu cụ thể"
            onChange={(e) => {
              const next = [...bullets];
              next[index] = e.target.value;
              onChange(next, true);
            }}
            onKeyDown={(e) => onKeyDown(e, index)}
          />
          <button type="button" className="cvx-mini-btn" title="Xóa ý" aria-label="Xóa ý" onClick={() => onChange(bullets.filter((_, i) => i !== index), false)}>
            <X size={13} />
          </button>
        </div>
      ))}
      <div className="cvx-bullet-actions">
        <button type="button" className="cvx-link-btn" onClick={() => { onChange([...bullets, ""], false); focusAt(bullets.length); }}>
          <Plus size={13} /> Thêm ý
        </button>
        <button type="button" className="cvx-link-btn" onClick={() => setStarters((v) => !v)}>
          <Sparkle size={13} /> Mẫu câu
        </button>
      </div>
      {starters && (
        <div className="cvx-starters">
          {BULLET_STARTERS.map((text) => (
            <button key={text} type="button" onClick={() => { const empty = bullets.findIndex((b) => !b.trim()); const next = [...bullets]; if (empty >= 0) next[empty] = text; else next.push(text); onChange(next, false); setStarters(false); }}>
              {text}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function StartModal({
  onClose,
  onCreate,
  canClose,
  busy,
}: {
  onClose: () => void;
  onCreate: (templateId: TemplateId, start: "profile" | "sample" | "blank", roleId: string) => void;
  canClose: boolean;
  busy: boolean;
}) {
  const [templateId, setTemplateId] = useState<TemplateId>("modern-sidebar");
  const [filter, setFilter] = useState<TemplateFilter>("all");
  const [start, setStart] = useState<"profile" | "sample" | "blank">("profile");
  const [roleId, setRoleId] = useState(SAMPLE_ROLES[0].id);
  const preview = useMemo(
    () => sampleDocument(blankDocument("modern-sidebar"), start === "sample" ? roleId : SAMPLE_ROLES[0].id),
    [start, roleId],
  );
  const groups = useMemo(() => Array.from(new Set(SAMPLE_ROLES.map((r) => r.group))), []);
  return (
    <Modal
      title="Tạo CV mới"
      wide
      onClose={canClose ? onClose : () => undefined}
      footer={
        <>
          {canClose && (
            <button type="button" className="cvx-btn cvx-btn-ghost" onClick={onClose}>
              Hủy
            </button>
          )}
          <button type="button" className="cvx-btn cvx-btn-primary" disabled={busy} onClick={() => onCreate(templateId, start, roleId)}>
            {busy ? "Đang tạo…" : "Bắt đầu"}
          </button>
        </>
      }
    >
      <div className="cvx-start">
        <div className="cvx-start-templates">
          <h3 className="cvx-h3">1. Chọn mẫu ({TEMPLATES.length} mẫu)</h3>
          <div className="cvx-filter">
            {TEMPLATE_FILTERS.map(([key, label]) => (
              <button key={key} type="button" className={filter === key ? "is-active" : ""} onClick={() => setFilter(key)}>
                {label}
              </button>
            ))}
          </div>
          <div className="cvx-thumbs cvx-thumbs-3 cvx-start-grid">
            {TEMPLATES.filter((t) => filter === "all" || t.tags.includes(filter)).map((t) => (
              <button key={t.id} type="button" className={`cvx-thumb${templateId === t.id ? " is-active" : ""}`} onClick={() => setTemplateId(t.id)}>
                <TemplateThumb doc={{ ...preview, templateId: t.id, theme: { ...preview.theme, accent: t.accent } }} width={164} />
                <span className="cvx-thumb-meta">
                  <strong>{t.name}</strong>
                  <small>{t.description}</small>
                </span>
                {templateId === t.id && <span className="cvx-thumb-check"><Check size={13} weight="bold" /></span>}
              </button>
            ))}
          </div>
        </div>
        <div>
          <h3 className="cvx-h3">2. Nội dung ban đầu</h3>
          <div className="cvx-start-options">
            {([
              ["profile", "Từ hồ sơ cá nhân", "Tự động điền kinh nghiệm, học vấn, kỹ năng đã có"],
              ["sample", "Nội dung mẫu", "Bắt đầu từ CV mẫu theo ngành nghề, rồi chỉnh lại"],
              ["blank", "CV trống", "Tự viết từ đầu"],
            ] as const).map(([key, label, desc]) => (
              <label key={key} className={`cvx-option${start === key ? " is-active" : ""}`}>
                <input type="radio" name="cv-start" checked={start === key} onChange={() => setStart(key)} />
                <span>
                  <strong>{label}</strong>
                  <small>{desc}</small>
                </span>
              </label>
            ))}
            {start === "sample" && (
              <select className="cvx-select" value={roleId} onChange={(e) => setRoleId(e.target.value)}>
                {groups.map((group) => (
                  <optgroup key={group} label={group}>
                    {SAMPLE_ROLES.filter((r) => r.group === group).map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}

function SampleModal({
  doc,
  onClose,
  onApply,
}: {
  doc: CvDocument;
  onClose: () => void;
  onApply: (roleId: string) => void;
}) {
  const [roleId, setRoleId] = useState(SAMPLE_ROLES[0].id);
  const preview = sampleDocument(doc, roleId);
  const groups = Array.from(new Set(SAMPLE_ROLES.map((r) => r.group)));
  return (
    <Modal
      title="Nội dung mẫu theo vị trí"
      wide
      onClose={onClose}
      footer={
        <>
          <span className="cvx-muted cvx-foot-note">Nội dung hiện tại sẽ được thay thế, có thể Hoàn tác.</span>
          <button type="button" className="cvx-btn cvx-btn-ghost" onClick={onClose}>
            Hủy
          </button>
          <button type="button" className="cvx-btn cvx-btn-primary" onClick={() => onApply(roleId)}>
            Dùng nội dung này
          </button>
        </>
      }
    >
      <div className="cvx-samples">
        <div className="cvx-sample-list">
          {groups.map((group) => (
            <div key={group}>
              <span className="cvx-group-label">{group}</span>
              {SAMPLE_ROLES.filter((r) => r.group === group).map((r) => (
                <button key={r.id} type="button" className={roleId === r.id ? "is-active" : ""} onClick={() => setRoleId(r.id)}>
                  {r.label}
                </button>
              ))}
            </div>
          ))}
        </div>
        <div className="cvx-sample-preview">
          <TemplateThumb doc={preview} width={480} />
        </div>
      </div>
    </Modal>
  );
}
