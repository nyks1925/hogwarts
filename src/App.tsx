import {useCallback, useEffect, useRef, useState} from 'react';
import {LibraryView} from './components/LibraryView';
import {LumosTouchSpark} from './components/LumosTouchSpark';
import {OfflineBanner} from './components/OfflineBanner';
import {ReaderView} from './components/ReaderView';
import {EpubReaderView} from './components/EpubReaderView';
import {deleteBook, getAllBooks, saveBook, setBookFinished, updateBookProgress} from './lib/db';
import {extractEpubInfoAndCover} from './lib/epub';
import {extractPdfInfoAndCover} from './lib/pdf';
import {
  getInitialHouse,
  getStoredHousePoints,
  recordBookFinishedPoints,
  recordBookPagePoints,
  saveSelectedHouse,
} from './lib/wizardProfile';
import type {BookMeta, HogwartsHouseId, ThemeMode} from './types';

const THEME_STORAGE_KEY = 'sayfa_reader_theme';
const WARMTH_STORAGE_KEY = 'sayfa_screen_warmth';
const DIMMER_STORAGE_KEY = 'sayfa_screen_dimmer';
const ORNAMENTS_STORAGE_KEY = 'sayfa_show_margin_ornaments';
const MAX_FILE_BYTES = 200 * 1024 * 1024; // 200 MB limit

const THEME_META_COLORS: Record<ThemeMode, string> = {
  cream: '#F4EFE6',
  sepia: '#FBF0D9',
  day: '#FFFFFF',
  lowcontrast: '#E5E5E5',
  night: '#121212',
  amoled: '#000000',
  rednight: '#140C08',
};

function getInitialTheme(): ThemeMode {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (
      stored === 'cream' ||
      stored === 'sepia' ||
      stored === 'day' ||
      stored === 'lowcontrast' ||
      stored === 'night' ||
      stored === 'amoled' ||
      stored === 'rednight'
    ) {
      return stored;
    }
  } catch {}
  return 'cream';
}

function getInitialWarmth(): number {
  try {
    const stored = window.localStorage.getItem(WARMTH_STORAGE_KEY);
    if (stored !== null) {
      const parsed = Number(stored);
      if (!Number.isNaN(parsed)) return Math.max(0, Math.min(90, parsed));
    }
  } catch {}
  return 0;
}

function getInitialDimmer(): number {
  try {
    const stored = window.localStorage.getItem(DIMMER_STORAGE_KEY);
    if (stored !== null) {
      const parsed = Number(stored);
      if (!Number.isNaN(parsed)) return Math.max(0, Math.min(70, parsed));
    }
  } catch {}
  return 0;
}

function getInitialOrnaments(): boolean {
  try {
    const stored = window.localStorage.getItem(ORNAMENTS_STORAGE_KEY);
    if (stored === 'false') return false;
  } catch {}
  return true;
}

