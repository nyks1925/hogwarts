import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {CSSProperties, FormEvent, MouseEvent, TouchEvent} from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Loader2,
  Maximize2,
  Menu,
  Minimize2,
  Minus,
  Moon,
  PenLine,
  Plus,
  RotateCcw,
  Ruler,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {
  generateAnnotationId,
  getDrawingStrokeSwatch,
  getStoredHighlightColor,
  HIGHLIGHT_COLORS,
  isDrawingInkColor,
  isHighlightColor,
  loadBookAnnotations,
  saveBookDrawingsForLocation,
  saveBookHighlights,
  saveStoredHighlightColor,
  sortAnnotationsChronological,
} from '../lib/annotationStore';
import {
  deleteBookmark,
  getBookBookmarks,
  getBookFile,
  saveBookmark,
} from '../lib/db';
import {extractNormalizedRects} from '../lib/highlights';
import {
  calculateProgressPercent,
  getPdfJs,
  type PdfDocumentProxy,
  type PdfRenderTask,
  type PdfTextLayerTask,
} from '../lib/pdf';
import {
  getStoredReaderLayout,
  resolveEffectiveColumnMode,
  saveReaderLayout,
  type ReaderLayoutSettings,
} from '../lib/readerLayoutSettings';
import type {
  BookBookmark,
  BookHighlight,
  BookMeta,
  DrawingInkColor,
  DrawingPenType,
  DrawingStroke,
  DrawingStrokeColor,
  DrawingStrokeWidth,
  DrawingToolMode,
  HighlightColor,
  HighlightRect,
  ThemeMode,
} from '../types';
import {FreehandSketchLayer} from './FreehandSketchLayer';
import {FreehandToolbar} from './FreehandToolbar';
import {FullscreenQuickDock} from './FullscreenQuickDock';
import {PdfContinuousView} from './PdfContinuousView';
import {QuotesNotesTab} from './QuotesNotesTab';
import {ReaderEdgeControls} from './ReaderEdgeControls';
import {ReaderLayoutControls} from './ReaderLayoutControls';
import {ReaderMarginOrnaments} from './ReaderMarginOrnaments';
import {ReadingRuler} from './ReadingRuler';
import {ThemeSwitcher} from './ThemeSwitcher';

interface ReaderViewProps {
  book: BookMeta;
  theme: ThemeMode;
  screenWarmth: number;
  screenDimmer: number;
  showMarginOrnaments: boolean;
  onThemeChange: (theme: ThemeMode) => void;
  onWarmthChange: (warmth: number) => void;
  onDimmerChange: (dimmer: number) => void;
  onToggleMarginOrnaments: () => void;
  onClose: () => void;
  onProgressChange: (bookId: string, currentPage: number, lastReadAt: number) => void;
  initialDrawerOpen?: boolean;
}

interface PaletteState {
  mode: 'create' | 'edit';
  x: number;
  y: number;
  placement: 'above' | 'below';
  text?: string;
  rects?: HighlightRect[];
  highlightId?: string;
  activeColor?: HighlightColor;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 2.6;
const ZOOM_STEP = 0.3;

export function ReaderView({
  book,
  theme,
  screenWarmth,
  screenDimmer,
  showMarginOrnaments,
  onThemeChange,
  onWarmthChange,
  onDimmerChange,
  onToggleMarginOrnaments,
  onClose,
  onProgressChange,
  initialDrawerOpen = false,
}: ReaderViewProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const pageFrameRef = useRef<HTMLDivElement>(null);
  const secondPageFrameRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const secondCanvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const secondTextLayerRef = useRef<HTMLDivElement>(null);
  const paletteRef = useRef<HTMLDivElement>(null);
  const pdfDocRef = useRef<PdfDocumentProxy | null>(null);
  const renderTaskRef = useRef<PdfRenderTask | null>(null);
  const secondRenderTaskRef = useRef<PdfRenderTask | null>(null);
  const textLayerTaskRef = useRef<PdfTextLayerTask | null>(null);
  const secondTextLayerTaskRef = useRef<PdfTextLayerTask | null>(null);
  const touchStartRef = useRef<{x: number; y: number; time: number} | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const selectionTimerRef = useRef<number | null>(null);
  const pulseTimerRef = useRef<number | null>(null);

  const [totalPages, setTotalPages] = useState(Math.max(1, book.totalPages));
  const [currentPage, setCurrentPage] = useState(() =>
    Math.max(1, Math.min(Math.max(1, book.totalPages), book.currentPage || 1)),
  );
  const [isLoadingDoc, setIsLoadingDoc] = useState(true);
  const [isRenderingPage, setIsRenderingPage] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [showChrome, setShowChrome] = useState(showMarginOrnaments);
  const [zoom, setZoom] = useState(1);
  const [useThemeFilter, setUseThemeFilter] = useState(true);
  const [isAaOpen, setIsAaOpen] = useState(false);
  const [layoutSettings, setLayoutSettings] = useState<ReaderLayoutSettings>(getStoredReaderLayout);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280,
  );
  const [containerSize, setContainerSize] = useState({width: 0, height: 0});
  const [scrubValue, setScrubValue] = useState<number | null>(null);
  const [isJumpingPage, setIsJumpingPage] = useState(false);
  const [jumpInput, setJumpInput] = useState('');
  const [pageFlash, setPageFlash] = useState<'prev' | 'next' | null>(null);
  const [pageDim, setPageDim] = useState<{width: number; height: number}>({width: 0, height: 0});
  const [secondPageDim, setSecondPageDim] = useState<{width: number; height: number}>({
    width: 0,
    height: 0,
  });

