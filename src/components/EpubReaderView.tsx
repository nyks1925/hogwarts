import {useCallback, useEffect, useRef, useState} from 'react';
import type {TouchEvent} from 'react';
import {
  AlignJustify,
  AlignLeft,
  AlertCircle,
  ArrowLeft,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Eraser,
  Eye,
  EyeOff,
  Highlighter,
  Loader2,
  Menu,
  Moon,
  RotateCcw,
  Ruler,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {
  deleteBookmark,
  deleteHighlight,
  getBookBookmarks,
  getBookFile,
  getHighlightsByBook,
  saveBookmark,
  saveHighlight,
  updateHighlightColor,
} from '../lib/db';
import {getEpubLib} from '../lib/epub';
import {
  clearPenPreviewRects,
  ensureEpubHighlightStyles,
  eraseMarksAtPoint,
  paintHighlightFromRange,
  paintStoredHighlightInIframe,
  removeHighlightFromIframe,
  resolveWordAtPoint,
  updateHighlightColorInIframe,
} from '../lib/epubHighlightDom';
import {
  buildEpubIframeOverrideCss,
  DEFAULT_EPUB_SETTINGS,
  EPUB_ALIGN_OPTIONS,
  EPUB_FONT_OPTIONS,
  EPUB_LINE_HEIGHT_OPTIONS,
  EPUB_MARGIN_OPTIONS,
  EPUB_THEME_PALETTES,
  getStoredEpubSettings,
  KINDLE_QUICK_THEMES,
  saveEpubSettings,
  type EpubAlignId,
  type EpubFontId,
  type EpubLineHeight,
  type EpubMarginId,
  type EpubSettings,
} from '../lib/epubSettings';
import {
  generateHighlightId,
  getHighlightColorLabel,
  getHighlighterCursorCss,
  getHighlightSwatch,
  getStoredBrushTool,
  getStoredHighlightColor,
  HIGHLIGHT_COLORS,
  loadHighlightsFromLocalStorage,
  mergeHighlightsById,
  QUICK_BRUSH_COLORS,
  saveHighlightsToLocalStorage,
  saveStoredBrushTool,
  saveStoredHighlightColor,
} from '../lib/highlights';
import {sampleLinePoints} from '../lib/pdfWordBrush';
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
  BrushToolMode,
  HighlightColor,
  ThemeMode,
} from '../types';
import {HighlighterPenBar} from './HighlighterPenBar';
import {emitLumosSpark} from './LumosTouchSpark';
import {ReaderEdgeControls} from './ReaderEdgeControls';
import {ReaderLayoutControls} from './ReaderLayoutControls';
import {ReaderMarginOrnaments} from './ReaderMarginOrnaments';
import {ReadingRuler} from './ReadingRuler';
import {ThemeSwitcher} from './ThemeSwitcher';

interface EpubReaderViewProps {
  book: BookMeta;
  theme: ThemeMode;
  screenWarmth: number; // 0 to 100 amber filter
  screenDimmer: number; // 0 to 70 screen brightness dimmer
  showMarginOrnaments: boolean;
  onThemeChange: (theme: ThemeMode) => void;
  onWarmthChange: (warmth: number) => void;
  onDimmerChange: (dimmer: number) => void;
  onToggleMarginOrnaments: () => void;
  onClose: () => void;
  onProgressChange: (bookId: string, currentPage: number, lastReadAt: number, cfi?: string) => void;
  initialDrawerOpen?: boolean;
}

interface SelectionPopupState {
  x: number;
  y: number;
  placement: 'above' | 'below';
  text: string;
  cfiRange: string;
}

