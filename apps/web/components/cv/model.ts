export type SectionKind =
  | "summary"
  | "experience"
  | "projects"
  | "education"
  | "skills"
  | "languages"
  | "certifications"
  | "awards"
  | "activities"
  | "custom";

export type TemplateId =
  | "modern-sidebar"
  | "ats-harvard"
  | "timeline-modern"
  | "corporate-navy"
  | "business-accent"
  | "executive-banner"
  | "editorial-serif"
  | "compact-pro"
  | "pastel-studio"
  | "creative-clean"
  | "bold-header"
  | "medical-care"
  | "tech-portfolio"
  | "fresher-focus";

export type TemplateFilter =
  | "all"
  | "popular"
  | "ats"
  | "business"
  | "creative"
  | "specialist"
  | "fresher";

export type CvItem = {
  id: string;
  title: string;
  subtitle: string;
  location: string;
  start: string;
  end: string;
  current: boolean;
  link: string;
  tags: string[];
  bullets: string[];
  level: number;
};

export type CvSection = {
  id: string;
  kind: SectionKind;
  title: string;
  column: "main" | "side";
  visible: boolean;
  text: string;
  items: CvItem[];
  gapTop?: number;
};

export type CvLayout = {
  marginX: number;
  marginY: number;
  sectionGap: number;
  itemGap: number;
  lineHeight: number;
  fontSize: number;
  sideWidth: number;
  columnGap: number;
  photoSize: number;
};

export type CvTheme = {
  accent: string;
  font: "sans" | "serif" | "mono";
  fontSize: "sm" | "md" | "lg";
  spacing: "compact" | "normal" | "relaxed";
  photo: "circle" | "rounded" | "none";
  layout?: Partial<CvLayout>;
};

export type CvProfile = {
  fullName: string;
  headline: string;
  photoUrl: string;
  email: string;
  phone: string;
  location: string;
  website: string;
  linkedin: string;
  github: string;
};

export type CvDocument = {
  version: 3;
  templateId: TemplateId;
  locale: "vi" | "en";
  theme: CvTheme;
  profile: CvProfile;
  sections: CvSection[];
};

export type TemplateMeta = {
  id: TemplateId;
  name: string;
  category: Exclude<TemplateFilter, "all" | "popular">;
  tags: Exclude<TemplateFilter, "all">[];
  description: string;
  twoColumn: boolean;
  sidePos?: "left" | "right";
  photo: boolean;
  accent: string;
  defaults: CvLayout;
};

export const A4_WIDTH_PX = 793.7;
export const A4_HEIGHT_PX = 1122.5;
export const MM_TO_PX = 96 / 25.4;

export const LAYOUT_LIMITS: Record<
  keyof CvLayout,
  { min: number; max: number; step: number }
> = {
  marginX: { min: 6, max: 26, step: 1 },
  marginY: { min: 6, max: 24, step: 1 },
  sectionGap: { min: 6, max: 40, step: 1 },
  itemGap: { min: 4, max: 26, step: 1 },
  lineHeight: { min: 1.15, max: 1.95, step: 0.05 },
  fontSize: { min: 10.5, max: 15.5, step: 0.5 },
  sideWidth: { min: 24, max: 44, step: 1 },
  columnGap: { min: 0, max: 16, step: 1 },
  photoSize: { min: 64, max: 150, step: 2 },
};

export const SECTION_GAP_MAX = 120;

export function clampLayoutValue<K extends keyof CvLayout>(
  key: K,
  value: number,
): number {
  const { min, max, step } = LAYOUT_LIMITS[key];
  const clamped = Math.max(min, Math.min(max, value));
  const snapped = Math.round(clamped / step) * step;
  return Number(snapped.toFixed(2));
}

const BASE_LAYOUT: CvLayout = {
  marginX: 14,
  marginY: 13,
  sectionGap: 18,
  itemGap: 11,
  lineHeight: 1.5,
  fontSize: 13,
  sideWidth: 33,
  columnGap: 8,
  photoSize: 102,
};