  const effectiveColumnMode = resolveEffectiveColumnMode(
    layoutSettings.columnMode,
    layoutSettings.flowMode,
    viewportWidth,
  );
  const isDoubleColumnActive =
    layoutSettings.flowMode === 'paginated' && effectiveColumnMode === 'double';
  const showRightSpreadPage = isDoubleColumnActive && currentPage < totalPages;

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize, {passive: true});
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    saveReaderLayout(layoutSettings);
  }, [layoutSettings]);

  const updateLayoutSettings = useCallback((patch: Partial<ReaderLayoutSettings>) => {
    setLayoutSettings((prev) => ({...prev, ...patch}));
  }, []);

  // Highlights, Freehand Drawings, Bookmarks & Drawer
  const [highlights, setHighlights] = useState<BookHighlight[]>([]);
  const [drawingsByLocation, setDrawingsByLocation] = useState<Record<string, DrawingStroke[]>>({});
  const [bookmarks, setBookmarks] = useState<BookBookmark[]>([]);
  const [activeHighlightColor, setActiveHighlightColor] = useState<HighlightColor>(
    getStoredHighlightColor,
  );
  // Unified Freehand & Highlighter Drawing Mode State
  const [drawingMode, setDrawingMode] = useState(false);
  const [drawingPenType, setDrawingPenType] = useState<DrawingPenType>('pencil');
  const [drawingColor, setDrawingColor] = useState<DrawingInkColor>('ink');
  const [drawingWidth, setDrawingWidth] = useState<DrawingStrokeWidth>(2);
  const [drawingToolMode, setDrawingToolMode] = useState<DrawingToolMode>('draw');

  const activeDrawingColor: DrawingStrokeColor =
    drawingPenType === 'marker' ? activeHighlightColor : drawingColor;
  const handleSelectDrawingColor = useCallback(
    (nextColor: DrawingStrokeColor) => {
      if (drawingPenType === 'marker') {
        if (isHighlightColor(nextColor)) {
          setActiveHighlightColor(nextColor);
        }
      } else if (isDrawingInkColor(nextColor)) {
        setDrawingColor(nextColor);
      }
    },
    [drawingPenType],
  );

  const drawingModeRef = useRef(false);
  const highlightsRef = useRef<BookHighlight[]>([]);
  const drawingsByLocationRef = useRef<Record<string, DrawingStroke[]>>({});
  const highlightsLoadedRef = useRef(false);
  const [activeDrawer, setActiveDrawer] = useState<'highlights' | 'bookmarks' | null>(
    initialDrawerOpen ? 'highlights' : null,
  );
  const [palette, setPalette] = useState<PaletteState | null>(null);
  const [pulsedHighlightId, setPulsedHighlightId] = useState<string | null>(null);

  useEffect(() => {
    drawingModeRef.current = drawingMode;
    if (drawingMode) {
      setDrawingToolMode('draw');
      setPalette(null);
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed) sel.removeAllRanges();
    }
  }, [drawingMode]);

  useEffect(() => {
    saveStoredHighlightColor(activeHighlightColor);
  }, [activeHighlightColor]);

  useEffect(() => {
    highlightsRef.current = highlights;
    if (highlightsLoadedRef.current) {
      saveBookHighlights(book.id, highlights);
    }
  }, [book.id, highlights]);

  useEffect(() => {
    drawingsByLocationRef.current = drawingsByLocation;
  }, [drawingsByLocation]);

  // Note modal & dictionary
  const [noteModal, setNoteModal] = useState<{text: string; rects: HighlightRect[]} | null>(null);
  const [noteInput, setNoteInput] = useState('');
  const [dictionaryWord, setDictionaryWord] = useState<{word: string; meaning: string} | null>(null);
  const [isSearchingDict, setIsSearchingDict] = useState(false);

  useEffect(() => {
    setActiveDrawer(initialDrawerOpen ? 'highlights' : null);
  }, [book.id, initialDrawerOpen]);

  useEffect(() => {
    let active = true;
    highlightsLoadedRef.current = false;
    async function loadData() {
      try {
        const storedBms = await getBookBookmarks(book.id).catch(() => []);
        if (active) {
          const ann = loadBookAnnotations(book.id);
          highlightsLoadedRef.current = true;
          highlightsRef.current = ann.highlights;
          drawingsByLocationRef.current = ann.drawings;
          setHighlights(ann.highlights);
          setDrawingsByLocation(ann.drawings);
          setBookmarks(storedBms);
        }
      } catch {}
    }
    void loadData();
    return () => {
      active = false;
    };
  }, [book.id]);

  useEffect(() => {
    onProgressChange(book.id, currentPage, Date.now());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book.id]);

  const currentPageHighlights = useMemo(
    () => highlights.filter((h) => h.page === currentPage),
    [highlights, currentPage],
  );
  const secondPageHighlights = useMemo(
    () => highlights.filter((h) => h.page === currentPage + 1),
    [highlights, currentPage],
  );

  const computePalettePosition = useCallback((rect: DOMRect) => {
    const paletteHalfWidth = 140;
    const paletteHeight = 52;
    const margin = 12;
    const rawCenterX = rect.left + rect.width / 2;
    const clampedX = Math.max(
      paletteHalfWidth + margin,
      Math.min(window.innerWidth - paletteHalfWidth - margin, rawCenterX),
    );
    const placement: 'above' | 'below' = rect.top > paletteHeight + 70 ? 'above' : 'below';
    const y =
      placement === 'above'
        ? Math.max(margin + paletteHeight, rect.top - 10)
        : Math.min(window.innerHeight - margin - paletteHeight, rect.bottom + 10);
    return {x: clampedX, y, placement};
  }, []);

  const clearSelectionAndPalette = useCallback(() => {
    setPalette(null);
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) sel.removeAllRanges();
  }, []);

  const triggerFlash = useCallback((direction: 'prev' | 'next') => {
    setPageFlash(direction);
    if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => setPageFlash(null), 340);
  }, []);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
      if (selectionTimerRef.current) window.clearTimeout(selectionTimerRef.current);
      if (pulseTimerRef.current) window.clearTimeout(pulseTimerRef.current);
    };
  }, []);

  // Load PDF document from IndexedDB
  useEffect(() => {
    let cancelled = false;
    async function loadDocument() {
      setIsLoadingDoc(true);
      setDocError(null);
      try {
        const buffer = await getBookFile(book.id);
        if (!buffer) throw new Error('PDF dosyası yerel depoda bulunamadı.');

        const pdfjsLib = await getPdfJs();
        const bytes = new Uint8Array(buffer.slice(0));
        const pdfDoc = await pdfjsLib.getDocument({data: bytes}).promise;

        if (cancelled) {
          await pdfDoc.destroy().catch(() => {});
          return;
        }

        pdfDocRef.current = pdfDoc;
        const pages = Math.max(1, pdfDoc.numPages);
        setTotalPages(pages);
        setCurrentPage((prev) => Math.max(1, Math.min(pages, prev)));
        setIsLoadingDoc(false);
      } catch (err) {
        if (!cancelled) {
          setDocError(err instanceof Error ? err.message : 'PDF dosyası açılırken hata oluştu.');
          setIsLoadingDoc(false);
        }
      }
    }
    void loadDocument();
    return () => {
      cancelled = true;
      renderTaskRef.current?.cancel();
      secondRenderTaskRef.current?.cancel();
      textLayerTaskRef.current?.cancel();
      secondTextLayerTaskRef.current?.cancel();
      pdfDocRef.current?.destroy().catch(() => {});
    };
  }, [book.id]);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const updateSize = () => setContainerSize({width: el.clientWidth, height: el.clientHeight});
    updateSize();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateSize);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  useEffect(() => {
    const pdfDoc = pdfDocRef.current;
    const canvas = canvasRef.current;
    const textLayerEl = textLayerRef.current;
    if (
      layoutSettings.flowMode === 'scrolled' ||
      !pdfDoc ||
      !canvas ||
      !textLayerEl ||
      isLoadingDoc ||
      containerSize.width === 0
    ) {
      return;
    }

    let cancelled = false;
    async function renderPage() {
      renderTaskRef.current?.cancel();
      secondRenderTaskRef.current?.cancel();
      textLayerTaskRef.current?.cancel();
      secondTextLayerTaskRef.current?.cancel();
      setIsRenderingPage(true);

      try {
        const pdfjsLib = await getPdfJs();
        const page = await pdfDoc!.getPage(currentPage);
        if (cancelled) return;

        const baseViewport = page.getViewport({scale: 1});
        const isDesktop = containerSize.width >= 640;
        const spreadActive = isDoubleColumnActive && currentPage < totalPages;
        const horizPad = !showMarginOrnaments ? (isDesktop ? 20 : 6) : isDesktop ? 56 : 16;
        const vertPad = !showMarginOrnaments ? (isDesktop ? 24 : 16) : isDesktop ? 168 : 156;
        const totalAvailWidth = Math.max(200, containerSize.width - horizPad);
        const availWidth = spreadActive
          ? Math.max(180, Math.floor((totalAvailWidth - 20) / 2))
          : totalAvailWidth;
        const availHeight = Math.max(240, containerSize.height - vertPad);

        const fitScale = Math.min(availWidth / baseViewport.width, availHeight / baseViewport.height);
        const displayScale = Math.max(0.25, fitScale * zoom);
        const dpr = Math.min(window.devicePixelRatio || 1, 2.25);

        const cssViewport = page.getViewport({scale: displayScale});
        const renderViewport = page.getViewport({scale: displayScale * dpr});

        const cssW = Math.max(1, Math.floor(cssViewport.width));
        const cssH = Math.max(1, Math.floor(cssViewport.height));
        setPageDim({width: cssW, height: cssH});

        canvas!.width = Math.max(1, Math.floor(renderViewport.width));
        canvas!.height = Math.max(1, Math.floor(renderViewport.height));
        canvas!.style.width = `${cssW}px`;
        canvas!.style.height = `${cssH}px`;

        const ctx = canvas!.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas!.width, canvas!.height);

        const renderTask = page.render({canvasContext: ctx, viewport: renderViewport});
        renderTaskRef.current = renderTask;
        await renderTask.promise;
        if (cancelled) return;

        textLayerEl!.innerHTML = '';
        textLayerEl!.style.setProperty('--scale-factor', String(cssViewport.scale));
        textLayerEl!.style.width = `${cssW}px`;
        textLayerEl!.style.height = `${cssH}px`;

        const textContent = await page.getTextContent();
        if (cancelled) return;

        if (typeof pdfjsLib.renderTextLayer === 'function') {
          const textTask = pdfjsLib.renderTextLayer({
            textContentSource: textContent,
            textContent,
            container: textLayerEl!,
            viewport: cssViewport,
            textDivs: [],
          });
          textLayerTaskRef.current = textTask;
          await textTask.promise.catch(() => {});
        }
        page.cleanup?.();

        // Render right-hand facing page + its text layer in double-column open-book mode
        const secondCanvas = secondCanvasRef.current;
        const secondTextLayerEl = secondTextLayerRef.current;
        if (spreadActive && secondCanvas) {
          try {
            const page2 = await pdfDoc!.getPage(currentPage + 1);
            if (!cancelled) {
              const baseVp2 = page2.getViewport({scale: 1});
              const fitScale2 = Math.min(availWidth / baseVp2.width, availHeight / baseVp2.height);
              const displayScale2 = Math.max(0.25, fitScale2 * zoom);
              const cssVp2 = page2.getViewport({scale: displayScale2});
              const renderVp2 = page2.getViewport({scale: displayScale2 * dpr});
              const cssW2 = Math.max(1, Math.floor(cssVp2.width));
              const cssH2 = Math.max(1, Math.floor(cssVp2.height));
              setSecondPageDim({width: cssW2, height: cssH2});

              secondCanvas.width = Math.max(1, Math.floor(renderVp2.width));
              secondCanvas.height = Math.max(1, Math.floor(renderVp2.height));
              secondCanvas.style.width = `${cssW2}px`;
              secondCanvas.style.height = `${cssH2}px`;

              const ctx2 = secondCanvas.getContext('2d');
              if (ctx2) {
                ctx2.fillStyle = '#FFFFFF';
                ctx2.fillRect(0, 0, secondCanvas.width, secondCanvas.height);
                const task2 = page2.render({canvasContext: ctx2, viewport: renderVp2});
                secondRenderTaskRef.current = task2;
                await task2.promise;
              }

              if (!cancelled && secondTextLayerEl) {
                secondTextLayerEl.innerHTML = '';
                secondTextLayerEl.style.setProperty('--scale-factor', String(cssVp2.scale));
                secondTextLayerEl.style.width = `${cssW2}px`;
                secondTextLayerEl.style.height = `${cssH2}px`;
                const textContent2 = await page2.getTextContent();
                if (!cancelled && typeof pdfjsLib.renderTextLayer === 'function') {
                  const textTask2 = pdfjsLib.renderTextLayer({
                    textContentSource: textContent2,
                    textContent: textContent2,
                    container: secondTextLayerEl,
                    viewport: cssVp2,
                    textDivs: [],
                  });
                  secondTextLayerTaskRef.current = textTask2;
                  await textTask2.promise.catch(() => {});
                }
              }
              page2.cleanup?.();
            }
          } catch {}
        }

        if (!cancelled) {
          setIsRenderingPage(false);
        }
      } catch {
        if (!cancelled) setIsRenderingPage(false);
      }
    }
    void renderPage();
    return () => {
      cancelled = true;
      renderTaskRef.current?.cancel();
      secondRenderTaskRef.current?.cancel();
      textLayerTaskRef.current?.cancel();
      secondTextLayerTaskRef.current?.cancel();
    };
  }, [currentPage, zoom, isLoadingDoc, containerSize, isDoubleColumnActive, layoutSettings.flowMode, totalPages, showMarginOrnaments]);

  // Listen to native text selection changes
  useEffect(() => {
    const inspectSelection = () => {
      const sel = window.getSelection();
      const textLayerEl = textLayerRef.current;
      const pageFrameEl = pageFrameRef.current;
      if (!sel || sel.isCollapsed || !textLayerEl || !pageFrameEl) {
        setPalette((prev) => (prev?.mode === 'create' ? null : prev));
        return;
      }
      const rawText = sel.toString().replace(/\s+/g, ' ').trim();
      if (!rawText) {
        setPalette((prev) => (prev?.mode === 'create' ? null : prev));
        return;
      }

      if (!textLayerEl.contains(sel.anchorNode) && !textLayerEl.contains(sel.focusNode)) {
        return;
      }

      const range = sel.getRangeAt(0);
      const pageRect = pageFrameEl.getBoundingClientRect();
      const normalizedRects = extractNormalizedRects(range, pageRect);
      if (normalizedRects.length === 0) return;

      if (drawingModeRef.current) {
        return;
      }

      const pos = computePalettePosition(range.getBoundingClientRect());
      setPalette({
        mode: 'create',
        x: pos.x,
        y: pos.y,
        placement: pos.placement,
        text: rawText,
        rects: normalizedRects,
      });
    };

    const handleSelectionChange = () => {
      if (drawingModeRef.current) return;
      if (selectionTimerRef.current) window.clearTimeout(selectionTimerRef.current);
      selectionTimerRef.current = window.setTimeout(inspectSelection, 140);
    };

    document.addEventListener('selectionchange', handleSelectionChange);
    return () => document.removeEventListener('selectionchange', handleSelectionChange);
  }, [book.id, computePalettePosition, currentPage]);

  // Unified page turn controller
  const goToPage = useCallback(
    (targetPage: number, flashDir?: 'prev' | 'next') => {
      const clamped = Math.max(1, Math.min(totalPages, targetPage));
      if (clamped !== currentPage) {
        clearSelectionAndPalette();
        setCurrentPage(clamped);
        onProgressChange(book.id, clamped, Date.now());
        if (flashDir) triggerFlash(flashDir);
        if (viewportRef.current) {
          viewportRef.current.scrollTop = 0;
          viewportRef.current.scrollLeft = 0;
        }
      }
    },
    [book.id, clearSelectionAndPalette, currentPage, onProgressChange, totalPages, triggerFlash],
  );

  const pageStep = isDoubleColumnActive ? 2 : 1;

  const goPrevPage = useCallback(() => {
    if (currentPage > 1 && !isLoadingDoc) {
      goToPage(Math.max(1, currentPage - pageStep), 'prev');
    }
  }, [currentPage, goToPage, isLoadingDoc, pageStep]);

  const goNextPage = useCallback(() => {
    if (currentPage < totalPages && !isLoadingDoc) {
      goToPage(Math.min(totalPages, currentPage + pageStep), 'next');
    }
  }, [currentPage, goToPage, isLoadingDoc, pageStep, totalPages]);

  const handleScrolledPageChange = useCallback(
    (pageNum: number) => {
      setCurrentPage((prev) => {
        if (prev === pageNum) return prev;
        onProgressChange(book.id, pageNum, Date.now());
        return pageNum;
      });
    },
    [book.id, onProgressChange],
  );

  // Keyboard arrow navigation
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable;

      if (event.key === 'Escape') {
        if (palette) clearSelectionAndPalette();
        else if (noteModal) setNoteModal(null);
        else if (dictionaryWord) setDictionaryWord(null);
        else if (isAaOpen) setIsAaOpen(false);
        else if (activeDrawer) setActiveDrawer(null);
        else if (isJumpingPage) setIsJumpingPage(false);
        else if (drawingMode) setDrawingMode(false);
        else onClose();
        return;
      }

      if (isInput || activeDrawer || noteModal || dictionaryWord) return;

      if (event.key === 'h' || event.key === 'H') {
        event.preventDefault();
        setDrawingMode((prev) => {
          if (!prev) {
            setDrawingPenType('marker');
            setDrawingToolMode('draw');
            return true;
          }
          return false;
        });
        setPalette(null);
        return;
      }

      if (layoutSettings.flowMode === 'paginated' && (event.key === 'ArrowRight' || event.key === 'PageDown' || event.key === ' ')) {
        event.preventDefault();
        goNextPage();
      } else if (layoutSettings.flowMode === 'paginated' && (event.key === 'ArrowLeft' || event.key === 'PageUp')) {
        event.preventDefault();
        goPrevPage();
      } else if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        setZoom((z) => Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2))));
      } else if (event.key === '-') {
        event.preventDefault();
        setZoom((z) => Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2))));
      } else if (event.key === '0') {
        setZoom(1);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeDrawer,
    clearSelectionAndPalette,
    dictionaryWord,
    drawingMode,
    goNextPage,
    goPrevPage,
    isAaOpen,
    isJumpingPage,
    layoutSettings.flowMode,
    noteModal,
    onClose,
    palette,
  ]);

  // Touch swipe navigation (> 50px horizontal swipe when not selecting text or drawing)
  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    if (drawingModeRef.current || zoom > 1.05 || event.touches.length !== 1) {
      touchStartRef.current = null;
      return;
    }
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) {
      touchStartRef.current = null;
      return;
    }
    touchStartRef.current = {
      x: event.touches[0].clientX,
      y: event.touches[0].clientY,
      time: Date.now(),
    };
  };

  const handleTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || zoom > 1.05 || event.changedTouches.length !== 1) return;

    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) return;

    const end = event.changedTouches[0];
    const dx = end.clientX - start.x;
    const dy = end.clientY - start.y;
    const dt = Date.now() - start.time;

    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4 && dt < 500) {
      if (dx < 0) {
        goNextPage();
      } else {
        goPrevPage();
      }
    }
  };

  // Middle click: highlight hit-test first, then Focus Mode toggle (edges are handled by z-50 ReaderEdgeControls)
  const handleViewportClick = (event: MouseEvent<HTMLDivElement>) => {
    if (docError || isLoadingDoc || activeDrawer || drawingModeRef.current) return;

    const target = event.target as Node | null;
    if (paletteRef.current && target && paletteRef.current.contains(target)) {
      return;
    }

    // Never turn page or toggle chrome while user has an active text selection
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) {
      return;
    }

    // Hit-test existing highlights (left and optional right facing page) so user can recolor or delete
    const hitCandidates: Array<{el: HTMLDivElement | null; list: BookHighlight[]}> = [
      {el: pageFrameRef.current, list: currentPageHighlights},
      ...(showRightSpreadPage
        ? [{el: secondPageFrameRef.current, list: secondPageHighlights}]
        : []),
    ];
    for (const candidate of hitCandidates) {
      const pageEl = candidate.el;
      if (!pageEl || candidate.list.length === 0) continue;
      const pageRect = pageEl.getBoundingClientRect();
      if (
        event.clientX >= pageRect.left &&
        event.clientX <= pageRect.right &&
        event.clientY >= pageRect.top &&
        event.clientY <= pageRect.bottom &&
        pageRect.width > 0 &&
        pageRect.height > 0
      ) {
        const relX = (event.clientX - pageRect.left) / pageRect.width;
        const relY = (event.clientY - pageRect.top) / pageRect.height;

        const hit = candidate.list.find((hl) =>
          hl.rects.some(
            (r) =>
              relX >= r.x - 0.006 &&
              relX <= r.x + r.w + 0.006 &&
              relY >= r.y - 0.006 &&
              relY <= r.y + r.h + 0.006,
          ),
        );

        if (hit) {
          const anchorRect = new DOMRect(event.clientX - 2, event.clientY - 10, 4, 20);
          const pos = computePalettePosition(anchorRect);
          setPalette({
            mode: 'edit',
            x: pos.x,
            y: pos.y,
            placement: pos.placement,
            highlightId: hit.id,
            activeColor: hit.color,
          });
          return;
        }
      }
    }

    if (palette) {
      setPalette(null);
      return;
    }

    if (isAaOpen) {
      setIsAaOpen(false);
      return;
    }

    if (zoom <= 1.02) {
      const ratioX = event.clientX / Math.max(window.innerWidth, 1);
      if (ratioX < 0.25) {
        goPrevPage();
        return;
      }
      if (ratioX > 0.75) {
        goNextPage();
        return;
      }
    }

    setShowChrome((v) => !v);
  };

  const handleSelectHighlightColor = useCallback(
    (
      color: HighlightColor,
      noteText?: string,
      overrideTarget?: {text: string; rects: HighlightRect[]},
    ) => {
      const targetText = overrideTarget?.text ?? (palette?.mode === 'create' ? palette.text : undefined);
      const targetRects = overrideTarget?.rects ?? (palette?.mode === 'create' ? palette.rects : undefined);
      if (targetText && targetRects) {
        const hl: BookHighlight = {
          id: generateAnnotationId('hl'),
          bookId: book.id,
          page: currentPage,
          sectionLabel: `Sayfa ${currentPage}`,
          text: targetText,
          color,
          rects: targetRects,
          note: noteText,
          createdAt: Date.now(),
        };
        setHighlights((prev) => sortAnnotationsChronological([...prev, hl]));
        setActiveHighlightColor(color);
        clearSelectionAndPalette();
        setNoteModal(null);
        setNoteInput('');
      } else if (palette?.mode === 'edit' && palette.highlightId) {
        const id = palette.highlightId;
        setHighlights((prev) => prev.map((h) => (h.id === id ? {...h, color} : h)));
        setActiveHighlightColor(color);
        setPalette(null);
      }
    },
    [book.id, clearSelectionAndPalette, currentPage, palette],
  );

  const handleUpdateHighlightNote = useCallback((id: string, note: string | undefined) => {
    setHighlights((prev) => prev.map((h) => (h.id === id ? {...h, note} : h)));
  }, []);

  const handleDeleteHighlight = useCallback(
    (id: string) => {
      setHighlights((prev) => prev.filter((h) => h.id !== id));
      if (palette?.mode === 'edit' && palette.highlightId === id) {
        setPalette(null);
      }
    },
    [palette],
  );

  // Freehand Page Sketch Handlers (persisted per PDF page in localStorage)
  const handleAddPdfDrawingStroke = useCallback(
    (pageNumber: number, stroke: DrawingStroke) => {
      const locKey = `pdf_page_${pageNumber}`;
      const existing = drawingsByLocationRef.current[locKey] ?? [];
      const nextList = [...existing, stroke];
      const nextMap = {...drawingsByLocationRef.current, [locKey]: nextList};
      drawingsByLocationRef.current = nextMap;
      setDrawingsByLocation(nextMap);
      saveBookDrawingsForLocation(book.id, locKey, nextList);
    },
    [book.id],
  );

  const handleRemovePdfDrawingStrokes = useCallback(
    (pageNumber: number, ids: string[]) => {
      if (ids.length === 0) return;
      const locKey = `pdf_page_${pageNumber}`;
      const idSet = new Set(ids);
      const existing = drawingsByLocationRef.current[locKey] ?? [];
      const nextList = existing.filter((s) => !idSet.has(s.id));
      const nextMap = {...drawingsByLocationRef.current};
      if (nextList.length === 0) {
        delete nextMap[locKey];
      } else {
        nextMap[locKey] = nextList;
      }
      drawingsByLocationRef.current = nextMap;
      setDrawingsByLocation(nextMap);
      saveBookDrawingsForLocation(book.id, locKey, nextList);
    },
    [book.id],
  );

  const handleUndoPdfDrawingStroke = useCallback(() => {
    const locKey = `pdf_page_${currentPage}`;
    const existing = drawingsByLocationRef.current[locKey] ?? [];
    if (existing.length === 0) return;
    const nextList = existing.slice(0, -1);
    const nextMap = {...drawingsByLocationRef.current};
    if (nextList.length === 0) {
      delete nextMap[locKey];
    } else {
      nextMap[locKey] = nextList;
    }
    drawingsByLocationRef.current = nextMap;
    setDrawingsByLocation(nextMap);
    saveBookDrawingsForLocation(book.id, locKey, nextList);
  }, [book.id, currentPage]);

  const handleClearPdfSketchPage = useCallback(() => {
    const locKey = `pdf_page_${currentPage}`;
    const nextMap = {...drawingsByLocationRef.current};
    delete nextMap[locKey];
    drawingsByLocationRef.current = nextMap;
    setDrawingsByLocation(nextMap);
    saveBookDrawingsForLocation(book.id, locKey, []);
  }, [book.id, currentPage]);

  const handleToggleBookmark = useCallback(async () => {
    const existing = bookmarks.find((b) => b.page === currentPage);
    if (existing) {
      setBookmarks((prev) => prev.filter((b) => b.id !== existing.id));
      await deleteBookmark(existing.id).catch(() => {});
    } else {
      const bm: BookBookmark = {
        id: `bm_${Date.now()}`,
        bookId: book.id,
        page: currentPage,
        label: `Sayfa ${currentPage}`,
        createdAt: Date.now(),
      };
      setBookmarks((prev) => [...prev, bm]);
      await saveBookmark(bm).catch(() => {});
    }
  }, [bookmarks, book.id, currentPage]);

  const handleLookupDictionary = useCallback(async () => {
    if (!palette || !palette.text) return;
    const word = palette.text.split(/\s+/)[0]?.replace(/[^a-zA-ZçğıöşüÇĞİÖŞÜ]/g, '') || palette.text;
    clearSelectionAndPalette();
    setIsSearchingDict(true);
    setDictionaryWord({word, meaning: 'Sözlük aranıyor...'});

    try {
      const resp = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word.toLowerCase())}`);
      if (!resp.ok) throw new Error('Bulunamadı');
      const data = await resp.json();
      const meaning = data[0]?.meanings?.[0]?.definitions?.[0]?.definition || 'Anlam bulunamadı.';
      setDictionaryWord({word, meaning});
    } catch {
      setDictionaryWord({
        word,
        meaning: `"${word}" için çevrimdışı sözlük tanımı bulunamadı.`,
      });
    } finally {
      setIsSearchingDict(false);
    }
  }, [clearSelectionAndPalette, palette]);

  const handleJumpSubmit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = Number.parseInt(jumpInput, 10);
    if (!Number.isNaN(parsed)) {
      goToPage(parsed);
    }
    setIsJumpingPage(false);
    setJumpInput('');
  };

  const displayedPage = scrubValue ?? currentPage;
  const progressPercent = calculateProgressPercent(displayedPage, totalPages);
  const remainingMinutes = Math.max(1, Math.round(((100 - progressPercent) / 100) * Math.max(30, totalPages * 1.2)));
  const isCurrentBookmarked = bookmarks.some((b) => b.page === currentPage);
  const isDarkTheme = theme === 'night' || theme === 'amoled' || theme === 'rednight';
  const canApplyThemeFilter = theme !== 'day' && useThemeFilter;

  useEffect(() => {
    if (isDarkTheme) {
      setUseThemeFilter(true);
    }
  }, [isDarkTheme]);

  const handleToggleFullScreenOrnaments = useCallback(() => {
    const nextShow = !showMarginOrnaments;
    onToggleMarginOrnaments();
    if (!nextShow) {
      setIsAaOpen(false);
      setShowChrome(false);
    } else {
      setShowChrome(true);
    }
  }, [onToggleMarginOrnaments, showMarginOrnaments]);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[var(--pdf-backdrop)] text-[var(--text-primary)] overflow-hidden select-none"
      role="region"
      aria-label={`${book.title} okuma ekranı`}
    >
      {/* Screen Warmth Filter Overlay */}
      {screenWarmth > 0 && (
        <div
          aria-hidden="true"
          className="absolute inset-0 z-45 pointer-events-none transition-opacity duration-200"
          style={{
            backgroundColor: 'rgba(255, 160, 40, 0.14)',
            mixBlendMode: 'multiply',
            opacity: screenWarmth / 100,
          }}
        />
      )}

      {/* Top Auto-Hiding Bar */}
      <header
        className={`absolute top-0 inset-x-0 z-[55] border-b border-[var(--border-subtle)] bg-[var(--bg-bar)] backdrop-blur-md pt-safe transition-all duration-200 ${
          showChrome ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-full pointer-events-none'
        }`}
      >
        <div className="h-[56px] px-3 sm:px-4 flex items-center justify-between gap-2 max-w-7xl mx-auto">
          <button
            type="button"
            onClick={onClose}
            aria-label="Kütüphaneye dön"
            className="inline-flex items-center gap-1.5 min-h-[40px] px-2.5 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
            <span className="hidden sm:inline text-sm font-medium">Kütüphane</span>
          </button>

          <h1 className="flex-1 text-center text-xs sm:text-sm font-semibold truncate px-2">{book.title}</h1>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleToggleBookmark()}
              title={isCurrentBookmarked ? 'Ayraç kaldır' : 'Ayraç Ekle'}
              aria-label={isCurrentBookmarked ? 'Ayraç kaldır' : 'Ayraç Ekle'}
              className={`p-2 rounded-lg transition-colors cursor-pointer ${
                isCurrentBookmarked
                  ? 'text-red-600 bg-red-500/10'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              <Bookmark className="w-5 h-5 fill-current" />
            </button>

            <button
              type="button"
              onClick={() => {
                setDrawingMode((v) => !v);
                clearSelectionAndPalette();
              }}
              aria-pressed={drawingMode}
              aria-label="Sayfa İçi Çizim Modu"
              title={
                drawingMode
                  ? 'Çizim Modunu Kapat'
                  : 'Çizim ve Fosforlu Kalem Modunu Aç'
              }
              className={`inline-flex items-center gap-1.5 min-h-[34px] px-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                drawingMode
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)] shadow-sm'
                  : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              <PenLine className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Çizim</span>
              <span
                aria-hidden="true"
                className="w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-black/20"
                style={{
                  backgroundColor: getDrawingStrokeSwatch(
                    drawingPenType,
                    activeDrawingColor,
                    isDarkTheme && canApplyThemeFilter,
                  ),
                }}
              />
            </button>

            <button
              type="button"
              onClick={() => updateLayoutSettings({rulerEnabled: !layoutSettings.rulerEnabled})}
              aria-pressed={layoutSettings.rulerEnabled}
              aria-label="Okuma Cetveli"
              title={layoutSettings.rulerEnabled ? 'Okuma Cetvelini Kapat' : 'Okuma Cetvelini Aç'}
              className={`inline-flex items-center justify-center min-h-[34px] w-[34px] rounded-lg border transition-colors cursor-pointer ${
                layoutSettings.rulerEnabled
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]'
                  : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              <Ruler className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setIsAaOpen((v) => !v)}
              aria-label="Okuma Modu ve Gece Koruması"
              title="Büyücüler için okuma modu / Gece Koruması"
              className={`inline-flex items-center gap-1.5 min-h-[34px] px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                screenDimmer > 0 || screenWarmth > 0 || isAaOpen
                  ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)]'
                  : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              {theme === 'night' || theme === 'amoled' || theme === 'rednight' ? (
                <Moon className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Sun className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="hidden sm:inline">Gece</span>
            </button>

            <button
              type="button"
              onClick={() => setIsAaOpen((v) => !v)}
              aria-label="Yazı ve Görünüm Ayarları"
              className="min-h-[34px] px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-bold cursor-pointer"
            >
              Aa
            </button>

            {!showMarginOrnaments && (
              <button
                type="button"
                onClick={handleToggleFullScreenOrnaments}
                title="Tam ekrandan çık"
                aria-label="Tam ekrandan çık"
                className="p-2 rounded-lg text-[var(--accent)] hover:bg-[var(--accent-soft)] cursor-pointer"
              >
                <Minimize2 className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveDrawer('highlights')}
              className="p-2 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer"
              title="Alıntılar, Notlar ve Ayraçlar"
              aria-label="Alıntılar, Notlar ve Ayraçlar"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {/* PDF Viewport */}
      <div
        ref={viewportRef}
        onTouchStart={layoutSettings.flowMode === 'paginated' ? handleTouchStart : undefined}
        onTouchEnd={layoutSettings.flowMode === 'paginated' ? handleTouchEnd : undefined}
        onClick={layoutSettings.flowMode === 'paginated' ? handleViewportClick : undefined}
        className={`relative flex-1 w-full h-full flex items-center justify-center ${
          layoutSettings.flowMode === 'scrolled'
            ? 'overflow-hidden'
            : zoom > 1.02
              ? 'overflow-auto'
              : 'overflow-hidden'
        }`}
      >
        {docError ? (
          <div className="max-w-sm p-6 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-center space-y-3">
            <AlertCircle className="w-8 h-8 text-[var(--danger)] mx-auto" />
            <p className="text-sm text-[var(--text-primary)]">{docError}</p>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] text-sm font-medium cursor-pointer"
            >
              Kütüphaneye Dön
            </button>
          </div>
        ) : layoutSettings.flowMode === 'scrolled' && pdfDocRef.current && !isLoadingDoc ? (
          <PdfContinuousView
            pdfDoc={pdfDocRef.current}
            totalPages={totalPages}
            initialPage={currentPage}
            containerWidth={containerSize.width || viewportWidth}
            zoom={zoom}
            theme={theme}
            canApplyThemeFilter={canApplyThemeFilter}
            isDarkTheme={isDarkTheme}
            fullScreen={!showMarginOrnaments}
            highlights={highlights}
            pulsedHighlightId={pulsedHighlightId}
            drawingsByLocation={drawingsByLocation}
            drawingMode={drawingMode}
            drawingPenType={drawingPenType}
            drawingColor={activeDrawingColor}
            drawingWidth={drawingWidth}
            drawingToolMode={drawingToolMode}
            onAddDrawingStroke={handleAddPdfDrawingStroke}
            onRemoveDrawingStrokes={handleRemovePdfDrawingStrokes}
            onActivePageChange={handleScrolledPageChange}
            onToggleChrome={() => setShowChrome((v) => !v)}
          />
        ) : (
          <div
            className={`relative flex items-center justify-center ${
              zoom > 1.02
                ? !showMarginOrnaments
                  ? 'p-3 pt-4 pb-8'
                  : 'p-8 pt-20 pb-28'
                : 'w-full h-full'
            }`}
          >
            {isLoadingDoc && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-[var(--text-secondary)]">
                <Loader2 className="w-6 h-6 animate-spin text-[var(--accent)]" />
                <p className="text-sm">Kitap açılıyor...</p>
              </div>
            )}

            <div className="relative flex items-center justify-center px-3 sm:px-12 py-2 sm:py-4">
              <div className={`relative z-20 flex items-stretch ${showRightSpreadPage ? 'gap-0' : ''}`}>
              <div
                ref={pageFrameRef}
                className={`relative rounded-[2px] bg-white transition-opacity duration-150 ${
                  isLoadingDoc ? 'opacity-0' : 'opacity-100'
                } ${drawingMode ? 'ring-2 ring-[var(--accent)]/45' : ''}`}
                style={{
                  width: pageDim.width > 0 ? `${pageDim.width}px` : undefined,
                  height: pageDim.height > 0 ? `${pageDim.height}px` : undefined,
                  isolation: 'isolate',
                  boxShadow: showRightSpreadPage
                    ? '0 14px 36px rgba(0,0,0,0.22), inset -12px 0 18px -12px rgba(0,0,0,0.28)'
                    : 'var(--page-shadow)',
                }}
              >
                <canvas
                  ref={canvasRef}
                  className="block rounded-[2px] bg-white transition-[filter] duration-200"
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
                    className="absolute inset-0 pointer-events-none rounded-[2px]"
                    style={{
                      zIndex: 1,
                      backgroundColor: 'rgba(217, 155, 102, 0.24)',
                      mixBlendMode: 'multiply',
                    }}
                  />
                )}

                <div
                  aria-hidden="true"
                  className="absolute inset-0 pointer-events-none rounded-[2px] overflow-hidden"
                  style={{
                    zIndex: 2,
                    mixBlendMode: (isDarkTheme && canApplyThemeFilter ? 'screen' : 'multiply') as CSSProperties['mixBlendMode'],
                  }}
                >
                  {currentPageHighlights.map((hl) => {
                    const isActive = palette?.mode === 'edit' && palette.highlightId === hl.id;
                    const isPulsed = pulsedHighlightId === hl.id;
                    return hl.rects.map((rect, idx) => (
                      <div
                        key={`${hl.id}_${idx}`}
                        data-color={hl.color}
                        data-active={isActive ? 'true' : undefined}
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

                <div ref={textLayerRef} className="reader-text-layer textLayer" />
              </div>

              {/* Open-book spine crease divider & right facing page */}
              {showRightSpreadPage && (
                <>
                  <div
                    aria-hidden="true"
                    className="pointer-events-none w-[2px] shrink-0 z-30"
                    style={{
                      background: isDarkTheme
                        ? 'linear-gradient(180deg, rgba(255,255,255,0.04) 0%, rgba(255,255,255,0.16) 50%, rgba(255,255,255,0.04) 100%)'
                        : 'linear-gradient(180deg, rgba(42,32,20,0.08) 0%, rgba(42,32,20,0.32) 50%, rgba(42,32,20,0.08) 100%)',
                    }}
                  />
                  <div
                    ref={secondPageFrameRef}
                    className={`relative rounded-[2px] bg-white transition-opacity duration-150 ${
                      isLoadingDoc ? 'opacity-0' : 'opacity-100'
                    } ${drawingMode ? 'ring-2 ring-[var(--accent)]/45' : ''}`}
                    style={{
                      width: secondPageDim.width > 0 ? `${secondPageDim.width}px` : undefined,
                      height: secondPageDim.height > 0 ? `${secondPageDim.height}px` : undefined,
                      isolation: 'isolate',
                      boxShadow:
                        '0 14px 36px rgba(0,0,0,0.22), inset 12px 0 18px -12px rgba(0,0,0,0.28)',
                    }}
                  >
                    <canvas
                      ref={secondCanvasRef}
                      className="block rounded-[2px] bg-white transition-[filter] duration-200"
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
                        className="absolute inset-0 pointer-events-none rounded-[2px]"
                        style={{
                          zIndex: 1,
                          backgroundColor: 'rgba(217, 155, 102, 0.24)',
                          mixBlendMode: 'multiply',
                        }}
                      />
                    )}
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 pointer-events-none rounded-[2px] overflow-hidden"
                      style={{
                        zIndex: 2,
                        mixBlendMode: (isDarkTheme && canApplyThemeFilter ? 'screen' : 'multiply') as CSSProperties['mixBlendMode'],
                      }}
                    >
                      {secondPageHighlights.map((hl) => {
                        const isActive = palette?.mode === 'edit' && palette.highlightId === hl.id;
                        const isPulsed = pulsedHighlightId === hl.id;
                        return hl.rects.map((rect, idx) => (
                          <div
                            key={`${hl.id}_${idx}`}
                            data-color={hl.color}
                            data-active={isActive ? 'true' : undefined}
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
                    <div ref={secondTextLayerRef} className="reader-text-layer textLayer" />
                  </div>
                </>
              )}
              </div>

              {!isLoadingDoc && (
                <FreehandSketchLayer
                  active={drawingMode}
                  strokes={drawingsByLocation[`pdf_page_${currentPage}`] ?? []}
                  penType={drawingPenType}
                  color={activeDrawingColor}
                  strokeWidth={drawingWidth}
                  toolMode={drawingToolMode}
                  isDarkSurface={isDarkTheme && canApplyThemeFilter}
                  onAddStroke={(stroke) => handleAddPdfDrawingStroke(currentPage, stroke)}
                  onRemoveStrokes={(ids) => handleRemovePdfDrawingStrokes(currentPage, ids)}
                  ariaLabel={`Sayfa ${currentPage} serbest çizim alanı`}
                />
              )}
            </div>

            {isRenderingPage && !isLoadingDoc && (
              <div className="pointer-events-none fixed top-16 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full bg-[var(--bg-bar)] border border-[var(--border-subtle)] backdrop-blur-sm">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)]" />
              </div>
            )}
          </div>
        )}

        {pageFlash && (
          <div
            aria-hidden="true"
            className={`pointer-events-none fixed top-1/2 -translate-y-1/2 z-40 w-12 h-12 rounded-full bg-[var(--bg-elevated)]/90 border border-[var(--border-subtle)] shadow-lg flex items-center justify-center text-[var(--text-primary)] tap-flash ${
              pageFlash === 'prev' ? 'left-4 sm:left-8' : 'right-4 sm:right-8'
            }`}
          >
            {pageFlash === 'prev' ? <ChevronLeft className="w-6 h-6" /> : <ChevronRight className="w-6 h-6" />}
          </div>
        )}
        {/* Minimal iPad-style page indicator while reading full-screen with chrome hidden */}
        {!docError && !isLoadingDoc && !showMarginOrnaments && !showChrome && (
          <div
            aria-hidden="true"
            className="pointer-events-none fixed bottom-2.5 left-1/2 -translate-x-1/2 z-30 text-[11px] font-medium tabular-nums text-[var(--text-muted)]/70"
          >
            {showRightSpreadPage ? `${displayedPage}–${displayedPage + 1}` : displayedPage} / {totalPages}
          </div>
        )}
      </div>

      {/* Low-opacity parchment ink ornaments in left/right margins (hidden in double-column mode) */}
      {!docError && !isLoadingDoc && !isDoubleColumnActive && (
        <ReaderMarginOrnaments visible={showMarginOrnaments} />
      )}

      {/* Non-blocking Reading Ruler & Focus Mask overlay */}
      {!docError && !isLoadingDoc && (
        <ReadingRuler
          enabled={layoutSettings.rulerEnabled}
          styleMode={layoutSettings.rulerStyle}
          heightLines={layoutSettings.rulerHeightLines}
          moveMode={layoutSettings.rulerMoveMode}
          onMoveModeChange={(mode) => updateLayoutSettings({rulerMoveMode: mode})}
          yPercent={layoutSettings.rulerYPercent}
          onYPercentChange={(pct) => updateLayoutSettings({rulerYPercent: pct})}
          lineHeightPx={Math.round(26 * Math.min(1.5, zoom))}
          theme={theme}
        />
      )}

      {/* Always-accessible quick dock while bars are hidden in full-screen / focus mode */}
      <FullscreenQuickDock
        visible={!showChrome && !docError && !isLoadingDoc && !activeDrawer && !noteModal && !dictionaryWord}
        isFullScreen={!showMarginOrnaments}
        isBookmarked={isCurrentBookmarked}
        isAaOpen={isAaOpen}
        onBackToLibrary={onClose}
        onToggleBookmark={() => void handleToggleBookmark()}
        onToggleAa={() => setIsAaOpen((v) => !v)}
        onOpenMenu={() => setActiveDrawer('highlights')}
        onShowBars={() => setShowChrome(true)}
        onExitFullScreen={handleToggleFullScreenOrnaments}
      />

      {/* Floating Quick Trigger for Unified Drawing & Highlighter Mode */}
      {!docError && !isLoadingDoc && !drawingMode && !activeDrawer && !noteModal && !dictionaryWord && !palette && (
        <div
          className={`fixed ${showChrome ? 'bottom-24' : 'bottom-4'} right-4 z-[54] flex items-center gap-2`}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setDrawingMode(true);
              clearSelectionAndPalette();
              setIsAaOpen(false);
            }}
            aria-label="Sayfa içi çizim modunu aç"
            title="Çizim ve Fosforlu Kalem Modunu Aç"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--bg-elevated)]/92 backdrop-blur-md border border-[var(--border-strong)] text-xs font-semibold text-[var(--text-primary)] shadow-lg hover:bg-[var(--bg-surface)] active:scale-95 transition-all cursor-pointer"
          >
            <PenLine className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
            <span>Çizim</span>
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-black/20"
              style={{
                backgroundColor: getDrawingStrokeSwatch(
                  drawingPenType,
                  activeDrawingColor,
                  isDarkTheme && canApplyThemeFilter,
                ),
              }}
            />
          </button>
        </div>
      )}

      {/* Floating Unified Drawing & Highlighter Toolbar */}
      {!docError && !isLoadingDoc && (
        <FreehandToolbar
          active={drawingMode}
          penType={drawingPenType}
          onSelectPenType={setDrawingPenType}
          color={activeDrawingColor}
          onSelectColor={handleSelectDrawingColor}
          strokeWidth={drawingWidth}
          onSelectWidth={setDrawingWidth}
          toolMode={drawingToolMode}
          onSelectToolMode={setDrawingToolMode}
          canUndo={(drawingsByLocation[`pdf_page_${currentPage}`]?.length ?? 0) > 0}
          onUndo={handleUndoPdfDrawingStroke}
          hasStrokes={(drawingsByLocation[`pdf_page_${currentPage}`]?.length ?? 0) > 0}
          onClearPage={handleClearPdfSketchPage}
          onClose={() => setDrawingMode(false)}
          bottomOffsetClass={showChrome ? 'bottom-24' : 'bottom-4'}
        />
      )}

      {/* Physical z-50 Edge Tap Strips above textLayer (hidden in Drawing Mode so page & edges stay drawable) */}
      {!docError && !isLoadingDoc && layoutSettings.flowMode === 'paginated' && !drawingMode && (
        <ReaderEdgeControls
          showChrome={showChrome}
          canGoPrev={currentPage > 1}
          canGoNext={currentPage < totalPages}
          onPrevPage={goPrevPage}
          onNextPage={goNextPage}
        />
      )}



      {/* Aa Settings Flyout (Theme, Screen Dimmer, Screen Warmth, Zoom, Page Filter) */}
      {isAaOpen && (
        <div
          className="fixed top-16 right-4 z-[60] w-80 max-w-[calc(100vw-2rem)] max-h-[calc(100dvh-5.5rem)] overflow-y-auto rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] p-5 shadow-2xl space-y-5"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
              Görünüm ve Gece Koruması
            </h2>
            <button
              type="button"
              onClick={() => setIsAaOpen(false)}
              className="p-1 rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--text-secondary)]">Okuma Modu</label>
              <ThemeSwitcher theme={theme} onChange={onThemeChange} variant="grid" />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>Ekran Karartma / Parlaklık Kısıcı</span>
                <span className="tabular-nums">%{screenDimmer}</span>
              </div>
              <input
                type="range"
                min={0}
                max={70}
                value={screenDimmer}
                onChange={(e) => onDimmerChange(Number(e.target.value))}
                className="w-full accent-[var(--accent)] cursor-pointer"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>Ekran Sıcaklığı (Kehribar)</span>
                <span className="tabular-nums">%{screenWarmth}</span>
              </div>
              <input
                type="range"
                min={0}
                max={90}
                value={screenWarmth}
                onChange={(e) => onWarmthChange(Number(e.target.value))}
                className="w-full accent-amber-500 cursor-pointer"
              />
            </div>

            {(screenDimmer > 0 || screenWarmth > 0) && (
              <button
                type="button"
                onClick={() => {
                  onDimmerChange(0);
                  onWarmthChange(0);
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Karartma ve Sıcaklığı Sıfırla</span>
              </button>
            )}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>Yakınlaştırma</span>
                <span className="tabular-nums">{Math.round(zoom * 100)}%</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2))))}
                  disabled={zoom <= MIN_ZOOM}
                  className="flex-1 py-1.5 rounded-lg bg-[var(--bg-surface)] text-xs font-bold border border-[var(--border-subtle)] cursor-pointer disabled:opacity-40 inline-flex items-center justify-center"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] text-xs font-medium border border-[var(--border-subtle)] cursor-pointer inline-flex items-center gap-1"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>Sığdır</span>
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2))))}
                  disabled={zoom >= MAX_ZOOM}
                  className="flex-1 py-1.5 rounded-lg bg-[var(--bg-surface)] text-xs font-bold border border-[var(--border-subtle)] cursor-pointer disabled:opacity-40 inline-flex items-center justify-center"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Page Layout (Single/Double Column, Paginated/Scrolled) & Reading Ruler */}
            <ReaderLayoutControls
              layout={layoutSettings}
              onChange={updateLayoutSettings}
              viewportWidth={viewportWidth}
            />

            {theme !== 'day' && (
              <button
                type="button"
                onClick={() => setUseThemeFilter((v) => !v)}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] cursor-pointer"
              >
                <span>{isDarkTheme ? 'PDF Akıllı Gece Ters Çevirme' : 'Sayfaya Tema Filtresi Uygula'}</span>
                {useThemeFilter ? <Eye className="w-4 h-4 text-[var(--accent)]" /> : <EyeOff className="w-4 h-4" />}
              </button>
            )}

            <button
              type="button"
              onClick={handleToggleFullScreenOrnaments}
              aria-pressed={!showMarginOrnaments}
              className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] cursor-pointer"
            >
              <span>
                {showMarginOrnaments
                  ? 'Kenar Süslerini Gizle (Tam Ekran)'
                  : 'Kenar Süslerini Göster'}
              </span>
              {showMarginOrnaments ? (
                <Eye className="w-4 h-4 text-[var(--accent)] shrink-0" />
              ) : (
                <EyeOff className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
              )}
            </button>
          </div>
        </div>
      )}

      {/* Floating Selection Palette (6 colors + Note + Dictionary) */}
      {palette && (
        <div
          ref={paletteRef}
          role="toolbar"
          onClick={(e) => e.stopPropagation()}
          className="fixed z-[60] max-w-[calc(100vw-1rem)] flex flex-col gap-2 px-3 py-2.5 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] shadow-2xl"
          style={{
            left: `${Math.max(150, Math.min(viewportWidth - 150, palette.x))}px`,
            top: `${palette.y}px`,
            transform: palette.placement === 'above' ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
          }}
        >
          <div className="flex items-center gap-1.5 flex-wrap justify-center">
            {HIGHLIGHT_COLORS.map((c) => {
              const isActive =
                palette.mode === 'edit'
                  ? palette.activeColor === c.id
                  : activeHighlightColor === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleSelectHighlightColor(c.id)}
                  className={`w-8 h-8 rounded-full transition-transform hover:scale-110 cursor-pointer shadow-sm ${
                    isActive ? 'ring-2 ring-offset-2 ring-[var(--accent)] ring-offset-[var(--bg-elevated)]' : ''
                  }`}
                  style={{backgroundColor: c.swatch, border: `1px solid ${c.border}`}}
                  title={`${c.label} ile çiz`}
                  aria-label={`${c.label} ile çiz`}
                />
              );
            })}
          </div>
          <div className="flex items-center justify-center gap-1.5 pt-1 border-t border-[var(--border-subtle)]">
            {palette.mode === 'create' ? (
              <>
                <button
                  type="button"
                  onClick={() => setNoteModal({text: palette.text || '', rects: palette.rects || []})}
                  className="px-3 py-1 rounded-lg text-xs font-semibold bg-[var(--accent)] text-[var(--accent-fg)] cursor-pointer whitespace-nowrap"
                >
                  Not Ekle
                </button>
                <button
                  type="button"
                  onClick={() => void handleLookupDictionary()}
                  className="px-3 py-1 rounded-lg text-xs font-semibold bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] cursor-pointer whitespace-nowrap"
                >
                  Sözlük
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (palette.highlightId) handleDeleteHighlight(palette.highlightId);
                }}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Sil</span>
              </button>
            )}
            <button
              type="button"
              onClick={clearSelectionAndPalette}
              aria-label="Kapat"
              className="p-1 rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Note Modal */}
      {noteModal && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
          onClick={() => setNoteModal(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
              Alıntıya Not Ekle
            </h2>
            <p className="text-xs text-[var(--text-secondary)] italic line-clamp-3 bg-[var(--bg-surface)] p-2.5 rounded-lg border border-[var(--border-subtle)]">
              &ldquo;{noteModal.text}&rdquo;
            </p>
            <textarea
              rows={3}
              autoFocus
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Kişisel düşüncenizi yazın..."
              className="w-full p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] focus:border-[var(--accent)]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNoteModal(null)}
                className="px-4 py-2 rounded-xl text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                Vazgeç
              </button>
              <button
                type="button"
                onClick={() => {
                  handleSelectHighlightColor(activeHighlightColor, noteInput.trim() || undefined, {
                    text: noteModal.text,
                    rects: noteModal.rects,
                  });
                }}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--accent)] text-[var(--accent-fg)] cursor-pointer"
              >
                Kaydet
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dictionary Modal */}
      {dictionaryWord && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
          onClick={() => setDictionaryWord(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-5 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[var(--accent)] capitalize">
                {dictionaryWord.word}
              </h2>
              <button
                type="button"
                onClick={() => setDictionaryWord(null)}
                className="p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isSearchingDict ? (
              <div className="py-6 text-center text-xs text-[var(--text-secondary)] flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
                <span>Sözlük aranıyor...</span>
              </div>
            ) : (
              <p className="text-sm text-[var(--text-primary)] leading-relaxed bg-[var(--bg-surface)] p-3 rounded-xl border border-[var(--border-subtle)]">
                {dictionaryWord.meaning}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Drawer */}
      {activeDrawer && (
        <div
          className="fixed inset-0 z-[70] flex justify-end bg-black/45 backdrop-blur-[2px]"
          onClick={() => setActiveDrawer(null)}
        >
          <div
            className="w-full max-w-md h-full bg-[var(--bg-elevated)] border-l border-[var(--border-subtle)] p-6 shadow-2xl flex flex-col gap-5 overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setActiveDrawer('highlights')}
                  className={`text-sm font-semibold pb-1 border-b-2 cursor-pointer ${
                    activeDrawer === 'highlights' ? 'border-[var(--accent)] text-[var(--text-primary)]' : 'border-transparent text-[var(--text-muted)]'
                  }`}
                >
                  Alıntılar & Notlar ({highlights.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveDrawer('bookmarks')}
                  className={`text-sm font-semibold pb-1 border-b-2 cursor-pointer ${
                    activeDrawer === 'bookmarks' ? 'border-[var(--accent)] text-[var(--text-primary)]' : 'border-transparent text-[var(--text-muted)]'
                  }`}
                >
                  Ayraçlar ({bookmarks.length})
                </button>
              </div>
              <button
                type="button"
                onClick={() => setActiveDrawer(null)}
                className="p-1 rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3">
              {activeDrawer === 'highlights' && (
                <QuotesNotesTab
                  bookTitle={book.title}
                  highlights={highlights}
                  onNavigateToHighlight={(h) => {
                    setActiveDrawer(null);
                    goToPage(h.page || 1);
                    setPulsedHighlightId(h.id);
                    if (pulseTimerRef.current) window.clearTimeout(pulseTimerRef.current);
                    pulseTimerRef.current = window.setTimeout(() => setPulsedHighlightId(null), 2000);
                  }}
                  onUpdateNote={handleUpdateHighlightNote}
                  onDeleteHighlight={(h) => handleDeleteHighlight(h.id)}
                />
              )}

              {activeDrawer === 'bookmarks' && (
                bookmarks.length === 0 ? (
                  <p className="text-sm text-[var(--text-secondary)] text-center py-12">Henüz eklenmiş sayfa ayracı yok.</p>
                ) : (
                  bookmarks.map((bm) => (
                    <div key={bm.id} className="flex items-center justify-between p-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveDrawer(null);
                          if (bm.page) goToPage(bm.page);
                        }}
                        className="text-sm font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                      >
                        {bm.label}
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteBookmark(bm.id).then(() => setBookmarks((prev) => prev.filter((b) => b.id !== bm.id)))}
                        className="p-1 text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))
                )
              )}
            </div>
          </div>
        </div>
      )}

      {/* Subtle always-visible mini progress bar in Focus Mode */}
      {!showChrome && !docError && (
        <div
          aria-hidden="true"
          className="fixed bottom-0 inset-x-0 h-[3px] bg-[var(--bg-track)]/45 z-20 pointer-events-none"
        >
          <div
            className="h-full bg-[var(--accent)]/75 transition-all duration-200"
            style={{width: `${progressPercent}%`}}
          />
        </div>
      )}

      {/* Kindle Footer Bar with Prev / Slider / Next */}
      <footer
        className={`absolute bottom-0 inset-x-0 z-[53] border-t border-[var(--border-subtle)] bg-[var(--bg-bar)] backdrop-blur-md pb-safe transition-all duration-200 ${
          showChrome ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-full pointer-events-none'
        }`}
      >
        <div className="max-w-3xl mx-auto px-3 sm:px-5 py-2 flex flex-col gap-1.5">
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={goPrevPage}
              disabled={currentPage <= 1 || isLoadingDoc}
              aria-label="Önceki sayfa"
              className="inline-flex items-center gap-1 min-h-[38px] px-2.5 sm:px-3 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-primary)] disabled:opacity-35 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-default transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5 shrink-0" />
              <span>Önceki</span>
            </button>

            <input
              type="range"
              min={1}
              max={totalPages}
              value={displayedPage}
              aria-label="Sayfa ilerleme çubuğu"
              onChange={(e) => setScrubValue(Number(e.target.value))}
              onMouseUp={(e) => {
                goToPage(Number(e.currentTarget.value));
                setScrubValue(null);
              }}
              onTouchEnd={(e) => {
                goToPage(Number(e.currentTarget.value));
                setScrubValue(null);
              }}
              onKeyUp={(e) => {
                goToPage(Number(e.currentTarget.value));
                setScrubValue(null);
              }}
              className="reader-scrubber flex-1 cursor-pointer"
            />

            <button
              type="button"
              onClick={goNextPage}
              disabled={currentPage >= totalPages || isLoadingDoc}
              aria-label="Sonraki sayfa"
              className="inline-flex items-center gap-1 min-h-[38px] px-2.5 sm:px-3 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-primary)] disabled:opacity-35 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-default transition-colors"
            >
              <span>Sonraki</span>
              <ChevronRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)] tabular-nums">
            <span className="truncate">Kitabın bitmesine tahmini {remainingMinutes} dk kaldı</span>
            {isJumpingPage ? (
              <form onSubmit={handleJumpSubmit} className="inline-flex items-center gap-1 shrink-0">
                <input
                  type="number"
                  min={1}
                  max={totalPages}
                  value={jumpInput}
                  onChange={(e) => setJumpInput(e.target.value)}
                  autoFocus
                  className="w-14 px-1.5 py-0.5 text-center text-xs rounded bg-[var(--bg-elevated)] border border-[var(--accent)] text-[var(--text-primary)]"
                />
                <button
                  type="submit"
                  className="px-2 py-0.5 rounded bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-semibold cursor-pointer"
                >
                  Git
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setJumpInput(String(currentPage));
                  setIsJumpingPage(true);
                }}
                className="font-semibold text-[var(--text-primary)] hover:text-[var(--accent)] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sayfa {showRightSpreadPage && scrubValue === null ? `${displayedPage}–${displayedPage + 1}` : displayedPage} / {totalPages} • %{progressPercent}
              </button>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
