import {getHighlightRgba, getHighlightSwatch} from './highlights';
import type {BookHighlight, HighlightColor} from '../types';

const HIGHLIGHT_STYLE_ID = 'sayfa-inline-highlight-style';
const PEN_PREVIEW_LAYER_ID = 'sayfa-pen-preview-layer';

/**
 * Injects theme-aware inline <mark> highlight styles directly inside an EPUB iframe document.
 * Painted words use semi-transparent rgba(..., 0.45) and border-radius: 3px for natural readability.
 */
export function ensureEpubHighlightStyles(doc: Document | undefined, isDark: boolean): void {
  if (!doc?.head) return;
  let styleEl = doc.getElementById(HIGHLIGHT_STYLE_ID) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = doc.createElement('style');
    styleEl.id = HIGHLIGHT_STYLE_ID;
    doc.head.appendChild(styleEl);
  }

  const fgColor = isDark ? '#F5F5F5' : '#111111';

  styleEl.textContent = `
mark.sayfa-hl {
  display: inline !important;
  color: ${fgColor} !important;
  border-radius: 3px !important;
  padding: 0.03em 0.06em !important;
  box-decoration-break: clone !important;
  -webkit-box-decoration-break: clone !important;
  cursor: pointer;
}
mark.sayfa-hl[data-hl-color="yellow"] { background-color: ${getHighlightRgba('yellow', isDark)} !important; }
mark.sayfa-hl[data-hl-color="green"]  { background-color: ${getHighlightRgba('green', isDark)} !important; }
mark.sayfa-hl[data-hl-color="pink"]   { background-color: ${getHighlightRgba('pink', isDark)} !important; }
mark.sayfa-hl[data-hl-color="blue"]   { background-color: ${getHighlightRgba('blue', isDark)} !important; }
mark.sayfa-hl[data-hl-color="purple"] { background-color: ${getHighlightRgba('purple', isDark)} !important; }
mark.sayfa-hl[data-hl-color="orange"] { background-color: ${getHighlightRgba('orange', isDark)} !important; }
mark.sayfa-hl[data-hl-color="teal"]   { background-color: ${getHighlightRgba('teal', isDark)} !important; }
mark.sayfa-hl[data-hl-color="coral"]  { background-color: ${getHighlightRgba('coral', isDark)} !important; }
`;
}

export interface TextSegment {
  node: Text;
  start: number;
  end: number;
}

function collectTextSegmentsInRange(doc: Document, range: Range): TextSegment[] {
  const segments: TextSegment[] = [];
  const root =
    range.commonAncestorContainer.nodeType === 1
      ? range.commonAncestorContainer
      : range.commonAncestorContainer.parentNode ?? doc.body;
  if (!root) return segments;

  const walker = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
  let curr = walker.nextNode();
  while (curr) {
    const textNode = curr as Text;
    const len = textNode.nodeValue?.length ?? 0;
    if (len > 0 && !textNode.parentElement?.closest('script, style')) {
      let intersects = false;
      try {
        intersects = range.intersectsNode(textNode);
      } catch {
        intersects = false;
      }
      if (intersects) {
        const start = textNode === range.startContainer ? range.startOffset : 0;
        const end = textNode === range.endContainer ? range.endOffset : len;
        if (end > start && textNode.nodeValue!.slice(start, end).trim().length > 0) {
          segments.push({node: textNode, start, end});
        }
      }
    }
    curr = walker.nextNode();
  }
  return segments;
}

