import {ChevronLeft, ChevronRight} from 'lucide-react';

interface ReaderEdgeControlsProps {
  showChrome: boolean;
  canGoPrev: boolean;
  canGoNext: boolean;
  onPrevPage: () => void;
  onNextPage: () => void;
}

/**
 * Top-layer (z-50) physical edge tap strips for PDF and EPUB readers.
 * Positioned at the left and right edges (65px wide, 70% centered height)
 * above PDF textLayer and EPUB iframes while leaving the center clear for text selection.
 */
export function ReaderEdgeControls({
  showChrome,
  canGoPrev,
  canGoNext,
  onPrevPage,
  onNextPage,
}: ReaderEdgeControlsProps) {
  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onPrevPage();
        }}
        disabled={!canGoPrev}
        aria-label="Önceki sayfa"
        title="Önceki sayfa"
        className="fixed left-0 top-1/2 -translate-y-1/2 z-50 w-[65px] h-[70vh] flex items-center justify-start pl-2 sm:pl-3 bg-transparent border-0 focus:outline-none cursor-pointer disabled:cursor-default group"
      >
        <span
          className={`w-10 h-10 rounded-full flex items-center justify-center bg-[var(--bg-elevated)]/75 border border-[var(--border-subtle)] text-[var(--text-primary)] shadow-sm backdrop-blur-xs transition-opacity duration-200 ${
            !canGoPrev
              ? 'opacity-0 pointer-events-none'
              : showChrome
                ? 'opacity-55 group-hover:opacity-95 group-active:scale-95'
                : 'opacity-0'
          }`}
        >
          <ChevronLeft className="w-5 h-5" />
        </span>
      </button>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onNextPage();
        }}
        disabled={!canGoNext}
        aria-label="Sonraki sayfa"
        title="Sonraki sayfa"
        className="fixed right-0 top-1/2 -translate-y-1/2 z-50 w-[65px] h-[70vh] flex items-center justify-end pr-2 sm:pr-3 bg-transparent border-0 focus:outline-none cursor-pointer disabled:cursor-default group"
      >
        <span
          className={`w-10 h-10 rounded-full flex items-center justify-center bg-[var(--bg-elevated)]/75 border border-[var(--border-subtle)] text-[var(--text-primary)] shadow-sm backdrop-blur-xs transition-opacity duration-200 ${
            !canGoNext
              ? 'opacity-0 pointer-events-none'
              : showChrome
                ? 'opacity-55 group-hover:opacity-95 group-active:scale-95'
                : 'opacity-0'
          }`}
        >
          <ChevronRight className="w-5 h-5" />
        </span>
      </button>
    </>
  );
}
