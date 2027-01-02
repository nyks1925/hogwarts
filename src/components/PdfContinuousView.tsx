import {useEffect, useRef, useState} from 'react';
import type {CSSProperties} from 'react';
import {getPdfJs, type PdfDocumentProxy, type PdfRenderTask, type PdfTextLayerTask} from '../lib/pdf';
import type {
  BookHighlight,
  DrawingPenType,
  DrawingStroke,
  DrawingStrokeColor,
  DrawingStrokeWidth,
  DrawingToolMode,
  ThemeMode,
} from '../types';
import {FreehandSketchLayer} from './FreehandSketchLayer';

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
  pulsedHighlightId?: string | null;
  pageStrokes: DrawingStroke[];
  drawingMode: boolean;
  drawingPenType: DrawingPenType;
  drawingColor: DrawingStrokeColor;
  drawingWidth: DrawingStrokeWidth;
  drawingToolMode: DrawingToolMode;
  onAddDrawingStroke: (pageNumber: number, stroke: DrawingStroke) => void;
  onRemoveDrawingStrokes: (pageNumber: number, ids: string[]) => void;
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
  pulsedHighlightId,
  pageStrokes,
  drawingMode,
  drawingPenType,
  drawingColor,
  drawingWidth,
  drawingToolMode,
  onAddDrawingStroke,
  onRemoveDrawingStrokes,
  onBecomeVisible,
}: PdfPageCanvasItemProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const renderTaskRef = useRef<PdfRenderTask | null>(null);
  const textLayerTaskRef = useRef<PdfTextLayerTask | null>(null);
  const [shouldRender, setShouldRender] = useState(pageNumber <= 2);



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
      data-pdf-page={pageNumber}
      className="relative mx-auto px-4 sm:px-10 py-1 shrink-0"
    >
      <div
        ref={wrapperRef}
        className={`relative mx-auto rounded-[3px] bg-white overflow-hidden shrink-0 ${
          drawingMode ? 'ring-2 ring-[var(--accent)]/45' : ''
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

      {/* PDF text layer for classic text selection */}
      <div ref={textLayerRef} className="reader-text-layer textLayer" />

        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-2 right-2.5 z-20 px-2 py-0.5 rounded-full text-[10px] font-medium tabular-nums bg-black/45 text-white/90"
        >
          {pageNumber}
        </span>
      </div>

      <FreehandSketchLayer
        active={drawingMode}
        strokes={pageStrokes}
        penType={drawingPenType}
        color={drawingColor}
        strokeWidth={drawingWidth}
        toolMode={drawingToolMode}
        isDarkSurface={isDarkTheme && canApplyThemeFilter}
        onAddStroke={(stroke) => onAddDrawingStroke(pageNumber, stroke)}
        onRemoveStrokes={(ids) => onRemoveDrawingStrokes(pageNumber, ids)}
        ariaLabel={`Sayfa ${pageNumber} serbest çizim alanı`}
      />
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
  pulsedHighlightId?: string | null;
  drawingsByLocation: Record<string, DrawingStroke[]>;
  drawingMode: boolean;
  drawingPenType: DrawingPenType;
  drawingColor: DrawingStrokeColor;
  drawingWidth: DrawingStrokeWidth;
  drawingToolMode: DrawingToolMode;
  onAddDrawingStroke: (pageNumber: number, stroke: DrawingStroke) => void;
  onRemoveDrawingStrokes: (pageNumber: number, ids: string[]) => void;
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
  pulsedHighlightId,
  drawingsByLocation,
  drawingMode,
  drawingPenType,
  drawingColor,
  drawingWidth,
  drawingToolMode,
  onAddDrawingStroke,
  onRemoveDrawingStrokes,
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
        if (!drawingMode) onToggleChrome();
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
            pulsedHighlightId={pulsedHighlightId}
            pageStrokes={drawingsByLocation[`pdf_page_${pageNumber}`] ?? []}
            drawingMode={drawingMode}
            drawingPenType={drawingPenType}
            drawingColor={drawingColor}
            drawingWidth={drawingWidth}
            drawingToolMode={drawingToolMode}
            onAddDrawingStroke={onAddDrawingStroke}
            onRemoveDrawingStrokes={onRemoveDrawingStrokes}
            onBecomeVisible={onActivePageChange}
          />
        ))}
      </div>
    </div>
  );
}
