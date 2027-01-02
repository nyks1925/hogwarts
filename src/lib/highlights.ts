import type {BookHighlight, BrushToolMode, HighlightColor, HighlightRect} from '../types';

export interface HighlightColorMeta {
  id: HighlightColor;
  label: string;
  swatch: string;
  border: string;
  rgbaLight: string;
  rgbaDark: string;
}

export const HIGHLIGHT_COLORS: HighlightColorMeta[] = [
  {
    id: 'yellow',
    label: 'Sarı',
    swatch: '#FDE047',
    border: 'rgba(180, 130, 10, 0.45)',
    rgbaLight: 'rgba(253, 224, 71, 0.45)',
    rgbaDark: 'rgba(250, 204, 21, 0.42)',
  },
  {
    id: 'green',
    label: 'Yeşil',
    swatch: '#86EFAC',
    border: 'rgba(22, 130, 64, 0.42)',
    rgbaLight: 'rgba(134, 239, 172, 0.45)',
    rgbaDark: 'rgba(74, 222, 128, 0.40)',
  },
  {
    id: 'blue',
    label: 'Mavi',
    swatch: '#93C5FD',
    border: 'rgba(37, 99, 235, 0.42)',
    rgbaLight: 'rgba(147, 197, 253, 0.45)',
    rgbaDark: 'rgba(96, 165, 250, 0.42)',
  },
  {
    id: 'pink',
    label: 'Pembe',
    swatch: '#F9A8D4',
    border: 'rgba(180, 48, 114, 0.42)',
    rgbaLight: 'rgba(249, 168, 212, 0.45)',
    rgbaDark: 'rgba(244, 114, 182, 0.42)',
  },
  {
    id: 'purple',
    label: 'Lavanta',
    swatch: '#D8B4FE',
    border: 'rgba(126, 34, 206, 0.4)',
    rgbaLight: 'rgba(216, 180, 254, 0.45)',
    rgbaDark: 'rgba(192, 132, 252, 0.42)',
  },
  {
    id: 'orange',
    label: 'Turuncu',
    swatch: '#FDBA74',
    border: 'rgba(194, 65, 12, 0.42)',
    rgbaLight: 'rgba(253, 186, 116, 0.45)',
    rgbaDark: 'rgba(251, 146, 60, 0.42)',
  },
  {
    id: 'teal',
    label: 'Turkuaz',
    swatch: '#5EEAD4',
    border: 'rgba(15, 118, 110, 0.42)',
    rgbaLight: 'rgba(94, 234, 212, 0.45)',
    rgbaDark: 'rgba(45, 212, 191, 0.40)',
  },
  {
    id: 'coral',
    label: 'Mercan',
    swatch: '#FCA5A5',
    border: 'rgba(185, 28, 28, 0.42)',
    rgbaLight: 'rgba(252, 165, 165, 0.45)',
    rgbaDark: 'rgba(248, 113, 113, 0.42)',
  },
];

export const QUICK_BRUSH_COLORS: HighlightColorMeta[] = HIGHLIGHT_COLORS.slice(0, 4);

const HIGHLIGHT_PREF_KEY = 'sayfa_active_highlight_color_v1';
const HIGHLIGHT_TOOL_KEY = 'sayfa_active_brush_tool_v1';
const BOOK_HIGHLIGHTS_PREFIX = 'sayfa_book_highlights_v1_';

export function getBookHighlightsStorageKey(bookId: string): string {
  return `${BOOK_HIGHLIGHTS_PREFIX}${bookId}`;
}

