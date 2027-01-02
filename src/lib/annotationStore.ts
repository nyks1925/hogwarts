import type {
  BookAnnotationData,
  BookHighlight,
  BrushToolMode,
  DrawingInkColor,
  DrawingPenType,
  DrawingStroke,
  DrawingStrokeColor,
  DrawingStrokeWidth,
  HighlightColor,
} from '../types';

export interface HighlightColorMeta {
  id: HighlightColor;
  label: string;
  swatch: string;
  border: string;
  rgba: string;
}

/** Exact 6-color highlighter palette requested across EPUB & PDF */
export const HIGHLIGHT_COLORS: HighlightColorMeta[] = [
  {
    id: 'yellow',
    label: 'Güneş Sarısı',
    swatch: '#FFEB3B',
    border: 'rgba(180, 145, 0, 0.5)',
    rgba: 'rgba(255, 235, 59, 0.45)',
  },
  {
    id: 'green',
    label: 'Zümrüt Yeşili',
    swatch: '#69F0AE',
    border: 'rgba(16, 150, 82, 0.48)',
    rgba: 'rgba(105, 240, 174, 0.45)',
  },
  {
    id: 'blue',
    label: 'Gökyüzü Mavisi',
    swatch: '#40C4FF',
    border: 'rgba(2, 132, 199, 0.48)',
    rgba: 'rgba(64, 196, 255, 0.45)',
  },
  {
    id: 'pink',
    label: 'Gül Pembesi',
    swatch: '#FF80AB',
    border: 'rgba(190, 24, 93, 0.46)',
    rgba: 'rgba(255, 128, 171, 0.45)',
  },
  {
    id: 'purple',
    label: 'Lavanta Moru',
    swatch: '#CE93D8',
    border: 'rgba(126, 34, 206, 0.45)',
    rgba: 'rgba(206, 147, 216, 0.45)',
  },
  {
    id: 'orchid',
    label: 'Orkide Moru',
    swatch: '#AB47BC',
    border: 'rgba(107, 33, 168, 0.5)',
    rgba: 'rgba(171, 71, 188, 0.45)',
  },
  {
    id: 'amethyst',
    label: 'Ametist Moru',
    swatch: '#7E57C2',
    border: 'rgba(76, 29, 149, 0.52)',
    rgba: 'rgba(126, 87, 194, 0.45)',
  },
  {
    id: 'orange',
    label: 'Kehribar Turuncusu',
    swatch: '#FFAB40',
    border: 'rgba(194, 65, 12, 0.46)',
    rgba: 'rgba(255, 171, 64, 0.45)',
  },
];

export const DRAWING_PEN_TYPES: Array<{id: DrawingPenType; label: string; shortLabel: string}> = [
  {id: 'pencil', label: 'İnce Kurşun Kalem', shortLabel: 'Kurşun'},
  {id: 'gel', label: 'Jel Kalem', shortLabel: 'Jel'},
  {id: 'marker', label: 'Fosforlu Kalem', shortLabel: 'Fosforlu'},
];

export const DRAWING_INK_COLORS: Array<{
  id: DrawingInkColor;
  label: string;
  hex: string;
  darkSurfaceHex: string;
}> = [
  {id: 'ink', label: 'Siyah / Koyu Gri', hex: '#1F2937', darkSurfaceHex: '#E5E7EB'},
  {id: 'red', label: 'Kırmızı', hex: '#DC2626', darkSurfaceHex: '#F87171'},
  {id: 'navy', label: 'Lacivert', hex: '#1E3A8A', darkSurfaceHex: '#60A5FA'},
  {id: 'green', label: 'Yeşil', hex: '#15803D', darkSurfaceHex: '#4ADE80'},
  {id: 'lilac', label: 'Açık Mor (Lila)', hex: '#A855F7', darkSurfaceHex: '#D8B4FE'},
  {id: 'violet', label: 'Klasik Mor', hex: '#7C3AED', darkSurfaceHex: '#C084FC'},
  {id: 'plum', label: 'Koyu Mor (Mürdüm)', hex: '#4C1D95', darkSurfaceHex: '#A78BFA'},
];

