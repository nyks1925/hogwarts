export type ColumnMode = 'single' | 'double';
export type FlowMode = 'paginated' | 'scrolled';
export type RulerStyle = 'highlight' | 'focus';
export type RulerHeightLines = 1 | 2 | 3;
export type RulerMoveMode = 'follow' | 'drag';

export interface ReaderLayoutSettings {
  columnMode: ColumnMode;
  flowMode: FlowMode;
  rulerEnabled: boolean;
  rulerStyle: RulerStyle;
  rulerHeightLines: RulerHeightLines;
  rulerMoveMode: RulerMoveMode;
  rulerYPercent: number; // 8 to 92 for vertical position
}

export const READER_LAYOUT_STORAGE_KEY = 'sayfa_reader_layout_v1';
export const DOUBLE_COLUMN_MIN_WIDTH = 768;

function detectDefaultRulerMoveMode(): RulerMoveMode {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(hover: hover) and (pointer: fine)').matches ? 'follow' : 'drag';
  }
  return 'drag';
}

export const DEFAULT_READER_LAYOUT: ReaderLayoutSettings = {
  columnMode: 'single',
  flowMode: 'paginated',
  rulerEnabled: false,
  rulerStyle: 'highlight',
  rulerHeightLines: 1,
  rulerMoveMode: 'follow',
  rulerYPercent: 46,
};

export function getStoredReaderLayout(): ReaderLayoutSettings {
  const defaultMove = detectDefaultRulerMoveMode();
  try {
    const raw = window.localStorage.getItem(READER_LAYOUT_STORAGE_KEY);
    if (!raw) return {...DEFAULT_READER_LAYOUT, rulerMoveMode: defaultMove};
    const parsed = JSON.parse(raw) as Partial<ReaderLayoutSettings>;

    const columnMode: ColumnMode =
      parsed.columnMode === 'single' || parsed.columnMode === 'double'
        ? parsed.columnMode
        : DEFAULT_READER_LAYOUT.columnMode;

    const flowMode: FlowMode =
      parsed.flowMode === 'paginated' || parsed.flowMode === 'scrolled'
        ? parsed.flowMode
        : DEFAULT_READER_LAYOUT.flowMode;

    const rulerEnabled =
      typeof parsed.rulerEnabled === 'boolean'
        ? parsed.rulerEnabled
        : DEFAULT_READER_LAYOUT.rulerEnabled;

    const rulerStyle: RulerStyle =
      parsed.rulerStyle === 'highlight' || parsed.rulerStyle === 'focus'
        ? parsed.rulerStyle
        : DEFAULT_READER_LAYOUT.rulerStyle;

    const rulerHeightLines: RulerHeightLines =
      parsed.rulerHeightLines === 1 ||
      parsed.rulerHeightLines === 2 ||
      parsed.rulerHeightLines === 3
        ? parsed.rulerHeightLines
        : DEFAULT_READER_LAYOUT.rulerHeightLines;

    const rulerMoveMode: RulerMoveMode =
      parsed.rulerMoveMode === 'follow' || parsed.rulerMoveMode === 'drag'
        ? parsed.rulerMoveMode
        : defaultMove;

    const rawY = Number(parsed.rulerYPercent);
    const rulerYPercent = Number.isFinite(rawY)
      ? Math.max(8, Math.min(92, rawY))
      : DEFAULT_READER_LAYOUT.rulerYPercent;

    return {
      columnMode,
      flowMode,
      rulerEnabled,
      rulerStyle,
      rulerHeightLines,
      rulerMoveMode,
      rulerYPercent,
    };
  } catch {
    return {...DEFAULT_READER_LAYOUT, rulerMoveMode: defaultMove};
  }
}

export function saveReaderLayout(settings: ReaderLayoutSettings): void {
  try {
    window.localStorage.setItem(READER_LAYOUT_STORAGE_KEY, JSON.stringify(settings));
  } catch {}
}

export function resolveEffectiveColumnMode(
  requested: ColumnMode,
  flowMode: FlowMode,
  viewportWidth: number,
): ColumnMode {
  if (flowMode === 'scrolled') return 'single';
  if (requested === 'double' && viewportWidth >= DOUBLE_COLUMN_MIN_WIDTH) {
    return 'double';
  }
  return 'single';
}