function wrapSegmentsWithMark(
  doc: Document,
  segments: TextSegment[],
  hlId: string,
  color: HighlightColor,
  wordIndex?: number,
): boolean {
  let wrapped = false;
  for (let i = segments.length - 1; i >= 0; i -= 1) {
    const {node, start, end} = segments[i];
    if (!node.parentNode) continue;
    const parentEl = node.parentElement;
    if (parentEl?.closest(`mark.sayfa-hl[data-hl-id="${hlId}"]`)) continue;

    try {
      const targetRange = doc.createRange();
      targetRange.setStart(node, Math.max(0, start));
      targetRange.setEnd(node, Math.min(node.nodeValue?.length ?? 0, end));
      if (targetRange.collapsed) continue;

      const mark = doc.createElement('mark');
      mark.className = 'sayfa-hl';
      mark.dataset.hlId = hlId;
      mark.dataset.hlColor = color;
      if (typeof wordIndex === 'number') {
        mark.dataset.wordIndex = String(wordIndex);
      }
      const content = targetRange.extractContents();
      mark.appendChild(content);
      targetRange.insertNode(mark);
      wrapped = true;
    } catch {}
  }
  return wrapped;
}

function normalizeWhitespace(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

/**
 * Computes the character start offset of (targetNode, targetOffset) across all body text nodes.
 * Remains invariant before and after wrapping spans in <mark.sayfa-hl>.
 */
export function getGlobalCharOffsetInDoc(
  doc: Document,
  targetNode: Node,
  targetOffset: number,
): number | undefined {
  if (!doc.body) return undefined;
  const walker = doc.createTreeWalker(doc.body, 4 /* NodeFilter.SHOW_TEXT */);
  let total = 0;
  let curr = walker.nextNode();
  while (curr) {
    const tn = curr as Text;
    const val = tn.nodeValue ?? '';
    if (val.length > 0 && !tn.parentElement?.closest('script, style')) {
      if (tn === targetNode) {
        return total + Math.max(0, Math.min(val.length, targetOffset));
      }
      total += val.length;
    }
    curr = walker.nextNode();
  }
  return undefined;
}

function findRangeByWordIndexAndText(
  doc: Document,
  wordIndex: number,
  rawText: string,
): Range | null {
  if (!doc.body || wordIndex < 0) return null;
  const expected = normalizeWhitespace(rawText);
  if (!expected) return null;

  const nodes: Array<{node: Text; start: number; end: number}> = [];
  let fullText = '';
  const walker = doc.createTreeWalker(doc.body, 4 /* NodeFilter.SHOW_TEXT */);
  let curr = walker.nextNode();
  while (curr) {
    const tn = curr as Text;
    const val = tn.nodeValue ?? '';
    if (val.length > 0 && !tn.parentElement?.closest('script, style')) {
      const start = fullText.length;
      fullText += val;
      nodes.push({node: tn, start, end: fullText.length});
    }
    curr = walker.nextNode();
  }

  // Exact offset check first, then narrow ±24 char window if whitespace differed slightly
  let matchIdx = -1;
  const candidate = fullText.slice(wordIndex, wordIndex + rawText.length);
  if (normalizeWhitespace(candidate) === expected) {
    matchIdx = wordIndex;
  } else {
    const windowStart = Math.max(0, wordIndex - 24);
    const windowEnd = Math.min(fullText.length, wordIndex + rawText.length + 24);
    const localIdx = fullText.slice(windowStart, windowEnd).indexOf(expected);
    if (localIdx !== -1) {
      matchIdx = windowStart + localIdx;
    }
  }

  if (matchIdx === -1) return null;
  const matchEnd = matchIdx + expected.length;
  const startEntry = nodes.find((n) => matchIdx >= n.start && matchIdx < n.end);
  const endEntry = nodes.find((n) => matchEnd > n.start && matchEnd <= n.end);
  if (!startEntry || !endEntry) return null;

  try {
    const range = doc.createRange();
    range.setStart(startEntry.node, matchIdx - startEntry.start);
    range.setEnd(endEntry.node, matchEnd - endEntry.start);
    return range.collapsed ? null : range;
  } catch {
    return null;
  }
}

function findRangeByTextSnippet(doc: Document, rawSnippet: string): Range | null {
  const snippet = normalizeWhitespace(rawSnippet);
  if (snippet.length < 1 || !doc.body) return null;

  const nodes: Array<{node: Text; start: number; end: number}> = [];
  let fullText = '';
  const walker = doc.createTreeWalker(doc.body, 4 /* NodeFilter.SHOW_TEXT */);
  let curr = walker.nextNode();
  while (curr) {
    const textNode = curr as Text;
    const val = textNode.nodeValue ?? '';
    if (val.length > 0 && !textNode.parentElement?.closest('script, style')) {
      const start = fullText.length;
      fullText += val;
      nodes.push({node: textNode, start, end: fullText.length});
    }
    curr = walker.nextNode();
  }

  let matchIdx = fullText.indexOf(rawSnippet.trim());
  let matchLen = rawSnippet.trim().length;

  if (matchIdx === -1) {
    const escaped = snippet
      .slice(0, 120)
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\s+/g, '\\s+');
    try {
      const regex = new RegExp(escaped);
      const m = regex.exec(fullText);
      if (m) {
        matchIdx = m.index;
        matchLen = m[0].length;
      }
    } catch {}
  }

  if (matchIdx === -1 || matchLen <= 0) return null;
  const matchEnd = matchIdx + matchLen;

  const startEntry = nodes.find((n) => matchIdx >= n.start && matchIdx < n.end);
  const endEntry = nodes.find((n) => matchEnd > n.start && matchEnd <= n.end);
  if (!startEntry || !endEntry) return null;

  try {
    const range = doc.createRange();
    range.setStart(startEntry.node, matchIdx - startEntry.start);
    range.setEnd(endEntry.node, matchEnd - endEntry.start);
    return range;
  } catch {
    return null;
  }
}

