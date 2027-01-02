import {useCallback, useEffect, useRef, useState} from 'react';
import type {CSSProperties, PointerEvent as ReactPointerEvent} from 'react';
import {getHighlightSwatch} from '../lib/highlights';
import type {PdfDocumentProxy, PdfRenderTask} from '../lib/pdf';
import type {BookHighlight, HighlightColor, HighlightRect, ThemeMode} from '../types';

interface PdfPageCanvasItemProps {
  pdfDoc: PdfDocumentProxy;
  pageNumber: number;
  maxWidth: number;
  zoom: number;
  theme: ThemeMode;
  canApplyThemeFilter: boolean;
  isDarkTheme: boolean;
  aspectRatio: number;
  pageHighlights: BookHighlight[];
  highlighterMode: boolean;
  activeHighlightColor: HighlightColor;
  pulsedHighlightId?: string | null;
  onCreateHighlight: (
    pageNumber: number,
    text: string,
    rects: HighlightRect[],
    color: HighlightColor,
  ) => void;
  onTapHighlight?: (hl: BookHighlight, clientX: number, clientY: number) => void;
  onBecomeVisible: (pageNumber: number) => void;
}

function PdfPageCanvasItem({
  pdfDoc,
  pageNumber,
  maxWidth,
  zoom,
  theme,
  canApplyThemeFilter,
  isDarkTheme,
  aspectRatio,
  pageHighlights,
  highlighterMode,
  activeHighlightColor,
  pulsedHighlightId,
  onCreateHighlight,
  onTapHighlight,
  onBecomeVisible,
}: PdfPageCanvasItemProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const drawOverlayRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderTaskRef = useRef<PdfRenderTask | null>(null);
  const [shouldRender, setShouldRender] = useState(pageNumber <= 2);

  const [drawState, setDrawState] = useState<{
    startX: number;
    startY: number;
    currX: number;
    currY: number;
    pointerId: number;
  } | null>(null);
  const drawStateRef = useRef<{
    startX: number;
    startY: number;
    currX: number;
    currY: number;
    pointerId: number;
  } | null>(null);

  const finishDraw = useCallback(
    (clientX: number, clientY: number) => {
      const active = drawStateRef.current;
      if (!active) return;
      drawStateRef.current = null;
      setDrawState(null);

      const pageEl = wrapperRef.current;
      if (!pageEl) return;
      const pageRect = pageEl.getBoundingClientRect();
      if (pageRect.width <= 0 || pageRect.height <= 0) return;

      const dxPx = Math.abs(active.currX - active.startX) * pageRect.width;
      const dyPx = Math.abs(active.currY - active.startY) * pageRect.height;

      if (dxPx < 4 && dyPx < 4) {
        if (onTapHighlight && pageHighlights.length > 0) {
          const hit = pageHighlights.find((hl) =>
            hl.rects.some(
              (r) =>
                active.currX >= r.x - 0.008 &&
                active.currX <= r.x + r.w + 0.008 &&
                active.currY >= r.y - 0.008 &&
                active.currY <= r.y + r.h + 0.008,
            ),
          );
          if (hit) {
            onTapHighlight(hit, clientX, clientY);
          }
        }
        return;
      }

      const rawLeft = Math.min(active.startX, active.currX);
      const rawRight = Math.max(active.startX, active.currX);
      const rawTop = Math.min(active.startY, active.currY);
      const rawBottom = Math.max(active.startY, active.currY);

      const minStripH = 0.022;
      const rawH = rawBottom - rawTop;
      const top = rawH < minStripH ? Math.max(0, (rawTop + rawBottom) / 2 - minStripH / 2) : rawTop;
      const height = rawH < minStripH ? minStripH : rawH;
      const width = Math.max(0.02, rawRight - rawLeft);

      const finalRects: HighlightRect[] = [
        {x: rawLeft, y: top, w: Math.min(1 - rawLeft, width), h: Math.min(1 - top, height)},
      ];
      onCreateHighlight(pageNumber, 'Çizili bölüm', finalRects, activeHighlightColor);
    },
    [activeHighlightColor, onCreateHighlight, onTapHighlight, pageHighlights, pageNumber],
  );

  const isDrawing = drawState !== null;

  // Global fallback listeners attached once per drag (never torn down mid-stroke)
  useEffect(() => {
    if (!isDrawing) return;
    const onWinMove = (e: PointerEvent) => {
      const active = drawStateRef.current;
      if (!active || active.pointerId !== e.pointerId) return;
      const pageEl = wrapperRef.current;
      if (!pageEl) return;
      const rect = pageEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      const next = {...active, currX: nx, currY: ny};
      drawStateRef.current = next;
      setDrawState(next);
    };
    const onWinUp = (e: PointerEvent) => {
      const active = drawStateRef.current;
      if (!active || active.pointerId !== e.pointerId) return;
      finishDraw(e.clientX, e.clientY);
    };
    window.addEventListener('pointermove', onWinMove, {passive: true});
    window.addEventListener('pointerup', onWinUp);
    window.addEventListener('pointercancel', onWinUp);
    return () => {
      window.removeEventListener('pointermove', onWinMove);
      window.removeEventListener('pointerup', onWinUp);
      window.removeEventListener('pointercancel', onWinUp);
    };
  }, [finishDraw, isDrawing]);

  // Passive:false touch listeners on continuous page draw overlay so iPadOS never scrolls mid-stroke
  useEffect(() => {
    if (!highlighterMode) return;
    const overlayEl = drawOverlayRef.current;
    if (!overlayEl) return;

    const onTouchStart = (e: globalThis.TouchEvent) => {
      if (e.touches.length !== 1) return;
      const pageEl = wrapperRef.current;
      if (!pageEl) return;
      e.preventDefault();
      e.stopPropagation();
      const rect = pageEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const touch = e.touches[0];
      const nx = Math.max(0, Math.min(1, (touch.clientX - rect.left) / rect.width));
      const ny = Math.max(0, Math.min(1, (touch.clientY - rect.top) / rect.height));
      const next = {startX: nx, startY: ny, currX: nx, currY: ny, pointerId: -1};
      drawStateRef.current = next;
      setDrawState(next);
    };

    const onTouchMove = (e: globalThis.TouchEvent) => {
      const active = drawStateRef.current;
      if (!active || active.pointerId !== -1) return;
      e.preventDefault();
      e.stopPropagation();
      const pageEl = wrapperRef.current;
      const touch = e.touches[0];
      if (!pageEl || !touch) return;
      const rect = pageEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = Math.max(0, Math.min(1, (touch.clientX - rect.left) / rect.width));
      const ny = Math.max(0, Math.min(1, (touch.clientY - rect.top) / rect.height));
      const next = {...active, currX: nx, currY: ny};
      drawStateRef.current = next;
      setDrawState(next);
    };

    const onTouchEnd = (e: globalThis.TouchEvent) => {
      const active = drawStateRef.current;
      if (!active || active.pointerId !== -1) return;
      const touch = e.changedTouches[0];
      e.preventDefault();
      e.stopPropagation();
      finishDraw(touch?.clientX ?? 0, touch?.clientY ?? 0);
    };

    overlayEl.addEventListener('touchstart', onTouchStart, {capture: true, passive: false});
    overlayEl.addEventListener('touchmove', onTouchMove, {capture: true, passive: false});
    overlayEl.addEventListener('touchend', onTouchEnd, {capture: true, passive: false});
    overlayEl.addEventListener('touchcancel', onTouchEnd, {capture: true, passive: false});
    return () => {
      overlayEl.removeEventListener('touchstart', onTouchStart, {capture: true});
      overlayEl.removeEventListener('touchmove', onTouchMove, {capture: true});
      overlayEl.removeEventListener('touchend', onTouchEnd, {capture: true});
      overlayEl.removeEventListener('touchcancel', onTouchEnd, {capture: true});
    };
  }, [finishDraw, highlighterMode]);

  const handleDrawPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!highlighterMode) return;
    if (e.pointerType === 'touch') return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const pageEl = wrapperRef.current;
    if (!pageEl) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = pageEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const next = {startX: nx, startY: ny, currX: nx, currY: ny, pointerId: e.pointerId};
    drawStateRef.current = next;
    setDrawState(next);
  };

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setShouldRender(true);
      return;
    }

    const renderObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShouldRender(true);
        }
      },
      {rootMargin: '600px 0px'},
    );
    renderObserver.observe(el);

    const activeObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.35) {
            onBecomeVisible(pageNumber);
          }
        });
      },
      {threshold: [0.35, 0.6]},
    );
    activeObserver.observe(el);

    return () => {
      renderObserver.disconnect();
      activeObserver.disconnect();
    };
  }, [onBecomeVisible, pageNumber]);

  useEffect(() => {
    if (!shouldRender) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;

    async function render() {
      renderTaskRef.current?.cancel();
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;
        const baseViewport = page.getViewport({scale: 1});
        const targetWidth = Math.max(240, maxWidth * zoom);
        const scale = Math.max(0.3, targetWidth / baseViewport.width);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const cssViewport = page.getViewport({scale});
        const renderViewport = page.getViewport({scale: scale * dpr});

        canvas!.width = Math.max(1, Math.floor(renderViewport.width));
        canvas!.height = Math.max(1, Math.floor(renderViewport.height));
        canvas!.style.width = `${Math.floor(cssViewport.width)}px`;
        canvas!.style.height = `${Math.floor(cssViewport.height)}px`;

        const ctx = canvas!.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas!.width, canvas!.height);

        const task = page.render({canvasContext: ctx, viewport: renderViewport});
        renderTaskRef.current = task;
        await task.promise;
        page.cleanup?.();
      } catch {}
    }

    void render();
    return () => {
      cancelled = true;
      renderTaskRef.current?.cancel();
    };
  }, [maxWidth, pageNumber, pdfDoc, shouldRender, zoom]);

  const estWidth = Math.max(240, Math.floor(maxWidth * zoom));
  const estHeight = Math.floor(estWidth * aspectRatio);

  return (
    <div
      ref={wrapperRef}
      data-pdf-page={pageNumber}
      className={`relative mx-auto rounded-[3px] bg-white overflow-hidden shrink-0 ${
        highlighterMode ? 'ring-2 ring-[var(--accent)]/45' : ''
      }`}
      style={{
        minWidth: `${estWidth}px`,
        minHeight: shouldRender ? undefined : `${estHeight}px`,
        boxShadow: 'var(--page-shadow)',
        isolation: 'isolate',
      }}
    >
      <canvas
        ref={canvasRef}
        className="block bg-white transition-[filter] duration-200"
        style={{
          filter: canApplyThemeFilter
            ? isDarkTheme
              ? 'invert(0.92) hue-rotate(180deg) contrast(0.9)'
              : 'var(--pdf-filter)'
            : 'none',
        }}
      />
      {theme === 'rednight' && canApplyThemeFilter && (
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            zIndex: 1,
            backgroundColor: 'rgba(217, 155, 102, 0.24)',
            mixBlendMode: 'multiply',
          }}
        />
      )}

      {/* Existing saved highlights on this page */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none overflow-hidden"
        style={{
          zIndex: 2,
          mixBlendMode: (isDarkTheme && canApplyThemeFilter ? 'screen' : 'multiply') as CSSProperties['mixBlendMode'],
        }}
      >
        {pageHighlights.map((hl) => {
          const isPulsed = pulsedHighlightId === hl.id;
          return hl.rects.map((rect, idx) => (
            <div
              key={`${hl.id}_${idx}`}
              data-color={hl.color}
              className={`pdf-highlight-rect ${isPulsed ? 'pdf-highlight-pulse' : ''}`}
              style={{
                left: `${rect.x * 100}%`,
                top: `${rect.y * 100}%`,
                width: `${rect.w * 100}%`,
                height: `${rect.h * 100}%`,
                pointerEvents: 'none',
              }}
            />
          ));
        })}
      </div>

      {/* Direct swipe-to-highlight overlay (active when Fosforlu Kalem Modu is ON) */}
      {highlighterMode && (
        <div
          ref={drawOverlayRef}
          role="presentation"
          aria-label={`Sayfa ${pageNumber} fosforlu kalem çizim alanı`}
          onPointerDown={handleDrawPointerDown}
          onClick={(e) => e.stopPropagation()}
          className="absolute inset-0 z-10 touch-none cursor-crosshair"
          style={{backgroundColor: 'rgba(255, 255, 255, 0.002)'}}
        >
          {drawState && (() => {
            const left = Math.min(drawState.startX, drawState.currX);
            const right = Math.max(drawState.startX, drawState.currX);
            const topRaw = Math.min(drawState.startY, drawState.currY);
            const bottomRaw = Math.max(drawState.startY, drawState.currY);
            const minH = 0.022;
            const hRaw = bottomRaw - topRaw;
            const top = hRaw < minH ? Math.max(0, (topRaw + bottomRaw) / 2 - minH / 2) : topRaw;
            const height = hRaw < minH ? minH : hRaw;
            return (
              <div
                aria-hidden="true"
                className="absolute pointer-events-none rounded-[3px]"
                style={{
                  left: `${left * 100}%`,
                  top: `${top * 100}%`,
                  width: `${Math.max(0.015, right - left) * 100}%`,
                  height: `${height * 100}%`,
                  backgroundColor: getHighlightSwatch(activeHighlightColor),
                  opacity: isDarkTheme && canApplyThemeFilter ? 0.5 : 0.45,
                  mixBlendMode: (isDarkTheme && canApplyThemeFilter ? 'screen' : 'multiply') as CSSProperties['mixBlendMode'],
                }}
              />
            );
          })()}
        </div>
      )}

      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-2 right-2.5 z-20 px-2 py-0.5 rounded-full text-[10px] font-medium tabular-nums bg-black/45 text-white/90"
      >
        {pageNumber}
      </span>
    </div>
  );
}