export function isHighlightColor(raw: string | undefined): raw is HighlightColor {
  return (
    raw === 'yellow' ||
    raw === 'green' ||
    raw === 'blue' ||
    raw === 'pink' ||
    raw === 'purple' ||
    raw === 'orchid' ||
    raw === 'amethyst' ||
    raw === 'orange'
  );
}

export function isDrawingInkColor(raw: string | undefined): raw is DrawingInkColor {
  return (
    raw === 'ink' ||
    raw === 'red' ||
    raw === 'navy' ||
    raw === 'green' ||
    raw === 'lilac' ||
    raw === 'violet' ||
    raw === 'plum'
  );
}

export function getDrawingStrokeSwatch(
  penType: DrawingPenType,
  color: DrawingStrokeColor,
  isDarkSurface = false,
): string {
  if (isHighlightColor(color)) {
    return getHighlightSwatch(color);
  }
  const entry = DRAWING_INK_COLORS.find((c) => c.id === color) ?? DRAWING_INK_COLORS[0];
  if (penType === 'marker') {
    return entry.hex;
  }
  return isDarkSurface ? entry.darkSurfaceHex : entry.hex;
}

const ANNOTATION_STORAGE_PREFIX = 'sayfa_annotations_v2_';
const LEGACY_HIGHLIGHTS_PREFIX = 'sayfa_book_highlights_v1_';
const HIGHLIGHT_PREF_KEY = 'sayfa_active_highlight_color_v2';
const HIGHLIGHT_TOOL_KEY = 'sayfa_active_brush_tool_v2';

export function normalizeHighlightColor(raw: string | undefined): HighlightColor {
  if (
    raw === 'yellow' ||
    raw === 'green' ||
    raw === 'blue' ||
    raw === 'pink' ||
    raw === 'purple' ||
    raw === 'orchid' ||
    raw === 'amethyst' ||
    raw === 'orange'
  ) {
    return raw;
  }
  if (raw === 'teal') return 'blue';
  if (raw === 'coral') return 'pink';
  return 'yellow';
}

export function getHighlightColorMeta(color: HighlightColor): HighlightColorMeta {
  return HIGHLIGHT_COLORS.find((c) => c.id === color) ?? HIGHLIGHT_COLORS[0];
}

export function getHighlightColorLabel(color: HighlightColor): string {
  return getHighlightColorMeta(color).label;
}

export function getHighlightSwatch(color: HighlightColor): string {
  return getHighlightColorMeta(color).swatch;
}

export function getHighlightRgba(color: HighlightColor, _isDark?: boolean): string {
  return getHighlightColorMeta(color).rgba;
}

export function getAnnotationStorageKey(bookId: string): string {
  return `${ANNOTATION_STORAGE_PREFIX}${bookId}`;
}

function sanitizeHighlight(item: any): BookHighlight | null {
  if (
    !item ||
    typeof item.id !== 'string' ||
    typeof item.bookId !== 'string' ||
    typeof item.text !== 'string'
  ) {
    return null;
  }
  return {
    id: item.id,
    bookId: item.bookId,
    page: typeof item.page === 'number' ? item.page : undefined,
    cfi: typeof item.cfi === 'string' ? item.cfi : undefined,
    sectionHref: typeof item.sectionHref === 'string' ? item.sectionHref : undefined,
    sectionLabel: typeof item.sectionLabel === 'string' ? item.sectionLabel : undefined,
    wordIndex: typeof item.wordIndex === 'number' ? item.wordIndex : undefined,
    strokeId: typeof item.strokeId === 'string' ? item.strokeId : undefined,
    text: item.text,
    color: normalizeHighlightColor(item.color),
    rects: Array.isArray(item.rects) ? item.rects : [],
    note: typeof item.note === 'string' && item.note.trim().length > 0 ? item.note : undefined,
    createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
  };
}