export function paintHighlightFromRange(
  doc: Document | undefined,
  range: Range,
  hlId: string,
  color: HighlightColor,
  isDark: boolean,
  wordIndex?: number,
): boolean {
  if (!doc) return false;
  ensureEpubHighlightStyles(doc, isDark);
  const segments = collectTextSegmentsInRange(doc, range);
  if (segments.length === 0) return false;
  return wrapSegmentsWithMark(doc, segments, hlId, color, wordIndex);
}

export function paintStoredHighlightInIframe(
  doc: Document | undefined,
  contents: any,
  hl: BookHighlight,
  isDark: boolean,
): boolean {
  if (!doc) return false;
  ensureEpubHighlightStyles(doc, isDark);

  if (doc.querySelector(`mark.sayfa-hl[data-hl-id="${hl.id}"]`)) {
    return true;
  }

  let range: Range | null = null;
  if (hl.cfi && typeof contents?.range === 'function') {
    try {
      const cfiRange = contents.range(hl.cfi) ?? null;
      if (cfiRange && !cfiRange.collapsed && cfiRange.toString().trim().length > 0) {
        range = cfiRange;
      }
    } catch {
      range = null;
    }
  }

  if (!range && typeof hl.wordIndex === 'number' && hl.text) {
    range = findRangeByWordIndexAndText(doc, hl.wordIndex, hl.text);
  }

  if (!range && hl.text) {
    range = findRangeByTextSnippet(doc, hl.text);
  }

  if (!range) return false;
  return paintHighlightFromRange(doc, range, hl.id, hl.color, isDark, hl.wordIndex);
}

export function removeHighlightFromIframe(doc: Document | undefined, hlId: string): void {
  if (!doc) return;
  const marks = Array.from(doc.querySelectorAll(`mark.sayfa-hl[data-hl-id="${hlId}"]`));
  for (const mark of marks) {
    const parent = mark.parentNode;
    if (!parent) continue;
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    parent.removeChild(mark);
    parent.normalize();
  }
}

export function updateHighlightColorInIframe(
  doc: Document | undefined,
  hlId: string,
  color: HighlightColor,
): void {
  if (!doc) return;
  const marks = doc.querySelectorAll<HTMLElement>(`mark.sayfa-hl[data-hl-id="${hlId}"]`);
  marks.forEach((mark) => {
    mark.dataset.hlColor = color;
  });
}

/**
 * Finds and removes any painted <mark.sayfa-hl> under (x, y) inside an EPUB iframe.
 * Returns the erased highlight IDs so caller can update state & localStorage immediately.
 */
