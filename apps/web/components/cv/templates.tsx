"use client";
import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import {
  ArrowDown,
  ArrowsHorizontal,
  ArrowsVertical,
  ArrowUp,
  Camera,
  DotsSixVertical,
  EnvelopeSimple,
  EyeSlash,
  GithubLogo,
  Globe,
  LinkedinLogo,
  MapPin,
  Phone,
  Plus,
} from "@phosphor-icons/react";
import {
  clampLayoutValue,
  formatPeriod,
  isEmptySection,
  KIND_META,
  MM_TO_PX,
  resolveLayout,
  SECTION_GAP_MAX,
  sectionTitle,
  templateMeta,
  type CvDocument,
  type CvItem,
  type CvLayout,
  type CvProfile,
  type CvSection,
} from "./model";

export type DropPos = "before" | "after";

export type CvActions = {
  select(id: string): void;
  move(id: string, dir: -1 | 1): void;
  hide(id: string): void;
  addItem(sectionId: string): void;
  reorder(dragId: string, targetId: string, pos: DropPos): void;
  toColumn(dragId: string, column: CvSection["column"]): void;
  setLayout(patch: Partial<CvLayout>, mergeKey?: string): void;
  resetLayoutKey(key: keyof CvLayout): void;
  setSectionGap(id: string, gapTop: number | undefined, mergeKey?: string): void;
  setProfile(field: keyof CvProfile, value: string): void;
  setSectionTitle(id: string, value: string): void;
  setSectionText(id: string, value: string): void;
  setItemField(
    sectionId: string,
    itemId: string,
    field: "title" | "subtitle" | "location",
    value: string,
  ): void;
  setBullet(sectionId: string, itemId: string, index: number, value: string): void;
};

type Ctx = {
  doc: CvDocument;
  layout: CvLayout;
  editable: boolean;
  activeId: string | null;
  actions?: CvActions;
  dragId: string | null;
  onDrag?: (id: string | null) => void;
  scale: number;
};

type Variant = {
  chips?: "chip" | "inline";
  timeline?: boolean;
  bars?: boolean;
};