export const TEMPLATES: TemplateMeta[] = [
  {
    id: "modern-sidebar",
    name: "Hiện đại",
    category: "business",
    tags: ["popular", "business", "fresher"],
    description: "Hai cột, thanh bên màu nổi bật · Đa ngành",
    twoColumn: true,
    sidePos: "left",
    photo: true,
    accent: "#1f5f52",
    defaults: { ...BASE_LAYOUT, marginX: 9, marginY: 13, sideWidth: 33, columnGap: 0, photoSize: 118 },
  },
  {
    id: "ats-harvard",
    name: "Tiêu chuẩn",
    category: "ats",
    tags: ["popular", "ats", "business"],
    description: "Một cột cổ điển, chuẩn lọc hồ sơ · Đa ngành",
    twoColumn: false,
    photo: false,
    accent: "#1e3a8a",
    defaults: { ...BASE_LAYOUT, marginX: 16, marginY: 15, lineHeight: 1.48 },
  },
  {
    id: "timeline-modern",
    name: "Thanh lịch",
    category: "business",
    tags: ["popular", "business", "specialist"],
    description: "Cột xám nhạt dễ in, dòng thời gian · Nhân sự, Vận hành",
    twoColumn: true,
    sidePos: "left",
    photo: true,
    accent: "#0f766e",
    defaults: { ...BASE_LAYOUT, marginX: 10, marginY: 13, fontSize: 12.5, sideWidth: 32, columnGap: 0, photoSize: 110 },
  },
  {
    id: "business-accent",
    name: "Kinh doanh",
    category: "business",
    tags: ["popular", "business"],
    description: "Nhấn vạch dọc, cột phụ nền sáng · Sales, CSKH, BĐS",
    twoColumn: true,
    sidePos: "right",
    photo: true,
    accent: "#b45309",
    defaults: { ...BASE_LAYOUT, marginX: 13, marginY: 12, fontSize: 12.5, sideWidth: 34, columnGap: 7, photoSize: 98 },
  },
  {
    id: "corporate-navy",
    name: "Tài chính",
    category: "business",
    tags: ["business", "ats"],
    description: "Viền đầu trang trang trọng · Kế toán, Ngân hàng, Luật",
    twoColumn: true,
    sidePos: "right",
    photo: true,
    accent: "#1e3a8a",
    defaults: { ...BASE_LAYOUT, marginX: 14, marginY: 12, fontSize: 12.5, sideWidth: 32, columnGap: 8, photoSize: 92 },
  },
  {
    id: "executive-banner",
    name: "Quản lý",
    category: "business",
    tags: ["business"],
    description: "Đầu trang nổi bật, trục thời gian · Điều hành, Trưởng nhóm",
    twoColumn: true,
    sidePos: "right",
    photo: true,
    accent: "#334155",
    defaults: { ...BASE_LAYOUT, marginX: 14, marginY: 12, sideWidth: 34, columnGap: 9, photoSize: 106 },
  },
  {
    id: "editorial-serif",
    name: "Tối giản",
    category: "ats",
    tags: ["popular", "ats", "specialist"],
    description: "Chia cột nhãn trái thanh lịch · Luật, Tư vấn, Học thuật",
    twoColumn: false,
    photo: false,
    accent: "#111827",
    defaults: { ...BASE_LAYOUT, marginX: 16, marginY: 14, sectionGap: 18, fontSize: 12.5, lineHeight: 1.52 },
  },
  {
    id: "compact-pro",
    name: "Tinh gọn",
    category: "ats",
    tags: ["ats", "business"],
    description: "Tối ưu dồn nhiều kinh nghiệm vào 1 trang · Đa ngành",
    twoColumn: false,
    photo: false,
    accent: "#1d4ed8",
    defaults: { ...BASE_LAYOUT, marginX: 13, marginY: 11, sectionGap: 13, itemGap: 8, fontSize: 12, lineHeight: 1.4 },
  },
  {
    id: "pastel-studio",
    name: "Truyền thông",
    category: "creative",
    tags: ["popular", "creative", "fresher"],
    description: "Màu nền ấm áp, hai cột mềm mại · Marketing, PR, Content",
    twoColumn: true,
    sidePos: "left",
    photo: true,
    accent: "#c2410c",
    defaults: { ...BASE_LAYOUT, marginX: 12, marginY: 11, fontSize: 12.5, sideWidth: 34, columnGap: 7, photoSize: 106 },
  },
  {
    id: "creative-clean",
    name: "Sáng tạo",
    category: "creative",
    tags: ["creative"],
    description: "Thẻ bo tròn nổi bật · Thiết kế, Thương hiệu, Nghệ thuật",
    twoColumn: true,
    sidePos: "right",
    photo: true,
    accent: "#6d28d9",
    defaults: { ...BASE_LAYOUT, marginX: 11, marginY: 11, fontSize: 12.5, sideWidth: 36, columnGap: 8, photoSize: 108 },
  },
  {
    id: "bold-header",
    name: "Nổi bật",
    category: "creative",
    tags: ["creative", "business"],
    description: "Đầu trang tương phản đậm, thân 1 cột · Sản phẩm, Marketing",
    twoColumn: false,
    photo: true,
    accent: "#0d9488",
    defaults: { ...BASE_LAYOUT, marginX: 15, marginY: 12, photoSize: 102 },
  },
  {
    id: "medical-care",
    name: "Y tế & Giáo dục",
    category: "specialist",
    tags: ["specialist"],
    description: "Bố cục tin cậy, rõ bằng cấp · Bác sĩ, Dược, Giảng viên",
    twoColumn: false,
    photo: true,
    accent: "#0369a1",
    defaults: { ...BASE_LAYOUT, marginX: 15, marginY: 13, lineHeight: 1.52, photoSize: 98 },
  },
  {
    id: "tech-portfolio",
    name: "Kỹ thuật",
    category: "specialist",
    tags: ["specialist"],
    description: "Nhấn khối kỹ năng và dự án · CNTT, Kỹ sư, Dữ liệu",
    twoColumn: false,
    photo: true,
    accent: "#0f766e",
    defaults: { ...BASE_LAYOUT, marginX: 15, marginY: 13, lineHeight: 1.48, photoSize: 92 },
  },
  {
    id: "fresher-focus",
    name: "Sinh viên",
    category: "fresher",
    tags: ["fresher", "popular"],
    description: "Ưu tiên học vấn, hoạt động, dự án · Thực tập, Mới ra trường",
    twoColumn: false,
    photo: true,
    accent: "#be123c",
    defaults: { ...BASE_LAYOUT, marginX: 15, marginY: 13, photoSize: 98 },
  },
];