export function eraseMarksAtPoint(doc: Document, x: number, y: number): string[] {
  const hitIds = new Set<string>();
  try {
    const directEl = doc.elementFromPoint(x, y) as HTMLElement | null;
    const directMark = directEl?.closest('mark.sayfa-hl') as HTMLElement | null;
    if (directMark?.dataset.hlId) {
      hitIds.add(directMark.dataset.hlId);
    }
  } catch {}

  if (hitIds.size === 0) {
    const marks = doc.querySelectorAll<HTMLElement>('mark.sayfa-hl');
    const pad = 6;
    marks.forEach((mark) => {
      const id = mark.dataset.hlId;
      if (!id) return;
      for (const r of Array.from(mark.getClientRects())) {
        if (r.width <= 0 || r.height <= 0) continue;
        if (
          x >= r.left - pad &&
          x <= r.right + pad &&
          y >= r.top - pad &&
          y <= r.bottom + pad
        ) {
          hitIds.add(id);
          break;
        }
      }
    });
  }

  const erased: string[] = [];
  hitIds.forEach((id) => {
    removeHighlightFromIframe(doc, id);
    erased.push(id);
  });
  return erased;
}

/**
 * Resolves the closest Text node and character offset for any viewport (x, y) coordinate inside an EPUB iframe.
 * Handles cases where caretRangeFromPoint returns an Element node (line ends, inline wrappers, margins).
 */
export function resolveCaretPoint(
  doc: Document,
  x: number,
  y: number,
): {node: Text; offset: number} | null {
  const resolveElementToText = (el: Node, rawOffset: number): {node: Text; offset: number} | null => {
    const targetEl = el.nodeType === 1 ? (el as Element) : el.parentElement;
    if (!targetEl) return null;

    const child = el.childNodes?.[Math.max(0, Math.min(rawOffset, Math.max(0, (el.childNodes?.length ?? 1) - 1)))];
    const searchRoot = child ?? targetEl;
    const walker = doc.createTreeWalker(searchRoot, 4 /* NodeFilter.SHOW_TEXT */);
    let bestNode: Text | null = null;
    let bestDist = Infinity;
    const r = doc.createRange();
    let curr = walker.nextNode();
    while (curr) {
      const tn = curr as Text;
      if ((tn.nodeValue || '').trim().length > 0 && !tn.parentElement?.closest('script, style')) {
        r.selectNodeContents(tn);
        for (const cr of Array.from(r.getClientRects())) {
          if (cr.width <= 0 || cr.height <= 0) continue;
          const dy = y < cr.top ? cr.top - y : y > cr.bottom ? y - cr.bottom : 0;
          const dx = x < cr.left ? cr.left - x : x > cr.right ? x - cr.right : 0;
          const dist = dy * 2 + dx;
          if (dist < bestDist) {
            bestDist = dist;
            bestNode = tn;
          }
        }
      }
      curr = walker.nextNode();
    }
    if (!bestNode || bestDist > 36) return null;

    const len = bestNode.nodeValue?.length ?? 0;
    let bestOffset = 0;
    let bestCharDist = Infinity;
    const charR = doc.createRange();
    for (let i = 0; i < len; i += 1) {
      charR.setStart(bestNode, i);
      charR.setEnd(bestNode, i + 1);
      const cr = charR.getBoundingClientRect();
      if (cr.width <= 0 && cr.height <= 0) continue;
      const cy = (cr.top + cr.bottom) / 2;
      const cx = (cr.left + cr.right) / 2;
      const d = Math.abs(y - cy) * 2 + Math.abs(x - cx);
      if (d < bestCharDist) {
        bestCharDist = d;
        bestOffset = x > cx ? i + 1 : i;
      }
    }
    return {node: bestNode, offset: bestOffset};
  };

  try {
    const anyDoc = doc as Document & {
      caretRangeFromPoint?: (px: number, py: number) => Range | null;
      caretPositionFromPoint?: (px: number, py: number) => {offsetNode: Node; offset: number} | null;
    };

    if (typeof anyDoc.caretRangeFromPoint === 'function') {
      const r = anyDoc.caretRangeFromPoint(x, y);
      if (r) {
        if (r.startContainer.nodeType === 3) {
          return {node: r.startContainer as Text, offset: r.startOffset};
        }
        return resolveElementToText(r.startContainer, r.startOffset);
      }
    } else if (typeof anyDoc.caretPositionFromPoint === 'function') {
      const pos = anyDoc.caretPositionFromPoint(x, y);
      if (pos) {
        if (pos.offsetNode.nodeType === 3) {
          return {node: pos.offsetNode as Text, offset: pos.offset};
        }
        return resolveElementToText(pos.offsetNode, pos.offset);
      }
    }
  } catch {}
  return null;
}

