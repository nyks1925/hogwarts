import {useEffect, useRef, useState} from 'react';
import type {PointerEvent as ReactPointerEvent} from 'react';
import {GripHorizontal} from 'lucide-react';
import type {RulerHeightLines, RulerStyle} from '../lib/readerLayoutSettings';
import type {ThemeMode} from '../types';

interface ReadingRulerProps {
  enabled: boolean;
  styleMode: RulerStyle;
  heightLines: RulerHeightLines;
  yPercent: number;
  onYPercentChange: (percent: number) => void;
  lineHeightPx?: number;
  theme: ThemeMode;
  /** Optional external Y pixel coordinate pushed from an EPUB iframe mousemove */
  externalClientY?: number | null;
}

/**
 * Non-blocking Reading Ruler & Focus Mask overlay.
 * - Visual layers strictly use pointer-events: none so text selection, scrolling, and taps stay free.
 * - On desktop it smoothly follows the mouse cursor (including inside EPUB iframes).
 * - On touch/mobile devices a compact side grip handle lets the user drag it up/down easily.
 */
export function ReadingRuler({
  enabled,
  styleMode,
  heightLines,
  yPercent,
  onYPercentChange,
  lineHeightPx = 28,
  theme,
  externalClientY = null,
}: ReadingRulerProps) {
  const [centerY, setCenterY] = useState<number>(() =>
    typeof window !== 'undefined' ? (window.innerHeight * yPercent) / 100 : 320,
  );
  const [isDragging, setIsDragging] = useState(false);
  const dragActiveRef = useRef(false);
  const lastTouchDragRef = useRef<number>(0);

  const isDark = theme === 'night' || theme === 'amoled' || theme === 'rednight';
  const bandHeight = Math.max(24, Math.min(180, Math.round(lineHeightPx * heightLines + 8)));

  // Keep synced when initial yPercent or viewport height changes
  useEffect(() => {
    if (!enabled) return;
    const sync = () => {
      setCenterY((window.innerHeight * yPercent) / 100);
    };
    sync();
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  // Follow mouse pointer on desktop (outside drag)
  useEffect(() => {
    if (!enabled) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (dragActiveRef.current) return;
      // Ignore synthetic mousemove fired immediately after touch drag
      if (Date.now() - lastTouchDragRef.current < 350) return;
      const clamped = Math.max(24, Math.min(window.innerHeight - 24, e.clientY));
      setCenterY(clamped);
    };

    window.addEventListener('mousemove', handleMouseMove, {passive: true});
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, [enabled]);

  // Follow pointer forwarded from EPUB iframe
  useEffect(() => {
    if (!enabled || externalClientY === null || dragActiveRef.current) return;
    if (Date.now() - lastTouchDragRef.current < 350) return;
    const clamped = Math.max(24, Math.min(window.innerHeight - 24, externalClientY));
    setCenterY(clamped);
  }, [enabled, externalClientY]);

  if (!enabled) return null;

  const viewportH = typeof window !== 'undefined' ? window.innerHeight : 800;
  const clampedCenter = Math.max(bandHeight / 2 + 8, Math.min(viewportH - bandHeight / 2 - 8, centerY));
  const topEdge = Math.max(0, clampedCenter - bandHeight / 2);
  const bottomEdge = Math.min(viewportH, topEdge + bandHeight);

  const handlePointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    dragActiveRef.current = true;
    setIsDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!dragActiveRef.current) return;
    e.stopPropagation();
    lastTouchDragRef.current = Date.now();
    const clamped = Math.max(bandHeight / 2 + 8, Math.min(viewportH - bandHeight / 2 - 8, e.clientY));
    setCenterY(clamped);
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!dragActiveRef.current) return;
    e.stopPropagation();
    dragActiveRef.current = false;
    setIsDragging(false);
    lastTouchDragRef.current = Date.now();
    const clamped = Math.max(bandHeight / 2 + 8, Math.min(viewportH - bandHeight / 2 - 8, e.clientY));
    const pct = Math.max(10, Math.min(90, Math.round((clamped / Math.max(1, viewportH)) * 100)));
    onYPercentChange(pct);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
  };

  const highlightBg =
    theme === 'rednight'
      ? 'rgba(217, 155, 102, 0.16)'
      : isDark
        ? 'rgba(234, 197, 94, 0.14)'
        : theme === 'sepia'
          ? 'rgba(217, 149, 28, 0.16)'
          : 'rgba(250, 204, 21, 0.22)';

  const guideBorder =
    theme === 'rednight'
      ? 'rgba(217, 155, 102, 0.48)'
      : isDark
        ? 'rgba(234, 197, 94, 0.42)'
        : 'rgba(180, 125, 24, 0.36)';

  const focusMaskBg = isDark ? 'rgba(0, 0, 0, 0.56)' : 'rgba(22, 18, 12, 0.36)';

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-[44] pointer-events-none select-none overflow-hidden"
    >
      {styleMode === 'focus' ? (
        <>
          {/* Top dimmed region */}
          <div
            className="absolute inset-x-0 top-0 pointer-events-none transition-[background-color] duration-150"
            style={{height: `${topEdge}px`, backgroundColor: focusMaskBg}}
          />
          {/* Clear reading window border guides */}
          <div
            className="absolute inset-x-0 pointer-events-none"
            style={{
              top: `${topEdge}px`,
              height: `${bandHeight}px`,
              borderTop: `1px solid ${guideBorder}`,
              borderBottom: `1px solid ${guideBorder}`,
            }}
          />
          {/* Bottom dimmed region */}
          <div
            className="absolute inset-x-0 bottom-0 pointer-events-none transition-[background-color] duration-150"
            style={{top: `${bottomEdge}px`, backgroundColor: focusMaskBg}}
          />
        </>
      ) : (
        /* Translucent Highlight Strip */
        <div
          className="absolute inset-x-0 pointer-events-none transition-[background-color] duration-150"
          style={{
            top: `${topEdge}px`,
            height: `${bandHeight}px`,
            backgroundColor: highlightBg,
            borderTop: `1px solid ${guideBorder}`,
            borderBottom: `1px solid ${guideBorder}`,
          }}
        />
      )}

      {/* Compact side drag handle for mobile/touch positioning (never blocks reading text) */}
      <button
        type="button"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onClick={(e) => e.stopPropagation()}
        title="Okuma cetvelini yukarı/aşağı sürükle"
        aria-label="Okuma cetvelini taşı"
        className={`pointer-events-auto touch-none fixed right-1.5 sm:right-2.5 flex items-center justify-center w-6 h-9 rounded-full border shadow-md transition-colors cursor-ns-resize ${
          isDragging
            ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)] scale-105'
            : 'bg-[var(--bg-elevated)]/90 text-[var(--text-secondary)] border-[var(--border-strong)] hover:text-[var(--text-primary)]'
        }`}
        style={{
          top: `${Math.max(60, Math.min(viewportH - 72, clampedCenter - 18))}px`,
        }}
      >
        <GripHorizontal className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
