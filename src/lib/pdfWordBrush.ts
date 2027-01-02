import type {HighlightRect} from '../types';

export interface PdfWordHit {
  text: string;
  wordIndex: number;
  rect: HighlightRect;
  key: string;
}

export interface PdfWordHitResult {
  hasTextLayer: boolean;
  hit: PdfWordHit | null;
}

const WORD_TOKEN_RE = /[\p{L}\p{N}\p{M}]+(?:['’\-][\p{L}\p{N}\p{M}]+)*/gu;

/**
 * Samples evenly spaced points between (x0, y0) and (x1, y1) so fast brush/eraser drags
 * do not skip over words between pointermove/touchmove frames.
 */
export function sampleLinePoints(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  stepPx = 10,
): Array<{x: number; y: number}> {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dist = Math.hypot(dx, dy);
  if (dist < stepPx) {
    return [{x: x1, y: y1}];
  }
  const steps = Math.min(28, Math.max(2, Math.ceil(dist / stepPx)));
  const points: Array<{x: number; y: number}> = [];
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    points.push({x: x0 + dx * t, y: y0 + dy * t});
  }
  return points;
}

/**
 * Resolves the exact single word (and its normalized bounding box) at viewport coordinates
 * (clientX, clientY) inside a PDF.js `.reader-text-layer` container.
 */
export function resolvePdfWordAtPoint(
  textLayerEl: HTMLElement | null,
  pageNumber: number,
  pageRect: DOMRect,
  clientX: number,
  clientY: number,
): PdfWordHitResult {
  if (!textLayerEl || pageRect.width <= 0 || pageRect.height <= 0) {
    return {hasTextLayer: false, hit: null};
  }

  const spans = Array.from(textLayerEl.querySelectorAll('span')).filter(
    (sp) => (sp.textContent?.trim().length ?? 0) > 0,
  );
  if (spans.length === 0) {
    return {hasTextLayer: false, hit: null};
  }

  // First try native caretRangeFromPoint / caretPositionFromPoint while temporarily letting pointer peek through
  const doc = textLayerEl.ownerDocument;
  let caretSpan: HTMLElement | null = null;
  let caretOffsetHint = -1;

  try {
    const anyDoc = doc as Document & {
      caretRangeFromPoint?: (px: number, py: number) => Range | null;
      caretPositionFromPoint?: (px: number, py: number) => {offsetNode: Node; offset: number} | null;
    };
    const overlaySiblings = Array.from(
      textLayerEl.parentElement?.querySelectorAll<HTMLElement>('[data-brush-overlay="true"]') ?? [],
    );
    const prevPE = overlaySiblings.map((el) => el.style.pointerEvents);
    overlaySiblings.forEach((el) => {
      el.style.pointerEvents = 'none';
    });
    try {
      if (typeof anyDoc.caretRangeFromPoint === 'function') {
        const r = anyDoc.caretRangeFromPoint(clientX, clientY);
        if (r && textLayerEl.contains(r.startContainer)) {
          caretSpan =
            r.startContainer.nodeType === 1
              ? (r.startContainer as HTMLElement).closest('span')
              : r.startContainer.parentElement?.closest('span') ?? null;
          if (r.startContainer.nodeType === 3) {
            caretOffsetHint = r.startOffset;
          }
        }
      } else if (typeof anyDoc.caretPositionFromPoint === 'function') {
        const pos = anyDoc.caretPositionFromPoint(clientX, clientY);
        if (pos && textLayerEl.contains(pos.offsetNode)) {
          caretSpan =
            pos.offsetNode.nodeType === 1
              ? (pos.offsetNode as HTMLElement).closest('span')
              : pos.offsetNode.parentElement?.closest('span') ?? null;
          if (pos.offsetNode.nodeType === 3) {
            caretOffsetHint = pos.offset;
          }
        }
      }
    } finally {
      overlaySiblings.forEach((el, idx) => {
        el.style.pointerEvents = prevPE[idx];
      });
    }
  } catch {}

  let bestSpan: HTMLElement | null = caretSpan;
  let bestSpanDist = caretSpan ? 0 : Infinity;

  if (!bestSpan) {
    for (const sp of spans) {
      const sr = sp.getBoundingClientRect();
      if (sr.width <= 0 || sr.height <= 0) continue;
      if (
        clientX < sr.left - 8 ||
        clientX > sr.right + 8 ||
        clientY < sr.top - 7 ||
        clientY > sr.bottom + 7
      ) {
        continue;
      }
      const dx = clientX < sr.left ? sr.left - clientX : clientX > sr.right ? clientX - sr.right : 0;
      const dy = clientY < sr.top ? sr.top - clientY : clientY > sr.bottom ? clientY - sr.bottom : 0;
      const dist = dy * 2 + dx;
      if (dist < bestSpanDist) {
        bestSpanDist = dist;
        bestSpan = sp;
      }
    }
  }

  if (!bestSpan) {
    return {hasTextLayer: true, hit: null};
  }

  // Compute deterministic character/word index prefix from earlier spans
  let charOffsetPrefix = 0;
  for (const sp of spans) {
    if (sp === bestSpan) break;
    charOffsetPrefix += (sp.textContent?.length ?? 0) + 1;
  }

  const textNode = Array.from(bestSpan.childNodes).find((n) => n.nodeType === 3) as Text | undefined;
  const raw = textNode?.nodeValue ?? bestSpan.textContent ?? '';
  if (!raw.trim()) {
    return {hasTextLayer: true, hit: null};
  }

  // Split span into word tokens and measure each word's exact DOMRect
  const tokens: Array<{word: string; start: number; end: number}> = [];
  WORD_TOKEN_RE.lastIndex = 0;
  let match = WORD_TOKEN_RE.exec(raw);
  while (match) {
    tokens.push({word: match[0], start: match.index, end: match.index + match[0].length});
    match = WORD_TOKEN_RE.exec(raw);
  }
  if (tokens.length === 0) {
    const trimmed = raw.trim();
    const start = raw.indexOf(trimmed);
    if (trimmed && start >= 0) {
      tokens.push({word: trimmed, start, end: start + trimmed.length});
    }
  }
  if (tokens.length === 0) {
    return {hasTextLayer: true, hit: null};
  }

  let matchedToken: {word: string; start: number; end: number; rect: DOMRect} | null = null;

  if (textNode && tokens.length > 1) {
    // Check if caretOffsetHint directly identifies the token
    if (caretOffsetHint >= 0) {
      const byOffset = tokens.find(
        (t) => caretOffsetHint >= t.start && caretOffsetHint <= t.end,
      );
      if (byOffset) {
        try {
          const r = doc.createRange();
          r.setStart(textNode, byOffset.start);
          r.setEnd(textNode, byOffset.end);
          const br = r.getBoundingClientRect();
          if (br.width > 0 && br.height > 0) {
            matchedToken = {...byOffset, rect: br};
          }
        } catch {}
      }
    }

    if (!matchedToken) {
      let bestTokenDist = Infinity;
      const r = doc.createRange();
      for (const tok of tokens) {
        try {
          r.setStart(textNode, tok.start);
          r.setEnd(textNode, tok.end);
          const br = r.getBoundingClientRect();
          if (br.width <= 0 || br.height <= 0) continue;
          const dx = clientX < br.left ? br.left - clientX : clientX > br.right ? clientX - br.right : 0;
          const dy = clientY < br.top ? br.top - clientY : clientY > br.bottom ? clientY - br.bottom : 0;
          if (dx > 12 || dy > 10) continue;
          const dist = dy * 2 + dx;
          if (dist < bestTokenDist) {
            bestTokenDist = dist;
            matchedToken = {...tok, rect: br};
          }
        } catch {}
      }
    }
  }

  if (!matchedToken) {
    const fallbackTok = tokens[0];
    let rect = bestSpan.getBoundingClientRect();
    if (textNode) {
      try {
        const r = doc.createRange();
        r.setStart(textNode, fallbackTok.start);
        r.setEnd(textNode, fallbackTok.end);
        const br = r.getBoundingClientRect();
        if (br.width > 0 && br.height > 0) rect = br;
      } catch {}
    }
    matchedToken = {...fallbackTok, rect};
  }

  const left = Math.max(pageRect.left, matchedToken.rect.left - 1);
  const top = Math.max(pageRect.top, matchedToken.rect.top - 1);
  const right = Math.min(pageRect.right, matchedToken.rect.right + 1);
  const bottom = Math.min(pageRect.bottom, matchedToken.rect.bottom + 1);
  if (right <= left || bottom <= top) {
    return {hasTextLayer: true, hit: null};
  }

  const wordIndex = charOffsetPrefix + matchedToken.start;
  const normalizedRect: HighlightRect = {
    x: (left - pageRect.left) / pageRect.width,
    y: (top - pageRect.top) / pageRect.height,
    w: Math.max(0.004, (right - left) / pageRect.width),
    h: Math.max(0.008, (bottom - top) / pageRect.height),
  };

  return {
    hasTextLayer: true,
    hit: {
      text: matchedToken.word,
      wordIndex,
      rect: normalizedRect,
      key: `${pageNumber}_${wordIndex}_${matchedToken.word}`,
    },
  };
}