const WORD_CHAR_RE = /[\p{L}\p{N}\p{M}]/u;
const WORD_INNER_JOINER_RE = /['’\-]/;

export interface ResolvedWordAtPoint {
  range: Range;
  text: string;
  wordIndex: number;
  existingMark: HTMLElement | null;
}

/**
 * Resolves the exact single word at (clientX, clientY) inside an EPUB iframe using
 * caretRangeFromPoint / caretPositionFromPoint + Unicode word boundary expansion.
 */
export function resolveWordAtPoint(
  doc: Document,
  win: Window,
  clientX: number,
  clientY: number,
): ResolvedWordAtPoint | null {
  if (!doc.body) return null;
  const vw = win.innerWidth || 1200;
  const vh = win.innerHeight || 900;
  if (clientX < 0 || clientX > vw || clientY < 0 || clientY > vh) return null;

  const target = resolveCaretPoint(doc, clientX, clientY);
  if (!target || !(target.node.nodeValue || '').trim()) {
    return null;
  }

  const blockEl =
    target.node.parentElement?.closest('p, li, blockquote, h1, h2, h3, h4, h5, h6, dt, dd, td, pre, div') ??
    target.node.parentElement ??
    doc.body;
  if (!blockEl) return null;

  const entries: Array<{node: Text; start: number; end: number}> = [];
  let blockText = '';
  let tapGlobalOffset = -1;

  const walker = doc.createTreeWalker(blockEl, 4 /* NodeFilter.SHOW_TEXT */);
  let curr = walker.nextNode();
  while (curr) {
    const tn = curr as Text;
    const val = tn.nodeValue ?? '';
    if (val.length > 0 && !tn.parentElement?.closest('script, style')) {
      const start = blockText.length;
      if (tn === target.node) {
        tapGlobalOffset = start + Math.max(0, Math.min(val.length - 1, target.offset));
      }
      blockText += val;
      entries.push({node: tn, start, end: blockText.length});
    }
    curr = walker.nextNode();
  }

  if (tapGlobalOffset < 0 || !blockText.trim()) return null;

  const isWordChar = (idx: number): boolean => {
    if (idx < 0 || idx >= blockText.length) return false;
    const ch = blockText[idx];
    if (WORD_CHAR_RE.test(ch)) return true;
    if (WORD_INNER_JOINER_RE.test(ch)) {
      const prevOk = idx > 0 && WORD_CHAR_RE.test(blockText[idx - 1]);
      const nextOk = idx + 1 < blockText.length && WORD_CHAR_RE.test(blockText[idx + 1]);
      return prevOk && nextOk;
    }
    return false;
  };

  let anchor = tapGlobalOffset;
  if (!isWordChar(anchor)) {
    if (anchor > 0 && isWordChar(anchor - 1)) {
      anchor -= 1;
    } else if (anchor + 1 < blockText.length && isWordChar(anchor + 1)) {
      anchor += 1;
    } else {
      return null;
    }
  }

  let start = anchor;
  while (start > 0 && isWordChar(start - 1)) start -= 1;
  let end = anchor + 1;
  while (end < blockText.length && isWordChar(end)) end += 1;

  if (end <= start) return null;

  const wordText = blockText.slice(start, end).trim();
  if (!wordText) return null;

  const startEntry = entries.find((e) => start >= e.start && start < e.end);
  const endEntry = entries.find((e) => end > e.start && end <= e.end);
  if (!startEntry || !endEntry) return null;

  try {
    const range = doc.createRange();
    const startOffset = start - startEntry.start;
    const endOffset = end - endEntry.start;
    range.setStart(startEntry.node, startOffset);
    range.setEnd(endEntry.node, endOffset);
    if (range.collapsed) return null;

    // Verify tap/cursor is actually near the word's visible bounding rect (reject far empty-margin clicks)
    const rects = Array.from(range.getClientRects()).filter(
      (r) => r.width > 0 && r.height > 0 && r.right > 0 && r.left < vw && r.bottom > 0 && r.top < vh,
    );
    if (rects.length === 0) return null;

    const nearWord = rects.some(
      (r) =>
        clientX >= r.left - 14 &&
        clientX <= r.right + 14 &&
        clientY >= r.top - 10 &&
        clientY <= r.bottom + 10,
    );
    if (!nearWord) return null;

    const existingMark =
      startEntry.node.parentElement?.closest('mark.sayfa-hl') as HTMLElement | null;
    const wordIndex =
      getGlobalCharOffsetInDoc(doc, startEntry.node, startOffset) ?? start;

    return {
      range,
      text: wordText,
      wordIndex,
      existingMark: existingMark ?? null,
    };
  } catch {
    return null;
  }
}

/**
 * Computes a clean DOM Range for a direct pen drag inside an EPUB iframe (mouse or finger).
 * Works across multi-column pagination, inline formatting tags, and drags starting in margins.
 */
export function resolveRangeFromPenSwipe(
  doc: Document,
  win: Window,
  startX: number,
  startY: number,
  currX: number,
  currY: number,
): Range | null {
  if (!doc.body) return null;

  const vw = win.innerWidth || 1200;
  const vh = win.innerHeight || 900;
  const left = Math.min(startX, currX);
  const right = Math.max(startX, currX);
  const top = Math.min(startY, currY) - 14;
  const bottom = Math.max(startY, currY) + 14;
  const isSingleLine = Math.abs(currY - startY) < 28;

  const c1 = resolveCaretPoint(doc, startX, startY);
  const c2 = resolveCaretPoint(doc, currX, currY);
  if (c1 && c2) {
    try {
      const r1 = doc.createRange();
      r1.setStart(c1.node, Math.min(c1.offset, c1.node.length));
      r1.collapse(true);
      const r2 = doc.createRange();
      r2.setStart(c2.node, Math.min(c2.offset, c2.node.length));
      r2.collapse(true);

      const cmp = r1.compareBoundaryPoints(Range.START_TO_START, r2);
      const range = doc.createRange();
      if (cmp <= 0) {
        range.setStart(c1.node, Math.min(c1.offset, c1.node.length));
        range.setEnd(c2.node, Math.min(c2.offset, c2.node.length));
      } else {
        range.setStart(c2.node, Math.min(c2.offset, c2.node.length));
        range.setEnd(c1.node, Math.min(c1.offset, c1.node.length));
      }

      if (!range.collapsed && range.toString().trim().length > 0) {
        const rects = Array.from(range.getClientRects()).filter(
          (rr) => rr.width > 0 && rr.height > 0 && rr.right > 0 && rr.left < vw,
        );
        if (rects.length > 0) {
          return range;
        }
      }
    } catch {}
  }

  const walker = doc.createTreeWalker(doc.body, 4 /* NodeFilter.SHOW_TEXT */);
  let firstNode: Text | null = null;
  let firstOffset = 0;
  let lastNode: Text | null = null;
  let lastOffset = 0;

  let curr = walker.nextNode();
  const charRange = doc.createRange();
  const nodeRange = doc.createRange();
  const topBound = Math.min(startY, currY);
  const bottomBound = Math.max(startY, currY);
  const topStartX = startY <= currY ? startX : currX;
  const bottomEndX = startY <= currY ? currX : startX;

  while (curr) {
    const textNode = curr as Text;
    const len = textNode.nodeValue?.length ?? 0;
    if (len > 0 && textNode.nodeValue!.trim().length > 0 && !textNode.parentElement?.closest('script, style')) {
      nodeRange.selectNodeContents(textNode);
      const nodeRects = Array.from(nodeRange.getClientRects());
      const hitsVisibleBand = nodeRects.some(
        (rr) =>
          rr.width > 0 &&
          rr.height > 0 &&
          rr.right > 0 &&
          rr.left < vw &&
          rr.bottom > 0 &&
          rr.top < vh &&
          rr.bottom >= top &&
          rr.top <= bottom &&
          (!isSingleLine || (rr.right >= left - 8 && rr.left <= right + 8)),
      );

      if (hitsVisibleBand) {
        for (let i = 0; i < len; i += 1) {
          charRange.setStart(textNode, i);
          charRange.setEnd(textNode, i + 1);
          const cr = charRange.getBoundingClientRect();
          if (cr.width <= 0 || cr.height <= 0) continue;
          if (cr.right <= 0 || cr.left >= vw) continue;
          if (cr.bottom < top || cr.top > bottom) continue;

          const cy = (cr.top + cr.bottom) / 2;
          let inBand = false;
          if (isSingleLine) {
            inBand = cr.right >= left - 4 && cr.left <= right + 4;
          } else if (cr.top <= topBound + 6 && cr.bottom >= topBound - 12) {
            inBand = cr.right >= topStartX - 4;
          } else if (cr.bottom >= bottomBound - 6 && cr.top <= bottomBound + 12) {
            inBand = cr.left <= bottomEndX + 4;
          } else if (cy >= topBound && cy <= bottomBound) {
            inBand = true;
          }

          if (inBand) {
            if (!firstNode) {
              firstNode = textNode;
              firstOffset = i;
            }
            lastNode = textNode;
            lastOffset = i + 1;
          }
        }
      }
    }
    curr = walker.nextNode();
  }

  if (firstNode && lastNode) {
    try {
      const result = doc.createRange();
      result.setStart(firstNode, firstOffset);
      result.setEnd(lastNode, lastOffset);
      if (!result.collapsed && result.toString().trim().length > 0) {
        return result;
      }
    } catch {}
  }

  return null;
}

/**
 * Resolves a sentence Range around a tap point inside an EPUB iframe (even across inline <em>/<span> tags).
 */
export function resolveSentenceRangeFromTap(
  doc: Document,
  win: Window,
  clientX: number,
  clientY: number,
  clickedEl: HTMLElement | null,
): Range | null {
  const vw = win.innerWidth || 1200;
  let target = resolveCaretPoint(doc, clientX, clientY);

  if (!target || !(target.node.nodeValue || '').trim()) {
    const container =
      clickedEl?.closest('p, li, blockquote, h1, h2, h3, h4, h5, h6, dt, dd, td') ??
      clickedEl?.closest('div') ??
      clickedEl ??
      doc.body;
    if (!container) return null;

    const walker = doc.createTreeWalker(container, 4 /* NodeFilter.SHOW_TEXT */);
    let bestNode: Text | null = null;
    let bestDist = Infinity;
    const testRange = doc.createRange();
    let curr = walker.nextNode();
    while (curr) {
      const textNode = curr as Text;
      if ((textNode.nodeValue || '').trim().length > 0 && !textNode.parentElement?.closest('script, style')) {
        testRange.selectNodeContents(textNode);
        for (const rr of Array.from(testRange.getClientRects())) {
          if (rr.right <= 0 || rr.left >= vw) continue;
          const dy = clientY < rr.top ? rr.top - clientY : clientY > rr.bottom ? clientY - rr.bottom : 0;
          const dx = clientX < rr.left ? rr.left - clientX : clientX > rr.right ? clientX - rr.right : 0;
          const dist = dy * 2 + dx;
          if (dist < bestDist) {
            bestDist = dist;
            bestNode = textNode;
          }
        }
      }
      curr = walker.nextNode();
    }
    if (!bestNode || bestDist > 64) return null;
    target = {node: bestNode, offset: Math.floor((bestNode.nodeValue?.length ?? 0) / 2)};
  }

  const blockEl =
    target.node.parentElement?.closest('p, li, blockquote, h1, h2, h3, h4, h5, h6, dt, dd, td') ??
    target.node.parentElement?.closest('div') ??
    target.node.parentElement ??
    doc.body;
  if (!blockEl) return null;

  const entries: Array<{node: Text; start: number; end: number}> = [];
  let blockText = '';
  let tapGlobalOffset = 0;

  const walker = doc.createTreeWalker(blockEl, 4 /* NodeFilter.SHOW_TEXT */);
  let curr = walker.nextNode();
  while (curr) {
    const tn = curr as Text;
    const val = tn.nodeValue ?? '';
    if (val.length > 0 && !tn.parentElement?.closest('script, style')) {
      const start = blockText.length;
      if (tn === target.node) {
        tapGlobalOffset = start + Math.max(0, Math.min(val.length - 1, target.offset));
      }
      blockText += val;
      entries.push({node: tn, start, end: blockText.length});
    }
    curr = walker.nextNode();
  }

  if (!blockText.trim() || entries.length === 0) return null;

  let start = tapGlobalOffset;
  while (start > 0 && !/[.!?\n]/.test(blockText[start - 1])) start -= 1;
  while (start < blockText.length && /\s/.test(blockText[start])) start += 1;

  let end = tapGlobalOffset;
  while (end < blockText.length && !/[.!?\n]/.test(blockText[end])) end += 1;
  if (end < blockText.length && /[.!?]/.test(blockText[end])) end += 1;
  while (end > start && /\s/.test(blockText[end - 1])) end -= 1;

  if (end <= start) return null;

  const startEntry = entries.find((e) => start >= e.start && start < e.end);
  const endEntry = entries.find((e) => end > e.start && end <= e.end);
  if (!startEntry || !endEntry) return null;

  try {
    const range = doc.createRange();
    range.setStart(startEntry.node, start - startEntry.start);
    range.setEnd(endEntry.node, end - endEntry.start);
    return range.collapsed ? null : range;
  } catch {
    return null;
  }
}

export function renderPenPreviewRects(
  doc: Document,
  win: Window,
  range: Range | null,
  color: HighlightColor,
  isDark: boolean,
): void {
  let layer = doc.getElementById(PEN_PREVIEW_LAYER_ID) as HTMLDivElement | null;
  if (!range) {
    if (layer) layer.innerHTML = '';
    return;
  }

  if (!layer) {
    layer = doc.createElement('div');
    layer.id = PEN_PREVIEW_LAYER_ID;
    layer.style.position = 'fixed';
    layer.style.inset = '0';
    layer.style.pointerEvents = 'none';
    layer.style.zIndex = '2147483647';
    doc.documentElement.appendChild(layer);
  }

  const vw = win.innerWidth || 1200;
  const vh = win.innerHeight || 900;
  const rects = Array.from(range.getClientRects()).filter(
    (rr) => rr.width >= 2 && rr.height >= 4 && rr.right > 0 && rr.left < vw && rr.bottom > 0 && rr.top < vh,
  );

  const swatch = getHighlightSwatch(color);
  const opacity = isDark ? '0.42' : '0.45';

  layer.innerHTML = '';
  for (const r of rects) {
    const bar = doc.createElement('div');
    bar.style.position = 'fixed';
    bar.style.left = `${r.left}px`;
    bar.style.top = `${r.top}px`;
    bar.style.width = `${r.width}px`;
    bar.style.height = `${r.height}px`;
    bar.style.borderRadius = '3px';
    bar.style.backgroundColor = swatch;
    bar.style.opacity = opacity;
    bar.style.pointerEvents = 'none';
    layer.appendChild(bar);
  }
}

export function clearPenPreviewRects(doc: Document | undefined): void {
  if (!doc) return;
  const layer = doc.getElementById(PEN_PREVIEW_LAYER_ID);
  if (layer) layer.innerHTML = '';
}
