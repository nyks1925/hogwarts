import {Highlighter, Undo2, X} from 'lucide-react';
import {HIGHLIGHT_COLORS} from '../lib/highlights';
import type {HighlightColor} from '../types';

interface HighlighterPenBarProps {
  active: boolean;
  activeColor: HighlightColor;
  onSelectColor: (color: HighlightColor) => void;
  onUndo?: () => void;
  canUndo?: boolean;
  onClose: () => void;
  lastSavedLabel?: string | null;
  hintText?: string;
}

/**
 * Floating translucent quick-highlight bar shown when Highlighter Pen Mode is active.
 * Supports 1-tap switching across 8 pastel colors and 1-tap Undo for the latest highlight.
 */
export function HighlighterPenBar({
  active,
  activeColor,
  onSelectColor,
  onUndo,
  canUndo = false,
  onClose,
  lastSavedLabel,
  hintText = 'Metni sürükleyin — seçili renkle anında çizilir',
}: HighlighterPenBarProps) {
  if (!active) return null;

  const activeMeta = HIGHLIGHT_COLORS.find((c) => c.id === activeColor) ?? HIGHLIGHT_COLORS[0];

  return (
    <div
      role="toolbar"
      aria-label="Fosforlu kalem renk seçimi"
      onClick={(e) => e.stopPropagation()}
      className="fixed bottom-16 left-1/2 -translate-x-1/2 z-[56] max-w-[calc(100vw-0.75rem)] flex flex-col items-center gap-1.5 pointer-events-none"
    >
      <div className="px-3 py-0.5 rounded-full text-[11px] font-medium shadow-sm border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/95 text-[var(--text-primary)] whitespace-nowrap">
        {lastSavedLabel ?? hintText}
      </div>

      <div className="pointer-events-auto flex items-center gap-1.5 px-2.5 py-2 rounded-2xl bg-[var(--bg-elevated)]/95 backdrop-blur-md border border-[var(--border-strong)] shadow-2xl overflow-x-auto max-w-full">
        <span
          className="inline-flex items-center justify-center w-7 h-7 rounded-full shrink-0"
          style={{backgroundColor: activeMeta.swatch, border: `1px solid ${activeMeta.border}`}}
          title={`Aktif kalem: ${activeMeta.label}`}
        >
          <Highlighter className="w-3.5 h-3.5 text-neutral-900" />
        </span>

        <div className="w-px h-5 bg-[var(--border-subtle)] shrink-0" />

        <div className="flex items-center gap-1.5">
          {HIGHLIGHT_COLORS.map((c) => {
            const selected = c.id === activeColor;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => onSelectColor(c.id)}
                title={c.label}
                aria-label={`${c.label} fosforlu kalem`}
                aria-pressed={selected}
                className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full shrink-0 transition-transform cursor-pointer shadow-xs ${
                  selected
                    ? 'scale-115 ring-2 ring-offset-2 ring-[var(--accent)] ring-offset-[var(--bg-elevated)]'
                    : 'hover:scale-110 opacity-90 hover:opacity-100'
                }`}
                style={{backgroundColor: c.swatch, border: `1px solid ${c.border}`}}
              />
            );
          })}
        </div>

        <div className="w-px h-5 bg-[var(--border-subtle)] shrink-0" />

        {onUndo && (
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Son çizimi geri al"
            aria-label="Son çizimi geri al"
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold text-[var(--text-primary)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] cursor-pointer disabled:opacity-35 disabled:cursor-default shrink-0"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Geri Al</span>
          </button>
        )}

        <button
          type="button"
          onClick={onClose}
          title="Fosforlu kalem modundan çık"
          aria-label="Fosforlu kalem modundan çık"
          className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