export const TEMPLATE_FILTERS: [TemplateFilter, string][] = [
  ["all", "Tất cả"],
  ["popular", "Phổ biến"],
  ["business", "Kinh doanh"],
  ["ats", "Chuẩn ATS"],
  ["creative", "Sáng tạo"],
  ["specialist", "Chuyên môn"],
  ["fresher", "Sinh viên"],
];

export const ACCENTS = [
  "#1f5f52",
  "#0f766e",
  "#1e3a8a",
  "#0369a1",
  "#334155",
  "#111827",
  "#6d28d9",
  "#be123c",
  "#c2410c",
  "#b45309",
];

export function resolveLayout(doc: CvDocument): CvLayout {
  const base = templateMeta(doc.templateId).defaults;
  const overrides = doc.theme.layout || {};
  const legacyFs =
    doc.theme.fontSize === "sm"
      ? 12
      : doc.theme.fontSize === "lg"
        ? 14
        : base.fontSize;
  const legacySec =
    doc.theme.spacing === "compact"
      ? 12
      : doc.theme.spacing === "relaxed"
        ? 25
        : base.sectionGap;
  const legacyItem =
    doc.theme.spacing === "compact"
      ? 7
      : doc.theme.spacing === "relaxed"
        ? 15
        : base.itemGap;
  return {
    marginX: clampLayoutValue("marginX", overrides.marginX ?? base.marginX),
    marginY: clampLayoutValue("marginY", overrides.marginY ?? base.marginY),
    sectionGap: clampLayoutValue("sectionGap", overrides.sectionGap ?? legacySec),
    itemGap: clampLayoutValue("itemGap", overrides.itemGap ?? legacyItem),
    lineHeight: clampLayoutValue("lineHeight", overrides.lineHeight ?? base.lineHeight),
    fontSize: clampLayoutValue("fontSize", overrides.fontSize ?? legacyFs),
    sideWidth: clampLayoutValue("sideWidth", overrides.sideWidth ?? base.sideWidth),
    columnGap: clampLayoutValue("columnGap", overrides.columnGap ?? base.columnGap),
    photoSize: clampLayoutValue("photoSize", overrides.photoSize ?? base.photoSize),
  };
}

export function templateMeta(id: string): TemplateMeta {
  return TEMPLATES.find((t) => t.id === id) || TEMPLATES[0];
}

const LABELS: Record<"vi" | "en", Record<SectionKind, string>> = {
  vi: {
    summary: "Giới thiệu",
    experience: "Kinh nghiệm làm việc",
    projects: "Dự án",
    education: "Học vấn",
    skills: "Kỹ năng",
    languages: "Ngoại ngữ",
    certifications: "Chứng chỉ",
    awards: "Giải thưởng",
    activities: "Hoạt động",
    custom: "Mục khác",
  },
  en: {
    summary: "Summary",
    experience: "Experience",
    projects: "Projects",
    education: "Education",
    skills: "Skills",
    languages: "Languages",
    certifications: "Certifications",
    awards: "Awards",
    activities: "Activities",
    custom: "Additional",
  },
};

