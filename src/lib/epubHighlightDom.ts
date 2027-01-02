import {getHighlightRgba} from './annotationStore';
import type {BookHighlight, HighlightColor} from '../types';

const HIGHLIGHT_STYLE_ID = 'sayfa-inline-highlight-style';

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
mark.sayfa-hl[data-hl-color="yellow"] { background-color: ${getHighlightRgba('yellow')} !important; }
mark.sayfa-hl[data-hl-color="green"]  { background-color: ${getHighlightRgba('green')} !important; }
mark.sayfa-hl[data-hl-color="blue"]   { background-color: ${getHighlightRgba('blue')} !important; }
mark.sayfa-hl[data-hl-color="pink"]   { background-color: ${getHighlightRgba('pink')} !important; }
mark.sayfa-hl[data-hl-color="purple"] { background-color: ${getHighlightRgba('purple')} !important; }
mark.sayfa-hl[data-hl-color="orchid"] { background-color: ${getHighlightRgba('orchid')} !important; }
mark.sayfa-hl[data-hl-color="amethyst"] { background-color: ${getHighlightRgba('amethyst')} !important; }
mark.sayfa-hl[data-hl-color="orange"] { background-color: ${getHighlightRgba('orange')} !important; }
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

function normalizeSectionHref(href?: string): string {
  return (href ?? '').split('#')[0].replace(/^\.\//, '');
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

  const currentHref = normalizeSectionHref(contents?.section?.href);
  const targetHref = normalizeSectionHref(hl.sectionHref);
  if (targetHref && currentHref && targetHref !== currentHref) {
    return false;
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

  // Only fall back to global text search when no specific sectionHref mismatch exists and snippet is distinct
  if (!range && hl.text && (targetHref === currentHref || hl.text.length >= 6)) {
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

export function resolveCaretPoint(
  doc: Document,
  x: number,
  y: number,
): {node: Text; offset: number} | null {
  const findClosestTextInRoot = (
    searchRoot: Node,
    maxDist: number,
  ): {node: Text; offset: number} | null => {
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
    if (!bestNode || bestDist > maxDist) return null;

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

  const resolveElementToText = (el: Node, rawOffset: number): {node: Text; offset: number} | null => {
    const targetEl = el.nodeType === 1 ? (el as Element) : el.parentElement;
    if (!targetEl) return null;

    const child =
      el.childNodes?.[Math.max(0, Math.min(rawOffset, Math.max(0, (el.childNodes?.length ?? 1) - 1)))];
    if (child && (child.nodeType !== 3 || (child.nodeValue || '').trim().length > 0)) {
      const direct = findClosestTextInRoot(child, 32);
      if (direct) return direct;
    }

    const fromTarget = findClosestTextInRoot(targetEl, 36);
    if (fromTarget) return fromTarget;

    if (doc.body && targetEl !== doc.body) {
      return findClosestTextInRoot(doc.body, 36);
    }
    return null;
  };

  try {
    const anyDoc = doc as Document & {
      caretRangeFromPoint?: (px: number, py: number) => Range | null;
      caretPositionFromPoint?: (px: number, py: number) => {offsetNode: Node; offset: number} | null;
    };

    if (typeof anyDoc.caretRangeFromPoint === 'function') {
      const r = anyDoc.caretRangeFromPoint(x, y);
      if (r) {
        if (r.startContainer.nodeType === 3 && (r.startContainer.nodeValue || '').trim().length > 0) {
          return {node: r.startContainer as Text, offset: r.startOffset};
        }
        const resolved = resolveElementToText(r.startContainer, r.startOffset);
        if (resolved) return resolved;
      }
    } else if (typeof anyDoc.caretPositionFromPoint === 'function') {
      const pos = anyDoc.caretPositionFromPoint(x, y);
      if (pos) {
        if (pos.offsetNode.nodeType === 3 && (pos.offsetNode.nodeValue || '').trim().length > 0) {
          return {node: pos.offsetNode as Text, offset: pos.offset};
        }
        const resolved = resolveElementToText(pos.offsetNode, pos.offset);
        if (resolved) return resolved;
      }
    }
  } catch {}

  return doc.body ? findClosestTextInRoot(doc.body, 32) : null;
}

const WORD_CHAR_RE = /[\p{L}\p{N}\p{M}]/u;
const WORD_INNER_JOINER_RE = /['’\-]/;

export interface ResolvedWordAtPoint {
  range: Range;
  text: string;
  wordIndex: number;
  existingMark: HTMLElement | null;
}

export function resolveWordAtPoint(
  doc: Document,
  _win: Window,
  clientX: number,
  clientY: number,
): ResolvedWordAtPoint | null {
  if (!doc.body) return null;
  if (!Number.isFinite(clientX) || !Number.isFinite(clientY) || clientX < 0 || clientY < 0) {
    return null;
  }

  const target = resolveCaretPoint(doc, clientX, clientY);
  if (!target || !(target.node.nodeValue || '').trim()) {
    return null;
  }

  const blockEl =
    target.node.parentElement?.closest('p, li, blockquote, h1, h2, h3, h4, h5, h6, dt, dd, td, pre') ??
    target.node.parentElement?.closest('div') ??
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
    let found = -1;
    for (let delta = 1; delta <= 6; delta += 1) {
      if (anchor - delta >= 0 && isWordChar(anchor - delta)) {
        found = anchor - delta;
        break;
      }
      if (anchor + delta < blockText.length && isWordChar(anchor + delta)) {
        found = anchor + delta;
        break;
      }
    }
    if (found < 0) return null;
    anchor = found;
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

    const rects = Array.from(range.getClientRects()).filter(
      (r) => r.width > 0 && r.height > 0,
    );
    if (rects.length === 0) return null;

    const nearWord = rects.some(
      (r) =>
        clientX >= r.left - 18 &&
        clientX <= r.right + 18 &&
        clientY >= r.top - 14 &&
        clientY <= r.bottom + 14,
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