export function EpubReaderView({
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
}: EpubReaderViewProps) {
  const viewerRef = useRef<HTMLDivElement>(null);
  const bookRef = useRef<any>(null);
  const renditionRef = useRef<any>(null);
  const activeContentsRef = useRef<Set<any>>(new Set());
  const touchStartRef = useRef<{x: number; y: number; time: number} | null>(null);
  const flashTimerRef = useRef<number | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showChrome, setShowChrome] = useState(showMarginOrnaments);
  const [progressPercent, setProgressPercent] = useState(() =>
    book.totalPages > 1 ? Math.min(100, Math.round(((book.currentPage || 1) / book.totalPages) * 100)) : 0,
  );
  const [locationsReady, setLocationsReady] = useState(false);
  const [currentCfi, setCurrentCfi] = useState<string>(book.currentCfi || '');
  const [totalPages] = useState(Math.max(1, book.totalPages));
  const [pageFlash, setPageFlash] = useState<'prev' | 'next' | null>(null);

  // Settings & Drawers (persisted in localStorage)
  const [epubSettings, setEpubSettings] = useState<EpubSettings>(getStoredEpubSettings);
  const [layoutSettings, setLayoutSettings] = useState<ReaderLayoutSettings>(getStoredReaderLayout);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280,
  );
  const [rulerExternalY, setRulerExternalY] = useState<number | null>(null);
  const [isAaOpen, setIsAaOpen] = useState(false);
  const [aaTab, setAaTab] = useState<'typography' | 'night'>('typography');
  const [activeDrawer, setActiveDrawer] = useState<'toc' | 'highlights' | 'bookmarks' | null>(
    initialDrawerOpen ? 'highlights' : null,
  );
  const epubSettingsRef = useRef<EpubSettings>(epubSettings);
  const themeRef = useRef<ThemeMode>(theme);
  const currentCfiRef = useRef<string>(book.currentCfi || '');
  const highlightsRef = useRef<BookHighlight[]>([]);
  const layoutSettingsRef = useRef<ReaderLayoutSettings>(layoutSettings);
  const rulerRafRef = useRef<number | null>(null);
  const rulerLastYRef = useRef<number | null>(null);
  const [bookReadyTick, setBookReadyTick] = useState(0);

  const effectiveColumnMode = resolveEffectiveColumnMode(
    layoutSettings.columnMode,
    layoutSettings.flowMode,
    viewportWidth,
  );
  const isDoubleColumnActive =
    layoutSettings.flowMode === 'paginated' && effectiveColumnMode === 'double';

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize, {passive: true});
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    epubSettingsRef.current = epubSettings;
    saveEpubSettings(epubSettings);
  }, [epubSettings]);

  useEffect(() => {
    layoutSettingsRef.current = layoutSettings;
    saveReaderLayout(layoutSettings);
  }, [layoutSettings]);

  useEffect(() => {
    themeRef.current = theme;
    const isDarkNow = theme === 'night' || theme === 'amoled' || theme === 'rednight';
    activeContentsRef.current.forEach((contents) => {
      ensureEpubHighlightStyles(contents?.document as Document | undefined, isDarkNow);
    });
  }, [theme]);

  useEffect(() => {
    currentCfiRef.current = currentCfi;
  }, [currentCfi]);

  const updateEpubSettings = useCallback((patch: Partial<EpubSettings>) => {
    setEpubSettings((prev) => ({...prev, ...patch}));
  }, []);

  const updateLayoutSettings = useCallback((patch: Partial<ReaderLayoutSettings>) => {
    setLayoutSettings((prev) => ({...prev, ...patch}));
  }, []);

  // Cleanup pending rAF for iframe mouse forwarding
  useEffect(() => {
    return () => {
      if (rulerRafRef.current !== null) window.cancelAnimationFrame(rulerRafRef.current);
    };
  }, []);

  // Highlights, Notes & Bookmarks
  const [highlights, setHighlights] = useState<BookHighlight[]>([]);
  const [bookmarks, setBookmarks] = useState<BookBookmark[]>([]);
  const [toc, setToc] = useState<Array<{label: string; href: string}>>([]);
  const [selectionPopup, setSelectionPopup] = useState<SelectionPopupState | null>(null);
  const [highlighterMode, setHighlighterMode] = useState(false);
  const [brushTool, setBrushTool] = useState<BrushToolMode>(getStoredBrushTool);
  const [activeHighlightColor, setActiveHighlightColor] = useState<HighlightColor>(
    getStoredHighlightColor,
  );
  const [highlightToast, setHighlightToast] = useState<string | null>(null);
  const [undoHighlights, setUndoHighlights] = useState<BookHighlight[]>([]);
  const [editHighlightPopup, setEditHighlightPopup] = useState<{
    x: number;
    y: number;
    placement: 'above' | 'below';
    highlight: BookHighlight;
  } | null>(null);
  const highlightToastTimerRef = useRef<number | null>(null);
  const highlighterModeRef = useRef(false);
  const brushToolRef = useRef<BrushToolMode>(brushTool);
  const activeHighlightColorRef = useRef<HighlightColor>(activeHighlightColor);
  const highlightsLoadedRef = useRef(false);
  const lastSelectedAtRef = useRef(0);
  const pendingSelectionRangeRef = useRef<{doc: Document; range: Range} | null>(null);

  const syncIframeBrushStyles = useCallback(
    (doc: Document | undefined) => {
      if (!doc) return;
      const modeVal = highlighterModeRef.current ? 'on' : 'off';
      const toolVal = brushToolRef.current;
      if (doc.documentElement) {
        doc.documentElement.dataset.highlighterMode = modeVal;
        doc.documentElement.dataset.highlighterTool = toolVal;
      }
      if (doc.body) {
        doc.body.dataset.highlighterMode = modeVal;
        doc.body.dataset.highlighterTool = toolVal;
      }
      const cursorStyle = doc.getElementById('sayfa-brush-cursor-dynamic') as HTMLStyleElement | null;
      if (cursorStyle) {
        const brushCursor = getHighlighterCursorCss('brush', activeHighlightColorRef.current);
        const eraserCursor = getHighlighterCursorCss('eraser', activeHighlightColorRef.current);
        cursorStyle.textContent = `
          html[data-highlighter-mode="on"][data-highlighter-tool="brush"],
          html[data-highlighter-mode="on"][data-highlighter-tool="brush"] *,
          body[data-highlighter-mode="on"][data-highlighter-tool="brush"],
          body[data-highlighter-mode="on"][data-highlighter-tool="brush"] * {
            cursor: ${brushCursor} !important;
          }
          html[data-highlighter-mode="on"][data-highlighter-tool="eraser"],
          html[data-highlighter-mode="on"][data-highlighter-tool="eraser"] *,
          body[data-highlighter-mode="on"][data-highlighter-tool="eraser"],
          body[data-highlighter-mode="on"][data-highlighter-tool="eraser"] * {
            cursor: ${eraserCursor} !important;
          }
          body[data-highlighter-mode="on"] a,
          body[data-highlighter-mode="on"] button {
            cursor: pointer !important;
          }
        `;
      }
    },
    [],
  );

  useEffect(() => {
    highlighterModeRef.current = highlighterMode;
    if (highlighterMode) {
      brushToolRef.current = 'brush';
      setBrushTool('brush');
    }
    activeContentsRef.current.forEach((contents) => {
      const doc = contents?.document as Document | undefined;
      if (!doc) return;
      syncIframeBrushStyles(doc);
      if (!highlighterMode) {
        clearPenPreviewRects(doc);
      }
    });
  }, [highlighterMode, syncIframeBrushStyles]);

  useEffect(() => {
    brushToolRef.current = brushTool;
    saveStoredBrushTool(brushTool);
    activeContentsRef.current.forEach((contents) => {
      syncIframeBrushStyles(contents?.document as Document | undefined);
    });
  }, [brushTool, syncIframeBrushStyles]);

  useEffect(() => {
    activeHighlightColorRef.current = activeHighlightColor;
    saveStoredHighlightColor(activeHighlightColor);
    activeContentsRef.current.forEach((contents) => {
      syncIframeBrushStyles(contents?.document as Document | undefined);
    });
  }, [activeHighlightColor, syncIframeBrushStyles]);

  useEffect(() => {
    return () => {
      if (highlightToastTimerRef.current) window.clearTimeout(highlightToastTimerRef.current);
    };
  }, []);

  const showHighlightToast = useCallback((color: HighlightColor | 'erased') => {
    setHighlightToast(
      color === 'erased' ? 'Boya silindi' : `${getHighlightColorLabel(color)} ile boyandı`,
    );
    if (highlightToastTimerRef.current) window.clearTimeout(highlightToastTimerRef.current);
    highlightToastTimerRef.current = window.setTimeout(() => setHighlightToast(null), 1500);
  }, []);

  // Note Modal & Dictionary Popup
  const [noteModal, setNoteModal] = useState<{text: string; cfiRange: string} | null>(null);
  const [noteInput, setNoteInput] = useState('');
  const [dictionaryWord, setDictionaryWord] = useState<{word: string; meaning: string} | null>(null);
  const [isSearchingDict, setIsSearchingDict] = useState(false);

  useEffect(() => {
    setActiveDrawer(initialDrawerOpen ? 'highlights' : null);
  }, [book.id, initialDrawerOpen]);

  const triggerFlash = useCallback((direction: 'prev' | 'next') => {
    setPageFlash(direction);
    if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => setPageFlash(null), 340);
  }, []);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    };
  }, []);

  const clearIframeSelection = useCallback(() => {
    setSelectionPopup(null);
    pendingSelectionRangeRef.current = null;
    try {
      window.getSelection()?.removeAllRanges();
    } catch {}
    activeContentsRef.current.forEach((contents) => {
      try {
        contents?.window?.getSelection()?.removeAllRanges();
      } catch {}
    });
  }, []);

  // Unified EPUB page turn controller
  const goPrevPage = useCallback(() => {
    if (isLoading || error || !renditionRef.current) return;
    clearIframeSelection();
    setIsAaOpen(false);
    triggerFlash('prev');
    void renditionRef.current.prev();
  }, [clearIframeSelection, error, isLoading, triggerFlash]);

  const goNextPage = useCallback(() => {
    if (isLoading || error || !renditionRef.current) return;
    clearIframeSelection();
    setIsAaOpen(false);
    triggerFlash('next');
    void renditionRef.current.next();
  }, [clearIframeSelection, error, isLoading, triggerFlash]);

  // Refs so EPUB iframe hooks always access latest handlers without stale closures
  const goPrevRef = useRef(goPrevPage);
  const goNextRef = useRef(goNextPage);
  const toggleChromeRef = useRef(() => setShowChrome((v) => !v));
  const toggleHighlighterRef = useRef(() => {
    setHighlighterMode((v) => !v);
    clearIframeSelection();
  });
  const createQuickHighlightRef = useRef<
    ((color: HighlightColor, text: string, cfiRange: string) => Promise<void>) | null
  >(null);
  const isBlockedRef = useRef(false);
  const isAaOpenRef = useRef(false);
  const onProgressRef = useRef(onProgressChange);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    goPrevRef.current = goPrevPage;
  }, [goPrevPage]);

  useEffect(() => {
    goNextRef.current = goNextPage;
  }, [goNextPage]);

  useEffect(() => {
    onProgressRef.current = onProgressChange;
  }, [onProgressChange]);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    isBlockedRef.current = Boolean(activeDrawer || noteModal || dictionaryWord);
    isAaOpenRef.current = isAaOpen;
  }, [activeDrawer, dictionaryWord, isAaOpen, noteModal]);

  const injectOverrideIntoDocument = useCallback(
    (doc: Document | undefined, currentTheme: ThemeMode, settings: EpubSettings) => {
      if (!doc?.head) return;
      const styleId = 'kindle-typography-override';
      let styleEl = doc.getElementById(styleId) as HTMLStyleElement | null;
      if (!styleEl) {
        styleEl = doc.createElement('style');
        styleEl.id = styleId;
        doc.head.appendChild(styleEl);
      }
      styleEl.textContent = buildEpubIframeOverrideCss(currentTheme, settings);
    },
    [],
  );

  const applyRenditionStyles = useCallback(
    (rendition: any, currentTheme: ThemeMode, settings: EpubSettings) => {
      if (!rendition) return;

      const palette = EPUB_THEME_PALETTES[currentTheme] ?? EPUB_THEME_PALETTES.sepia;
      const font =
        EPUB_FONT_OPTIONS.find((f) => f.id === settings.fontFamily) ?? EPUB_FONT_OPTIONS[0];
      const margin =
        EPUB_MARGIN_OPTIONS.find((m) => m.id === settings.margin) ?? EPUB_MARGIN_OPTIONS[1];

      // Register rules for newly rendered chapters
      rendition.themes.default({
        html: {
          background: `${palette.bg} !important`,
        },
        body: {
          background: `${palette.bg} !important`,
          color: `${palette.fg} !important`,
          'font-size': `${settings.fontSize}px !important`,
          'font-family': `${font.cssStack} !important`,
          'line-height': `${settings.lineHeight} !important`,
          'text-align': `${settings.textAlign} !important`,
          padding: `${margin.paddingVertical} ${margin.paddingHorizontal} !important`,
        },
        'p, div, span, li, blockquote, h1, h2, h3, h4, h5, h6': {
          color: `${palette.fg} !important`,
          'font-family': `${font.cssStack} !important`,
          'line-height': `${settings.lineHeight} !important`,
        },
        'p, div, li, blockquote': {
          'text-align': `${settings.textAlign} !important`,
        },
        a: {
          color: `${palette.link} !important`,
        },
      });

      // Immediately inject into every currently mounted iframe without reloading or losing location
      activeContentsRef.current.forEach((contents) => {
        injectOverrideIntoDocument(contents?.document, currentTheme, settings);
      });
    },
    [injectOverrideIntoDocument],
  );

  // Load book & highlights from IndexedDB and wire iframe hooks
  useEffect(() => {
    let active = true;
    const contentSet = activeContentsRef.current;

    async function load() {
      setIsLoading(true);
      setLocationsReady(false);
      setError(null);
      highlightsLoadedRef.current = false;

      try {
        const [buffer, storedDbHighlights, storedBookmarks] = await Promise.all([
          getBookFile(book.id),
          getHighlightsByBook(book.id),
          getBookBookmarks(book.id),
        ]);
        if (!active) return;
        if (!buffer) {
          throw new Error('EPUB dosyası yerel depoda bulunamadı.');
        }

        const localHighlights = loadHighlightsFromLocalStorage(book.id);
        const mergedHighlights = mergeHighlightsById(localHighlights, storedDbHighlights);
        saveHighlightsToLocalStorage(book.id, mergedHighlights);
        // Backfill IndexedDB if localStorage had highlights not yet in IndexedDB
        const dbIds = new Set(storedDbHighlights.map((h) => h.id));
        for (const h of mergedHighlights) {
          if (!dbIds.has(h.id)) {
            void saveHighlight(h).catch(() => {});
          }
        }

        highlightsLoadedRef.current = true;
        setHighlights(mergedHighlights);
        highlightsRef.current = mergedHighlights;
        setBookmarks(storedBookmarks);

        const ePub = await getEpubLib();
        if (!active) return;
        const bookInstance = ePub(buffer.slice(0));
        bookRef.current = bookInstance;
        await bookInstance.ready;

        if (!active || !viewerRef.current) {
          try {
            bookInstance.destroy?.();
          } catch {}
          return;
        }

        const navigation = await bookInstance.loaded.navigation;
        if (active && navigation?.toc) {
          setToc(navigation.toc);
        }

        if (active) {
          setBookReadyTick((t) => t + 1);
        }

        // Generate locations asynchronously so progress slider works without blocking initial render
        void bookInstance.locations
          .generate(1200)
          .then(() => {
            if (!active) return;
            setLocationsReady(true);
            const current = renditionRef.current?.currentLocation?.();
            const cfi = current?.start?.cfi;
            if (cfi) {
              const pct = bookInstance.locations.percentageFromCfi(cfi);
              if (typeof pct === 'number' && Number.isFinite(pct)) {
                setProgressPercent(Math.max(0, Math.min(100, Math.round(pct * 100))));
              }
            }
          })
          .catch(() => {});
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'EPUB kitap yüklenemedi.');
          setIsLoading(false);
        }
      }
    }

    void load();

    return () => {
      active = false;
      contentSet.clear();
      try {
        renditionRef.current?.destroy?.();
      } catch {}
      renditionRef.current = null;
      try {
        bookRef.current?.destroy?.();
      } catch {}
      bookRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book.id]);

  useEffect(() => {
    highlightsRef.current = highlights;
    if (highlightsLoadedRef.current) {
      saveHighlightsToLocalStorage(book.id, highlights);
    }
  }, [book.id, highlights]);

  // Mount or cleanly remount ONLY the rendition when flowMode or effectiveColumnMode changes
  useEffect(() => {
    const bookInstance = bookRef.current;
    const container = viewerRef.current;
    if (bookReadyTick === 0 || !bookInstance || !container) return;

    let active = true;
    const contentSet = activeContentsRef.current;
    const targetCfi = currentCfiRef.current || book.currentCfi || undefined;

    // Clear previous rendition cleanly
    if (renditionRef.current) {
      try {
        const loc = renditionRef.current.currentLocation?.();
        if (loc?.start?.cfi) {
          currentCfiRef.current = loc.start.cfi;
        }
      } catch {}
      try {
        renditionRef.current.destroy?.();
      } catch {}
      renditionRef.current = null;
    }
    contentSet.clear();
    container.innerHTML = '';

    const isScrolled = layoutSettings.flowMode === 'scrolled';
    const rendition = bookInstance.renderTo(container, {
      width: '100%',
      height: '100%',
      flow: isScrolled ? 'scrolled-doc' : 'paginated',
      manager: isScrolled ? 'continuous' : 'default',
      spread: !isScrolled && effectiveColumnMode === 'double' ? 'always' : 'none',
    });
    renditionRef.current = rendition;

    applyRenditionStyles(rendition, themeRef.current, epubSettingsRef.current);

    rendition.hooks.content.register((contents: any) => {
      contentSet.add(contents);
      const doc = contents?.document as Document | undefined;
      const win = contents?.window as Window | undefined;
      if (!doc || !win) return;

      injectOverrideIntoDocument(doc, themeRef.current, epubSettingsRef.current);

      // Paint stored inline <mark> highlights directly inside this chapter iframe
      const isDarkOnLoad =
        themeRef.current === 'night' ||
        themeRef.current === 'amoled' ||
        themeRef.current === 'rednight';
      ensureEpubHighlightStyles(doc, isDarkOnLoad);
      for (const hl of highlightsRef.current) {
        paintStoredHighlightInIframe(doc, contents, hl, isDarkOnLoad);
      }

      const cursorStyleId = 'sayfa-wand-cursor-style';
      if (!doc.getElementById(cursorStyleId)) {
        const styleEl = doc.createElement('style');
        styleEl.id = cursorStyleId;
        styleEl.textContent = `
          @media (hover: hover) and (pointer: fine) {
            html, body {
              cursor: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'%3E%3Ccircle cx='8' cy='8' r='5' fill='%23D4AF37' fill-opacity='0.22'/%3E%3Cpath d='M8 1L9.7 6.3L15 8L9.7 9.7L8 15L6.3 9.7L1 8L6.3 6.3Z' fill='%23FFF5CC' stroke='%239A7214' stroke-width='0.9'/%3E%3Cpath d='M19 14L19.8 16.2L22 17L19.8 17.8L19 20L18.2 17.8L16 17L18.2 16.2Z' fill='%23F3D37A' stroke='%239A7214' stroke-width='0.5'/%3E%3Ccircle cx='14' cy='22' r='1.3' fill='%23E7C97B'/%3E%3C/svg%3E") 8 8, auto;
            }
            a, button, [role="button"] {
              cursor: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'%3E%3Ccircle cx='9' cy='9' r='7.5' fill='%23F6D365' fill-opacity='0.45'/%3E%3Cpath d='M9 1L11.2 6.8L17 9L11.2 11.2L9 17L6.8 11.2L1 9L6.8 6.8Z' fill='%23FFF9DC' stroke='%23B8860B' stroke-width='0.9'/%3E%3Cpath d='M22 14L23.1 16.9L26 18L23.1 19.1L22 22L20.9 19.1L18 18L20.9 16.9Z' fill='%23F5D76E' stroke='%239A7214' stroke-width='0.5'/%3E%3Ccircle cx='15' cy='24' r='1.6' fill='%23FFF3C4'/%3E%3Ccircle cx='24' cy='7' r='1.2' fill='%23F3D37A'/%3E%3C/svg%3E") 9 9, pointer;
            }
          }
          html[data-highlighter-mode="on"],
          html[data-highlighter-mode="on"] *,
          body[data-highlighter-mode="on"],
          body[data-highlighter-mode="on"] * {
            touch-action: none !important;
            user-select: none !important;
            -webkit-user-select: none !important;
            -webkit-touch-callout: none !important;
          }
        `;
        doc.head?.appendChild(styleEl);
      }
      if (!doc.getElementById('sayfa-brush-cursor-dynamic') && doc.head) {
        const dynStyle = doc.createElement('style');
        dynStyle.id = 'sayfa-brush-cursor-dynamic';
        doc.head.appendChild(dynStyle);
      }
      syncIframeBrushStyles(doc);

      let iframeTouchStart: {x: number; y: number; time: number} | null = null;
      let lastTouchMoved = false;
      let lastPenHandledAt = 0;
      let penDrag: {
        kind: 'pointer' | 'touch';
        id: number;
        startX: number;
        startY: number;
        currX: number;
        currY: number;
        moved: boolean;
        strokeId: string;
        paintedAny: boolean;
        erasedAny: boolean;
        targetEl: HTMLElement | null;
      } | null = null;

      const eraseAtPoint = (x: number, y: number): boolean => {
        const erasedIds = eraseMarksAtPoint(doc, x, y);
        if (erasedIds.length === 0) return false;
        const erasedSet = new Set(erasedIds);
        setHighlights((prev) => prev.filter((h) => !erasedSet.has(h.id)));
        setUndoHighlights((prev) => prev.filter((h) => !erasedSet.has(h.id)));
        setEditHighlightPopup(null);
        erasedIds.forEach((id) => {
          void deleteHighlight(id).catch(() => {});
        });
        return true;
      };

      const paintWordAtPoint = (x: number, y: number, strokeId: string): boolean => {
        const wordHit = resolveWordAtPoint(doc, win, x, y);
        if (!wordHit) return false;
        const chosenColor = activeHighlightColorRef.current;

        if (wordHit.existingMark) {
          const existingId = wordHit.existingMark.dataset.hlId;
          const existingColor = wordHit.existingMark.dataset.hlColor;
          if (!existingId || existingColor === chosenColor) return false;
          updateHighlightColorInIframe(doc, existingId, chosenColor);
          setHighlights((prev) =>
            prev.map((h) => (h.id === existingId ? {...h, color: chosenColor} : h)),
          );
          void updateHighlightColor(existingId, chosenColor).catch(() => {});
          return true;
        }

        let cfiRange = '';
        try {
          cfiRange = contents?.cfiFromRange?.(wordHit.range) || '';
        } catch {}

        const isDarkNow =
          themeRef.current === 'night' ||
          themeRef.current === 'amoled' ||
          themeRef.current === 'rednight';
        const hlId = generateHighlightId();
        const painted = paintHighlightFromRange(
          doc,
          wordHit.range,
          hlId,
          chosenColor,
          isDarkNow,
          wordHit.wordIndex,
        );
        if (!painted) return false;

        const hl: BookHighlight = {
          id: hlId,
          bookId: book.id,
          cfi: cfiRange || undefined,
          wordIndex: wordHit.wordIndex,
          strokeId,
          text: wordHit.text,
          color: chosenColor,
          rects: [],
          createdAt: Date.now(),
        };
        setHighlights((prev) => [...prev, hl]);
        setUndoHighlights((prev) => [...prev, hl]);
        setEditHighlightPopup(null);
        clearIframeSelection();
        void saveHighlight(hl).catch(() => {});
        return true;
      };

      const openEditForMark = (markEl: HTMLElement, clientX: number, clientY: number) => {
        const hlId = markEl.dataset.hlId;
        if (!hlId) return false;
        const found = highlightsRef.current.find((h) => h.id === hlId);
        if (!found) return false;
        const frameEl = win.frameElement as HTMLElement | null;
        const frameRect = frameEl?.getBoundingClientRect();
        const absX = (frameRect?.left ?? 0) + clientX;
        const absY = (frameRect?.top ?? 0) + clientY;
        const halfWidth = 152;
        const x = Math.max(
          halfWidth + 12,
          Math.min(window.innerWidth - halfWidth - 12, absX),
        );
        const placement: 'above' | 'below' = absY > 150 ? 'above' : 'below';
        const y =
          placement === 'above'
            ? Math.max(66, absY - 14)
            : Math.min(window.innerHeight - 100, absY + 14);
        setEditHighlightPopup({x, y, placement, highlight: found});
        return true;
      };

      const sweepBrushTo = (x: number, y: number) => {
        if (!penDrag) return;
        const prevX = penDrag.currX;
        const prevY = penDrag.currY;
        penDrag.currX = x;
        penDrag.currY = y;
        const dx = Math.abs(x - penDrag.startX);
        const dy = Math.abs(y - penDrag.startY);
        if (dx > 4 || dy > 4) {
          penDrag.moved = true;
        }

        const points = sampleLinePoints(prevX, prevY, x, y, 10);
        if (brushToolRef.current === 'eraser') {
          for (const pt of points) {
            if (eraseAtPoint(pt.x, pt.y)) {
              penDrag.erasedAny = true;
            }
          }
        } else {
          for (const pt of points) {
            if (paintWordAtPoint(pt.x, pt.y, penDrag.strokeId)) {
              penDrag.paintedAny = true;
            }
          }
        }
      };

      const finalizePenDrag = (endX: number, endY: number, isCancel = false) => {
        if (!penDrag) return;
        const drag = penDrag;
        penDrag = null;
        clearPenPreviewRects(doc);
        lastPenHandledAt = Date.now();

        if (!highlighterModeRef.current || isBlockedRef.current) return;

        if (!drag.moved && !isCancel) {
          if (brushToolRef.current === 'eraser') {
            if (eraseAtPoint(endX, endY) || drag.erasedAny) {
              showHighlightToast('erased');
            }
            return;
          }

          if (!drag.paintedAny) {
            const hitMark = drag.targetEl?.closest('mark.sayfa-hl') as HTMLElement | null;
            if (hitMark) {
              if (hitMark.dataset.hlColor !== activeHighlightColorRef.current) {
                if (paintWordAtPoint(endX, endY, drag.strokeId)) {
                  showHighlightToast(activeHighlightColorRef.current);
                  return;
                }
              }
              if (openEditForMark(hitMark, drag.startX, drag.startY)) {
                return;
              }
            }
            if (paintWordAtPoint(endX, endY, drag.strokeId)) {
              showHighlightToast(activeHighlightColorRef.current);
            }
          } else {
            showHighlightToast(activeHighlightColorRef.current);
          }
          return;
        }

        if (brushToolRef.current === 'eraser' && drag.erasedAny) {
          showHighlightToast('erased');
        } else if (brushToolRef.current === 'brush' && drag.paintedAny) {
          showHighlightToast(activeHighlightColorRef.current);
        }
      };

      const handlePenPointerDown = (e: PointerEvent) => {
        if (!highlighterModeRef.current || isBlockedRef.current) return;
        if (e.pointerType === 'touch') return;
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        const target = e.target as HTMLElement | null;
        if (target?.closest('a[href], button')) return;
        if (isAaOpenRef.current) setIsAaOpen(false);
        e.preventDefault();
        e.stopPropagation();
        setEditHighlightPopup(null);
        const strokeId = generateHighlightId();
        let paintedAny = false;
        let erasedAny = false;
        if (brushToolRef.current === 'eraser') {
          erasedAny = eraseAtPoint(e.clientX, e.clientY);
        } else if (!target?.closest('mark.sayfa-hl')) {
          paintedAny = paintWordAtPoint(e.clientX, e.clientY, strokeId);
        }
        penDrag = {
          kind: 'pointer',
          id: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          currX: e.clientX,
          currY: e.clientY,
          moved: false,
          strokeId,
          paintedAny,
          erasedAny,
          targetEl: target,
        };
      };

      const toIframeCoords = (clientX: number, clientY: number, eventTarget: EventTarget | null) => {
        const isFromIframe = (eventTarget as Node | null)?.ownerDocument === doc;
        if (isFromIframe) {
          return {x: clientX, y: clientY};
        }
        const frameEl = win.frameElement as HTMLElement | null;
        const frameRect = frameEl?.getBoundingClientRect();
        if (frameRect) {
          return {
            x: clientX - frameRect.left,
            y: clientY - frameRect.top,
          };
        }
        return {x: clientX, y: clientY};
      };

      const handlePenPointerMove = (e: PointerEvent) => {
        if (!penDrag || penDrag.kind !== 'pointer' || penDrag.id !== e.pointerId) return;
        const coords = toIframeCoords(e.clientX, e.clientY, e.target);
        e.preventDefault();
        e.stopPropagation();
        sweepBrushTo(coords.x, coords.y);
      };

      const finishPenPointer = (e: PointerEvent) => {
        if (!penDrag || penDrag.kind !== 'pointer' || penDrag.id !== e.pointerId) return;
        const coords = toIframeCoords(e.clientX, e.clientY, e.target);
        const hasPoint = e.clientX !== 0 || e.clientY !== 0;
        const endX = hasPoint ? coords.x : penDrag.currX;
        const endY = hasPoint ? coords.y : penDrag.currY;
        e.preventDefault();
        e.stopPropagation();
        finalizePenDrag(endX, endY, false);
      };

      const handlePenCancel = (e: PointerEvent) => {
        if (!penDrag || penDrag.kind !== 'pointer' || penDrag.id !== e.pointerId) return;
        finalizePenDrag(penDrag.currX, penDrag.currY, true);
      };

      const handleIframeKeyDown = (e: KeyboardEvent) => {
        const target = e.target as HTMLElement | null;
        if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return;
        if (e.key === 'Escape') {
          if (isBlockedRef.current) return;
          onCloseRef.current();
          return;
        }
        if (isBlockedRef.current) return;
        if (e.key === 'h' || e.key === 'H') {
          e.preventDefault();
          toggleHighlighterRef.current();
          return;
        }
        if (layoutSettingsRef.current.flowMode === 'scrolled') return;

        if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
          e.preventDefault();
          goNextRef.current();
        } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
          e.preventDefault();
          goPrevRef.current();
        }
      };

      const handleIframeMouseMove = (e: MouseEvent | PointerEvent) => {
        if (!layoutSettingsRef.current.rulerEnabled) return;
        const frameEl = win.frameElement as HTMLElement | null;
        const frameRect = frameEl?.getBoundingClientRect() ?? viewerRef.current?.getBoundingClientRect();
        rulerLastYRef.current = (frameRect?.top ?? 0) + e.clientY;
        if (rulerRafRef.current !== null) return;
        rulerRafRef.current = window.requestAnimationFrame(() => {
          rulerRafRef.current = null;
          if (rulerLastYRef.current !== null) {
            setRulerExternalY(rulerLastYRef.current);
          }
        });
      };

      const handleIframeTouchStart = (e: globalThis.TouchEvent) => {
        const frameEl = win.frameElement as HTMLElement | null;
        const frameRect = frameEl?.getBoundingClientRect();
        for (let i = 0; i < e.changedTouches.length; i += 1) {
          const t = e.changedTouches[i];
          emitLumosSpark(
            (frameRect?.left ?? 0) + t.clientX,
            (frameRect?.top ?? 0) + t.clientY,
          );
        }

        if (highlighterModeRef.current && !isBlockedRef.current && e.touches.length === 1) {
          const target = e.target as HTMLElement | null;
          if (target?.closest('a[href], button')) return;
          if (isAaOpenRef.current) setIsAaOpen(false);
          e.preventDefault();
          e.stopPropagation();
          setEditHighlightPopup(null);
          const t = e.touches[0];
          if (!penDrag) {
            const strokeId = generateHighlightId();
            let paintedAny = false;
            let erasedAny = false;
            if (brushToolRef.current === 'eraser') {
              erasedAny = eraseAtPoint(t.clientX, t.clientY);
            } else if (!target?.closest('mark.sayfa-hl')) {
              paintedAny = paintWordAtPoint(t.clientX, t.clientY, strokeId);
            }
            penDrag = {
              kind: 'touch',
              id: t.identifier,
              startX: t.clientX,
              startY: t.clientY,
              currX: t.clientX,
              currY: t.clientY,
              moved: false,
              strokeId,
              paintedAny,
              erasedAny,
              targetEl: target,
            };
          }
          iframeTouchStart = null;
          return;
        }

        lastTouchMoved = false;
        if (e.touches.length !== 1 || isBlockedRef.current) {
          iframeTouchStart = null;
          return;
        }
        const sel = win.getSelection();
        if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) {
          iframeTouchStart = null;
          return;
        }
        iframeTouchStart = {
          x: e.touches[0].clientX,
          y: e.touches[0].clientY,
          time: Date.now(),
        };
      };

      const handleIframeTouchMove = (e: globalThis.TouchEvent) => {
        if (!highlighterModeRef.current) return;
        e.preventDefault();
        e.stopPropagation();
        if (!penDrag) return;
        const touch =
          Array.from(e.touches).find((t) => t.identifier === penDrag!.id) ?? e.touches[0];
        if (!touch) return;
        const coords = toIframeCoords(touch.clientX, touch.clientY, e.target);
        sweepBrushTo(coords.x, coords.y);
      };

      const handleIframeTouchEnd = (e: globalThis.TouchEvent) => {
        if (penDrag && penDrag.kind === 'touch') {
          const touch =
            Array.from(e.changedTouches).find((t) => t.identifier === penDrag!.id) ??
            e.changedTouches[0];
          const coords = touch
            ? toIframeCoords(touch.clientX, touch.clientY, e.target)
            : {x: penDrag.currX, y: penDrag.currY};
          e.preventDefault();
          e.stopPropagation();
          finalizePenDrag(coords.x, coords.y, false);
          return;
        }

        const start = iframeTouchStart;
        iframeTouchStart = null;
        if (!start || e.changedTouches.length !== 1 || isBlockedRef.current) return;

        const sel = win.getSelection();
        if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) {
          lastTouchMoved = true;
          return;
        }

        const end = e.changedTouches[0];
        const dx = end.clientX - start.x;
        const dy = end.clientY - start.y;
        const dt = Date.now() - start.time;

        if (Math.abs(dx) > 12 || Math.abs(dy) > 12) {
          lastTouchMoved = true;
        }

        if (highlighterModeRef.current || layoutSettingsRef.current.flowMode === 'scrolled') return;

        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4 && dt < 500) {
          if (dx < 0) {
            goNextRef.current();
          } else {
            goPrevRef.current();
          }
        }
      };

      const handleIframeTouchCancel = (e: globalThis.TouchEvent) => {
        if (penDrag && penDrag.kind === 'touch') {
          e.preventDefault();
          finalizePenDrag(penDrag.currX, penDrag.currY, true);
        }
      };

      const handleIframeClick = (e: MouseEvent) => {
        if (Date.now() - lastPenHandledAt < 350) return;
        if (lastTouchMoved) {
          lastTouchMoved = false;
          return;
        }
        if (isBlockedRef.current) return;
        if (isAaOpenRef.current) {
          setIsAaOpen(false);
          return;
        }

        const el = e.target as HTMLElement | null;
        if (el?.closest('a[href]')) return;

        const sel = win.getSelection();
        if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) return;

        if (highlighterModeRef.current) {
          if (Date.now() - lastSelectedAtRef.current < 450) return;
          if (brushToolRef.current === 'eraser') {
            if (eraseAtPoint(e.clientX, e.clientY)) showHighlightToast('erased');
            return;
          }
          const hitMark = el?.closest('mark.sayfa-hl') as HTMLElement | null;
          if (hitMark && openEditForMark(hitMark, e.clientX, e.clientY)) {
            return;
          }
          if (paintWordAtPoint(e.clientX, e.clientY, generateHighlightId())) {
            showHighlightToast(activeHighlightColorRef.current);
          }
          return;
        }

        const hitMark = el?.closest('mark.sayfa-hl') as HTMLElement | null;
        if (hitMark && openEditForMark(hitMark, e.clientX, e.clientY)) {
          return;
        }

        if (editHighlightPopup) {
          setEditHighlightPopup(null);
        }

        if (layoutSettingsRef.current.flowMode === 'scrolled') {
          toggleChromeRef.current();
          return;
        }

        const frameEl = win.frameElement as HTMLElement | null;
        const frameRect = frameEl?.getBoundingClientRect();
        const viewportX = frameRect ? frameRect.left + e.clientX : e.clientX;
        const ratio = viewportX / Math.max(window.innerWidth, 1);

        if (ratio < 0.25) {
          goPrevRef.current();
        } else if (ratio > 0.75) {
          goNextRef.current();
        } else {
          toggleChromeRef.current();
        }
      };

      doc.addEventListener('pointerdown', handlePenPointerDown, {capture: true, passive: false});
      doc.addEventListener('pointermove', handlePenPointerMove, {capture: true, passive: false});
      doc.addEventListener('pointerup', finishPenPointer, {capture: true, passive: false});
      doc.addEventListener('pointercancel', handlePenCancel, {capture: true});
      window.addEventListener('pointermove', handlePenPointerMove, {capture: true, passive: false});
      window.addEventListener('pointerup', finishPenPointer, true);
      window.addEventListener('pointercancel', handlePenCancel, true);
      doc.addEventListener('keydown', handleIframeKeyDown);
      doc.addEventListener('mousemove', handleIframeMouseMove, {passive: true});
      doc.addEventListener('pointermove', handleIframeMouseMove, {passive: true});
      doc.addEventListener('touchstart', handleIframeTouchStart, {capture: true, passive: false});
      doc.addEventListener('touchmove', handleIframeTouchMove, {capture: true, passive: false});
      doc.addEventListener('touchend', handleIframeTouchEnd, {capture: true, passive: false});
      doc.addEventListener('touchcancel', handleIframeTouchCancel, {capture: true, passive: false});
      doc.addEventListener('click', handleIframeClick);

      contents.on?.('unload', () => {
        contentSet.delete(contents);
        clearPenPreviewRects(doc);
        doc.removeEventListener('pointerdown', handlePenPointerDown, {capture: true});
        doc.removeEventListener('pointermove', handlePenPointerMove, {capture: true});
        doc.removeEventListener('pointerup', finishPenPointer, {capture: true});
        doc.removeEventListener('pointercancel', handlePenCancel, {capture: true});
        window.removeEventListener('pointermove', handlePenPointerMove, {capture: true});
        window.removeEventListener('pointerup', finishPenPointer, true);
        window.removeEventListener('pointercancel', handlePenCancel, true);
        doc.removeEventListener('keydown', handleIframeKeyDown);
        doc.removeEventListener('mousemove', handleIframeMouseMove);
        doc.removeEventListener('pointermove', handleIframeMouseMove);
        doc.removeEventListener('touchstart', handleIframeTouchStart, {capture: true});
        doc.removeEventListener('touchmove', handleIframeTouchMove, {capture: true});
        doc.removeEventListener('touchend', handleIframeTouchEnd, {capture: true});
        doc.removeEventListener('touchcancel', handleIframeTouchCancel, {capture: true});
        doc.removeEventListener('click', handleIframeClick);
      });
    });

    rendition.on('relocated', (location: any) => {
      if (!active) return;
      const cfi = location?.start?.cfi;
      if (cfi) {
        currentCfiRef.current = cfi;
        setCurrentCfi(cfi);
      }

      let rawPct: number | undefined =
        typeof location?.start?.percentage === 'number'
          ? location.start.percentage
          : typeof location?.percentage === 'number'
            ? location.percentage
            : undefined;

      if ((rawPct === undefined || Number.isNaN(rawPct)) && cfi && bookInstance.locations?.length?.() > 0) {
        try {
          rawPct = bookInstance.locations.percentageFromCfi(cfi);
        } catch {}
      }

      if (typeof rawPct === 'number' && Number.isFinite(rawPct)) {
        const percent = Math.max(0, Math.min(100, Math.round(rawPct * 100)));
        setProgressPercent(percent);
        const computedPage = Math.max(1, Math.round((percent / 100) * totalPages));
        onProgressRef.current(book.id, computedPage, Date.now(), cfi);
      } else if (cfi) {
        onProgressRef.current(book.id, Math.max(1, book.currentPage || 1), Date.now(), cfi);
      }
    });

    rendition.on('selected', (cfiRange: string, contents: any) => {
      try {
        const winSel = contents?.window?.getSelection?.() ?? window.getSelection();
        const liveSelRange =
          winSel && winSel.rangeCount > 0 && !winSel.getRangeAt(0).collapsed
            ? winSel.getRangeAt(0)
            : null;
        const range = liveSelRange ?? rendition.getRange(cfiRange);
        const selectedText = range?.toString().replace(/\s+/g, ' ').trim();
        if (!selectedText) return;

        lastSelectedAtRef.current = Date.now();

        // Instant 1-gesture highlight when Fosforlu Kalem Modu is ON
        if (highlighterModeRef.current) {
          const chosenColor = activeHighlightColorRef.current;
          const isDarkNow =
            themeRef.current === 'night' ||
            themeRef.current === 'amoled' ||
            themeRef.current === 'rednight';
          const hlId = generateHighlightId();
          const doc = contents?.document as Document | undefined;
          if (range && doc) {
            paintHighlightFromRange(doc, range, hlId, chosenColor, isDarkNow);
          }
          const hl: BookHighlight = {
            id: hlId,
            bookId: book.id,
            cfi: cfiRange,
            text: selectedText,
            color: chosenColor,
            rects: [],
            createdAt: Date.now(),
          };
          setHighlights((prev) => [...prev, hl]);
          setUndoHighlights((prev) => [...prev, hl]);
          clearIframeSelection();
          showHighlightToast(chosenColor);
          void saveHighlight(hl).catch(() => {});
          return;
        }

        const doc = contents?.document as Document | undefined;
        if (doc && range) {
          pendingSelectionRangeRef.current = {doc, range: range.cloneRange()};
        }
        const rect = range?.getBoundingClientRect?.();
        if (!rect) return;

        const frameEl = contents?.window?.frameElement as HTMLElement | null;
        const frameRect = frameEl?.getBoundingClientRect();
        const absLeft = (frameRect?.left ?? 0) + rect.left;
        const absTop = (frameRect?.top ?? 0) + rect.top;
        const absBottom = (frameRect?.top ?? 0) + rect.bottom;

        const halfWidth = 152;
        const margin = 12;
        const x = Math.max(
          halfWidth + margin,
          Math.min(window.innerWidth - halfWidth - margin, absLeft + rect.width / 2),
        );
        const placement: 'above' | 'below' = absTop > 136 ? 'above' : 'below';
        const y =
          placement === 'above'
            ? Math.max(66, absTop - 10)
            : Math.min(window.innerHeight - 96, absBottom + 10);

        setSelectionPopup({
          x,
          y,
          placement,
          text: selectedText,
          cfiRange,
        });
      } catch {}
    });

    void (async () => {
      try {
        await rendition.display(currentCfiRef.current || targetCfi || undefined);
        if (!active) return;

        const isDarkInitial =
          themeRef.current === 'night' ||
          themeRef.current === 'amoled' ||
          themeRef.current === 'rednight';
        activeContentsRef.current.forEach((contents) => {
          const doc = contents?.document as Document | undefined;
          ensureEpubHighlightStyles(doc, isDarkInitial);
          for (const hl of highlightsRef.current) {
            paintStoredHighlightInIframe(doc, contents, hl, isDarkInitial);
          }
        });
        if (active) setIsLoading(false);
      } catch {
        if (active) setIsLoading(false);
      }
    })();

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookReadyTick, layoutSettings.flowMode, effectiveColumnMode]);

  useEffect(() => {
    if (renditionRef.current) {
      applyRenditionStyles(renditionRef.current, theme, epubSettings);
    }
  }, [applyRenditionStyles, epubSettings, theme]);

  // Reflow EPUB smoothly whenever full-screen ornament mode or column layout toggles
  useEffect(() => {
    if (!renditionRef.current || isLoading) return;
    const timer = window.setTimeout(() => {
      try {
        renditionRef.current?.resize?.();
      } catch {}
    }, 240);
    return () => window.clearTimeout(timer);
  }, [isDoubleColumnActive, isLoading, showMarginOrnaments]);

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

  // Outer Touch Swipe Handlers (e.g. padding margins around iframe)
  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    if (highlighterModeRef.current || event.touches.length !== 1 || isBlockedRef.current) return;
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) return;
    touchStartRef.current = {
      x: event.touches[0].clientX,
      y: event.touches[0].clientY,
      time: Date.now(),
    };
  };

  const handleTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || event.changedTouches.length !== 1 || isBlockedRef.current) return;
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

  // Outer Keyboard Navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return;

      if (e.key === 'Escape') {
        if (selectionPopup) clearIframeSelection();
        else if (noteModal) setNoteModal(null);
        else if (dictionaryWord) setDictionaryWord(null);
        else if (isAaOpen) setIsAaOpen(false);
        else if (activeDrawer) setActiveDrawer(null);
        else onClose();
        return;
      }

      if (isAaOpen || activeDrawer || noteModal || dictionaryWord) return;
      if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        setHighlighterMode((v) => !v);
        clearIframeSelection();
        return;
      }
      if (layoutSettings.flowMode === 'scrolled') return;

      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault();
        goNextPage();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        goPrevPage();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeDrawer,
    clearIframeSelection,
    dictionaryWord,
    goNextPage,
    goPrevPage,
    isAaOpen,
    layoutSettings.flowMode,
    noteModal,
    onClose,
    selectionPopup,
  ]);

  const handleToggleBookmark = useCallback(async () => {
    if (!currentCfi) return;
    const existing = bookmarks.find((b) => b.cfi === currentCfi);
    if (existing) {
      setBookmarks((prev) => prev.filter((b) => b.id !== existing.id));
      await deleteBookmark(existing.id).catch(() => {});
    } else {
      const bm: BookBookmark = {
        id: `bm_${Date.now()}`,
        bookId: book.id,
        cfi: currentCfi,
        label: `Sayfa %${progressPercent}`,
        createdAt: Date.now(),
      };
      setBookmarks((prev) => [...prev, bm]);
      await saveBookmark(bm).catch(() => {});
    }
  }, [bookmarks, book.id, currentCfi, progressPercent]);

  const handleCreateHighlight = useCallback(
    async (color: HighlightColor, noteText?: string, target?: {text: string; cfiRange: string}) => {
      const payload = target ?? selectionPopup;
      if (!payload) return;

      const hl: BookHighlight = {
        id: generateHighlightId(),
        bookId: book.id,
        cfi: payload.cfiRange,
        text: payload.text,
        color,
        rects: [],
        note: noteText,
        createdAt: Date.now(),
      };

      const isDarkNow =
        themeRef.current === 'night' ||
        themeRef.current === 'amoled' ||
        themeRef.current === 'rednight';
      const pending = pendingSelectionRangeRef.current;
      let paintedLive = false;
      if (pending && pending.doc.body?.isConnected) {
        paintedLive = paintHighlightFromRange(pending.doc, pending.range, hl.id, color, isDarkNow);
      }
      if (!paintedLive) {
        activeContentsRef.current.forEach((contents) => {
          paintStoredHighlightInIframe(
            contents?.document as Document | undefined,
            contents,
            hl,
            isDarkNow,
          );
        });
      }

      setActiveHighlightColor(color);
      setHighlights((prev) => [...prev, hl]);
      setUndoHighlights((prev) => [...prev, hl]);
      clearIframeSelection();
      setNoteModal(null);
      setNoteInput('');
      showHighlightToast(color);
      await saveHighlight(hl).catch(() => {});
    },
    [book.id, clearIframeSelection, selectionPopup, showHighlightToast],
  );

  useEffect(() => {
    createQuickHighlightRef.current = async (
      color: HighlightColor,
      text: string,
      cfiRange: string,
    ) => {
      await handleCreateHighlight(color, undefined, {text, cfiRange});
    };
  }, [handleCreateHighlight]);

  const handleRemoveHighlight = useCallback(async (hl: BookHighlight) => {
    activeContentsRef.current.forEach((contents) => {
      removeHighlightFromIframe(contents?.document as Document | undefined, hl.id);
    });
    if (hl.cfi && renditionRef.current) {
      try {
        renditionRef.current.annotations.remove(hl.cfi, 'highlight');
      } catch {}
    }
    await deleteHighlight(hl.id).catch(() => {});
    setHighlights((prev) => prev.filter((x) => x.id !== hl.id));
    setUndoHighlights((prev) => prev.filter((x) => x.id !== hl.id));
  }, []);

  const handleUndoLastHighlight = useCallback(() => {
    if (undoHighlights.length === 0) return;
    const latest = undoHighlights[undoHighlights.length - 1];
    if (latest.strokeId) {
      const batch = undoHighlights.filter((x) => x.strokeId === latest.strokeId);
      const batchIds = new Set(batch.map((x) => x.id));
      activeContentsRef.current.forEach((contents) => {
        const doc = contents?.document as Document | undefined;
        batch.forEach((item) => {
          removeHighlightFromIframe(doc, item.id);
        });
      });
      batch.forEach((item) => {
        void deleteHighlight(item.id).catch(() => {});
      });
      setHighlights((prev) => prev.filter((x) => !batchIds.has(x.id)));
      setUndoHighlights((prev) => prev.filter((x) => !batchIds.has(x.id)));
      return;
    }
    void handleRemoveHighlight(latest);
  }, [handleRemoveHighlight, undoHighlights]);

  const handleLookupDictionary = useCallback(async () => {
    if (!selectionPopup) return;
    const word =
      selectionPopup.text.split(/\s+/)[0]?.replace(/[^a-zA-ZçğıöşüÇĞİÖŞÜ]/g, '') || selectionPopup.text;
    clearIframeSelection();
    setIsSearchingDict(true);
    setDictionaryWord({word, meaning: 'Sözlük sorgulanıyor...'});

    try {
      const resp = await fetch(
        `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word.toLowerCase())}`,
      );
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
  }, [clearIframeSelection, selectionPopup]);

  const isCurrentBookmarked = bookmarks.some((b) => b.cfi === currentCfi);
  const remainingMinutes = Math.max(1, Math.round(((100 - progressPercent) / 100) * 180));

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="fixed inset-0 z-50 flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] overflow-hidden select-none"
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

      {/* Top Bar */}
      <header
        className={`absolute top-0 inset-x-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-bar)] backdrop-blur-md pt-safe transition-all duration-200 ${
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

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setHighlighterMode((v) => !v);
                  clearIframeSelection();
                }}
                aria-pressed={highlighterMode}
                aria-label="Fosforlu Kalem Modu"
                title={
                  highlighterMode
                    ? 'Fosforlu Kalem Modunu Kapat'
                    : 'Fosforlu Kalem Modunu Aç (Kelimeye dokun veya sürükle)'
                }
                className={`relative inline-flex items-center gap-1.5 min-h-[34px] px-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  highlighterMode
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)] shadow-sm'
                    : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <Highlighter className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Kalem</span>
                <span
                  aria-hidden="true"
                  className="w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-black/20"
                  style={{backgroundColor: getHighlightSwatch(activeHighlightColor)}}
                />
              </button>

              {highlighterMode && (
                <div className="hidden md:flex items-center gap-1 px-1.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                  {QUICK_BRUSH_COLORS.map((c) => {
                    const selected = brushTool === 'brush' && activeHighlightColor === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setActiveHighlightColor(c.id);
                          setBrushTool('brush');
                        }}
                        title={c.label}
                        aria-label={`${c.label} fırça`}
                        className={`w-4 h-4 rounded-full cursor-pointer transition-transform ${
                          selected ? 'scale-115 ring-2 ring-[var(--accent)]' : 'opacity-85 hover:opacity-100'
                        }`}
                        style={{backgroundColor: c.swatch, border: `1px solid ${c.border}`}}
                      />
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setBrushTool((t) => (t === 'eraser' ? 'brush' : 'eraser'))}
                    aria-pressed={brushTool === 'eraser'}
                    title="Silgi modu"
                    aria-label="Silgi modu"
                    className={`p-1 rounded-md cursor-pointer transition-colors ${
                      brushTool === 'eraser'
                        ? 'bg-[var(--danger)] text-white'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    <Eraser className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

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
              onClick={() => {
                if (isAaOpen && aaTab === 'night') {
                  setIsAaOpen(false);
                } else {
                  setAaTab('night');
                  setIsAaOpen(true);
                }
              }}
              aria-label="Okuma Modu ve Gece Koruması"
              title="Büyücüler için okuma modu / Gece Koruması"
              className={`inline-flex items-center gap-1.5 min-h-[34px] px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                isAaOpen && aaTab === 'night'
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]'
                  : screenDimmer > 0 || screenWarmth > 0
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
              onClick={() => {
                if (isAaOpen && aaTab === 'typography') {
                  setIsAaOpen(false);
                } else {
                  setAaTab('typography');
                  setIsAaOpen(true);
                }
              }}
              aria-label="Yazı ve Görünüm Ayarları"
              title="Kindle Görünüm Ayarları (Aa)"
              className={`min-h-[34px] px-2.5 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition-colors ${
                isAaOpen && aaTab === 'typography'
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]'
                  : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              Aa
            </button>

            <button
              type="button"
              onClick={() => setActiveDrawer('toc')}
              className="p-2 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer"
              title="İçindekiler ve Notlar"
              aria-label="İçindekiler ve Notlar"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Main EPUB Viewer Container (expands edge-to-edge in iPad full-screen mode when ornaments are hidden) */}
      <div
        className={`relative flex-1 w-full h-full flex items-center justify-center overflow-hidden transition-[padding] duration-200 ${
          showMarginOrnaments ? 'pt-14 pb-16' : 'py-2 sm:py-3'
        }`}
      >
        {isLoading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[var(--bg-canvas)] z-20">
            <Loader2 className="w-6 h-6 animate-spin text-[var(--accent)]" />
            <p className="text-sm text-[var(--text-secondary)]">EPUB e-kitap yükleniyor...</p>
          </div>
        )}
        {error && (
          <div className="relative z-20 max-w-sm p-6 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-center space-y-3">
            <AlertCircle className="w-8 h-8 text-[var(--danger)] mx-auto" />
            <p className="text-sm text-[var(--text-primary)]">{error}</p>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] text-sm font-medium cursor-pointer"
            >
              Kütüphaneye Dön
            </button>
          </div>
        )}

        <div
          ref={viewerRef}
          data-epub-highlighter={highlighterMode ? 'on' : 'off'}
          className={`relative z-20 w-full h-full transition-[padding,max-width] duration-200 ${
            !showMarginOrnaments
              ? isDoubleColumnActive
                ? 'px-2 sm:px-6 md:px-8 max-w-[1600px] mx-auto'
                : 'px-2 sm:px-6 md:px-10 lg:px-14 max-w-5xl mx-auto'
              : isDoubleColumnActive
                ? 'md:px-10 lg:px-16 max-w-[1440px] mx-auto'
                : 'md:px-32 lg:px-48'
          }`}
        />

        {/* Minimal iPad-style progress indicator while reading full-screen with chrome hidden */}
        {!error && !isLoading && !showMarginOrnaments && !showChrome && (
          <div
            aria-hidden="true"
            className="pointer-events-none fixed bottom-2.5 left-1/2 -translate-x-1/2 z-30 text-[11px] font-medium tabular-nums text-[var(--text-muted)]/70"
          >
            %{progressPercent}
          </div>
        )}

        {/* Open-book center spine shadow divider in two-column paginated mode */}
        {!error && !isLoading && isDoubleColumnActive && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-4 left-1/2 -translate-x-1/2 z-30 w-10 flex items-stretch justify-center"
          >
            <div
              className="w-full h-full"
              style={{
                background:
                  theme === 'night' || theme === 'amoled' || theme === 'rednight'
                    ? 'linear-gradient(90deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.45) 48%, rgba(255,255,255,0.08) 50%, rgba(0,0,0,0.45) 52%, rgba(0,0,0,0) 100%)'
                    : 'linear-gradient(90deg, rgba(0,0,0,0) 0%, rgba(42,32,20,0.12) 48%, rgba(42,32,20,0.2) 50%, rgba(42,32,20,0.1) 52%, rgba(0,0,0,0) 100%)',
              }}
            />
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
      </div>

      {/* Low-opacity parchment ink ornaments in left/right margins (hidden in double-column mode) */}
      {!error && !isLoading && !isDoubleColumnActive && (
        <ReaderMarginOrnaments visible={showMarginOrnaments} />
      )}

      {/* Non-blocking Reading Ruler & Focus Mask overlay */}
      {!error && !isLoading && (
        <ReadingRuler
          enabled={layoutSettings.rulerEnabled}
          styleMode={layoutSettings.rulerStyle}
          heightLines={layoutSettings.rulerHeightLines}
          moveMode={layoutSettings.rulerMoveMode}
          onMoveModeChange={(mode) => updateLayoutSettings({rulerMoveMode: mode})}
          yPercent={layoutSettings.rulerYPercent}
          onYPercentChange={(pct) => updateLayoutSettings({rulerYPercent: pct})}
          lineHeightPx={epubSettings.fontSize * epubSettings.lineHeight}
          theme={theme}
          externalClientY={rulerExternalY}
        />
      )}

      {/* Physical z-50 Edge Tap Strips above EPUB iframe (hidden in Pen Mode so line edges stay drawable) */}
      {!error && !isLoading && layoutSettings.flowMode === 'paginated' && !highlighterMode && (
        <ReaderEdgeControls
          showChrome={showChrome}
          canGoPrev={true}
          canGoNext={true}
          onPrevPage={goPrevPage}
          onNextPage={goNextPage}
        />
      )}

      {/* Floating Quick Highlighter Trigger (always 1-tap accessible even in iPad Full-Screen mode) */}
      {!error && !isLoading && !highlighterMode && !activeDrawer && !noteModal && !dictionaryWord && !selectionPopup && !editHighlightPopup && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setHighlighterMode(true);
            clearIframeSelection();
            setIsAaOpen(false);
          }}
          aria-label="Fosforlu kalemi aç"
          title="Fosforlu Kalem Modunu Aç"
          className="fixed bottom-4 right-4 z-[54] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--bg-elevated)]/92 backdrop-blur-md border border-[var(--border-strong)] text-xs font-semibold text-[var(--text-primary)] shadow-lg hover:bg-[var(--bg-surface)] active:scale-95 transition-all cursor-pointer"
        >
          <Highlighter className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
          <span>Kalem</span>
          <span
            aria-hidden="true"
            className="w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-black/20"
            style={{backgroundColor: getHighlightSwatch(activeHighlightColor)}}
          />
        </button>
      )}

      {/* Floating Highlighter Pen Quick Bar */}
      {!error && !isLoading && (
        <HighlighterPenBar
          active={highlighterMode}
          activeTool={brushTool}
          onSelectTool={setBrushTool}
          activeColor={activeHighlightColor}
          onSelectColor={setActiveHighlightColor}
          onUndo={handleUndoLastHighlight}
          canUndo={undoHighlights.length > 0}
          onClose={() => setHighlighterMode(false)}
          lastSavedLabel={highlightToast}
        />
      )}

      {/* Tap-to-edit popover for existing EPUB highlights */}
      {editHighlightPopup && (
        <div
          role="toolbar"
          className="fixed z-[60] max-w-[calc(100vw-1rem)] flex items-center gap-1.5 flex-wrap justify-center px-3 py-2 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] shadow-2xl"
          style={{
            left: `${Math.max(150, Math.min(viewportWidth - 150, editHighlightPopup.x))}px`,
            top: `${editHighlightPopup.y}px`,
            transform: editHighlightPopup.placement === 'above' ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {HIGHLIGHT_COLORS.map((c) => {
            const isActive = editHighlightPopup.highlight.color === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  const target = editHighlightPopup.highlight;
                  activeContentsRef.current.forEach((contents) => {
                    updateHighlightColorInIframe(
                      contents?.document as Document | undefined,
                      target.id,
                      c.id,
                    );
                  });
                  setHighlights((prev) =>
                    prev.map((h) => (h.id === target.id ? {...h, color: c.id} : h)),
                  );
                  setActiveHighlightColor(c.id);
                  setEditHighlightPopup(null);
                  void updateHighlightColor(target.id, c.id).catch(() => {});
                }}
                title={`${c.label} rengine çevir`}
                aria-label={`${c.label} rengine çevir`}
                className={`w-7 h-7 rounded-full transition-transform hover:scale-110 cursor-pointer shadow-xs ${
                  isActive ? 'ring-2 ring-offset-2 ring-[var(--accent)] ring-offset-[var(--bg-elevated)]' : ''
                }`}
                style={{backgroundColor: c.swatch, border: `1px solid ${c.border}`}}
              />
            );
          })}
          <div className="w-px h-5 bg-[var(--border-subtle)] mx-0.5" />
          <button
            type="button"
            onClick={() => {
              const target = editHighlightPopup.highlight;
              setEditHighlightPopup(null);
              void handleRemoveHighlight(target);
            }}
            title="Çizimi sil"
            aria-label="Çizimi sil"
            className="p-1.5 rounded-lg text-[var(--danger)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setEditHighlightPopup(null)}
            aria-label="Kapat"
            className="p-1 rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Selection Popup Menu (8 colors + Note + Dictionary) */}
      {selectionPopup && (
        <div
          role="toolbar"
          className="fixed z-[60] max-w-[calc(100vw-1rem)] flex flex-col gap-2 px-3 py-2.5 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] shadow-2xl"
          style={{
            left: `${Math.max(150, Math.min(viewportWidth - 150, selectionPopup.x))}px`,
            top: `${selectionPopup.y}px`,
            transform: selectionPopup.placement === 'above' ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-1.5 flex-wrap justify-center">
            {HIGHLIGHT_COLORS.map((c) => {
              const isActive = activeHighlightColor === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => void handleCreateHighlight(c.id)}
                  title={`${c.label} ile çiz`}
                  aria-label={`${c.label} ile çiz`}
                  className={`w-8 h-8 rounded-full transition-transform hover:scale-110 cursor-pointer shadow-sm ${
                    isActive ? 'ring-2 ring-offset-2 ring-[var(--accent)] ring-offset-[var(--bg-elevated)]' : ''
                  }`}
                  style={{backgroundColor: c.swatch, border: `1px solid ${c.border}`}}
                />
              );
            })}
          </div>
          <div className="flex items-center justify-center gap-1.5 pt-1 border-t border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => {
                setNoteModal({text: selectionPopup.text, cfiRange: selectionPopup.cfiRange});
                clearIframeSelection();
              }}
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
            <button
              type="button"
              onClick={() => {
                setHighlighterMode(true);
                clearIframeSelection();
              }}
              title="Fosforlu Kalem Modunu Aç"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] cursor-pointer whitespace-nowrap"
            >
              <Highlighter className="w-3.5 h-3.5" />
              <span>Kalem</span>
            </button>
            <button
              type="button"
              onClick={clearIframeSelection}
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
                onClick={() =>
                  void handleCreateHighlight(activeHighlightColor, noteInput.trim() || undefined, {
                    text: noteModal.text,
                    cfiRange: noteModal.cfiRange,
                  })
                }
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



      {/* Kindle-Style Aa Typography & Night Protection Flyout */}
      {isAaOpen && (
        <div
          className="fixed top-16 right-3 sm:right-4 z-[60] w-[340px] max-w-[calc(100vw-1.5rem)] max-h-[calc(100dvh-5.5rem)] overflow-y-auto rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] p-4 sm:p-5 shadow-2xl space-y-4"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header with Tabs */}
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
            <div className="inline-flex p-0.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => setAaTab('typography')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  aaTab === 'typography'
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Aa Tipografi
              </button>
              <button
                type="button"
                onClick={() => setAaTab('night')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  aaTab === 'night'
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Gece Koruması
              </button>
            </div>
            <button
              type="button"
              onClick={() => setIsAaOpen(false)}
              aria-label="Menüyü kapat"
              className="p-1.5 rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {aaTab === 'typography' ? (
            <div className="space-y-4">
              {/* Kindle Quick Themes */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--text-secondary)]">
                  Sayfa Teması
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {KINDLE_QUICK_THEMES.map((opt) => {
                    const active = theme === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onThemeChange(opt.id)}
                        title={opt.label}
                        className={`flex flex-col items-center gap-1 py-2 px-1 rounded-xl border text-[10px] font-semibold transition-all cursor-pointer ${
                          active
                            ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/30 shadow-sm'
                            : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                        }`}
                        style={{backgroundColor: opt.bg, color: opt.fg}}
                      >
                        <span className="text-sm font-serif font-bold leading-none">Aa</span>
                        <span className="truncate max-w-full leading-tight">{opt.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Font Family (5 Kindle Fonts) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-[var(--text-secondary)]">
                    Yazı Tipi
                  </label>
                  <button
                    type="button"
                    onClick={() => setEpubSettings(DEFAULT_EPUB_SETTINGS)}
                    className="inline-flex items-center gap-1 text-[10px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    title="Varsayılan tipografi ayarlarına dön"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Sıfırla</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {EPUB_FONT_OPTIONS.map((font) => {
                    const active = epubSettings.fontFamily === font.id;
                    return (
                      <button
                        key={font.id}
                        type="button"
                        onClick={() => updateEpubSettings({fontFamily: font.id as EpubFontId})}
                        className={`flex flex-col items-start px-3 py-2 rounded-xl border text-left transition-all cursor-pointer ${
                          font.id === 'opendyslexic' ? 'col-span-2' : ''
                        } ${
                          active
                            ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)] shadow-xs'
                            : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        <span
                          className="text-sm font-semibold leading-tight"
                          style={{fontFamily: font.previewStack}}
                        >
                          {font.label}
                        </span>
                        <span
                          className={`text-[10px] leading-tight mt-0.5 ${
                            active ? 'opacity-80' : 'text-[var(--text-muted)]'
                          }`}
                        >
                          {font.category}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Font Size: 12px - 32px with A-/A+ and Range Slider */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                  <span>Yazı Boyutu</span>
                  <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                    {epubSettings.fontSize}px
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      updateEpubSettings({
                        fontSize: Math.max(12, epubSettings.fontSize - 1),
                      })
                    }
                    disabled={epubSettings.fontSize <= 12}
                    aria-label="Yazı boyutunu küçült"
                    className="w-10 h-9 rounded-lg bg-[var(--bg-surface)] text-xs font-bold border border-[var(--border-subtle)] hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-40"
                  >
                    A-
                  </button>
                  <input
                    type="range"
                    min={12}
                    max={32}
                    step={1}
                    value={epubSettings.fontSize}
                    onChange={(e) => updateEpubSettings({fontSize: Number(e.target.value)})}
                    aria-label="Yazı boyutu kaydırıcı"
                    className="flex-1 accent-[var(--accent)] cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateEpubSettings({
                        fontSize: Math.min(32, epubSettings.fontSize + 1),
                      })
                    }
                    disabled={epubSettings.fontSize >= 32}
                    aria-label="Yazı boyutunu büyüt"
                    className="w-10 h-9 rounded-lg bg-[var(--bg-surface)] text-sm font-bold border border-[var(--border-subtle)] hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-40"
                  >
                    A+
                  </button>
                </div>
              </div>

              {/* Line Height: Sıkı (1.2), Normal (1.5), Geniş (1.8) */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--text-secondary)]">
                  Satır Aralığı
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {EPUB_LINE_HEIGHT_OPTIONS.map((opt) => {
                    const active = epubSettings.lineHeight === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() =>
                          updateEpubSettings({lineHeight: opt.value as EpubLineHeight})
                        }
                        className={`py-2 px-1 rounded-xl text-xs font-medium border transition-all cursor-pointer ${
                          active
                            ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]'
                            : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        {opt.label}{' '}
                        <span className="text-[10px] opacity-75 tabular-nums">({opt.value})</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Margins: Dar, Orta, Geniş */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--text-secondary)]">
                  Sayfa Kenar Boşlukları
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {EPUB_MARGIN_OPTIONS.map((opt) => {
                    const active = epubSettings.margin === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateEpubSettings({margin: opt.id as EpubMarginId})}
                        className={`py-2 rounded-xl text-xs font-medium border transition-all cursor-pointer ${
                          active
                            ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]'
                            : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Text Alignment: Justify vs Left */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--text-secondary)]">
                  Metin Hizalama
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {EPUB_ALIGN_OPTIONS.map((opt) => {
                    const active = epubSettings.textAlign === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateEpubSettings({textAlign: opt.id as EpubAlignId})}
                        className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-medium border transition-all cursor-pointer ${
                          active
                            ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]'
                            : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        {opt.id === 'justify' ? (
                          <AlignJustify className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <AlignLeft className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Page Layout (Single/Double Column, Paginated/Scrolled) & Reading Ruler */}
              <ReaderLayoutControls
                layout={layoutSettings}
                onChange={updateLayoutSettings}
                viewportWidth={viewportWidth}
              />

              {/* Quick Eye Protection Dimmer & Warmth link */}
              <button
                type="button"
                onClick={handleToggleFullScreenOrnaments}
                aria-pressed={!showMarginOrnaments}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] cursor-pointer hover:bg-[var(--bg-hover)]"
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
          ) : (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--text-secondary)]">
                  Büyücüler İçin Okuma Modu
                </label>
                <ThemeSwitcher theme={theme} onChange={onThemeChange} variant="grid" />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                  <span>Ekran Karartma / Parlaklık Kısıcı</span>
                  <span className="tabular-nums font-semibold text-[var(--text-primary)]">
                    %{screenDimmer}
                  </span>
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
                  <span className="tabular-nums font-semibold text-[var(--text-primary)]">
                    %{screenWarmth}
                  </span>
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

              <button
                type="button"
                onClick={onToggleMarginOrnaments}
                aria-pressed={showMarginOrnaments}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] cursor-pointer hover:bg-[var(--bg-hover)]"
              >
                <span>Kenar Süslerini Göster/Gizle</span>
                {showMarginOrnaments ? (
                  <Eye className="w-4 h-4 text-[var(--accent)] shrink-0" />
                ) : (
                  <EyeOff className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                )}
              </button>
            </div>
          )}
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
                  onClick={() => setActiveDrawer('toc')}
                  className={`text-sm font-semibold pb-1 border-b-2 cursor-pointer ${
                    activeDrawer === 'toc'
                      ? 'border-[var(--accent)] text-[var(--text-primary)]'
                      : 'border-transparent text-[var(--text-muted)]'
                  }`}
                >
                  İçindekiler ({toc.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveDrawer('highlights')}
                  className={`text-sm font-semibold pb-1 border-b-2 cursor-pointer ${
                    activeDrawer === 'highlights'
                      ? 'border-[var(--accent)] text-[var(--text-primary)]'
                      : 'border-transparent text-[var(--text-muted)]'
                  }`}
                >
                  Çizdiklerim ({highlights.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveDrawer('bookmarks')}
                  className={`text-sm font-semibold pb-1 border-b-2 cursor-pointer ${
                    activeDrawer === 'bookmarks'
                      ? 'border-[var(--accent)] text-[var(--text-primary)]'
                      : 'border-transparent text-[var(--text-muted)]'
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
              {activeDrawer === 'toc' &&
                (toc.length === 0 ? (
                  <p className="text-sm text-[var(--text-secondary)] text-center py-12">İçindekiler bulunamadı.</p>
                ) : (
                  toc.map((item, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setActiveDrawer(null);
                        void renditionRef.current?.display(item.href);
                      }}
                      className="w-full text-left p-3 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-sm font-medium text-[var(--text-primary)] cursor-pointer"
                    >
                      {item.label.trim()}
                    </button>
                  ))
                ))}

              {activeDrawer === 'highlights' &&
                (highlights.length === 0 ? (
                  <p className="text-sm text-[var(--text-secondary)] text-center py-12">Çizilmiş alıntı yok.</p>
                ) : (
                  highlights.map((h) => (
                    <div
                      key={h.id}
                      className="p-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (h.cfi && renditionRef.current) {
                              setActiveDrawer(null);
                              void renditionRef.current.display(h.cfi);
                            }
                          }}
                          className="flex-1 text-left text-xs sm:text-sm font-medium text-[var(--text-primary)] hover:text-[var(--accent)] line-clamp-3 cursor-pointer"
                        >
                          &ldquo;{h.text}&rdquo;
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRemoveHighlight(h)}
                          className="p-1 text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {h.note && (
                        <p className="text-xs text-[var(--accent)] font-medium bg-[var(--accent-soft)] p-2 rounded-lg">
                          Not: {h.note}
                        </p>
                      )}
                    </div>
                  ))
                ))}

              {activeDrawer === 'bookmarks' &&
                (bookmarks.length === 0 ? (
                  <p className="text-sm text-[var(--text-secondary)] text-center py-12">Ayraç yok.</p>
                ) : (
                  bookmarks.map((bm) => (
                    <div
                      key={bm.id}
                      className="flex items-center justify-between p-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (bm.cfi && renditionRef.current) {
                            setActiveDrawer(null);
                            void renditionRef.current.display(bm.cfi);
                          }
                        }}
                        className="text-sm font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                      >
                        {bm.label}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void deleteBookmark(bm.id).then(() =>
                            setBookmarks((prev) => prev.filter((b) => b.id !== bm.id)),
                          )
                        }
                        className="p-1 text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Focus Mode Micro Footer */}
      {!showChrome && !isLoading && !error && (
        <div className="pointer-events-none fixed bottom-0 inset-x-0 z-20 pb-safe">
          <div className="max-w-3xl mx-auto px-4 pb-2 flex items-center justify-end">
            <span className="text-[11px] font-medium tabular-nums text-[var(--text-muted)] bg-[var(--bg-canvas)]/70 px-2 py-0.5 rounded">
              %{progressPercent}
            </span>
          </div>
          <div className="h-[2px] w-full bg-[var(--border-subtle)]">
            <div className="h-full bg-[var(--accent)]/60 transition-[width] duration-200" style={{width: `${progressPercent}%`}} />
          </div>
        </div>
      )}

      {/* Kindle Footer Bar with Explicit Prev / Next Buttons */}
      <footer
        className={`absolute bottom-0 inset-x-0 z-30 border-t border-[var(--border-subtle)] bg-[var(--bg-bar)] backdrop-blur-md pb-safe transition-all duration-200 ${
          showChrome ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-full pointer-events-none'
        }`}
      >
        <div className="max-w-3xl mx-auto px-3 sm:px-4 py-2.5 flex flex-col gap-1.5">
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={goPrevPage}
              disabled={isLoading || Boolean(error)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-primary)] disabled:opacity-35 cursor-pointer whitespace-nowrap shrink-0"
              aria-label="Önceki sayfa"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Önceki</span>
            </button>

            <input
              type="range"
              min={0}
              max={100}
              value={progressPercent}
              onChange={(e) => {
                const targetPct = Number(e.target.value);
                setProgressPercent(targetPct);
                if (locationsReady && bookRef.current?.locations && renditionRef.current) {
                  try {
                    const cfi = bookRef.current.locations.cfiFromPercentage(targetPct / 100);
                    if (cfi) void renditionRef.current.display(cfi);
                  } catch {}
                }
              }}
              className="reader-scrubber flex-1 cursor-pointer min-w-0"
              aria-label="Kitap ilerleme çubuğu"
            />

            <button
              type="button"
              onClick={goNextPage}
              disabled={isLoading || Boolean(error)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-primary)] disabled:opacity-35 cursor-pointer whitespace-nowrap shrink-0"
              aria-label="Sonraki sayfa"
            >
              <span>Sonraki</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] tabular-nums">
            <span>Kitabın bitmesine tahmini {remainingMinutes} dk kaldı</span>
            <span className="font-semibold text-[var(--text-primary)]">%{progressPercent}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
