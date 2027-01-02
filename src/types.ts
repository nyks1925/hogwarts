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

export type HighlightColor =
  | 'yellow'
  | 'green'
  | 'pink'
  | 'blue'
  | 'purple'
  | 'orange'
  | 'teal'
  | 'coral';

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
  wordIndex?: number;
  strokeId?: string;
  text: string;
  color: HighlightColor;
  rects: HighlightRect[];
  note?: string; // Personal note attached to the highlight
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
