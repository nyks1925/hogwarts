import {useCallback, useEffect, useRef, useState} from 'react';
import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';
import {ChevronsUpDown, Lock, MousePointer2} from 'lucide-react';
import type {
  RulerHeightLines,
  RulerMoveMode,
  RulerStyle,
} from '../lib/readerLayoutSettings';
import type {ThemeMode} from '../types';

interface ReadingRulerProps {
  enabled: boolean;
  styleMode: RulerStyle;
  heightLines: RulerHeightLines;
  moveMode: RulerMoveMode;
  onMoveModeChange: (mode: RulerMoveMode) => void;
  yPercent: number;
  onYPercentChange: (percent: number) => void;
  lineHeightPx?: number;
  theme: ThemeMode;
  /** Optional external Y pixel coordinate pushed from an EPUB iframe pointermove */
  externalClientY?: number | null;
}

function getViewportHeight(): number {
  if (typeof window === 'undefined') return 800;
  return Math.round(window.visualViewport?.height ?? window.innerHeight ?? 800);
}

/**
 * Non-blocking Reading Ruler & Focus Mask overlay.
 * - Visual band & focus masks stay strictly pointer-events: none so text selection, taps, and scrolling work normally.
 * - Dual left & right edge drag handles sit at z-[55] (above z-50 page-turn buttons) and stay locked 1:1 with the band midpoint.
 * - Supports explicit 'follow' (cursor glide across PDF & EPUB iframes) and 'drag' (stays on the exact line you drag it to).
 * - Unified Pointer Events + ref-backed listeners guarantee silky 60fps dragging without mid-drag teardown.
 */