export function loadHighlightsFromLocalStorage(bookId: string): BookHighlight[] {
  if (typeof window === 'undefined' || !bookId) return [];
  try {
    const raw = window.localStorage.getItem(getBookHighlightsStorageKey(bookId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is BookHighlight =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.bookId === 'string' &&
        typeof item.text === 'string' &&
        typeof item.color === 'string' &&
        Array.isArray(item.rects),
    );
  } catch {
    return [];
  }
}

export function saveHighlightsToLocalStorage(bookId: string, highlights: BookHighlight[]): void {
  if (typeof window === 'undefined' || !bookId) return;
  try {
    window.localStorage.setItem(getBookHighlightsStorageKey(bookId), JSON.stringify(highlights));
  } catch {}
}

export function removeHighlightsFromLocalStorage(bookId: string): void {
  if (typeof window === 'undefined' || !bookId) return;
  try {
    window.localStorage.removeItem(getBookHighlightsStorageKey(bookId));
  } catch {}
}

export function mergeHighlightsById(
  primary: BookHighlight[],
  secondary: BookHighlight[],
): BookHighlight[] {
  const map = new Map<string, BookHighlight>();
  for (const h of secondary) map.set(h.id, h);
  for (const h of primary) map.set(h.id, h);
  return Array.from(map.values()).sort((a, b) => {
    if (a.page !== undefined && b.page !== undefined && a.page !== b.page) {
      return a.page - b.page;
    }
    return a.createdAt - b.createdAt;
  });
}

export function getStoredHighlightColor(): HighlightColor {
  try {
    const raw = window.localStorage.getItem(HIGHLIGHT_PREF_KEY);
    if (HIGHLIGHT_COLORS.some((c) => c.id === raw)) {
      return raw as HighlightColor;
    }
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

export function getHighlightColorLabel(color: HighlightColor): string {
  return HIGHLIGHT_COLORS.find((c) => c.id === color)?.label ?? color;
}

export function getHighlightSwatch(color: HighlightColor): string {
  return HIGHLIGHT_COLORS.find((c) => c.id === color)?.swatch ?? '#FDE047';
}

export function getHighlightRgba(color: HighlightColor, isDark: boolean): string {
  const meta = HIGHLIGHT_COLORS.find((c) => c.id === color) ?? HIGHLIGHT_COLORS[0];
  return isDark ? meta.rgbaDark : meta.rgbaLight;
}

export function getHighlighterCursorCss(
  tool: BrushToolMode,
  color: HighlightColor,
): string {
  if (tool === 'eraser') {
    return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 28 28'%3E%3Cpath d='M5 17L15 7a2.5 2.5 0 0 1 3.5 0l3.5 3.5a2.5 2.5 0 0 1 0 3.5L13 23H7.5L5 20.5a2.5 2.5 0 0 1 0-3.5z' fill='%23ffffff' stroke='%23222222' stroke-width='1.6'/%3E%3Cpath d='M10 12l6.5 6.5' stroke='%23ef4444' stroke-width='2'/%3E%3Crect x='3' y='23' width='12' height='2.2' rx='1' fill='%23ef4444'/%3E%3C/svg%3E") 4 23, cell`;
  }
  const hex = encodeURIComponent(getHighlightSwatch(color));
  return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 28 28'%3E%3Cpath d='M4 22l1.6-4.8L17.4 5.4a2.2 2.2 0 0 1 3.1 0l2.1 2.1a2.2 2.2 0 0 1 0 3.1L10.8 22.4z' fill='${hex}' stroke='%231f2937' stroke-width='1.5' stroke-linejoin='round'/%3E%3Cpath d='M2.5 24.5h6l-4.4-4.4-1.6 4.4z' fill='${hex}' stroke='%231f2937' stroke-width='1.3' stroke-linejoin='round'/%3E%3Cpath d='M15 7.8l5.2 5.2' stroke='%231f2937' stroke-width='1.4'/%3E%3C/svg%3E") 3 24, crosshair`;
}

/**
 * Converts DOM client rects from a Selection Range into clean, merged,
 * normalized (0..1) coordinates relative to the PDF page wrapper box.
 */
export function extractNormalizedRects(
  range: Range,
  pageRect: DOMRect,
): HighlightRect[] {
  if (pageRect.width <= 0 || pageRect.height <= 0) return [];

  const rawRects = Array.from(range.getClientRects())
    .filter((r) => r.width >= 2 && r.height >= 2)
    .filter(
      (r) =>
        r.right > pageRect.left &&
        r.left < pageRect.right &&
        r.bottom > pageRect.top &&
        r.top < pageRect.bottom,
    )
    .map((r) => {
      const left = Math.max(pageRect.left, r.left);
      const top = Math.max(pageRect.top, r.top);
      const right = Math.min(pageRect.right, r.right);
      const bottom = Math.min(pageRect.bottom, r.bottom);
      return {
        x: (left - pageRect.left) / pageRect.width,
        y: (top - pageRect.top) / pageRect.height,
        w: (right - left) / pageRect.width,
        h: (bottom - top) / pageRect.height,
      };
    })
    .filter((r) => r.w > 0.002 && r.h > 0.002);

  if (rawRects.length === 0) return [];

  // Sort top-to-bottom, left-to-right
  rawRects.sort((a, b) => {
    const midA = a.y + a.h / 2;
    const midB = b.y + b.h / 2;
    if (Math.abs(midA - midB) < Math.min(a.h, b.h) * 0.6) {
      return a.x - b.x;
    }
    return a.y - b.y;
  });

  // Merge adjacent/overlapping fragments on the same visual line
  const merged: HighlightRect[] = [];
  for (const current of rawRects) {
    const prev = merged[merged.length - 1];
    if (prev) {
      const prevMidY = prev.y + prev.h / 2;
      const currMidY = current.y + current.h / 2;
      const sameLine = Math.abs(prevMidY - currMidY) < Math.max(prev.h, current.h) * 0.55;
      const closeX = current.x <= prev.x + prev.w + 0.012;

      if (sameLine && closeX) {
        const minX = Math.min(prev.x, current.x);
        const minY = Math.min(prev.y, current.y);
        const maxRight = Math.max(prev.x + prev.w, current.x + current.w);
        const maxBottom = Math.max(prev.y + prev.h, current.y + current.h);
        prev.x = minX;
        prev.y = minY;
        prev.w = maxRight - minX;
        prev.h = maxBottom - minY;
        continue;
      }
    }
    merged.push({...current});
  }

  return merged;
}

export function generateHighlightId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `hl_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}
