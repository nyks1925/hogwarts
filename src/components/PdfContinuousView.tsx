import {useEffect, useRef, useState} from 'react';
import type {PdfDocumentProxy, PdfRenderTask} from '../lib/pdf';
import type {ThemeMode} from '../types';

interface PdfPageCanvasItemProps {
  pdfDoc: PdfDocumentProxy;
  pageNumber: number;
  maxWidth: number;
  zoom: number;
  theme: ThemeMode;
  canApplyThemeFilter: boolean;
  isDarkTheme: boolean;
  aspectRatio: number;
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
  onBecomeVisible,
}: PdfPageCanvasItemProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderTaskRef = useRef<PdfRenderTask | null>(null);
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
      className="relative mx-auto rounded-[3px] bg-white overflow-hidden shrink-0"
      style={{
        minWidth: `${estWidth}px`,
        minHeight: shouldRender ? undefined : `${estHeight}px`,
        boxShadow: 'var(--page-shadow)',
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
            backgroundColor: 'rgba(217, 155, 102, 0.24)',
            mixBlendMode: 'multiply',
          }}
        />
      )}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-2 right-2.5 px-2 py-0.5 rounded-full text-[10px] font-medium tabular-nums bg-black/45 text-white/90"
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
  onActivePageChange,
  onToggleChrome,
}: PdfContinuousViewProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [aspectRatio, setAspectRatio] = useState(1.414);
  const initialScrolledRef = useRef(false);

  const pageWidth = Math.max(260, Math.min(860, containerWidth - (containerWidth >= 640 ? 64 : 20)));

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
      onClick={onToggleChrome}
      className="w-full h-full overflow-y-auto overflow-x-auto px-2 sm:px-6 pt-20 pb-24"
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
            onBecomeVisible={onActivePageChange}
          />
        ))}
      </div>
    </div>
  );
}
