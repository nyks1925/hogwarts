export type ColumnMode = 'single' | 'double';
export type FlowMode = 'paginated' | 'scrolled';
export type RulerStyle = 'highlight' | 'focus';
export type RulerHeightLines = 1 | 2 | 3;

export interface ReaderLayoutSettings {
  columnMode: ColumnMode;
  flowMode: FlowMode;
  rulerEnabled: boolean;
  rulerStyle: RulerStyle;
  rulerHeightLines: RulerHeightLines;
  rulerYPercent: number; // 10 to 90 for touch/initial vertical position
}

export const READER_LAYOUT_STORAGE_KEY = 'sayfa_reader_layout_v1';
export const DOUBLE_COLUMN_MIN_WIDTH = 768;

export const DEFAULT_READER_LAYOUT: ReaderLayoutSettings = {
  columnMode: 'single',
  flowMode: 'paginated',
  rulerEnabled: false,
  rulerStyle: 'highlight',
  rulerHeightLines: 1,
  rulerYPercent: 46,
};

export function getStoredReaderLayout(): ReaderLayoutSettings {
  try {
    const raw = window.localStorage.getItem(READER_LAYOUT_STORAGE_KEY);
    if (!raw) return DEFAULT_READER_LAYOUT;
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

    const rawY = Number(parsed.rulerYPercent);
    const rulerYPercent = Number.isFinite(rawY)
      ? Math.max(10, Math.min(90, rawY))
      : DEFAULT_READER_LAYOUT.rulerYPercent;

    return {
      columnMode,
      flowMode,
      rulerEnabled,
      rulerStyle,
      rulerHeightLines,
      rulerYPercent,
    };
  } catch {
    return DEFAULT_READER_LAYOUT;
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