export function ReadingRuler({
  enabled,
  styleMode,
  heightLines,
  moveMode,
  onMoveModeChange,
  yPercent,
  onYPercentChange,
  lineHeightPx = 28,
  theme,
  externalClientY = null,
}: ReadingRulerProps) {
  const [viewportH, setViewportH] = useState<number>(getViewportHeight);
  const [centerY, setCenterY] = useState<number>(() => (getViewportHeight() * yPercent) / 100);
  const [isDragging, setIsDragging] = useState(false);

  const dragActiveRef = useRef(false);
  const dragPointerIdRef = useRef<number | null>(null);
  const dragOffsetYRef = useRef(0);
  const centerYRef = useRef(centerY);
  const moveModeRef = useRef(moveMode);
  const onYPercentChangeRef = useRef(onYPercentChange);
  const onMoveModeChangeRef = useRef(onMoveModeChange);
  const lastDragEndRef = useRef(0);

  const isDark = theme === 'night' || theme === 'amoled' || theme === 'rednight';
  const bandHeight = Math.max(24, Math.min(190, Math.round(lineHeightPx * heightLines + 8)));
  const bandHeightRef = useRef(bandHeight);

  useEffect(() => {
    bandHeightRef.current = bandHeight;
  }, [bandHeight]);

  useEffect(() => {
    moveModeRef.current = moveMode;
  }, [moveMode]);

  useEffect(() => {
    onYPercentChangeRef.current = onYPercentChange;
  }, [onYPercentChange]);

  useEffect(() => {
    onMoveModeChangeRef.current = onMoveModeChange;
  }, [onMoveModeChange]);

  useEffect(() => {
    centerYRef.current = centerY;
  }, [centerY]);

  const clampCenterY = useCallback((rawY: number, height: number = getViewportHeight()) => {
    const half = bandHeightRef.current / 2;
    const minY = Math.max(half + 6, 48);
    const maxY = Math.max(minY, height - half - 6);
    return Math.max(minY, Math.min(maxY, rawY));
  }, []);

  const applyAndStoreY = useCallback(
    (nextY: number, persist: boolean) => {
      const h = getViewportHeight();
      const clamped = clampCenterY(nextY, h);
      centerYRef.current = clamped;
      setCenterY(clamped);
      if (persist) {
        const pct = Math.max(5, Math.min(95, Math.round((clamped / Math.max(1, h)) * 100)));
        onYPercentChangeRef.current(pct);
      }
    },
    [clampCenterY],
  );

  // Sync position on open & viewport resize (including mobile Safari toolbar resize)
  useEffect(() => {
    if (!enabled) return;
    const handleResize = () => {
      const h = getViewportHeight();
      setViewportH(h);
      const next = clampCenterY((h * yPercent) / 100, h);
      centerYRef.current = next;
      setCenterY(next);
    };
    handleResize();
    window.addEventListener('resize', handleResize, {passive: true});
    window.visualViewport?.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.visualViewport?.removeEventListener('resize', handleResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  // Unified global pointer/mouse listeners (attached once while enabled — never torn down mid-drag!)
  useEffect(() => {
    if (!enabled) return;

    const handlePointerMove = (e: PointerEvent) => {
      if (dragActiveRef.current) {
        if (dragPointerIdRef.current !== null && e.pointerId !== dragPointerIdRef.current) return;
        e.preventDefault();
        applyAndStoreY(e.clientY - dragOffsetYRef.current, false);
        return;
      }

      if (moveModeRef.current !== 'follow') return;
      if (e.pointerType === 'touch') return;
      if (Date.now() - lastDragEndRef.current < 250) return;
      applyAndStoreY(e.clientY, false);
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (dragActiveRef.current) return;
      if (moveModeRef.current !== 'follow') return;
      if (Date.now() - lastDragEndRef.current < 250) return;
      applyAndStoreY(e.clientY, false);
    };

    const finishDrag = (e?: PointerEvent) => {
      if (!dragActiveRef.current) return;
      if (e && dragPointerIdRef.current !== null && e.pointerId !== dragPointerIdRef.current) return;
      dragActiveRef.current = false;
      dragPointerIdRef.current = null;
      lastDragEndRef.current = Date.now();
      setIsDragging(false);

      // Persist exact position & switch to 'drag' mode so it stays right where the user placed it
      applyAndStoreY(centerYRef.current, true);
      if (moveModeRef.current !== 'drag') {
        moveModeRef.current = 'drag';
        onMoveModeChangeRef.current('drag');
      }
    };

    window.addEventListener('pointermove', handlePointerMove, {passive: false});
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);
    window.addEventListener('mousemove', handleMouseMove, {passive: true});

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
      window.removeEventListener('mousemove', handleMouseMove);
    };
  }, [applyAndStoreY, enabled]);

  // Follow pointer forwarded from EPUB iframe when in 'follow' mode
  useEffect(() => {
    if (!enabled || externalClientY === null || dragActiveRef.current) return;
    if (moveModeRef.current !== 'follow') return;
    if (Date.now() - lastDragEndRef.current < 250) return;
    applyAndStoreY(externalClientY, false);
  }, [applyAndStoreY, enabled, externalClientY]);

  // Line-by-line keyboard stepping (Shift + ArrowUp / ArrowDown)
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.shiftKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
      const target = e.target as HTMLElement | null;
      if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return;
      e.preventDefault();
      e.stopPropagation();
      const delta = e.key === 'ArrowUp' ? -lineHeightPx : lineHeightPx;
      applyAndStoreY(centerYRef.current + delta, true);
      if (moveModeRef.current !== 'drag') {
        moveModeRef.current = 'drag';
        onMoveModeChangeRef.current('drag');
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [applyAndStoreY, enabled, lineHeightPx]);

  if (!enabled) return null;

  const clampedCenter = clampCenterY(centerY, viewportH);
  const topEdge = Math.max(0, clampedCenter - bandHeight / 2);
  const bottomEdge = Math.min(viewportH, topEdge + bandHeight);

  const handlePointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    dragActiveRef.current = true;
    dragPointerIdRef.current = e.pointerId;
    dragOffsetYRef.current = e.clientY - centerYRef.current;
    setIsDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
  };

  const handleHandleKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    e.stopPropagation();
    const delta = e.key === 'ArrowUp' ? -lineHeightPx : lineHeightPx;
    applyAndStoreY(centerYRef.current + delta, true);
    if (moveModeRef.current !== 'drag') {
      moveModeRef.current = 'drag';
      onMoveModeChangeRef.current('drag');
    }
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
      ? 'rgba(217, 155, 102, 0.52)'
      : isDark
        ? 'rgba(234, 197, 94, 0.46)'
        : 'rgba(180, 125, 24, 0.42)';

  const focusMaskBg = isDark ? 'rgba(0, 0, 0, 0.56)' : 'rgba(22, 18, 12, 0.36)';

  const handleBaseClass = `pointer-events-auto touch-none flex items-center justify-center w-9 h-11 rounded-full border shadow-lg cursor-grab active:cursor-grabbing transition-[background-color,border-color,transform] duration-100 ${
    isDragging
      ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)] scale-110 ring-4 ring-[var(--accent)]/25'
      : 'bg-[var(--bg-elevated)]/95 text-[var(--text-primary)] border-[var(--border-strong)] hover:border-[var(--accent)]'
  }`;

  return (
    <>
      {/* Strictly non-blocking visual band / focus mask */}
      <div
        aria-hidden="true"
        className="fixed inset-0 z-[44] pointer-events-none select-none overflow-hidden"
      >
        {styleMode === 'focus' ? (
          <>
            <div
              className="absolute inset-x-0 top-0 pointer-events-none"
              style={{height: `${topEdge}px`, backgroundColor: focusMaskBg}}
            />
            <div
              className="absolute inset-x-0 pointer-events-none"
              style={{
                top: `${topEdge}px`,
                height: `${bandHeight}px`,
                borderTop: `1.5px solid ${guideBorder}`,
                borderBottom: `1.5px solid ${guideBorder}`,
              }}
            />
            <div
              className="absolute inset-x-0 bottom-0 pointer-events-none"
              style={{top: `${bottomEdge}px`, backgroundColor: focusMaskBg}}
            />
          </>
        ) : (
          <div
            className="absolute inset-x-0 pointer-events-none"
            style={{
              top: `${topEdge}px`,
              height: `${bandHeight}px`,
              backgroundColor: highlightBg,
              borderTop: `1.5px solid ${guideBorder}`,
              borderBottom: `1.5px solid ${guideBorder}`,
            }}
          />
        )}
      </div>

      {/* Left edge drag handle — centered 1:1 with the ruler midpoint, always above z-50 edge controls */}
      <button
        type="button"
        onPointerDown={handlePointerDown}
        onKeyDown={handleHandleKeyDown}
        onClick={(e) => e.stopPropagation()}
        title="Cetveli yukarı/aşağı sürükle (veya Shift + ↑/↓)"
        aria-label="Okuma cetvelini sol kenardan sürükle"
        className={`fixed left-2 sm:left-3 -translate-y-1/2 z-[55] ${handleBaseClass}`}
        style={{top: `${clampedCenter}px`}}
      >
        <ChevronsUpDown className="w-4 h-4 pointer-events-none" />
      </button>

      {/* Right edge drag handle + compact Follow/Fixed toggle chip */}
      <div
        className="fixed right-2 sm:right-3 -translate-y-1/2 z-[55] select-none"
        style={{top: `${clampedCenter}px`}}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onPointerDown={handlePointerDown}
          onKeyDown={handleHandleKeyDown}
          onClick={(e) => e.stopPropagation()}
          title="Cetveli yukarı/aşağı sürükle (veya Shift + ↑/↓)"
          aria-label="Okuma cetvelini sağ kenardan sürükle"
          className={handleBaseClass}
        >
          <ChevronsUpDown className="w-4 h-4 pointer-events-none" />
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            const next: RulerMoveMode = moveMode === 'follow' ? 'drag' : 'follow';
            moveModeRef.current = next;
            onMoveModeChange(next);
          }}
          title={
            moveMode === 'follow'
              ? 'İmleç Takibi açık — sabitlemek için tıkla'
              : 'Serbest Sürükle açık — fareyi takip etmesi için tıkla'
          }
          aria-label={moveMode === 'follow' ? 'Cetveli sabitle' : 'İmleç takibini aç'}
          aria-pressed={moveMode === 'follow'}
          className={`pointer-events-auto absolute top-full mt-1 left-1/2 -translate-x-1/2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold shadow-md transition-colors cursor-pointer whitespace-nowrap ${
            moveMode === 'follow'
              ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]'
              : 'bg-[var(--bg-elevated)]/95 text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
          }`}
        >
          {moveMode === 'follow' ? (
            <>
              <MousePointer2 className="w-2.5 h-2.5 shrink-0" />
              <span>Takip</span>
            </>
          ) : (
            <>
              <Lock className="w-2.5 h-2.5 shrink-0" />
              <span>Sabit</span>
            </>
          )}
        </button>
      </div>
    </>
  );
}
