import type {HighlightColor, HighlightRect} from '../types';

export interface HighlightColorMeta {
  id: HighlightColor;
  label: string;
  swatch: string;
  border: string;
}

export const HIGHLIGHT_COLORS: HighlightColorMeta[] = [
  {
    id: 'yellow',
    label: 'Sarı',
    swatch: '#FDE047',
    border: 'rgba(180, 130, 10, 0.45)',
  },
  {
    id: 'green',
    label: 'Yeşil',
    swatch: '#86EFAC',
    border: 'rgba(22, 130, 64, 0.42)',
  },
  {
    id: 'pink',
    label: 'Pembe',
    swatch: '#F9A8D4',
    border: 'rgba(180, 48, 114, 0.42)',
  },
  {
    id: 'blue',
    label: 'Mavi',
    swatch: '#93C5FD',
    border: 'rgba(37, 99, 235, 0.42)',
  },
  {
    id: 'purple',
    label: 'Lavanta',
    swatch: '#D8B4FE',
    border: 'rgba(126, 34, 206, 0.4)',
  },
  {
    id: 'orange',
    label: 'Turuncu',
    swatch: '#FDBA74',
    border: 'rgba(194, 65, 12, 0.42)',
  },
  {
    id: 'teal',
    label: 'Turkuaz',
    swatch: '#5EEAD4',
    border: 'rgba(15, 118, 110, 0.42)',
  },
  {
    id: 'coral',
    label: 'Mercan',
    swatch: '#FCA5A5',
    border: 'rgba(185, 28, 28, 0.42)',
  },
];

const HIGHLIGHT_PREF_KEY = 'sayfa_active_highlight_color_v1';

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

export function getHighlightColorLabel(color: HighlightColor): string {
  return HIGHLIGHT_COLORS.find((c) => c.id === color)?.label ?? color;
}

export function getHighlightSwatch(color: HighlightColor): string {
  return HIGHLIGHT_COLORS.find((c) => c.id === color)?.swatch ?? '#FDE047';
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