export function defaultLabel(kind: SectionKind, locale: "vi" | "en") {
  return LABELS[locale][kind];
}

export function sectionTitle(section: CvSection, locale: "vi" | "en") {
  return section.title.trim() || defaultLabel(section.kind, locale);
}

export type KindMeta = {
  title: string;
  subtitle: string;
  location: boolean;
  dates: "range" | "single" | "none";
  link: boolean;
  tags: string | null;
  bullets: string | null;
  addLabel: string;
};

export const KIND_META: Record<SectionKind, KindMeta> = {
  summary: {
    title: "",
    subtitle: "",
    location: false,
    dates: "none",
    link: false,
    tags: null,
    bullets: null,
    addLabel: "",
  },
  experience: {
    title: "Chức danh",
    subtitle: "Công ty",
    location: true,
    dates: "range",
    link: false,
    tags: "Kỹ năng / công cụ",
    bullets: "Công việc & thành tựu",
    addLabel: "Thêm kinh nghiệm",
  },
  projects: {
    title: "Tên dự án",
    subtitle: "Vai trò",
    location: false,
    dates: "range",
    link: true,
    tags: "Kỹ năng / công cụ",
    bullets: "Mô tả & kết quả",
    addLabel: "Thêm dự án",
  },
  education: {
    title: "Chuyên ngành / Bằng cấp",
    subtitle: "Trường",
    location: true,
    dates: "range",
    link: false,
    tags: null,
    bullets: "Thành tích (GPA, học bổng…)",
    addLabel: "Thêm học vấn",
  },
  skills: {
    title: "Nhóm kỹ năng",
    subtitle: "",
    location: false,
    dates: "none",
    link: false,
    tags: "Kỹ năng",
    bullets: null,
    addLabel: "Thêm nhóm kỹ năng",
  },
  languages: {
    title: "Ngôn ngữ",
    subtitle: "Trình độ",
    location: false,
    dates: "none",
    link: false,
    tags: null,
    bullets: null,
    addLabel: "Thêm ngôn ngữ",
  },
  certifications: {
    title: "Tên chứng chỉ",
    subtitle: "Đơn vị cấp",
    location: false,
    dates: "single",
    link: true,
    tags: null,
    bullets: null,
    addLabel: "Thêm chứng chỉ",
  },
  awards: {
    title: "Tên giải thưởng",
    subtitle: "Đơn vị trao",
    location: false,
    dates: "single",
    link: false,
    tags: null,
    bullets: "Mô tả",
    addLabel: "Thêm giải thưởng",
  },
  activities: {
    title: "Vai trò",
    subtitle: "Tổ chức / CLB",
    location: false,
    dates: "range",
    link: false,
    tags: null,
    bullets: "Đóng góp nổi bật",
    addLabel: "Thêm hoạt động",
  },
  custom: {
    title: "Tiêu đề",
    subtitle: "Thông tin phụ",
    location: false,
    dates: "range",
    link: false,
    tags: null,
    bullets: "Chi tiết",
    addLabel: "Thêm nội dung",
  },
};

export const ALL_KINDS: SectionKind[] = [
  "summary",
  "experience",
  "projects",
  "education",
  "skills",
  "languages",
  "certifications",
  "awards",
  "activities",
  "custom",
];

const SIDE_KINDS: SectionKind[] = [
  "skills",
  "languages",
  "certifications",
  "awards",
];

export const BULLET_STARTERS = [
  "Đạt [X]% chỉ tiêu [doanh số / KPI] trong [thời gian], đứng top [X] toàn nhóm.",
  "Quản lý và chăm sóc [X] khách hàng / đối tác, tăng tỷ lệ giữ chân thêm [X]%.",
  "Tối ưu quy trình [nghiệp vụ / hệ thống], giảm [X]% thời gian xử lý và chi phí.",
  "Dẫn dắt nhóm [X] người triển khai [dự án / chiến dịch] đúng tiến độ.",
  "Phát triển [sản phẩm / dịch vụ], mang lại [X] người dùng hoặc [X] doanh thu.",
  "Phối hợp với [bộ phận] hoàn thiện báo cáo và bàn giao đúng hạn 100%.",
];

export function uid() {
  return (
    Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4)
  );
}