function generateBookId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `book_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [screenWarmth, setScreenWarmth] = useState<number>(getInitialWarmth);
  const [screenDimmer, setScreenDimmer] = useState<number>(getInitialDimmer);
  const [showMarginOrnaments, setShowMarginOrnaments] = useState<boolean>(getInitialOrnaments);
  const [selectedHouse, setSelectedHouse] = useState<HogwartsHouseId>(getInitialHouse);
  const [housePoints, setHousePoints] = useState<number>(getStoredHousePoints);
  const [books, setBooks] = useState<BookMeta[]>([]);
  const booksRef = useRef<BookMeta[]>([]);
  const housePointsRef = useRef<number>(housePoints);
  const [activeBookId, setActiveBookId] = useState<string | null>(null);
  const [openReaderWithQuotes, setOpenReaderWithQuotes] = useState(false);
  const [isLoadingLibrary, setIsLoadingLibrary] = useState(true);
  const [isImporting, setIsImporting] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const dragDepthRef = useRef(0);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    const metaTheme = document.getElementById('meta-theme-color');
    if (metaTheme) {
      metaTheme.setAttribute('content', activeBookId ? THEME_META_COLORS[theme] : '#0D0A09');
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {}
  }, [theme, activeBookId]);

  useEffect(() => {
    try {
      window.localStorage.setItem(WARMTH_STORAGE_KEY, String(screenWarmth));
    } catch {}
  }, [screenWarmth]);

  useEffect(() => {
    try {
      window.localStorage.setItem(DIMMER_STORAGE_KEY, String(screenDimmer));
    } catch {}
  }, [screenDimmer]);

  useEffect(() => {
    try {
      window.localStorage.setItem(ORNAMENTS_STORAGE_KEY, String(showMarginOrnaments));
    } catch {}
  }, [showMarginOrnaments]);

  const handleToggleMarginOrnaments = useCallback(() => {
    setShowMarginOrnaments((v) => !v);
  }, []);

  const handleSelectHouse = useCallback((house: HogwartsHouseId) => {
    setSelectedHouse(house);
    saveSelectedHouse(house);
  }, []);

  useEffect(() => {
    booksRef.current = books;
  }, [books]);

  useEffect(() => {
    housePointsRef.current = housePoints;
  }, [housePoints]);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const stored = await getAllBooks();
        if (active) setBooks(stored);
      } catch (err) {
        if (active) {
          setErrorMessage(err instanceof Error ? err.message : 'Kütüphane yüklenemedi.');
        }
      } finally {
        if (active) setIsLoadingLibrary(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  const handleAddFiles = useCallback(async (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    // Extension-first detection so mobile OS MIME quirks never misclassify EPUB files
    const validFiles = incoming.filter((file) => {
      const lowerName = file.name.toLowerCase();
      return lowerName.endsWith('.epub') || lowerName.endsWith('.pdf');
    });

    if (validFiles.length === 0) {
      setErrorMessage('Yalnızca .pdf ve .epub uzantılı e-kitap dosyaları eklenebilir.');
      return;
    }

    setErrorMessage(null);
    setIsImporting(true);

    const added: BookMeta[] = [];
    const failedMessages: string[] = [];

    for (let i = 0; i < validFiles.length; i += 1) {
      const file = validFiles[i];
      const lowerName = file.name.toLowerCase();
      const isEpub = lowerName.endsWith('.epub');

      if (file.size > MAX_FILE_BYTES) {
        failedMessages.push(`${file.name} (200 MB sınırını aşıyor)`);
        continue;
      }

      setImportStatus(
        validFiles.length > 1
          ? `Kitap ekleniyor (${i + 1}/${validFiles.length}): ${file.name}`
          : `İşleniyor: ${file.name}`,
      );

      try {
        const arrayBuffer = await file.arrayBuffer();

        if (isEpub) {
          // Strict EPUB pipeline: never invokes pdfjsLib
          const {title, author, totalPages, coverDataUrl} = await extractEpubInfoAndCover(
            arrayBuffer,
            file.name,
          );
          const meta: BookMeta = {
            id: generateBookId(),
            title,
            author,
            fileName: file.name,
            fileSize: file.size,
            totalPages,
            currentPage: 1,
            coverDataUrl,
            addedAt: Date.now(),
            lastReadAt: null,
            source: 'epub',
            type: 'epub',
          };
          await saveBook(meta, arrayBuffer);
          added.push(meta);
        } else {
          const {title, totalPages, coverDataUrl} = await extractPdfInfoAndCover(arrayBuffer, file.name);
          const meta: BookMeta = {
            id: generateBookId(),
            title,
            fileName: file.name,
            fileSize: file.size,
            totalPages,
            currentPage: 1,
            coverDataUrl,
            addedAt: Date.now(),
            lastReadAt: null,
            source: 'pdf',
            type: 'pdf',
          };
          await saveBook(meta, arrayBuffer);
          added.push(meta);
        }
      } catch (err) {
        const detail = err instanceof Error ? err.message : 'Dosya okunamadı veya kaydedilemedi';
        failedMessages.push(`${file.name}: ${detail}`);
      }
    }

    if (added.length > 0) {
      setBooks((prev) => [...added.reverse(), ...prev]);
    }

    if (failedMessages.length > 0) {
      setErrorMessage(failedMessages.join(' • '));
    }

    setImportStatus(null);
    setIsImporting(false);
  }, []);

  useEffect(() => {
    if (activeBookId) {
      setIsDraggingFile(false);
      dragDepthRef.current = 0;
      return;
    }

    const hasFiles = (e: DragEvent) =>
      Array.from(e.dataTransfer?.types ?? []).includes('Files');

    const onDragEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepthRef.current += 1;
      setIsDraggingFile(true);
    };

    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    };

    const onDragLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) setIsDraggingFile(false);
    };

    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepthRef.current = 0;
      setIsDraggingFile(false);
      const files = e.dataTransfer?.files;
      if (files && files.length > 0) {
        void handleAddFiles(files);
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);

    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [activeBookId, handleAddFiles]);

  const handleOpenBook = useCallback((book: BookMeta) => {
    setErrorMessage(null);
    setOpenReaderWithQuotes(false);
    setActiveBookId(book.id);
    window.scrollTo(0, 0);
  }, []);

  const handleCloseReader = useCallback(() => {
    setActiveBookId(null);
    setOpenReaderWithQuotes(false);
    setBooks((prev) =>
      [...prev].sort((a, b) => (b.lastReadAt ?? b.addedAt) - (a.lastReadAt ?? a.addedAt)),
    );
  }, []);

  const handleProgressChange = useCallback(
    (bookId: string, currentPage: number, lastReadAt: number, cfi?: string) => {
      const targetBook = booksRef.current.find((b) => b.id === bookId);
      if (targetBook) {
        const nextPoints = recordBookPagePoints(targetBook, currentPage, housePointsRef.current);
        if (nextPoints !== housePointsRef.current) {
          housePointsRef.current = nextPoints;
          setHousePoints(nextPoints);
        }
      }

      setBooks((prev) =>
        prev.map((book) => {
          if (book.id !== bookId) return book;
          const clamped = Math.max(1, Math.min(book.totalPages, currentPage));
          return {
            ...book,
            currentPage: clamped,
            currentCfi: cfi ?? book.currentCfi,
            lastReadAt,
            isFinished: book.totalPages > 1 && clamped >= book.totalPages ? true : book.isFinished,
          };
        }),
      );
      void updateBookProgress(bookId, currentPage, lastReadAt, undefined, cfi).catch(() => {});
    },
    [],
  );

  const handleToggleFinished = useCallback((id: string, isFinished: boolean) => {
    const targetBook = booksRef.current.find((b) => b.id === id);
    if (targetBook && isFinished) {
      const nextPoints = recordBookFinishedPoints(targetBook, true, housePointsRef.current);
      if (nextPoints !== housePointsRef.current) {
        housePointsRef.current = nextPoints;
        setHousePoints(nextPoints);
      }
    }

    setBooks((prev) =>
      prev.map((book) =>
        book.id === id
          ? {
              ...book,
              isFinished,
              lastReadAt: isFinished && book.lastReadAt === null ? Date.now() : book.lastReadAt,
            }
          : book,
      ),
    );
    void setBookFinished(id, isFinished, false).catch(() => {});
  }, []);

  const handleRereadBook = useCallback((book: BookMeta) => {
    setBooks((prev) =>
      prev.map((item) =>
        item.id === book.id
          ? {...item, currentPage: 1, currentCfi: undefined, isFinished: false, lastReadAt: Date.now()}
          : item,
      ),
    );
    void setBookFinished(book.id, false, true).catch(() => {});
    setErrorMessage(null);
    setOpenReaderWithQuotes(false);
    setActiveBookId(book.id);
    window.scrollTo(0, 0);
  }, []);

  const handleOpenBookQuotes = useCallback((book: BookMeta) => {
    setErrorMessage(null);
    setOpenReaderWithQuotes(true);
    setActiveBookId(book.id);
    window.scrollTo(0, 0);
  }, []);

  const handleDeleteBook = useCallback(
    async (id: string) => {
      try {
        await deleteBook(id);
        setBooks((prev) => prev.filter((b) => b.id !== id));
        if (activeBookId === id) setActiveBookId(null);
      } catch {
        setErrorMessage('Kitap silinirken bir sorun oluştu.');
      }
    },
    [activeBookId],
  );

  const activeBook = activeBookId ? books.find((b) => b.id === activeBookId) ?? null : null;
  const isActiveEpub = activeBook
    ? activeBook.source === 'epub' ||
      activeBook.type === 'epub' ||
      activeBook.fileName.toLowerCase().endsWith('.epub')
    : false;

  const dimmerOverlay =
    screenDimmer > 0 ? (
      <div
        aria-hidden="true"
        className="fixed inset-0 z-[90] pointer-events-none transition-opacity duration-150"
        style={{backgroundColor: `rgba(0, 0, 0, ${screenDimmer / 100})`}}
      />
    ) : null;

  if (activeBook) {
    return (
      <>
        {isActiveEpub ? (
          <EpubReaderView
            book={activeBook}
            theme={theme}
            screenWarmth={screenWarmth}
            screenDimmer={screenDimmer}
            showMarginOrnaments={showMarginOrnaments}
            onThemeChange={setTheme}
            onWarmthChange={setScreenWarmth}
            onDimmerChange={setScreenDimmer}
            onToggleMarginOrnaments={handleToggleMarginOrnaments}
            onClose={handleCloseReader}
            onProgressChange={handleProgressChange}
            initialDrawerOpen={openReaderWithQuotes}
          />
        ) : (
          <ReaderView
            book={activeBook}
            theme={theme}
            screenWarmth={screenWarmth}
            screenDimmer={screenDimmer}
            showMarginOrnaments={showMarginOrnaments}
            onThemeChange={setTheme}
            onWarmthChange={setScreenWarmth}
            onDimmerChange={setScreenDimmer}
            onToggleMarginOrnaments={handleToggleMarginOrnaments}
            onClose={handleCloseReader}
            onProgressChange={handleProgressChange}
            initialDrawerOpen={openReaderWithQuotes}
          />
        )}
        <OfflineBanner />
        <LumosTouchSpark />
        {dimmerOverlay}
      </>
    );
  }

  return (
    <>
      <LibraryView
        books={books}
        theme={theme}
        screenWarmth={screenWarmth}
        screenDimmer={screenDimmer}
        selectedHouse={selectedHouse}
        housePoints={housePoints}
        onSelectHouse={handleSelectHouse}
        onThemeChange={setTheme}
        onWarmthChange={setScreenWarmth}
        onDimmerChange={setScreenDimmer}
        onAddFiles={handleAddFiles}
        onOpenBook={handleOpenBook}
        onDeleteBook={handleDeleteBook}
        onToggleFinished={handleToggleFinished}
        onRereadBook={handleRereadBook}
        onOpenBookQuotes={handleOpenBookQuotes}
        isLoadingLibrary={isLoadingLibrary}
        isImporting={isImporting}
        importStatus={importStatus}
        errorMessage={errorMessage}
        onDismissError={() => setErrorMessage(null)}
        isDraggingFile={isDraggingFile}
      />
      <OfflineBanner />
      <LumosTouchSpark />
      {dimmerOverlay}
    </>
  );
}