function sanitizeStroke(item: any): DrawingStroke | null {
  if (!item || typeof item.id !== 'string' || !Array.isArray(item.points) || item.points.length === 0) {
    return null;
  }
  const penType: DrawingPenType =
    item.penType === 'pencil' || item.penType === 'gel' || item.penType === 'marker'
      ? item.penType
      : 'gel';
  const color: DrawingStrokeColor =
    isDrawingInkColor(item.color) || isHighlightColor(item.color)
      ? item.color
      : penType === 'marker'
        ? 'yellow'
        : 'ink';
  const width: DrawingStrokeWidth = item.width === 1 || item.width === 2 || item.width === 3 ? item.width : 2;
  const points = item.points.filter(
    (p: any) => p && typeof p.x === 'number' && typeof p.y === 'number' && Number.isFinite(p.x) && Number.isFinite(p.y),
  );
  if (points.length === 0) return null;
  return {
    id: item.id,
    penType,
    color,
    width,
    points,
    createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
  };
}

export function sortAnnotationsChronological(items: BookHighlight[]): BookHighlight[] {
  return [...items].sort((a, b) => a.createdAt - b.createdAt);
}

export function loadBookAnnotations(bookId: string): BookAnnotationData {
  if (typeof window === 'undefined' || !bookId) {
    return {highlights: [], drawings: {}};
  }
  try {
    const raw = window.localStorage.getItem(getAnnotationStorageKey(bookId));
    if (raw) {
      const parsed = JSON.parse(raw);
      const highlights = Array.isArray(parsed?.highlights)
        ? sortAnnotationsChronological(
            parsed.highlights.map(sanitizeHighlight).filter((h: BookHighlight | null): h is BookHighlight => h !== null),
          )
        : [];
      const drawings: Record<string, DrawingStroke[]> = {};
      if (parsed?.drawings && typeof parsed.drawings === 'object') {
        for (const [locKey, rawList] of Object.entries(parsed.drawings)) {
          if (Array.isArray(rawList)) {
            const valid = rawList
              .map(sanitizeStroke)
              .filter((s: DrawingStroke | null): s is DrawingStroke => s !== null);
            if (valid.length > 0) drawings[locKey] = valid;
          }
        }
      }
      return {highlights, drawings};
    }

    // One-time seamless migration from legacy key if present
    const legacyRaw = window.localStorage.getItem(`${LEGACY_HIGHLIGHTS_PREFIX}${bookId}`);
    if (legacyRaw) {
      const legacyParsed = JSON.parse(legacyRaw);
      if (Array.isArray(legacyParsed)) {
        const highlights = sortAnnotationsChronological(
          legacyParsed.map(sanitizeHighlight).filter((h: BookHighlight | null): h is BookHighlight => h !== null),
        );
        const migrated: BookAnnotationData = {highlights, drawings: {}};
        saveBookAnnotations(bookId, migrated);
        window.localStorage.removeItem(`${LEGACY_HIGHLIGHTS_PREFIX}${bookId}`);
        return migrated;
      }
    }
  } catch {}
  return {highlights: [], drawings: {}};
}

export function saveBookAnnotations(bookId: string, data: BookAnnotationData): void {
  if (typeof window === 'undefined' || !bookId) return;
  try {
    window.localStorage.setItem(getAnnotationStorageKey(bookId), JSON.stringify(data));
  } catch {}
}

export function saveBookHighlights(bookId: string, highlights: BookHighlight[]): void {
  const current = loadBookAnnotations(bookId);
  saveBookAnnotations(bookId, {
    ...current,
    highlights: sortAnnotationsChronological(highlights),
  });
}

export function saveBookDrawingsForLocation(
  bookId: string,
  locationKey: string,
  strokes: DrawingStroke[],
): void {
  const current = loadBookAnnotations(bookId);
  const nextDrawings = {...current.drawings};
  if (strokes.length === 0) {
    delete nextDrawings[locationKey];
  } else {
    nextDrawings[locationKey] = strokes;
  }
  saveBookAnnotations(bookId, {
    ...current,
    drawings: nextDrawings,
  });
}