export function newItem(partial: Partial<CvItem> = {}): CvItem {
  return {
    id: uid(),
    title: "",
    subtitle: "",
    location: "",
    start: "",
    end: "",
    current: false,
    link: "",
    tags: [],
    bullets: [],
    level: 0,
    ...partial,
  };
}

export function newSection(
  kind: SectionKind,
  partial: Partial<CvSection> = {},
): CvSection {
  return {
    id: uid(),
    kind,
    title: "",
    column: SIDE_KINDS.includes(kind) ? "side" : "main",
    visible: true,
    text: "",
    items: [],
    ...partial,
  };
}

export function emptyProfile(): CvProfile {
  return {
    fullName: "",
    headline: "",
    photoUrl: "",
    email: "",
    phone: "",
    location: "",
    website: "",
    linkedin: "",
    github: "",
  };
}

export function blankDocument(templateId: TemplateId = "modern-sidebar"): CvDocument {
  return {
    version: 3,
    templateId,
    locale: "vi",
    theme: {
      accent: templateMeta(templateId).accent,
      font: "sans",
      fontSize: "md",
      spacing: "normal",
      photo: "circle",
    },
    profile: emptyProfile(),
    sections: [
      newSection("summary"),
      newSection("experience", {
        items: [newItem({ bullets: [""] })],
      }),
      newSection("education", { items: [newItem()] }),
      newSection("skills", {
        items: [newItem({ title: "Kỹ năng chuyên môn" })],
      }),
    ],
  };
}

function str(value: unknown, max = 4000) {
  return typeof value === "string" ? value.slice(0, max) : "";
}

function lines(value: unknown) {
  return str(value, 20000)
    .split(/\r?\n/)
    .map((line) => line.replace(/^[\s•\-*–]+/, "").trim())
    .filter(Boolean);
}

function normalizeItem(raw: unknown): CvItem {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return newItem({
    id: str(r.id, 40) || uid(),
    title: str(r.title, 300),
    subtitle: str(r.subtitle, 300),
    location: str(r.location, 200),
    start: str(r.start, 40),
    end: str(r.end, 40),
    current: r.current === true,
    link: str(r.link, 500),
    tags: Array.isArray(r.tags)
      ? r.tags.filter((t): t is string => typeof t === "string").slice(0, 40)
      : [],
    bullets: Array.isArray(r.bullets)
      ? r.bullets.filter((b): b is string => typeof b === "string").slice(0, 30)
      : [],
    level:
      typeof r.level === "number" ? Math.max(0, Math.min(5, Math.round(r.level))) : 0,
  });
}

function normalizeLayout(raw: unknown): Partial<CvLayout> {
  if (!raw || typeof raw !== "object") return {};
  const r = raw as Record<string, unknown>;
  const out: Partial<CvLayout> = {};
  for (const key of Object.keys(LAYOUT_LIMITS) as (keyof CvLayout)[]) {
    const v = r[key];
    if (typeof v === "number" && Number.isFinite(v)) {
      out[key] = clampLayoutValue(key, v);
    }
  }
  return out;
}

function normalizeSection(raw: unknown): CvSection | null {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const kind = ALL_KINDS.includes(r.kind as SectionKind)
    ? (r.kind as SectionKind)
    : null;
  if (!kind) return null;
  const gapTop =
    typeof r.gapTop === "number" && Number.isFinite(r.gapTop)
      ? Math.max(0, Math.min(SECTION_GAP_MAX, Math.round(r.gapTop)))
      : undefined;
  return newSection(kind, {
    id: str(r.id, 40) || uid(),
    title: str(r.title, 120),
    column: r.column === "side" ? "side" : "main",
    visible: r.visible !== false,
    text: str(r.text, 6000),
    items: Array.isArray(r.items) ? r.items.map(normalizeItem) : [],
    ...(gapTop !== undefined ? { gapTop } : {}),
  });
}

