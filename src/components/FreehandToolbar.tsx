import {Eraser, Highlighter, Pen, Pencil, Trash2, Undo2, X} from 'lucide-react';
import {
  DRAWING_INK_COLORS,
  DRAWING_PEN_TYPES,
  getHighlightColorLabel,
  HIGHLIGHT_COLORS,
  isHighlightColor,
} from '../lib/annotationStore';
import type {
  DrawingPenType,
  DrawingStrokeColor,
  DrawingStrokeWidth,
  DrawingToolMode,
} from '../types';

interface FreehandToolbarProps {
  active: boolean;
  penType: DrawingPenType;
  onSelectPenType: (penType: DrawingPenType) => void;
  color: DrawingStrokeColor;
  onSelectColor: (color: DrawingStrokeColor) => void;
  strokeWidth: DrawingStrokeWidth;
  onSelectWidth: (width: DrawingStrokeWidth) => void;
  toolMode: DrawingToolMode;
  onSelectToolMode: (tool: DrawingToolMode) => void;
  canUndo: boolean;
  onUndo: () => void;
  hasStrokes: boolean;
  onClearPage: () => void;
  onClose: () => void;
  bottomOffsetClass?: string;
}

export function FreehandToolbar({
  active,
  penType,
  onSelectPenType,
  color,
  onSelectColor,
  strokeWidth,
  onSelectWidth,
  toolMode,
  onSelectToolMode,
  canUndo,
  onUndo,
  hasStrokes,
  onClearPage,
  onClose,
  bottomOffsetClass = 'bottom-4',
}: FreehandToolbarProps) {
  if (!active) return null;

  const isEraser = toolMode === 'eraser';
  const isMarker = penType === 'marker';
  const activePenLabel = DRAWING_PEN_TYPES.find((p) => p.id === penType)?.label ?? 'Kalem';
  const activeMarkerColorLabel = isHighlightColor(color) ? getHighlightColorLabel(color) : 'Sarı';

  return (
    <div
      role="toolbar"
      aria-label="Sayfa içi çizim ve fosforlu araç çubuğu"
      onClick={(e) => e.stopPropagation()}
      className={`fixed ${bottomOffsetClass} left-1/2 -translate-x-1/2 z-[56] max-w-[calc(100vw-0.75rem)] flex flex-col items-center gap-1.5 pointer-events-none transition-[bottom] duration-200`}
    >
      <div className="px-3 py-0.5 rounded-full text-[11px] font-medium shadow-sm border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/95 text-[var(--text-primary)] whitespace-nowrap">
        {isEraser
          ? 'Silgi aktif — silmek istediğiniz çizgiye veya fosforlu izine dokunun'
          : isMarker
            ? `${activeMarkerColorLabel} Fosforlu — metnin üzerinden kalem gibi sürükleyerek çizin`
            : `${activePenLabel} — sayfa üzerine ve kenarlara çizebilirsiniz`}
      </div>

      <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 px-2.5 py-2 rounded-2xl bg-[var(--bg-elevated)]/95 backdrop-blur-md border border-[var(--border-strong)] shadow-2xl max-w-full">
        {/* 3 Pen Types (Kurşun, Jel, Fosforlu) */}
        <div className="flex items-center gap-1 p-0.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
          {DRAWING_PEN_TYPES.map((p) => {
            const selected = !isEraser && penType === p.id;
            const Icon = p.id === 'pencil' ? Pencil : p.id === 'marker' ? Highlighter : Pen;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  onSelectPenType(p.id);
                  if (isEraser) onSelectToolMode('draw');
                }}
                aria-pressed={selected}
                title={p.label}
                aria-label={p.label}
                className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  selected
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">{p.shortLabel}</span>
              </button>
            );
          })}
        </div>

        <div className="w-px h-5 bg-[var(--border-subtle)] shrink-0 hidden sm:block" />

        {/* Adaptive Color Palette: 6 Highlighter Colors for Fosforlu, 4 Ink Colors for Kurşun/Jel */}
        {isMarker ? (
          <div className="flex items-center gap-1.5" role="group" aria-label="Fosforlu kalem renkleri">
            {HIGHLIGHT_COLORS.map((c) => {
              const selected = !isEraser && color === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    onSelectColor(c.id);
                    if (isEraser) onSelectToolMode('draw');
                  }}
                  title={c.label}
                  aria-label={`${c.label} fosforlu`}
                  aria-pressed={selected}
                  className={`w-6 h-6 sm:w-7 sm:h-7 rounded-full shrink-0 transition-transform cursor-pointer shadow-xs ${
                    selected
                      ? 'scale-115 ring-2 ring-offset-2 ring-[var(--accent)] ring-offset-[var(--bg-elevated)]'
                      : 'opacity-85 hover:opacity-100 hover:scale-105'
                  }`}
                  style={{backgroundColor: c.swatch, border: `1px solid ${c.border}`}}
                />
              );
            })}
          </div>
        ) : (
          <div className="flex items-center gap-1.5" role="group" aria-label="Mürekkep renkleri">
            {DRAWING_INK_COLORS.map((c) => {
              const selected = !isEraser && color === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    onSelectColor(c.id);
                    if (isEraser) onSelectToolMode('draw');
                  }}
                  title={c.label}
                  aria-label={`${c.label} mürekkep`}
                  aria-pressed={selected}
                  className={`w-6 h-6 sm:w-7 sm:h-7 rounded-full shrink-0 transition-transform cursor-pointer border border-black/20 ${
                    selected
                      ? 'scale-115 ring-2 ring-offset-2 ring-[var(--accent)] ring-offset-[var(--bg-elevated)]'
                      : 'opacity-85 hover:opacity-100 hover:scale-105'
                  }`}
                  style={{backgroundColor: c.hex}}
                />
              );
            })}
          </div>
        )}

        <div className="w-px h-5 bg-[var(--border-subtle)] shrink-0" />

        {/* 3 Stroke Widths */}
        <div className="flex items-center gap-1" role="group" aria-label="Uç kalınlığı">
          {([1, 2, 3] as DrawingStrokeWidth[]).map((w) => {
            const selected = !isEraser && strokeWidth === w;
            const dotPx = isMarker
              ? w === 1 ? 8 : w === 2 ? 12 : 16
              : w === 1 ? 5 : w === 2 ? 8 : 12;
            const label = w === 1 ? 'İnce uç' : w === 2 ? 'Orta uç' : 'Kalın uç';
            return (
              <button
                key={w}
                type="button"
                onClick={() => {
                  onSelectWidth(w);
                  if (isEraser) onSelectToolMode('draw');
                }}
                title={label}
                aria-label={label}
                aria-pressed={selected}
                className={`w-7 h-7 rounded-lg inline-flex items-center justify-center border transition-colors cursor-pointer ${
                  selected
                    ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                    : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="rounded-full bg-current"
                  style={{
                    width: `${dotPx}px`,
                    height: `${dotPx}px`,
                    opacity: isMarker ? 0.6 : 1,
                  }}
                />
              </button>
            );
          })}
        </div>

        <div className="w-px h-5 bg-[var(--border-subtle)] shrink-0" />

        {/* Eraser, Undo, Clear, Close */}
        <button
          type="button"
          onClick={() => onSelectToolMode(isEraser ? 'draw' : 'eraser')}
          aria-pressed={isEraser}
          aria-label="Çizim silgisi"
          title="Çizim Silgisi"
          className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-xl text-[11px] font-semibold border transition-all cursor-pointer shrink-0 ${
            isEraser
              ? 'bg-[var(--danger)] text-white border-[var(--danger)] shadow-sm'
              : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-subtle)] hover:bg-[var(--bg-hover)]'
          }`}
        >
          <Eraser className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Silgi</span>
        </button>

        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          aria-label="Son çizgiyi geri al"
          title="Son çizgiyi geri al"
          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-xl text-[11px] font-semibold text-[var(--text-primary)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] cursor-pointer disabled:opacity-35 disabled:cursor-default shrink-0"
        >
          <Undo2 className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Geri Al</span>
        </button>

        {hasStrokes && (
          <button
            type="button"
            onClick={onClearPage}
            aria-label="Bu sayfadaki çizimleri temizle"
            title="Bu sayfadaki çizimleri temizle"
            className="p-1.5 rounded-xl text-[var(--danger)] bg-[var(--danger-soft)] hover:opacity-85 cursor-pointer shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}

        <button
          type="button"
          onClick={onClose}
          aria-label="Çizim modundan çık"
          title="Çizim Modundan Çık"
          className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
