import {useCallback, useEffect, useRef, useState} from 'react';
import type {TouchEvent} from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Loader2,
  Menu,
  SunMedium,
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
} from '../lib/db';
import {getEpubLib} from '../lib/epub';
import {generateHighlightId, getHighlightSwatch, HIGHLIGHT_COLORS} from '../lib/highlights';
import type {BookBookmark, BookHighlight, BookMeta, HighlightColor, ThemeMode} from '../types';
import {emitLumosSpark} from './LumosTouchSpark';
import {ReaderEdgeControls} from './ReaderEdgeControls';
import {ReaderMarginOrnaments} from './ReaderMarginOrnaments';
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
  const [showChrome, setShowChrome] = useState(true);
  const [progressPercent, setProgressPercent] = useState(() =>
    book.totalPages > 1 ? Math.min(100, Math.round(((book.currentPage || 1) / book.totalPages) * 100)) : 0,
  );
  const [locationsReady, setLocationsReady] = useState(false);
  const [currentCfi, setCurrentCfi] = useState<string>(book.currentCfi || '');
  const [totalPages] = useState(Math.max(1, book.totalPages));
  const [pageFlash, setPageFlash] = useState<'prev' | 'next' | null>(null);

  // Settings & Drawers
  const [fontSize, setFontSize] = useState<number>(18);
  const [fontFamily, setFontFamily] = useState<'serif' | 'sans'>('serif');
  const [lineSpacing, setLineSpacing] = useState<number>(1.6);
  const [isAaOpen, setIsAaOpen] = useState(false);
  const [activeDrawer, setActiveDrawer] = useState<'toc' | 'highlights' | 'bookmarks' | null>(
    initialDrawerOpen ? 'highlights' : null,
  );

  // Highlights, Notes & Bookmarks
  const [highlights, setHighlights] = useState<BookHighlight[]>([]);
  const [bookmarks, setBookmarks] = useState<BookBookmark[]>([]);
  const [toc, setToc] = useState<Array<{label: string; href: string}>>([]);
  const [selectionPopup, setSelectionPopup] = useState<SelectionPopupState | null>(null);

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
  const isBlockedRef = useRef(false);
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
    isBlockedRef.current = Boolean(activeDrawer || noteModal || dictionaryWord || isAaOpen);
  }, [activeDrawer, dictionaryWord, isAaOpen, noteModal]);

  const applyRenditionStyles = useCallback(
    (
      rendition: any,
      currentTheme: ThemeMode,
      fSize: number,
      fFamily: 'serif' | 'sans',
      lSpacing: number,
    ) => {
      if (!rendition) return;

      const paletteMap: Record<ThemeMode, {bg: string; fg: string; link: string}> = {
        cream: {bg: '#F4EFE6', fg: '#2A241D', link: '#2A4D57'},
        day: {bg: '#FFFFFF', fg: '#171A20', link: '#1D3C5E'},
        night: {bg: '#13161B', fg: '#E7E4DC', link: '#7AB0BF'},
        amoled: {bg: '#000000', fg: '#B0ACA4', link: '#8DAAB4'},
        rednight: {bg: '#140C08', fg: '#D99B66', link: '#E6AE7D'},
      };
      const {bg, fg, link} = paletteMap[currentTheme] ?? paletteMap.cream;

      rendition.themes.default({
        html: {
          background: `${bg} !important`,
        },
        body: {
          background: `${bg} !important`,
          color: `${fg} !important`,
          'font-size': `${fSize}px !important`,
          'font-family':
            fFamily === 'serif'
              ? 'Georgia, "Times New Roman", serif !important'
              : '"Plus Jakarta Sans", system-ui, sans-serif !important',
          'line-height': `${lSpacing} !important`,
          padding: '20px !important',
        },
        'p, div, span, li, blockquote, h1, h2, h3, h4, h5, h6': {
          color: `${fg} !important`,
          'line-height': `${lSpacing} !important`,
        },
        a: {
          color: `${link} !important`,
        },
      });
    },
    [],
  );

  // Load book & highlights from IndexedDB and wire iframe hooks
  useEffect(() => {
    let active = true;
    const contentSet = activeContentsRef.current;

    async function load() {
      setIsLoading(true);
      setLocationsReady(false);
      setError(null);

      try {
        const [buffer, storedHighlights, storedBookmarks] = await Promise.all([
          getBookFile(book.id),
          getHighlightsByBook(book.id),
          getBookBookmarks(book.id),
        ]);
        if (!active) return;
        if (!buffer) {
          throw new Error('EPUB dosyası yerel depoda bulunamadı.');
        }

        setHighlights(storedHighlights);
        setBookmarks(storedBookmarks);

        const ePub = await getEpubLib();
        const bookInstance = ePub(buffer);
        bookRef.current = bookInstance;
        await bookInstance.ready;

        if (!active || !viewerRef.current) return;

        const rendition = bookInstance.renderTo(viewerRef.current, {
          width: '100%',
          height: '100%',
          spread: 'auto',
        });
        renditionRef.current = rendition;

        const navigation = await bookInstance.loaded.navigation;
        if (active && navigation?.toc) {
          setToc(navigation.toc);
        }

        applyRenditionStyles(rendition, theme, fontSize, fontFamily, lineSpacing);

        // Inject keydown, touch swipe, and tap-zone handling directly inside EPUB iframe documents
        rendition.hooks.content.register((contents: any) => {
          contentSet.add(contents);
          const doc = contents?.document as Document | undefined;
          const win = contents?.window as Window | undefined;
          if (!doc || !win) return;

          // Inject desktop sparkle cursor inside EPUB iframe while preserving text selection cursor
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
            `;
            doc.head?.appendChild(styleEl);
          }

          let iframeTouchStart: {x: number; y: number; time: number} | null = null;
          let lastTouchMoved = false;

          const handleIframeKeyDown = (e: KeyboardEvent) => {
            const target = e.target as HTMLElement | null;
            if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return;
            if (e.key === 'Escape') {
              if (isBlockedRef.current) return;
              onCloseRef.current();
              return;
            }
            if (isBlockedRef.current) return;

            if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
              e.preventDefault();
              goNextRef.current();
            } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
              e.preventDefault();
              goPrevRef.current();
            }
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

          const handleIframeTouchEnd = (e: globalThis.TouchEvent) => {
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

            if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4 && dt < 500) {
              if (dx < 0) {
                goNextRef.current();
              } else {
                goPrevRef.current();
              }
            }
          };

          const handleIframeClick = (e: MouseEvent) => {
            if (lastTouchMoved) {
              lastTouchMoved = false;
              return;
            }
            if (isBlockedRef.current) return;

            const el = e.target as HTMLElement | null;
            if (el?.closest('a[href]')) return;

            const sel = win.getSelection();
            if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) return;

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

          doc.addEventListener('keydown', handleIframeKeyDown);
          doc.addEventListener('touchstart', handleIframeTouchStart, {passive: true});
          doc.addEventListener('touchend', handleIframeTouchEnd, {passive: true});
          doc.addEventListener('click', handleIframeClick);

          contents.on?.('unload', () => {
            contentSet.delete(contents);
            doc.removeEventListener('keydown', handleIframeKeyDown);
            doc.removeEventListener('touchstart', handleIframeTouchStart);
            doc.removeEventListener('touchend', handleIframeTouchEnd);
            doc.removeEventListener('click', handleIframeClick);
          });
        });

        rendition.on('relocated', (location: any) => {
          if (!active) return;
          const cfi = location?.start?.cfi;
          if (cfi) setCurrentCfi(cfi);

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
            const range = rendition.getRange(cfiRange);
            const selectedText = range?.toString().replace(/\s+/g, ' ').trim();
            if (!selectedText) return;

            const winSel = contents?.window?.getSelection?.() ?? window.getSelection();
            const selRange = winSel && winSel.rangeCount > 0 ? winSel.getRangeAt(0) : range;
            const rect = selRange?.getBoundingClientRect?.();
            if (!rect) return;

            const frameEl = contents?.window?.frameElement as HTMLElement | null;
            const frameRect = frameEl?.getBoundingClientRect();
            const absLeft = (frameRect?.left ?? 0) + rect.left;
            const absTop = (frameRect?.top ?? 0) + rect.top;
            const absBottom = (frameRect?.top ?? 0) + rect.bottom;

            const halfWidth = 140;
            const margin = 12;
            const x = Math.max(
              halfWidth + margin,
              Math.min(window.innerWidth - halfWidth - margin, absLeft + rect.width / 2),
            );
            const placement: 'above' | 'below' = absTop > 120 ? 'above' : 'below';
            const y =
              placement === 'above'
                ? Math.max(66, absTop - 10)
                : Math.min(window.innerHeight - 76, absBottom + 10);

            setSelectionPopup({
              x,
              y,
              placement,
              text: selectedText,
              cfiRange,
            });
          } catch {}
        });

        await rendition.display(book.currentCfi || undefined);

        // Apply persisted highlights visually on the EPUB pages
        for (const hl of storedHighlights) {
          if (hl.cfi) {
            try {
              rendition.annotations.add(
                'highlight',
                hl.cfi,
                {},
                undefined,
                `hl-${hl.color}`,
                {
                  fill: getHighlightSwatch(hl.color),
                  'fill-opacity': '0.38',
                  'mix-blend-mode': 'multiply',
                },
              );
            } catch {}
          }
        }

        if (active) setIsLoading(false);

        // Generate locations asynchronously so progress slider works without blocking initial render
        void bookInstance.locations
          .generate(1200)
          .then(() => {
            if (!active) return;
            setLocationsReady(true);
            const current = rendition.currentLocation?.();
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
        bookRef.current?.destroy();
      } catch {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book.id]);

  useEffect(() => {
    if (renditionRef.current) {
      applyRenditionStyles(renditionRef.current, theme, fontSize, fontFamily, lineSpacing);
    }
  }, [applyRenditionStyles, fontFamily, fontSize, lineSpacing, theme]);

  // Outer Touch Swipe Handlers (e.g. padding margins around iframe)
  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    if (event.touches.length !== 1 || isBlockedRef.current) return;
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

      if (renditionRef.current && payload.cfiRange) {
        try {
          renditionRef.current.annotations.add(
            'highlight',
            payload.cfiRange,
            {},
            undefined,
            `hl-${color}`,
            {
              fill: getHighlightSwatch(color),
              'fill-opacity': '0.38',
              'mix-blend-mode': 'multiply',
            },
          );
        } catch {}
      }

      setHighlights((prev) => [...prev, hl]);
      clearIframeSelection();
      setNoteModal(null);
      setNoteInput('');
      await saveHighlight(hl).catch(() => {});
    },
    [book.id, clearIframeSelection, selectionPopup],
  );

  const handleRemoveHighlight = useCallback(async (hl: BookHighlight) => {
    if (hl.cfi && renditionRef.current) {
      try {
        renditionRef.current.annotations.remove(hl.cfi, 'highlight');
      } catch {}
    }
    await deleteHighlight(hl.id).catch(() => {});
    setHighlights((prev) => prev.filter((x) => x.id !== hl.id));
  }, []);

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

            <button
              type="button"
              onClick={() => setIsAaOpen((v) => !v)}
              aria-label="Yazı ve Görünüm Ayarları"
              className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-bold cursor-pointer"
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

      {/* Main EPUB Viewer Container (center stays completely free for native text selection) */}
      <div className="relative flex-1 w-full h-full flex items-center justify-center overflow-hidden pt-14 pb-16">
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

        <div ref={viewerRef} className="relative z-20 w-full h-full md:px-32 lg:px-48" />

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

      {/* Low-opacity parchment ink ornaments in left/right margins (hidden on <= 768px) */}
      {!error && !isLoading && <ReaderMarginOrnaments visible={showMarginOrnaments} />}

      {/* Physical z-50 Edge Tap Strips above EPUB iframe (center remains unobstructed) */}
      {!error && !isLoading && (
        <ReaderEdgeControls
          showChrome={showChrome}
          canGoPrev={true}
          canGoNext={true}
          onPrevPage={goPrevPage}
          onNextPage={goNextPage}
        />
      )}

      {/* Selection Popup Menu */}
      {selectionPopup && (
        <div
          role="toolbar"
          className="fixed z-[60] flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] shadow-2xl"
          style={{
            left: `${selectionPopup.x}px`,
            top: `${selectionPopup.y}px`,
            transform: selectionPopup.placement === 'above' ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {HIGHLIGHT_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => void handleCreateHighlight(c.id)}
              title={`${c.label} ile çiz`}
              className="w-8 h-8 rounded-full transition-transform hover:scale-110 cursor-pointer shadow-sm"
              style={{backgroundColor: c.swatch, border: `1px solid ${c.border}`}}
            />
          ))}
          <div className="w-px h-5 bg-[var(--border-subtle)] mx-0.5" />
          <button
            type="button"
            onClick={() => {
              setNoteModal({text: selectionPopup.text, cfiRange: selectionPopup.cfiRange});
              clearIframeSelection();
            }}
            className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-[var(--accent)] text-[var(--accent-fg)] cursor-pointer whitespace-nowrap"
          >
            Not Ekle
          </button>
          <button
            type="button"
            onClick={() => void handleLookupDictionary()}
            className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] cursor-pointer whitespace-nowrap"
          >
            Sözlük
          </button>
          <button
            type="button"
            onClick={clearIframeSelection}
            className="p-1 rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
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
                  void handleCreateHighlight('yellow', noteInput.trim() || undefined, {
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



      {/* Aa Settings Flyout */}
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

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>Yazı Boyutu</span>
                <span className="tabular-nums">{fontSize}px</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setFontSize((s) => Math.max(14, s - 2))}
                  className="flex-1 py-1.5 rounded-lg bg-[var(--bg-surface)] text-xs font-bold border border-[var(--border-subtle)] cursor-pointer"
                >
                  A-
                </button>
                <button
                  type="button"
                  onClick={() => setFontSize((s) => Math.min(28, s + 2))}
                  className="flex-1 py-1.5 rounded-lg bg-[var(--bg-surface)] text-sm font-bold border border-[var(--border-subtle)] cursor-pointer"
                >
                  A+
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--text-secondary)]">Yazı Tipi</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setFontFamily('serif')}
                  className={`py-2 rounded-xl text-xs font-serif font-medium border cursor-pointer ${
                    fontFamily === 'serif'
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]'
                      : 'bg-[var(--bg-surface)] border-[var(--border-subtle)]'
                  }`}
                >
                  Serif
                </button>
                <button
                  type="button"
                  onClick={() => setFontFamily('sans')}
                  className={`py-2 rounded-xl text-xs font-sans font-medium border cursor-pointer ${
                    fontFamily === 'sans'
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]'
                      : 'bg-[var(--bg-surface)] border-[var(--border-subtle)]'
                  }`}
                >
                  Sans
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--text-secondary)]">Satır Aralığı</label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  {label: 'Sıkı', value: 1.4},
                  {label: 'Rahat', value: 1.6},
                  {label: 'Geniş', value: 1.9},
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setLineSpacing(opt.value)}
                    className={`py-1.5 rounded-xl text-xs font-medium border cursor-pointer ${
                      lineSpacing === opt.value
                        ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]'
                        : 'bg-[var(--bg-surface)] border-[var(--border-subtle)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleMarginOrnaments}
              aria-pressed={showMarginOrnaments}
              className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] cursor-pointer"
            >
              <span>Kenar Süslerini Göster/Gizle</span>
              {showMarginOrnaments ? (
                <Eye className="w-4 h-4 text-[var(--accent)] shrink-0" />
              ) : (
                <EyeOff className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
              )}
            </button>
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