export function normalizeDocument(raw: unknown): CvDocument {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  if (r.version === 3) {
    const base = blankDocument(templateMeta(str(r.templateId)).id);
    const theme = (r.theme || {}) as Record<string, unknown>;
    const profile = (r.profile || {}) as Record<string, unknown>;
    const layout = normalizeLayout(theme.layout);
    return {
      ...base,
      locale: r.locale === "en" ? "en" : "vi",
      theme: {
        accent: /^#[0-9a-f]{6}$/i.test(str(theme.accent)) ? str(theme.accent) : base.theme.accent,
        font: ["sans", "serif", "mono"].includes(str(theme.font)) ? (theme.font as CvTheme["font"]) : "sans",
        fontSize: ["sm", "md", "lg"].includes(str(theme.fontSize)) ? (theme.fontSize as CvTheme["fontSize"]) : "md",
        spacing: ["compact", "normal", "relaxed"].includes(str(theme.spacing)) ? (theme.spacing as CvTheme["spacing"]) : "normal",
        photo: ["circle", "rounded", "none"].includes(str(theme.photo)) ? (theme.photo as CvTheme["photo"]) : "circle",
        ...(Object.keys(layout).length ? { layout } : {}),
      },
      profile: Object.fromEntries(
        Object.keys(emptyProfile()).map((key) => [key, str(profile[key], 500)]),
      ) as CvProfile,
      sections: Array.isArray(r.sections)
        ? r.sections.map(normalizeSection).filter((s): s is CvSection => !!s)
        : base.sections,
    };
  }

  const doc = blankDocument();
  doc.sections = [];

  if (r.version === 2 && Array.isArray(r.blocks)) {
    const header = (r.header || {}) as Record<string, unknown>;
    doc.profile = {
      ...emptyProfile(),
      fullName: str(header.name),
      headline: str(header.headline),
      email: str(header.email),
      phone: str(header.phone),
      location: str(header.location),
      website: str(header.website),
    };
    const kindMap: Record<string, SectionKind> = {
      SUMMARY: "summary",
      EXPERIENCE: "experience",
      PROJECTS: "projects",
      SKILLS: "skills",
      EDUCATION: "education",
      CUSTOM: "custom",
    };
    for (const block of r.blocks as Record<string, any>[]) {
      const kind = kindMap[block?.kind] || "custom";
      const items = Array.isArray(block?.items) ? block.items : [];
      const section = newSection(kind, {
        title: kind === "custom" ? str(block.title, 120) : "",
        visible: block?.visible !== false,
      });
      if (kind === "summary") {
        section.text = items.map((it: any) => str(it?.bullets)).join("\n").trim();
      } else if (kind === "skills") {
        section.items = items.map((it: any) =>
          newItem({
            title: str(it?.heading, 120),
            tags: str(it?.bullets).split(/[,\n]/).map((t) => t.trim()).filter(Boolean),
          }),
        );
      } else {
        section.items = items.map((it: any) =>
          newItem({
            title: str(it?.heading, 300),
            subtitle: str(it?.subheading, 300),
            start: str(it?.period, 40),
            bullets: lines(it?.bullets),
          }),
        );
      }
      doc.sections.push(section);
    }
    return doc;
  }

  if (typeof r.name === "string" || typeof r.summary === "string") {
    doc.profile = {
      ...emptyProfile(),
      fullName: str(r.name),
      headline: str(r.headline),
      email: str(r.email),
      phone: str(r.phone),
      location: str(r.location),
    };
    doc.sections = [
      newSection("summary", { text: str(r.summary, 6000) }),
      newSection("experience", {
        items: r.experience
          ? [newItem({ title: "Kinh nghiệm", bullets: lines(r.experience) })]
          : [],
      }),
      newSection("education", {
        items: r.education
          ? [newItem({ title: "Học vấn", bullets: lines(r.education) })]
          : [],
      }),
      newSection("skills", {
        items: [
          newItem({
            title: "Kỹ năng chuyên môn",
            tags: str(r.skills).split(",").map((t) => t.trim()).filter(Boolean),
          }),
        ],
      }),
    ];
    return doc;
  }

  return blankDocument();
}

export function formatMonth(value: string, locale: "vi" | "en" = "vi") {
  const match = /^(\d{4})-(\d{2})$/.exec(value.trim());
  if (!match) return value.trim();
  return locale === "en" ? `${match[2]}/${match[1]}` : `${match[2]}/${match[1]}`;
}

export function formatPeriod(
  item: CvItem,
  kind: SectionKind,
  locale: "vi" | "en",
) {
  const meta = KIND_META[kind];
  if (meta.dates === "none") return "";
  if (meta.dates === "single") return formatMonth(item.end || item.start, locale);
  const start = formatMonth(item.start, locale);
  const end = item.current
    ? locale === "en"
      ? "Present"
      : "Hiện tại"
    : formatMonth(item.end, locale);
  if (start && end) return `${start} – ${end}`;
  return start || end;
}