interface PdfContinuousViewProps {
  pdfDoc: PdfDocumentProxy;
  totalPages: number;
  initialPage: number;
  containerWidth: number;
  zoom: number;
  theme: ThemeMode;
  canApplyThemeFilter: boolean;
  isDarkTheme: boolean;
  fullScreen?: boolean;
  highlights: BookHighlight[];
  highlighterMode: boolean;
  activeHighlightColor: HighlightColor;
  pulsedHighlightId?: string | null;
  onCreateHighlight: (
    pageNumber: number,
    text: string,
    rects: HighlightRect[],
    color: HighlightColor,
  ) => void;
  onTapHighlight?: (hl: BookHighlight, clientX: number, clientY: number) => void;
  onActivePageChange: (page: number) => void;
  onToggleChrome: () => void;
}

export function PdfContinuousView({
  pdfDoc,
  totalPages,
  initialPage,
  containerWidth,
  zoom,
  theme,
  canApplyThemeFilter,
  isDarkTheme,
  fullScreen = false,
  highlights,
  highlighterMode,
  activeHighlightColor,
  pulsedHighlightId,
  onCreateHighlight,
  onTapHighlight,
  onActivePageChange,
  onToggleChrome,
}: PdfContinuousViewProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [aspectRatio, setAspectRatio] = useState(1.414);
  const initialScrolledRef = useRef(false);

  const pageWidth = fullScreen
    ? Math.max(280, Math.min(1160, containerWidth - (containerWidth >= 640 ? 24 : 8)))
    : Math.max(260, Math.min(860, containerWidth - (containerWidth >= 640 ? 64 : 20)));

  useEffect(() => {
    let active = true;
    void pdfDoc
      .getPage(1)
      .then((p) => {
        if (!active) return;
        const vp = p.getViewport({scale: 1});
        if (vp.width > 0) setAspectRatio(vp.height / vp.width);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [pdfDoc]);

  useEffect(() => {
    if (initialScrolledRef.current || !scrollContainerRef.current) return;
    initialScrolledRef.current = true;
    if (initialPage > 1) {
      window.setTimeout(() => {
        const target = scrollContainerRef.current?.querySelector(
          `[data-pdf-page="${initialPage}"]`,
        ) as HTMLElement | null;
        target?.scrollIntoView({block: 'start', behavior: 'auto'});
      }, 60);
    }
  }, [initialPage]);

  const pages = Array.from({length: totalPages}, (_, idx) => idx + 1);

  return (
    <div
      ref={scrollContainerRef}
      onClick={() => {
        if (!highlighterMode) onToggleChrome();
      }}
      className={`w-full h-full overflow-y-auto overflow-x-auto ${
        fullScreen ? 'px-1 sm:px-3 pt-3 pb-10' : 'px-2 sm:px-6 pt-20 pb-24'
      }`}
    >
      <div className="flex flex-col items-center gap-5 w-max min-w-full mx-auto">
        {pages.map((pageNumber) => (
          <PdfPageCanvasItem
            key={pageNumber}
            pdfDoc={pdfDoc}
            pageNumber={pageNumber}
            maxWidth={pageWidth}
            zoom={zoom}
            theme={theme}
            canApplyThemeFilter={canApplyThemeFilter}
            isDarkTheme={isDarkTheme}
            aspectRatio={aspectRatio}
            pageHighlights={highlights.filter((h) => h.page === pageNumber)}
            highlighterMode={highlighterMode}
            activeHighlightColor={activeHighlightColor}
            pulsedHighlightId={pulsedHighlightId}
            onCreateHighlight={onCreateHighlight}
            onTapHighlight={onTapHighlight}
            onBecomeVisible={onActivePageChange}
          />
        ))}
      </div>
    </div>
  );
}
