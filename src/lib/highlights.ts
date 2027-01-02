import {
  generateAnnotationId,
  getHighlightSwatch,
} from './annotationStore';
import type {BrushToolMode, HighlightColor, HighlightRect} from '../types';

export {
  generateAnnotationId as generateHighlightId,
  getHighlightColorLabel,
  getHighlightRgba,
  getHighlightSwatch,
  getStoredBrushTool,
  getStoredHighlightColor,
  HIGHLIGHT_COLORS,
  saveStoredBrushTool,
  saveStoredHighlightColor,
} from './annotationStore';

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

  rawRects.sort((a, b) => {
    const midA = a.y + a.h / 2;
    const midB = b.y + b.h / 2;
    if (Math.abs(midA - midB) < Math.min(a.h, b.h) * 0.6) {
      return a.x - b.x;
    }
    return a.y - b.y;
  });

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

export {generateAnnotationId};