export function moveSection(
  doc: CvDocument,
  id: string,
  dir: -1 | 1,
) {
  const twoColumn = templateMeta(doc.templateId).twoColumn;
  const index = doc.sections.findIndex((s) => s.id === id);
  if (index < 0) return;
  const current = doc.sections[index];
  let target = index + dir;
  while (target >= 0 && target < doc.sections.length) {
    const candidate = doc.sections[target];
    if (candidate.visible && (!twoColumn || candidate.column === current.column))
      break;
    target += dir;
  }
  if (target < 0 || target >= doc.sections.length) return;
  doc.sections[index] = doc.sections[target];
  doc.sections[target] = current;
}

export function reorderSection(
  doc: CvDocument,
  dragId: string,
  targetId: string,
  pos: "before" | "after",
) {
  if (dragId === targetId) return;
  const from = doc.sections.findIndex((s) => s.id === dragId);
  if (from < 0 || !doc.sections.some((s) => s.id === targetId)) return;
  const [moved] = doc.sections.splice(from, 1);
  const target = doc.sections.findIndex((s) => s.id === targetId);
  if (templateMeta(doc.templateId).twoColumn) moved.column = doc.sections[target].column;
  doc.sections.splice(pos === "after" ? target + 1 : target, 0, moved);
}

export function moveToColumn(doc: CvDocument, id: string, column: CvSection["column"]) {
  const from = doc.sections.findIndex((s) => s.id === id);
  if (from < 0) return;
  const [moved] = doc.sections.splice(from, 1);
  moved.column = column;
  doc.sections.push(moved);
}

export function isEmptySection(s: CvSection) {
  if (s.kind === "summary") return !s.text.trim();
  return !s.items.some(
    (it) =>
      it.title.trim() ||
      it.subtitle.trim() ||
      it.tags.length ||
      it.bullets.some((b) => b.trim()),
  );
}

export function hasContent(doc: CvDocument) {
  return (
    !!doc.profile.fullName.trim() &&
    doc.sections.some(
      (s) => s.text.trim() || s.items.some((it) => it.title.trim() || it.tags.length),
    )
  );
}

function toMonth(value: unknown) {
  return typeof value === "string" && /^\d{4}-\d{2}/.test(value)
    ? value.slice(0, 7)
    : "";
}

export function profileToDocument(data: any, base: CvDocument): CvDocument {
  const doc = structuredClone(base);
  const profile = data?.profile || {};
  const links = profile.socialLinks && typeof profile.socialLinks === "object"
    ? Object.values(profile.socialLinks).filter((v): v is string => typeof v === "string")
    : [];
  doc.profile = {
    ...doc.profile,
    fullName: str(profile.fullName) || doc.profile.fullName,
    headline: str(profile.headline) || doc.profile.headline,
    photoUrl: str(profile.avatarUrl) || doc.profile.photoUrl,
    email: str(data?.user?.email) || doc.profile.email,
    location: str(profile.location) || doc.profile.location,
    linkedin: links.find((l) => l.includes("linkedin.com")) || doc.profile.linkedin,
    github: links.find((l) => l.includes("github.com")) || doc.profile.github,
    website:
      links.find((l) => !l.includes("linkedin.com") && !l.includes("github.com")) ||
      doc.profile.website,
  };

  const sections: CvSection[] = [newSection("summary", { text: str(profile.about, 6000) })];

  const experiences = Array.isArray(data?.experiences) ? data.experiences : [];
  sections.push(
    newSection("experience", {
      items: experiences.map((e: any) =>
        newItem({
          title: str(e.position),
          subtitle: str(e.company),
          start: toMonth(e.startDate),
          end: toMonth(e.endDate),
          current: e.isCurrent === true,
          bullets: lines(e.description),
        }),
      ),
    }),
  );

  const projects = Array.isArray(data?.projects) ? data.projects : [];
  if (projects.length)
    sections.push(
      newSection("projects", {
        items: projects.map((p: any) =>
          newItem({
            title: str(p.title),
            start: toMonth(p.startDate),
            end: toMonth(p.endDate),
            link: str(p.url),
            tags: Array.isArray(p.skills) ? p.skills.filter((s: unknown) => typeof s === "string") : [],
            bullets: lines(p.description),
          }),
        ),
      }),
    );

  const educations = Array.isArray(data?.educations) ? data.educations : [];
  sections.push(
    newSection("education", {
      items: educations.map((e: any) =>
        newItem({
          title: [str(e.degree), str(e.major)].filter(Boolean).join(" – "),
          subtitle: str(e.school),
          start: e.startYear ? String(e.startYear) : "",
          end: e.endYear ? String(e.endYear) : "",
          bullets: e.gpa ? [`GPA: ${e.gpa}`] : [],
        }),
      ),
    }),
  );

  const skills = Array.isArray(data?.skills)
    ? data.skills.map((s: any) => str(s?.name)).filter(Boolean)
    : [];
  sections.push(
    newSection("skills", {
      items: [newItem({ title: "Kỹ năng chuyên môn", tags: skills })],
    }),
  );

  const languages = Array.isArray(profile.languages) ? profile.languages : [];
  if (languages.length)
    sections.push(
      newSection("languages", {
        items: languages.map((l: any) =>
          typeof l === "string"
            ? newItem({ title: l })
            : newItem({ title: str(l?.name), subtitle: str(l?.level) }),
        ),
      }),
    );

  const certifications = Array.isArray(data?.certifications) ? data.certifications : [];
  if (certifications.length)
    sections.push(
      newSection("certifications", {
        items: certifications.map((c: any) =>
          newItem({
            title: str(c.name),
            subtitle: str(c.issuer),
            end: toMonth(c.issueDate),
            link: str(c.credentialUrl),
          }),
        ),
      }),
    );

  doc.sections = sections;
  return doc;
}