function startPointerDrag(
  event: ReactPointerEvent,
  cursor: string,
  onMove: (ev: PointerEvent, mergeKey: string) => void,
  onEnd?: () => void,
) {
  event.preventDefault();
  event.stopPropagation();
  const mergeKey = `drag-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const prevSelect = document.body.style.userSelect;
  const prevCursor = document.body.style.cursor;
  document.body.style.userSelect = "none";
  document.body.style.cursor = cursor;
  const move = (ev: PointerEvent) => onMove(ev, mergeKey);
  const done = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", done);
    window.removeEventListener("pointercancel", done);
    document.body.style.userSelect = prevSelect;
    document.body.style.cursor = prevCursor;
    onEnd?.();
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", done);
  window.addEventListener("pointercancel", done);
}

function E({
  ctx,
  value,
  onCommit,
  placeholder,
  className,
  multiline,
  optional,
}: {
  ctx: Ctx;
  value: string;
  onCommit?: (value: string) => void;
  placeholder?: string;
  className?: string;
  multiline?: boolean;
  optional?: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const live = ctx.editable && !!onCommit && !(optional && !value);
  useEffect(() => {
    const el = ref.current;
    if (el && document.activeElement !== el && el.textContent !== value)
      el.textContent = value;
  }, [value, live]);
  if (!live) return value ? <span className={className}>{value}</span> : null;
  return (
    <span
      ref={ref}
      className={`cvt-edit ${className || ""}`}
      contentEditable
      suppressContentEditableWarning
      spellCheck={false}
      data-placeholder={placeholder}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !multiline) {
          event.preventDefault();
          event.currentTarget.blur();
        }
        if (event.key === "Escape") event.currentTarget.blur();
      }}
      onPaste={(event: ClipboardEvent<HTMLSpanElement>) => {
        event.preventDefault();
        const text = event.clipboardData.getData("text/plain");
        document.execCommand("insertText", false, multiline ? text : text.replace(/\s*\n\s*/g, " "));
      }}
      onBlur={(event) => {
        const text = (event.currentTarget.innerText || "").replace(/\u00a0/g, " ");
        const next = multiline ? text.replace(/\n{3,}/g, "\n\n").trim() : text.trim();
        if (next !== value) onCommit?.(next);
        else if (event.currentTarget.textContent !== value) event.currentTarget.textContent = value;
      }}
    />
  );
}

// Synchronous drag source (React state updates lag behind native drag events)
const dragSource: { id: string | null } = { id: null };

function Shell({
  ctx,
  id,
  className,
  section,
  style,
  children,
}: {
  ctx: Ctx;
  id: string;
  className?: string;
  section?: CvSection;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [drop, setDrop] = useState<DropPos | null>(null);
  const [gapDrag, setGapDrag] = useState<number | null>(null);
  const dragging = ctx.dragId;
  useEffect(() => {
    if (!dragging) setDrop(null);
  }, [dragging]);
  if (!ctx.editable) return <div className={className} style={style}>{children}</div>;
  const a = ctx.actions;
  const active = ctx.activeId === id;
  const source = () => dragSource.id || dragging;
  const canDrop = () => !!section && !!source() && source() !== id;
  const stop = (event: { stopPropagation(): void }) => event.stopPropagation();
  const effectiveGap = section ? (section.gapTop ?? ctx.layout.sectionGap) : 0;

  return (
    <div
      ref={ref}
      style={style}
      data-section-id={section ? id : undefined}
      className={`${className || ""} cvt-shell${active ? " is-active" : ""}${dragging && dragging === id ? " is-dragging" : ""}${gapDrag !== null ? " is-resizing-gap" : ""}`}
      onClick={() => a?.select(id)}
      onDragOver={(event) => {
        if (!canDrop()) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        const rect = event.currentTarget.getBoundingClientRect();
        const pos: DropPos = event.clientY < rect.top + rect.height / 2 ? "before" : "after";
        if (pos !== drop) setDrop(pos);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDrop(null);
      }}
      onDrop={(event) => {
        const from = source();
        if (!canDrop() || !from) return;
        event.preventDefault();
        const rect = event.currentTarget.getBoundingClientRect();
        const pos: DropPos = drop || (event.clientY < rect.top + rect.height / 2 ? "before" : "after");
        a?.reorder(from, id, pos);
        dragSource.id = null;
        setDrop(null);
        ctx.onDrag?.(null);
      }}
    >
      {drop && <span className={`cvt-drop-line is-${drop}`} aria-hidden="true" />}
      {section && gapDrag !== null && gapDrag > 0 && (
        <div
          className="cvt-gap-measure"
          style={{ top: -gapDrag, height: gapDrag }}
          aria-hidden="true"
        >
          <span>{gapDrag}px</span>
        </div>
      )}
      {section && (
        <>
          <button
            type="button"
            className="cvt-gap-handle"
            title="Kéo lên/xuống để chỉnh khoảng trống trên mục này (nháy đúp để đặt lại)"
            aria-label="Chỉnh khoảng cách mục"
            onClick={stop}
            onDoubleClick={(event) => {
              event.stopPropagation();
              a?.setSectionGap(id, undefined);
            }}
            onPointerDown={(event) => {
              const startY = event.clientY;
              const startGap = effectiveGap;
              setGapDrag(startGap);
              startPointerDrag(
                event,
                "ns-resize",
                (ev, mergeKey) => {
                  const delta = Math.round((ev.clientY - startY) / ctx.scale);
                  const next = Math.max(0, Math.min(SECTION_GAP_MAX, startGap + delta));
                  setGapDrag(next);
                  a?.setSectionGap(id, next, mergeKey);
                },
                () => setGapDrag(null),
              );
            }}
          >
            <ArrowsVertical size={11} weight="bold" />
            <span>{gapDrag ?? effectiveGap}px</span>
          </button>
          <button
            type="button"
            className="cvt-grip"
            draggable
            title="Kéo để sắp xếp thứ tự"
            aria-label="Kéo để sắp xếp"
            onClick={stop}
            onDragStart={(event) => {
              event.stopPropagation();
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("text/plain", id);
              dragSource.id = id;
              if (ref.current) event.dataTransfer.setDragImage(ref.current, 18, 18);
              window.setTimeout(() => ctx.onDrag?.(id), 0);
            }}
            onDragEnd={() => {
              dragSource.id = null;
              ctx.onDrag?.(null);
            }}
          >
            <DotsSixVertical size={16} weight="bold" />
          </button>
          <div className="cvt-tools" onClick={stop}>
            {section.kind !== "summary" && (
              <button type="button" title={KIND_META[section.kind].addLabel} aria-label={KIND_META[section.kind].addLabel} onClick={() => a?.addItem(id)}>
                <Plus size={14} weight="bold" />
              </button>
            )}
            <button type="button" title="Đưa lên" aria-label="Đưa lên" onClick={() => a?.move(id, -1)}>
              <ArrowUp size={14} weight="bold" />
            </button>
            <button type="button" title="Đưa xuống" aria-label="Đưa xuống" onClick={() => a?.move(id, 1)}>
              <ArrowDown size={14} weight="bold" />
            </button>
            <button type="button" title="Ẩn mục" aria-label="Ẩn mục" onClick={() => a?.hide(id)}>
              <EyeSlash size={14} weight="bold" />
            </button>
          </div>
        </>
      )}
      {children}
    </div>
  );
}

function ColumnDrop({ ctx, column }: { ctx: Ctx; column: CvSection["column"] }) {
  const [over, setOver] = useState(false);
  const dragging = ctx.dragId;
  if (!ctx.editable || !dragging) return null;
  return (
    <div
      className={`cvt-col-drop${over ? " is-over" : ""}`}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        if (!over) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        ctx.actions?.toColumn(dragSource.id || dragging, column);
        dragSource.id = null;
        setOver(false);
        ctx.onDrag?.(null);
      }}
    >
      Thả vào đây
    </div>
  );
}

function ColResizer({
  ctx,
  sidePos,
}: {
  ctx: Ctx;
  sidePos: "left" | "right";
}) {
  const [active, setActive] = useState(false);
  if (!ctx.editable) return null;
  const sideW = ctx.layout.sideWidth;
  const mainW = 100 - sideW;
  const posStyle: CSSProperties =
    sidePos === "left"
      ? { left: "calc(var(--cv-side-w) + var(--cv-col-gap) / 2)" }
      : { right: "calc(var(--cv-side-w) + var(--cv-col-gap) / 2)" };
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Kéo đổi tỉ lệ cột"
      title="Kéo sang trái/phải để đổi độ rộng 2 cột (nháy đúp để đặt lại)"
      className={`cvt-col-resizer${active ? " is-active" : ""}`}
      style={posStyle}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => {
        e.stopPropagation();
        ctx.actions?.resetLayoutKey("sideWidth");
      }}
      onPointerDown={(event) => {
        const container = event.currentTarget.parentElement;
        if (!container) return;
        const rect = container.getBoundingClientRect();
        setActive(true);
        startPointerDrag(
          event,
          "col-resize",
          (ev, mergeKey) => {
            const raw =
              sidePos === "left"
                ? ((ev.clientX - rect.left) / rect.width) * 100
                : ((rect.right - ev.clientX) / rect.width) * 100;
            const next = clampLayoutValue("sideWidth", raw);
            ctx.actions?.setLayout({ sideWidth: next }, mergeKey);
          },
          () => setActive(false),
        );
      }}
    >
      <span className="cvt-col-pill">
        <ArrowsHorizontal size={11} weight="bold" />
        {sidePos === "left" ? `${sideW}% / ${mainW}%` : `${mainW}% / ${sideW}%`}
      </span>
    </div>
  );
}

function MarginGuides({ ctx }: { ctx: Ctx }) {
  const [dragAxis, setDragAxis] = useState<"x" | "y" | null>(null);
  if (!ctx.editable) return null;
  const { marginX, marginY } = ctx.layout;

  const beginX = (side: "left" | "right") => (event: ReactPointerEvent) => {
    const startX = event.clientX;
    const startVal = marginX;
    setDragAxis("x");
    startPointerDrag(
      event,
      "ew-resize",
      (ev, mergeKey) => {
        const dx = side === "left" ? ev.clientX - startX : startX - ev.clientX;
        const next = clampLayoutValue("marginX", startVal + dx / ctx.scale / MM_TO_PX);
        ctx.actions?.setLayout({ marginX: next }, mergeKey);
      },
      () => setDragAxis(null),
    );
  };

  const beginY = (event: ReactPointerEvent) => {
    const startY = event.clientY;
    const startVal = marginY;
    setDragAxis("y");
    startPointerDrag(
      event,
      "ns-resize",
      (ev, mergeKey) => {
        const dy = ev.clientY - startY;
        const next = clampLayoutValue("marginY", startVal + dy / ctx.scale / MM_TO_PX);
        ctx.actions?.setLayout({ marginY: next }, mergeKey);
      },
      () => setDragAxis(null),
    );
  };

  return (
    <>
      <div
        className={`cvt-margin-line is-left${dragAxis === "x" ? " is-active" : ""}`}
        style={{ left: "var(--cv-mx)" }}
        title="Kéo đổi lề trái/phải (nháy đúp để đặt lại)"
        aria-label="Chỉnh lề trái phải"
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => {
          e.stopPropagation();
          ctx.actions?.resetLayoutKey("marginX");
        }}
        onPointerDown={beginX("left")}
      >
        <span className="cvt-margin-pill">Lề {marginX}mm</span>
      </div>
      <div
        className={`cvt-margin-line is-right${dragAxis === "x" ? " is-active" : ""}`}
        style={{ right: "var(--cv-mx)" }}
        title="Kéo đổi lề trái/phải (nháy đúp để đặt lại)"
        aria-label="Chỉnh lề phải"
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => {
          e.stopPropagation();
          ctx.actions?.resetLayoutKey("marginX");
        }}
        onPointerDown={beginX("right")}
      >
        <span className="cvt-margin-pill">Lề {marginX}mm</span>
      </div>
      <div
        className={`cvt-margin-line is-top${dragAxis === "y" ? " is-active" : ""}`}
        style={{ top: "var(--cv-my)" }}
        title="Kéo đổi lề trên/dưới (nháy đúp để đặt lại)"
        aria-label="Chỉnh lề trên dưới"
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => {
          e.stopPropagation();
          ctx.actions?.resetLayoutKey("marginY");
        }}
        onPointerDown={beginY}
      >
        <span className="cvt-margin-pill">Lề trên {marginY}mm</span>
      </div>
    </>
  );
}

const CONTACTS = [
  ["email", EnvelopeSimple, "Email"],
  ["phone", Phone, "Số điện thoại"],
  ["location", MapPin, "Địa điểm"],
  ["website", Globe, "Website"],
  ["linkedin", LinkedinLogo, "LinkedIn"],
  ["github", GithubLogo, "GitHub"],
] as const;

function Contacts({ ctx, icons = true }: { ctx: Ctx; icons?: boolean }) {
  const p = ctx.doc.profile;
  return (
    <div className="cvt-contacts">
      {CONTACTS.map(([key, Icon, label]) => {
        const value = p[key];
        const required = key === "email" || key === "phone";
        if (!value && !(ctx.editable && required)) return null;
        return (
          <span key={key} className="cvt-contact">
            {icons && <Icon size={12} weight="bold" aria-hidden="true" />}
            <E
              ctx={ctx}
              value={value}
              placeholder={label}
              onCommit={(v) => ctx.actions?.setProfile(key, v)}
            />
          </span>
        );
      })}
    </div>
  );
}

function Photo({ ctx }: { ctx: Ctx }) {
  const [resizing, setResizing] = useState(false);
  const { profile, theme } = ctx.doc;
  if (theme.photo === "none") return null;
  const size = ctx.layout.photoSize;
  const cls = `cvt-photo cvt-photo-${theme.photo}`;
  const style = { width: size, height: size };
  const inner = profile.photoUrl ? (
    <img className={cls} src={profile.photoUrl} alt="" style={style} />
  ) : ctx.editable ? (
    <div className={`${cls} cvt-photo-empty`} style={style}>
      <Camera size={20} />
      <span>Ảnh</span>
    </div>
  ) : null;
  if (!inner) return null;
  if (!ctx.editable) return inner;
  return (
    <div className={`cvt-photo-wrap${resizing ? " is-resizing" : ""}`} style={style}>
      {inner}
      <button
        type="button"
        className="cvt-photo-resizer"
        title="Kéo để đổi cỡ ảnh (nháy đúp để đặt lại)"
        aria-label="Đổi cỡ ảnh"
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => {
          e.stopPropagation();
          ctx.actions?.resetLayoutKey("photoSize");
        }}
        onPointerDown={(event) => {
          const startX = event.clientX;
          const startY = event.clientY;
          const startSize = size;
          setResizing(true);
          startPointerDrag(
            event,
            "nwse-resize",
            (ev, mergeKey) => {
              const delta = ((ev.clientX - startX) + (ev.clientY - startY)) / 2 / ctx.scale;
              const next = clampLayoutValue("photoSize", startSize + delta);
              ctx.actions?.setLayout({ photoSize: next }, mergeKey);
            },
            () => setResizing(false),
          );
        }}
      />
      {resizing && <span className="cvt-photo-badge">{size}px</span>}
    </div>
  );
}

function NameBlock({ ctx }: { ctx: Ctx }) {
  const p = ctx.doc.profile;
  return (
    <>
      <h1 className="cvt-name">
        <E
          ctx={ctx}
          value={p.fullName}
          placeholder="Họ và tên"
          onCommit={(v) => ctx.actions?.setProfile("fullName", v)}
        />
      </h1>
      <div className="cvt-headline">
        <E
          ctx={ctx}
          value={p.headline}
          placeholder="Vị trí ứng tuyển"
          onCommit={(v) => ctx.actions?.setProfile("headline", v)}
        />
      </div>
    </>
  );
}

function Chips({ tags, variant }: { tags: string[]; variant: Variant }) {
  if (!tags.length) return null;
  if (variant.chips === "inline")
    return <div className="cvt-tags-inline">{tags.join(" · ")}</div>;
  return (
    <div className="cvt-chips">
      {tags.map((tag, index) => (
        <span key={`${tag}-${index}`} className="cvt-chip">
          {tag}
        </span>
      ))}
    </div>
  );
}

function Entry({
  ctx,
  section,
  item,
  variant,
}: {
  ctx: Ctx;
  section: CvSection;
  item: CvItem;
  variant: Variant;
}) {
  const a = ctx.actions;
  const meta = KIND_META[section.kind];
  const period = formatPeriod(item, section.kind, ctx.doc.locale);
  const setField = (field: "title" | "subtitle" | "location") => (v: string) =>
    a?.setItemField(section.id, item.id, field, v);
  return (
    <div className="cvt-entry">
      <div className="cvt-row">
        <E ctx={ctx} className="cvt-title" value={item.title} placeholder={meta.title} onCommit={setField("title")} />
        {period && <span className="cvt-period">{period}</span>}
      </div>
      {(item.subtitle || item.location || ctx.editable) && (
        <div className="cvt-row cvt-sub">
          <E ctx={ctx} className="cvt-subtitle" value={item.subtitle} placeholder={meta.subtitle} onCommit={setField("subtitle")} />
          <E ctx={ctx} className="cvt-loc" value={item.location} optional onCommit={setField("location")} />
        </div>
      )}
      {item.link && <div className="cvt-link">{item.link}</div>}
      <Chips tags={item.tags} variant={variant} />
      {item.bullets.some((b) => ctx.editable || b.trim()) && (
        <ul className="cvt-bullets">
          {item.bullets.map((bullet, index) =>
            !ctx.editable && !bullet.trim() ? null : (
              <li key={index}>
                <E
                  ctx={ctx}
                  value={bullet}
                  placeholder="Mô tả công việc, kết quả đạt được…"
                  onCommit={(v) => a?.setBullet(section.id, item.id, index, v)}
                />
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}

function SectionBody({
  ctx,
  section,
  variant,
}: {
  ctx: Ctx;
  section: CvSection;
  variant: Variant;
}) {
  const a = ctx.actions;
  if (section.kind === "summary")
    return (
      <p className="cvt-summary">
        <E
          ctx={ctx}
          multiline
          value={section.text}
          placeholder="Giới thiệu ngắn về kinh nghiệm, thế mạnh và mục tiêu nghề nghiệp."
          onCommit={(v) => a?.setSectionText(section.id, v)}
        />
      </p>
    );
  if (section.kind === "skills")
    return (
      <div className="cvt-skills">
        {section.items.map((item) =>
          variant.chips === "inline" ? (
            <div key={item.id} className="cvt-skill-line">
              <E ctx={ctx} className="cvt-skill-label" value={item.title} placeholder="Nhóm kỹ năng" onCommit={(v) => a?.setItemField(section.id, item.id, "title", v)} />
              {item.title && item.tags.length > 0 ? ": " : " "}
              <span>{item.tags.join(", ")}</span>
            </div>
          ) : (
            <div key={item.id} className="cvt-skill-group">
              <E ctx={ctx} className="cvt-skill-name" value={item.title} placeholder="Nhóm kỹ năng" onCommit={(v) => a?.setItemField(section.id, item.id, "title", v)} />
              <Chips tags={item.tags} variant={variant} />
            </div>
          ),
        )}
      </div>
    );
  if (section.kind === "languages")
    return (
      <div className="cvt-langs">
        {section.items.map((item) => (
          <div key={item.id} className="cvt-lang">
            <div className="cvt-row">
              <E ctx={ctx} className="cvt-title" value={item.title} placeholder="Ngôn ngữ" onCommit={(v) => a?.setItemField(section.id, item.id, "title", v)} />
              <E ctx={ctx} className="cvt-period" value={item.subtitle} optional onCommit={(v) => a?.setItemField(section.id, item.id, "subtitle", v)} />
            </div>
            {variant.bars && item.level > 0 && (
              <div className="cvt-bar">
                <i style={{ width: `${item.level * 20}%` }} />
              </div>
            )}
          </div>
        ))}
      </div>
    );
  return (
    <div className={`cvt-entries${variant.timeline ? " cvt-timeline" : ""}`}>
      {section.items.map((item) => (
        <Entry key={item.id} ctx={ctx} section={section} item={item} variant={variant} />
      ))}
    </div>
  );
}

function Section({
  ctx,
  section,
  variant,
}: {
  ctx: Ctx;
  section: CvSection;
  variant: Variant;
}) {
  const empty = isEmptySection(section);
  if (!ctx.editable && empty) return null;
  const meta = KIND_META[section.kind];
  const style: CSSProperties | undefined =
    section.gapTop !== undefined ? { marginTop: section.gapTop } : undefined;
  return (
    <Shell
      ctx={ctx}
      id={section.id}
      section={section}
      style={style}
      className={`cvt-section cvt-section-${section.kind}${empty ? " is-empty" : ""}`}
    >
      <h2 className="cvt-h2">
        <E
          ctx={ctx}
          value={sectionTitle(section, ctx.doc.locale)}
          onCommit={(v) => ctx.actions?.setSectionTitle(section.id, v)}
        />
      </h2>
      {section.kind !== "summary" && !section.items.length ? (
        ctx.editable && (
          <button
            type="button"
            className="cvt-empty-add"
            onClick={(event) => {
              event.stopPropagation();
              ctx.actions?.addItem(section.id);
            }}
          >
            <Plus size={14} weight="bold" /> {meta.addLabel}
          </button>
        )
      ) : (
        <SectionBody ctx={ctx} section={section} variant={variant} />
      )}
    </Shell>
  );
}

export function CvTemplate({
  doc,
  editable = false,
  activeId = null,
  actions,
  dragId = null,
  onDrag,
  scale = 1,
  showGuides = false,
}: {
  doc: CvDocument;
  editable?: boolean;
  activeId?: string | null;
  actions?: CvActions;
  dragId?: string | null;
  onDrag?: (id: string | null) => void;
  scale?: number;
  showGuides?: boolean;
}) {
  const layout = resolveLayout(doc);
  const ctx: Ctx = { doc, layout, editable, activeId, actions, dragId, onDrag, scale };
  const meta = templateMeta(doc.templateId);
  const visible = doc.sections.filter((s) => s.visible);
  const main = meta.twoColumn ? visible.filter((s) => s.column === "main") : visible;
  const side = meta.twoColumn ? visible.filter((s) => s.column === "side") : [];
  const className = [
    "cvt",
    `cvt-${meta.id}`,
    `cvt-font-${doc.theme.font}`,
    editable ? "cvt-is-editable" : "",
    editable && showGuides ? "cvt-show-guides" : "",
  ]
    .filter(Boolean)
    .join(" ");
  const style = {
    "--cv-accent": doc.theme.accent,
    "--cv-fs": `${layout.fontSize}px`,
    "--cv-lh": String(layout.lineHeight),
    "--cv-sec-gap": `${layout.sectionGap}px`,
    "--cv-item-gap": `${layout.itemGap}px`,
    "--cv-mx": `${layout.marginX}mm`,
    "--cv-my": `${layout.marginY}mm`,
    "--cv-side-w": `${layout.sideWidth}%`,
    "--cv-col-gap": `${layout.columnGap}mm`,
  } as CSSProperties;

  const list = (sections: CvSection[], column: CvSection["column"], variant: Variant) => (
    <>
      {sections.map((section) => (
        <Section key={section.id} ctx={ctx} section={section} variant={variant} />
      ))}
      <ColumnDrop ctx={ctx} column={column} />
    </>
  );

  const twoColBody = (
    sidePos: "left" | "right",
    mainVariant: Variant,
    sideVariant: Variant,
  ) => (
    <div className="cvt-body">
      <div className={`cvt-cols cvt-cols-${sidePos}`}>
        {sidePos === "left" ? (
          <>
            <div className="cvt-col-side">{list(side, "side", sideVariant)}</div>
            <div className="cvt-col-main">{list(main, "main", mainVariant)}</div>
          </>
        ) : (
          <>
            <div className="cvt-col-main">{list(main, "main", mainVariant)}</div>
            <div className="cvt-col-side">{list(side, "side", sideVariant)}</div>
          </>
        )}
        <ColResizer ctx={ctx} sidePos={sidePos} />
      </div>
    </div>
  );

  switch (meta.id) {
    case "modern-sidebar":
    case "timeline-modern":
      return (
        <div className={className} style={style}>
          <MarginGuides ctx={ctx} />
          <div className="cvt-aside">
            <Shell ctx={ctx} id="profile" className="cvt-aside-profile">
              <Photo ctx={ctx} />
              <Contacts ctx={ctx} />
            </Shell>
            {list(side, "side", { chips: "chip", bars: true })}
          </div>
          <div className="cvt-main">
            <Shell ctx={ctx} id="profile" className="cvt-header">
              <NameBlock ctx={ctx} />
            </Shell>
            {list(main, "main", {
              chips: "chip",
              timeline: meta.id === "timeline-modern",
            })}
          </div>
          <ColResizer ctx={ctx} sidePos="left" />
        </div>
      );

    case "executive-banner":
      return (
        <div className={className} style={style}>
          <MarginGuides ctx={ctx} />
          <Shell ctx={ctx} id="profile" className="cvt-banner">
            <Photo ctx={ctx} />
            <div className="cvt-banner-text">
              <NameBlock ctx={ctx} />
              <Contacts ctx={ctx} />
            </div>
          </Shell>
          {twoColBody("right", { chips: "chip", timeline: true }, { chips: "chip", bars: true })}
        </div>
      );

    case "business-accent":
      return (
        <div className={className} style={style}>
          <MarginGuides ctx={ctx} />
          <Shell ctx={ctx} id="profile" className="cvt-header">
            <div className="cvt-header-text">
              <NameBlock ctx={ctx} />
              <Contacts ctx={ctx} />
            </div>
            <Photo ctx={ctx} />
          </Shell>
          {twoColBody("right", { chips: "chip" }, { chips: "chip", bars: true })}
        </div>
      );

    case "corporate-navy":
      return (
        <div className={className} style={style}>
          <MarginGuides ctx={ctx} />
          <div className="cvt-top-bar" aria-hidden="true" />
          <Shell ctx={ctx} id="profile" className="cvt-header">
            <div className="cvt-header-text">
              <NameBlock ctx={ctx} />
              <Contacts ctx={ctx} />
            </div>
            <Photo ctx={ctx} />
          </Shell>
          {twoColBody("right", { chips: "inline" }, { chips: "chip", bars: true })}
        </div>
      );

    case "pastel-studio":
      return (
        <div className={className} style={style}>
          <MarginGuides ctx={ctx} />
          <Shell ctx={ctx} id="profile" className="cvt-banner">
            <Photo ctx={ctx} />
            <div className="cvt-banner-text">
              <NameBlock ctx={ctx} />
              <Contacts ctx={ctx} />
            </div>
          </Shell>
          {twoColBody("left", { chips: "chip" }, { chips: "chip", bars: true })}
        </div>
      );

    case "creative-clean":
      return (
        <div className={className} style={style}>
          <MarginGuides ctx={ctx} />
          <Shell ctx={ctx} id="profile" className="cvt-hero">
            <Photo ctx={ctx} />
            <div className="cvt-hero-text">
              <NameBlock ctx={ctx} />
              <Contacts ctx={ctx} />
            </div>
          </Shell>
          {twoColBody("right", { chips: "chip" }, { chips: "chip", bars: true })}
        </div>
      );

    case "bold-header":
      return (
        <div className={className} style={style}>
          <MarginGuides ctx={ctx} />
          <Shell ctx={ctx} id="profile" className="cvt-banner">
            <div className="cvt-banner-text">
              <NameBlock ctx={ctx} />
              <Contacts ctx={ctx} />
            </div>
            <Photo ctx={ctx} />
          </Shell>
          <div className="cvt-body">
            {list(main, "main", { chips: "chip", bars: true })}
          </div>
        </div>
      );

    case "editorial-serif":
      return (
        <div className={className} style={style}>
          <MarginGuides ctx={ctx} />
          <Shell ctx={ctx} id="profile" className="cvt-header">
            <NameBlock ctx={ctx} />
            <Contacts ctx={ctx} icons={false} />
          </Shell>
          {list(main, "main", { chips: "inline" })}
        </div>
      );

    case "compact-pro":
      return (
        <div className={className} style={style}>
          <MarginGuides ctx={ctx} />
          <Shell ctx={ctx} id="profile" className="cvt-header">
            <div className="cvt-header-text">
              <NameBlock ctx={ctx} />
            </div>
            <Contacts ctx={ctx} />
          </Shell>
          {list(main, "main", { chips: "inline" })}
        </div>
      );

    case "medical-care":
      return (
        <div className={className} style={style}>
          <MarginGuides ctx={ctx} />
          <Shell ctx={ctx} id="profile" className="cvt-header">
            <Photo ctx={ctx} />
            <div className="cvt-header-text">
              <NameBlock ctx={ctx} />
              <Contacts ctx={ctx} />
            </div>
          </Shell>
          {list(main, "main", { chips: "chip", timeline: true })}
        </div>
      );

    case "tech-portfolio":
      return (
        <div className={className} style={style}>
          <MarginGuides ctx={ctx} />
          <Shell ctx={ctx} id="profile" className="cvt-header">
            <div className="cvt-header-text">
              <NameBlock ctx={ctx} />
              <Contacts ctx={ctx} />
            </div>
            <Photo ctx={ctx} />
          </Shell>
          {list(main, "main", { chips: "chip" })}
        </div>
      );

    case "fresher-focus":
      return (
        <div className={className} style={style}>
          <MarginGuides ctx={ctx} />
          <Shell ctx={ctx} id="profile" className="cvt-header">
            <Photo ctx={ctx} />
            <div className="cvt-header-text">
              <NameBlock ctx={ctx} />
              <Contacts ctx={ctx} />
            </div>
          </Shell>
          {list(main, "main", { chips: "chip", bars: true })}
        </div>
      );

    default:
      return (
        <div className={className} style={style}>
          <MarginGuides ctx={ctx} />
          <Shell ctx={ctx} id="profile" className="cvt-header">
            <NameBlock ctx={ctx} />
            <Contacts ctx={ctx} icons={false} />
          </Shell>
          {list(main, "main", { chips: "inline" })}
        </div>
      );
  }
}
