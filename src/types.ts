export type ThemeMode = 'cream' | 'sepia' | 'day' | 'lowcontrast' | 'night' | 'amoled' | 'rednight';

export type HogwartsHouseId = 'gryffindor' | 'slytherin' | 'ravenclaw' | 'hufflepuff';

export type BookFilter = 'all' | 'reading' | 'finished';

export type BookSource = 'pdf' | 'epub';

export interface BookMeta {
  id: string;
  title: string;
  author?: string;
  fileName: string;
  fileSize: number;
  totalPages: number;
  currentPage: number;
  currentCfi?: string; // for EPUB location persistence
  coverDataUrl: string | null;
  addedAt: number;
  lastReadAt: number | null;
  source: BookSource;
  type?: BookSource;
  isFinished?: boolean;
}

export interface BookFileRecord {
  id: string;
  type?: BookSource;
  data: ArrayBuffer;
}

/** 6-color highlighter palette */
export type HighlightColor =
  | 'yellow'
  | 'green'
  | 'blue'
  | 'pink'
  | 'purple'
  | 'orchid'
  | 'amethyst'
  | 'orange';

export interface HighlightRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type BrushToolMode = 'brush' | 'eraser';

export interface BookHighlight {
  id: string;
  bookId: string;
  page?: number;
  cfi?: string;
  sectionHref?: string;
  sectionLabel?: string;
  wordIndex?: number;
  strokeId?: string;
  text: string;
  color: HighlightColor;
  rects: HighlightRect[];
  note?: string;
  createdAt: number;
}

export interface BookBookmark {
  id: string;
  bookId: string;
  page?: number;
  cfi?: string;
  label: string;
  createdAt: number;
}

/** Freehand sketch / margin drawing types (includes integrated highlighter marker colors) */
export type DrawingPenType = 'pencil' | 'gel' | 'marker';
export type DrawingInkColor = 'ink' | 'red' | 'navy' | 'green' | 'lilac' | 'violet' | 'plum';
export type DrawingStrokeColor = DrawingInkColor | HighlightColor;
export type DrawingStrokeWidth = 1 | 2 | 3;
export type DrawingToolMode = 'draw' | 'eraser';

export interface NormalizedStrokePoint {
  x: number; // 0..1 normalized to canvas width
  y: number; // 0..1 normalized to canvas height
}

export interface DrawingStroke {
  id: string;
  penType: DrawingPenType;
  color: DrawingStrokeColor;
  width: DrawingStrokeWidth;
  points: NormalizedStrokePoint[];
  createdAt: number;
}

export interface BookAnnotationData {
  highlights: BookHighlight[];
  drawings: Record<string, DrawingStroke[]>;
}