export type ScoreCheck = {
  id: string;
  label: string;
  ok: boolean;
  points: number;
  hint?: string;
  target: string;
};

export function scoreDocument(doc: CvDocument, pages: number) {
  const p = doc.profile;
  const visible = doc.sections.filter((s) => s.visible);
  const byKind = (kind: SectionKind) => visible.find((s) => s.kind === kind);
  const summary = byKind("summary");
  const words = summary ? summary.text.trim().split(/\s+/).filter(Boolean).length : 0;
  const experienceItems = visible
    .filter((s) => s.kind === "experience" || s.kind === "projects")
    .flatMap((s) => s.items);
  const bullets = experienceItems.flatMap((it) => it.bullets.filter((b) => b.trim()));
  const skillCount = visible
    .filter((s) => s.kind === "skills")
    .flatMap((s) => s.items.flatMap((it) => it.tags)).length;
  const education = byKind("education");
  const meta = templateMeta(doc.templateId);

  const checks: ScoreCheck[] = [
    {
      id: "identity",
      label: "Họ tên và vị trí ứng tuyển",
      ok: !!p.fullName.trim() && !!p.headline.trim(),
      points: 10,
      target: "profile",
    },
    {
      id: "contact",
      label: "Email và số điện thoại",
      ok: !!p.email.trim() && !!p.phone.trim(),
      points: 10,
      target: "profile",
    },
    {
      id: "links",
      label: "Liên kết LinkedIn, portfolio hoặc website",
      ok: !!(p.linkedin || p.github || p.website).trim(),
      points: 5,
      target: "profile",
    },
    {
      id: "summary",
      label: "Phần giới thiệu dài 30–90 từ",
      ok: words >= 30 && words <= 90,
      points: 15,
      hint: `Hiện có ${words} từ`,
      target: summary?.id || "profile",
    },
    {
      id: "experience",
      label: "Kinh nghiệm hoặc dự án có ít nhất 2 ý mô tả",
      ok: bullets.length >= 2,
      points: 20,
      target: byKind("experience")?.id || byKind("projects")?.id || "profile",
    },
    {
      id: "metrics",
      label: "Mô tả có số liệu đo lường kết quả",
      ok: bullets.some((b) => /\d/.test(b)),
      points: 10,
      hint: "Ví dụ: tăng 30% doanh thu, phục vụ 10.000 người dùng",
      target: byKind("experience")?.id || "profile",
    },
    {
      id: "skills",
      label: "Ít nhất 5 kỹ năng",
      ok: skillCount >= 5,
      points: 10,
      hint: `Hiện có ${skillCount} kỹ năng`,
      target: byKind("skills")?.id || "profile",
    },
    {
      id: "education",
      label: "Thông tin học vấn",
      ok: !!education && education.items.some((it) => it.title.trim() || it.subtitle.trim()),
      points: 10,
      target: education?.id || "profile",
    },
    {
      id: "length",
      label: "Độ dài không quá 2 trang",
      ok: pages <= 2,
      points: 5,
      hint: `Hiện tại ${pages} trang`,
      target: "profile",
    },
    {
      id: "photo",
      label: "Ảnh đại diện chuyên nghiệp",
      ok: !!p.photoUrl || doc.theme.photo === "none" || !meta.photo,
      points: 5,
      target: "profile",
    },
  ];
  const score = checks.reduce((sum, c) => sum + (c.ok ? c.points : 0), 0);
  return { score, checks };
}