export function removeBookAnnotations(bookId: string): void {
  if (typeof window === 'undefined' || !bookId) return;
  try {
    window.localStorage.removeItem(getAnnotationStorageKey(bookId));
    window.localStorage.removeItem(`${LEGACY_HIGHLIGHTS_PREFIX}${bookId}`);
  } catch {}
}

export function getAllStoredHighlights(): BookHighlight[] {
  if (typeof window === 'undefined') return [];
  const all: BookHighlight[] = [];
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key || !key.startsWith(ANNOTATION_STORAGE_PREFIX)) continue;
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed?.highlights)) {
        for (const item of parsed.highlights) {
          const valid = sanitizeHighlight(item);
          if (valid) all.push(valid);
        }
      }
    }
  } catch {}
  return sortAnnotationsChronological(all);
}

export function getStoredHighlightColor(): HighlightColor {
  try {
    const raw = window.localStorage.getItem(HIGHLIGHT_PREF_KEY) ?? undefined;
    return normalizeHighlightColor(raw);
  } catch {}
  return 'yellow';
}

export function saveStoredHighlightColor(color: HighlightColor): void {
  try {
    window.localStorage.setItem(HIGHLIGHT_PREF_KEY, color);
  } catch {}
}

export function getStoredBrushTool(): BrushToolMode {
  try {
    const raw = window.localStorage.getItem(HIGHLIGHT_TOOL_KEY);
    if (raw === 'brush' || raw === 'eraser') return raw;
  } catch {}
  return 'brush';
}

export function saveStoredBrushTool(tool: BrushToolMode): void {
  try {
    window.localStorage.setItem(HIGHLIGHT_TOOL_KEY, tool);
  } catch {}
}

export function generateAnnotationId(prefix = 'ann'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function formatAnnotationDate(ts: number): string {
  try {
    return new Intl.DateTimeFormat('tr-TR', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleString('tr-TR');
  }
}

export function formatQuoteLocation(hl: BookHighlight): string {
  if (typeof hl.page === 'number' && hl.page > 0) {
    return `Sayfa ${hl.page}`;
  }
  if (hl.sectionLabel && hl.sectionLabel.trim().length > 0) {
    return hl.sectionLabel.trim();
  }
  return 'EPUB Bölümü';
}

export function exportAnnotationsAsText(bookTitle: string, items: BookHighlight[]): string {
  const lines: string[] = [
    `${bookTitle} — Alıntılar ve Notlar`,
    `Dışa Aktarım Tarihi: ${formatAnnotationDate(Date.now())}`,
    `Toplam Alıntı: ${items.length}`,
    '='.repeat(48),
    '',
  ];
  for (const item of sortAnnotationsChronological(items)) {
    const loc = formatQuoteLocation(item);
    const colorName = getHighlightColorLabel(item.color);
    const dateStr = formatAnnotationDate(item.createdAt);
    lines.push(`[${colorName}] · ${loc} · ${dateStr}`);
    lines.push(`"${item.text}"`);
    if (item.note) {
      lines.push(`Not: ${item.note}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

export function exportAnnotationsAsMarkdown(bookTitle: string, items: BookHighlight[]): string {
  const lines: string[] = [
    `# ${bookTitle} — Alıntılar ve Notlar`,
    '',
    `> Dışa Aktarım: ${formatAnnotationDate(Date.now())} · Toplam ${items.length} alıntı`,
    '',
  ];
  for (const item of sortAnnotationsChronological(items)) {
    const loc = formatQuoteLocation(item);
    const colorName = getHighlightColorLabel(item.color);
    const dateStr = formatAnnotationDate(item.createdAt);
    lines.push(`### ${loc} — ${colorName}`);
    lines.push(`*${dateStr}*`);
    lines.push('');
    lines.push(`> ${item.text}`);
    if (item.note) {
      lines.push('');
      lines.push(`**Not:** ${item.note}`);
    }
    lines.push('');
    lines.push('---');
    lines.push('');
  }
  return lines.join('\n');
}

export function downloadTextFile(filename: string, content: string, mimeType = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], {type: mimeType});
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
