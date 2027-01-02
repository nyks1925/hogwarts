import {useCallback, useEffect, useRef, useState} from 'react';
import type {CSSProperties, PointerEvent as ReactPointerEvent} from 'react';
import {
  generateHighlightId,
  getHighlighterCursorCss,
  getHighlightSwatch,
} from '../lib/highlights';
import {getPdfJs, type PdfDocumentProxy, type PdfRenderTask, type PdfTextLayerTask} from '../lib/pdf';
import {resolvePdfWordAtPoint, sampleLinePoints} from '../lib/pdfWordBrush';
import type {
  BookHighlight,
  BrushToolMode,
  HighlightColor,
  HighlightRect,
  ThemeMode,
} from '../types';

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
  brushTool: BrushToolMode;
  activeHighlightColor: HighlightColor;
  pulsedHighlightId?: string | null;
  onCreateHighlight: (
    pageNumber: number,
    text: string,
    rects: HighlightRect[],
    color: HighlightColor,
    wordIndex?: number,
    strokeId?: string,
  ) => void;
  onRecolorHighlight?: (id: string, color: HighlightColor) => void;
  onEraseHighlight: (id: string) => void;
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
  brushTool,
  activeHighlightColor,
  pulsedHighlightId,
  onCreateHighlight,
  onRecolorHighlight,
  onEraseHighlight,
  onTapHighlight,
  onBecomeVisible,
}: PdfPageCanvasItemProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const drawOverlayRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const renderTaskRef = useRef<PdfRenderTask | null>(null);
  const textLayerTaskRef = useRef<PdfTextLayerTask | null>(null);
  const [shouldRender, setShouldRender] = useState(pageNumber <= 2);

  const pageHighlightsRef = useRef<BookHighlight[]>(pageHighlights);
  pageHighlightsRef.current = pageHighlights;
  const brushToolRef = useRef<BrushToolMode>(brushTool);
  brushToolRef.current = brushTool;
  const activeColorRef = useRef<HighlightColor>(activeHighlightColor);
  activeColorRef.current = activeHighlightColor;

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

  const brushDragRef = useRef<{
    pointerId: number;
    strokeId: string;
    startClientX: number;
    startClientY: number;
    lastClientX: number;
    lastClientY: number;
    moved: boolean;
    hasTextLayer: boolean;
    paintedKeys: Set<string>;
    paintedAny: boolean;
  } | null>(null);

  const eraseAtClientPoint = useCallback(
    (clientX: number, clientY: number): boolean => {
      const pageEl = wrapperRef.current;
      if (!pageEl) return false;
      const pageRect = pageEl.getBoundingClientRect();
      if (pageRect.width <= 0 || pageRect.height <= 0) return false;
      const relX = (clientX - pageRect.left) / pageRect.width;
      const relY = (clientY - pageRect.top) / pageRect.height;

      const hits = pageHighlightsRef.current.filter((hl) =>
        hl.rects.some(
          (r) =>
            relX >= r.x - 0.008 &&
            relX <= r.x + r.w + 0.008 &&
            relY >= r.y - 0.008 &&
            relY <= r.y + r.h + 0.008,
        ),
      );
      if (hits.length === 0) return false;
      hits.forEach((h) => onEraseHighlight(h.id));
      return true;
    },
    [onEraseHighlight],
  );

  const paintWordAtClientPoint = useCallback(
    (
      clientX: number,
      clientY: number,
      strokeId: string,
      paintedKeys: Set<string>,
    ): {hasTextLayer: boolean; painted: boolean} => {
      const pageEl = wrapperRef.current;
      const textLayerEl = textLayerRef.current;
      if (!pageEl) return {hasTextLayer: false, painted: false};
      const pageRect = pageEl.getBoundingClientRect();
      const res = resolvePdfWordAtPoint(textLayerEl, pageNumber, pageRect, clientX, clientY);
      if (!res.hasTextLayer) return {hasTextLayer: false, painted: false};
      if (!res.hit) return {hasTextLayer: true, painted: false};

      if (paintedKeys.has(res.hit.key)) return {hasTextLayer: true, painted: false};
      paintedKeys.add(res.hit.key);

      const cx = res.hit.rect.x + res.hit.rect.w / 2;
      const cy = res.hit.rect.y + res.hit.rect.h / 2;
      const existing = pageHighlightsRef.current.find(
        (hl) =>
          (typeof hl.wordIndex === 'number' &&
            hl.wordIndex === res.hit!.wordIndex &&
            hl.text === res.hit!.text) ||
          hl.rects.some(
            (r) => cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h,
          ),
      );

      if (existing) {
        if (existing.color !== activeColorRef.current && onRecolorHighlight) {
          onRecolorHighlight(existing.id, activeColorRef.current);
          return {hasTextLayer: true, painted: true};
        }
        return {hasTextLayer: true, painted: false};
      }

      onCreateHighlight(
        pageNumber,
        res.hit.text,
        [res.hit.rect],
        activeColorRef.current,
        res.hit.wordIndex,
        strokeId,
      );
      return {hasTextLayer: true, painted: true};
    },
    [onCreateHighlight, onRecolorHighlight, pageNumber],
  );

  const finishScannedDraw = useCallback(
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
        if (onTapHighlight && pageHighlightsRef.current.length > 0) {
          const hit = pageHighlightsRef.current.find((hl) =>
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
      onCreateHighlight(
        pageNumber,
        'Çizili bölüm',
        finalRects,
        activeColorRef.current,
        undefined,
        generateHighlightId(),
      );
    },
    [onCreateHighlight, onTapHighlight, pageNumber],
  );

  const beginStroke = useCallback(
    (clientX: number, clientY: number, pointerId: number) => {
      const pageEl = wrapperRef.current;
      if (!pageEl) return;
      const pageRect = pageEl.getBoundingClientRect();
      if (pageRect.width <= 0 || pageRect.height <= 0) return;

      if (brushToolRef.current === 'eraser') {
        eraseAtClientPoint(clientX, clientY);
        brushDragRef.current = {
          pointerId,
          strokeId: generateHighlightId(),
          startClientX: clientX,
          startClientY: clientY,
          lastClientX: clientX,
          lastClientY: clientY,
          moved: false,
          hasTextLayer: true,
          paintedKeys: new Set(),
          paintedAny: false,
        };
        return;
      }

      const relX = (clientX - pageRect.left) / pageRect.width;
      const relY = (clientY - pageRect.top) / pageRect.height;
      const hitExisting = pageHighlightsRef.current.some((hl) =>
        hl.rects.some(
          (r) =>
            relX >= r.x - 0.004 &&
            relX <= r.x + r.w + 0.004 &&
            relY >= r.y - 0.004 &&
            relY <= r.y + r.h + 0.004,
        ),
      );

      const strokeId = generateHighlightId();
      const paintedKeys = new Set<string>();
      const res = hitExisting
        ? {
            hasTextLayer: (textLayerRef.current?.querySelectorAll('span').length ?? 0) > 0,
            painted: false,
          }
        : paintWordAtClientPoint(clientX, clientY, strokeId, paintedKeys);

      if (!res.hasTextLayer) {
        const nx = Math.max(0, Math.min(1, relX));
        const ny = Math.max(0, Math.min(1, relY));
        const next = {startX: nx, startY: ny, currX: nx, currY: ny, pointerId};
        drawStateRef.current = next;
        setDrawState(next);
        return;
      }

      brushDragRef.current = {
        pointerId,
        strokeId,
        startClientX: clientX,
        startClientY: clientY,
        lastClientX: clientX,
        lastClientY: clientY,
        moved: false,
        hasTextLayer: true,
        paintedKeys,
        paintedAny: res.painted,
      };
    },
    [eraseAtClientPoint, paintWordAtClientPoint],
  );

  const moveStroke = useCallback(
    (clientX: number, clientY: number) => {
      const brush = brushDragRef.current;
      if (brush) {
        if (
          Math.abs(clientX - brush.startClientX) > 4 ||
          Math.abs(clientY - brush.startClientY) > 4
        ) {
          brush.moved = true;
        }
        const pts = sampleLinePoints(brush.lastClientX, brush.lastClientY, clientX, clientY, 10);
        brush.lastClientX = clientX;
        brush.lastClientY = clientY;
        if (brushToolRef.current === 'eraser') {
          pts.forEach((pt) => {
            eraseAtClientPoint(pt.x, pt.y);
          });
        } else {
          pts.forEach((pt) => {
            const res = paintWordAtClientPoint(pt.x, pt.y, brush.strokeId, brush.paintedKeys);
            if (res.painted) brush.paintedAny = true;
          });
        }
        return;
      }

      const active = drawStateRef.current;
      const pageEl = wrapperRef.current;
      if (!active || !pageEl) return;
      const rect = pageEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const ny = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      const next = {...active, currX: nx, currY: ny};
      drawStateRef.current = next;
      setDrawState(next);
    },
    [eraseAtClientPoint, paintWordAtClientPoint],
  );

  const endStroke = useCallback(
    (clientX: number, clientY: number) => {
      const brush = brushDragRef.current;
      if (brush) {
        brushDragRef.current = null;
        if (!brush.moved && !brush.paintedAny && brushToolRef.current === 'brush') {
          const pageEl = wrapperRef.current;
          if (pageEl && onTapHighlight && pageHighlightsRef.current.length > 0) {
            const rect = pageEl.getBoundingClientRect();
            const relX = (clientX - rect.left) / rect.width;
            const relY = (clientY - rect.top) / rect.height;
            const hit = pageHighlightsRef.current.find((hl) =>
              hl.rects.some(
                (r) =>
                  relX >= r.x - 0.008 &&
                  relX <= r.x + r.w + 0.008 &&
                  relY >= r.y - 0.008 &&
                  relY <= r.y + r.h + 0.008,
              ),
            );
            if (hit) {
              if (hit.color !== activeColorRef.current && onRecolorHighlight) {
                onRecolorHighlight(hit.id, activeColorRef.current);
              } else {
                onTapHighlight(hit, clientX, clientY);
              }
              return;
            }
          }
          paintWordAtClientPoint(clientX, clientY, brush.strokeId, brush.paintedKeys);
        }
        return;
      }

      if (drawStateRef.current) {
        finishScannedDraw(clientX, clientY);
      }
    },
    [finishScannedDraw, onRecolorHighlight, onTapHighlight, paintWordAtClientPoint],
  );

  const [activeDragTick, setActiveDragTick] = useState(0);
  const isDrawing = drawState !== null || activeDragTick > 0;

  useEffect(() => {
    if (!isDrawing && !brushDragRef.current) return;
    const onWinMove = (e: PointerEvent) => {
      const brush = brushDragRef.current;
      const scanned = drawStateRef.current;
      if (brush && brush.pointerId === e.pointerId) {
        moveStroke(e.clientX, e.clientY);
      } else if (scanned && scanned.pointerId === e.pointerId) {
        moveStroke(e.clientX, e.clientY);
      }
    };
    const onWinUp = (e: PointerEvent) => {
      const brush = brushDragRef.current;
      const scanned = drawStateRef.current;
      if ((brush && brush.pointerId === e.pointerId) || (scanned && scanned.pointerId === e.pointerId)) {
        endStroke(e.clientX, e.clientY);
        setActiveDragTick(0);
      }
    };
    window.addEventListener('pointermove', onWinMove, {passive: true});
    window.addEventListener('pointerup', onWinUp);
    window.addEventListener('pointercancel', onWinUp);
    return () => {
      window.removeEventListener('pointermove', onWinMove);
      window.removeEventListener('pointerup', onWinUp);
      window.removeEventListener('pointercancel', onWinUp);
    };
  }, [endStroke, isDrawing, moveStroke]);

  useEffect(() => {
    if (!highlighterMode) return;
    const overlayEl = drawOverlayRef.current;
    if (!overlayEl) return;

    const onTouchStart = (e: globalThis.TouchEvent) => {
      if (e.touches.length !== 1) return;
      e.preventDefault();
      e.stopPropagation();
      const touch = e.touches[0];
      beginStroke(touch.clientX, touch.clientY, -1);
    };

    const onTouchMove = (e: globalThis.TouchEvent) => {
      const brush = brushDragRef.current;
      const scanned = drawStateRef.current;
      if ((!brush || brush.pointerId !== -1) && (!scanned || scanned.pointerId !== -1)) return;
      e.preventDefault();
      e.stopPropagation();
      const touch = e.touches[0];
      if (!touch) return;
      moveStroke(touch.clientX, touch.clientY);
    };

    const onTouchEnd = (e: globalThis.TouchEvent) => {
      const brush = brushDragRef.current;
      const scanned = drawStateRef.current;
      if ((!brush || brush.pointerId !== -1) && (!scanned || scanned.pointerId !== -1)) return;
      const touch = e.changedTouches[0];
      e.preventDefault();
      e.stopPropagation();
      endStroke(touch?.clientX ?? 0, touch?.clientY ?? 0);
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
  }, [beginStroke, endStroke, highlighterMode, moveStroke]);

  const handleDrawPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!highlighterMode) return;
    if (e.pointerType === 'touch') return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.stopPropagation();
    beginStroke(e.clientX, e.clientY, e.pointerId);
    setActiveDragTick((t) => t + 1);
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
    const textLayerEl = textLayerRef.current;
    if (!canvas) return;
    let cancelled = false;

    async function render() {
      renderTaskRef.current?.cancel();
      textLayerTaskRef.current?.cancel();
      try {
        const pdfjsLib = await getPdfJs();
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;
        const baseViewport = page.getViewport({scale: 1});
        const targetWidth = Math.max(240, maxWidth * zoom);
        const scale = Math.max(0.3, targetWidth / baseViewport.width);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const cssViewport = page.getViewport({scale});
        const renderViewport = page.getViewport({scale: scale * dpr});

        const cssW = Math.floor(cssViewport.width);
        const cssH = Math.floor(cssViewport.height);

        canvas!.width = Math.max(1, Math.floor(renderViewport.width));
        canvas!.height = Math.max(1, Math.floor(renderViewport.height));
        canvas!.style.width = `${cssW}px`;
        canvas!.style.height = `${cssH}px`;

        const ctx = canvas!.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas!.width, canvas!.height);

        const task = page.render({canvasContext: ctx, viewport: renderViewport});
        renderTaskRef.current = task;
        await task.promise;
        if (cancelled) return;

        if (textLayerEl) {
          textLayerEl.innerHTML = '';
          textLayerEl.style.setProperty('--scale-factor', String(cssViewport.scale));
          textLayerEl.style.width = `${cssW}px`;
          textLayerEl.style.height = `${cssH}px`;
          const textContent = await page.getTextContent();
          if (!cancelled && typeof pdfjsLib.renderTextLayer === 'function') {
            const textTask = pdfjsLib.renderTextLayer({
              textContentSource: textContent,
              textContent,
              container: textLayerEl,
              viewport: cssViewport,
              textDivs: [],
            });
            textLayerTaskRef.current = textTask;
            await textTask.promise.catch(() => {});
          }
        }
        page.cleanup?.();
      } catch {}
    }

    void render();
    return () => {
      cancelled = true;
      renderTaskRef.current?.cancel();
      textLayerTaskRef.current?.cancel();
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

      {/* PDF text layer for word-level brush highlighting */}
      <div ref={textLayerRef} className="reader-text-layer textLayer" />

      {/* Direct brush/eraser overlay (active when Highlighter Brush Mode is ON) */}
      {highlighterMode && (
        <div
          ref={drawOverlayRef}
          data-brush-overlay="true"
          role="presentation"
          aria-label={`Sayfa ${pageNumber} fosforlu kalem çizim alanı`}
          onPointerDown={handleDrawPointerDown}
          onClick={(e) => e.stopPropagation()}
          className="absolute inset-0 z-10 touch-none"
          style={{
            backgroundColor: 'rgba(255, 255, 255, 0.002)',
            cursor: getHighlighterCursorCss(brushTool, activeHighlightColor),
          }}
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
                  opacity: isDarkTheme && canApplyThemeFilter ? 0.42 : 0.45,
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
  brushTool: BrushToolMode;
  activeHighlightColor: HighlightColor;
  pulsedHighlightId?: string | null;
  onCreateHighlight: (
    pageNumber: number,
    text: string,
    rects: HighlightRect[],
    color: HighlightColor,
    wordIndex?: number,
    strokeId?: string,
  ) => void;
  onRecolorHighlight?: (id: string, color: HighlightColor) => void;
  onEraseHighlight: (id: string) => void;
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
  brushTool,
  activeHighlightColor,
  pulsedHighlightId,
  onCreateHighlight,
  onRecolorHighlight,
  onEraseHighlight,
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
            brushTool={brushTool}
            activeHighlightColor={activeHighlightColor}
            pulsedHighlightId={pulsedHighlightId}
            onCreateHighlight={onCreateHighlight}
            onRecolorHighlight={onRecolorHighlight}
            onEraseHighlight={onEraseHighlight}
            onTapHighlight={onTapHighlight}
            onBecomeVisible={onActivePageChange}
          />
        ))}
      </div>
    </div>
  );
}
