import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {ChangeEvent} from 'react';
import {
  AlertCircle,
  Award,
  BookOpen,
  CheckCircle2,
  Eye,
  FlaskConical,
  Highlighter,
  Loader2,
  PartyPopper,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {getAllHighlights} from '../lib/db';
import {calculateProgressPercent, formatFileSize} from '../lib/pdf';
import {getHouseDefinition, getWizardRank} from '../lib/wizardProfile';
import type {BookFilter, BookMeta, HogwartsHouseId, ThemeMode} from '../types';
import {BasicSpellsParchment, type SpellId} from './BasicSpellsParchment';
import {BookCover} from './BookCover';
import {FloatingCeilingCandles, type CeilingCandleMode} from './FloatingCeilingCandles';
import {PWAInstallButton} from './PWAInstallButton';
import {SortingHatCard} from './SortingHatCard';
import {LumosNoxToggle, THEME_OPTIONS} from './ThemeSwitcher';
import {getBooksPerRow, WoodenBookshelf} from './WoodenBookshelf';

interface LibraryViewProps {
  books: BookMeta[];
  theme: ThemeMode;
  screenWarmth: number;
  screenDimmer: number;
  selectedHouse: HogwartsHouseId;
  housePoints: number;
  onSelectHouse: (house: HogwartsHouseId) => void;
  onThemeChange: (theme: ThemeMode) => void;
  onWarmthChange: (warmth: number) => void;
  onDimmerChange: (dimmer: number) => void;
  onAddFiles: (files: FileList | File[]) => void;
  onOpenBook: (book: BookMeta) => void;
  onDeleteBook: (id: string) => void;
  onToggleFinished: (id: string, isFinished: boolean) => void;
  onRereadBook: (book: BookMeta) => void;
  onOpenBookQuotes: (book: BookMeta) => void;
  isLoadingLibrary: boolean;
  isImporting: boolean;
  importStatus: string | null;
  errorMessage: string | null;
  onDismissError: () => void;
  isDraggingFile: boolean;
}

function isBookFinished(book: BookMeta): boolean {
  if (typeof book.isFinished === 'boolean') return book.isFinished;
  return book.lastReadAt !== null && book.totalPages > 1 && book.currentPage >= book.totalPages;
}

const FILTER_OPTIONS: Array<{id: BookFilter; label: string}> = [
  {id: 'all', label: 'Tümü'},
  {id: 'reading', label: 'Okunuyor'},
  {id: 'finished', label: 'Tamamlandı'},
];

const HALL_IMAGES = {
  flourishBlotts: '/assets/aistudio/e04e3a662174e51c6f580ab1c7597aef_8a065769.jpg',
  libraryAisle: '/assets/aistudio/a91b6924dd6675c85a953df932452b8e_730e43cc.jpg',
  commonRoom: '/assets/aistudio/a8c6374b9d5e507c6ef6a79fb6c89ffb_444ff3aa.jpg',
  greatHallChess: '/assets/aistudio/49697871a1f84b91e641fd369ccbd02e_41da8098.jpg',
  restrictedSection: '/assets/aistudio/e2315f3cdb6e96cb80ec46acef10f6ef_0f08d289.jpg',
  greatHallFeast: '/assets/aistudio/90e079f96e95e4da2157e771d85c9d60_d2fd3df5.jpg',
  hogwartsLetters: '/assets/aistudio/b67b936f0b956491834125b8b989b9a2_81661101.jpg',
  sortingHat: '/assets/aistudio/se_men__apka_8f7654cd.jpg',
};

const WIZARD_WISDOM_QUOTES: Array<{quote: string; author: string}> = [
  {
    quote: 'En karanlık zamanlarda bile mutluluk bulunabilir; yeter ki ışığı açmayı unutmayalım.',
    author: 'Kadim Kütüphane Bilgesi',
  },
  {
    quote: 'Kelimeler, bizim tükenmez sihir kaynağımızdır; hem yaralar hem de iyileştirir.',
    author: 'Hogwarts Arşiv Yazıtı',
  },
  {
    quote: 'Bizi gerçekte kim olduğumuz konusunda belirleyen şey yeteneklerimiz değil, seçimlerimizdir.',
    author: 'Kütüphane Özdeyişi',
  },
  {
    quote: 'Okunan her sayfa, zihnin karanlık koridorlarında yakılan yeni bir meşaledir.',
    author: 'Yasak Bölüm Notları',
  },
];

interface RevelioNoteState {
  quote: string;
  sourceLabel: string;
  isWisdomFallback: boolean;
}

interface RiddikulusJokeState {
  category: 'Büyücü Fıkrası' | 'Tuhaf Hogwarts Kuralı';
  text: string;
}

const RIDDIKULUS_FUNNY_NOTES: RiddikulusJokeState[] = [
  {
    category: 'Tuhaf Hogwarts Kuralı',
    text: 'Hogwarts Kuralı #437: Koridorlarda kendi kendine marş söyleyen zırhlara "Alohomora" çekip onları gıdıklamak kesinlikle yasaktır — özellikle Filch devriyedeyken.',
  },
  {
    category: 'Büyücü Fıkrası',
    text: 'Bir Hogwarts öğrencisi iksir dersinde Snape\'e "Profesör, kazanım kendi kendine şarkı söylüyor!" demiş. Snape kaşını kaldırıp cevap vermiş: "Umarım notalara doğru basıyordur, yoksa Gryffindor\'dan 10 puan kırarım."',
  },
  {
    category: 'Tuhaf Hogwarts Kuralı',
    text: 'Kütüphane Kuralı #19: Yasak Bölüm\'deki kitaplar sizi ısırmaya kalkarsa, onlara karşılık olarak sırtlarını okşayın; ama asla "Riddikulus" diyerek fıkra anlatmaya çalışmayın — kıkırdayan kitaplar gece uyutmuyor.',
  },
  {
    category: 'Büyücü Fıkrası',
    text: 'Ron, Fred\'e sormuş: "Bertie Bott\'un Her Aromalı Şekerlerinden kulak kiri tadı nasıl çıkmış olabilir?" Fred gülümsemiş: "George bir gün yanlışlıkla Dumbledore\'un şeker kavanozunu test etti."',
  },
  {
    category: 'Tuhaf Hogwarts Kuralı',
    text: 'Hogwarts Kuralı #88: Hufflepuff mutfağından gece yarısı balkabağı böreği aşırırken ev cinlerine yakalanırsanız, kaçmak yerine tabağa bir kurabiye daha ister gibi oturun; gelenek gereği çay da ikram ederler.',
  },
  {
    category: 'Büyücü Fıkrası',
    text: 'Gilderoy Lockhart bir gün kütüphaneye girmiş ve "Bütün bu kitaplar benim hakkımda mı?" diye sormuş. Madam Pince gözlüğünün üzerinden bakıp "Hayır Bay Lockhart, burası Kurgu Dışı bölümü" demiş.',
  },
  {
    category: 'Tuhaf Hogwarts Kuralı',
    text: 'Şato Kuralı #312: Salı ve Perşembe günleri merdivenler şaka yapmayı sever; basamak atlamak yerine cebinizde daima bir çikolatalı kurbağa bulundurun ki merdiven gönlü olsun.',
  },
  {
    category: 'Büyücü Fıkrası',
    text: 'Harry, Seçmen Şapka\'ya "Neden bu kadar eski ve yamalı görünüyorsun?" diye sormuş. Şapka iç geçirmiş: "Bin yıldır öğrencilerin sınav stresli kafalarında oturuyorum, sen de olsan kırışırdın."',
  },
];

const RIDDIKULUS_SPARKS = [
  {id: 1, x: 18, y: 24, dx: -90, dy: -110, color: '#FF4D8D', size: 16, delay: 0},
  {id: 2, x: 32, y: 28, dx: -60, dy: -130, color: '#FFD166', size: 14, delay: 40},
  {id: 3, x: 48, y: 22, dx: 20, dy: -140, color: '#06D6A0', size: 18, delay: 80},
  {id: 4, x: 64, y: 26, dx: 75, dy: -120, color: '#38BDF8', size: 15, delay: 20},
  {id: 5, x: 80, y: 24, dx: 110, dy: -95, color: '#C084FC', size: 17, delay: 60},
  {id: 6, x: 24, y: 45, dx: -120, dy: -40, color: '#FB7185', size: 14, delay: 90},
  {id: 7, x: 42, y: 42, dx: -45, dy: -85, color: '#FDE047', size: 19, delay: 30},
  {id: 8, x: 56, y: 46, dx: 55, dy: -75, color: '#34D399', size: 16, delay: 70},
  {id: 9, x: 75, y: 44, dx: 125, dy: -45, color: '#60A5FA', size: 15, delay: 10},
  {id: 10, x: 15, y: 62, dx: -105, dy: 55, color: '#A78BFA', size: 17, delay: 50},
  {id: 11, x: 35, y: 66, dx: -70, dy: 95, color: '#F472B6', size: 14, delay: 100},
  {id: 12, x: 52, y: 64, dx: 15, dy: 110, color: '#FBBF24', size: 18, delay: 40},
  {id: 13, x: 68, y: 66, dx: 85, dy: 90, color: '#2DD4BF', size: 15, delay: 80},
  {id: 14, x: 84, y: 60, dx: 115, dy: 65, color: '#F97316', size: 16, delay: 20},
  {id: 15, x: 28, y: 36, dx: -95, dy: -65, color: '#22D3EE', size: 12, delay: 120},
  {id: 16, x: 50, y: 34, dx: 0, dy: -125, color: '#E879F9', size: 16, delay: 110},
  {id: 17, x: 70, y: 36, dx: 95, dy: -70, color: '#A3E635', size: 13, delay: 130},
  {id: 18, x: 22, y: 54, dx: -115, dy: 20, color: '#FACC15', size: 15, delay: 60},
  {id: 19, x: 46, y: 55, dx: -35, dy: 70, color: '#FB7185', size: 14, delay: 140},
  {id: 20, x: 60, y: 54, dx: 45, dy: 75, color: '#38BDF8', size: 17, delay: 90},
  {id: 21, x: 78, y: 52, dx: 120, dy: 15, color: '#F43F5E', size: 13, delay: 150},
  {id: 22, x: 40, y: 76, dx: -65, dy: 120, color: '#4ADE80', size: 16, delay: 70},
  {id: 23, x: 62, y: 76, dx: 65, dy: 115, color: '#F59E0B', size: 15, delay: 110},
  {id: 24, x: 50, y: 50, dx: -80, dy: -95, color: '#EC4899', size: 18, delay: 15},
  {id: 25, x: 50, y: 50, dx: 90, dy: -90, color: '#06B6D4', size: 18, delay: 35},
  {id: 26, x: 50, y: 50, dx: 85, dy: 85, color: '#84CC16', size: 16, delay: 55},
  {id: 27, x: 50, y: 50, dx: -85, dy: 85, color: '#A855F7', size: 16, delay: 75},
];

export function LibraryView({
  books,
  theme,
  screenWarmth,
  screenDimmer,
  selectedHouse,
  housePoints,
  onSelectHouse,
  onThemeChange,
  onWarmthChange,
  onDimmerChange,
  onAddFiles,
  onOpenBook,
  onDeleteBook,
  onToggleFinished,
  onRereadBook,
  onOpenBookQuotes,
  isLoadingLibrary,
  isImporting,
  importStatus,
  errorMessage,
  onDismissError,
}: LibraryViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const accioInputRef = useRef<HTMLInputElement>(null);
  const felixTimerRef = useRef<number | null>(null);
  const leviosaTimerRef = useRef<number | null>(null);
  const riddikulusTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const keyBufferRef = useRef('');
  const keyResetTimerRef = useRef<number | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<BookFilter>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectedFinishedBookId, setSelectedFinishedBookId] = useState<string | null>(null);
  const [showLightControls, setShowLightControls] = useState(false);
  const [felixRevealedBook, setFelixRevealedBook] = useState<BookMeta | null>(null);
  const [felixGlowingBookId, setFelixGlowingBookId] = useState<string | null>(null);
  const [spellBannerMessage, setSpellBannerMessage] = useState<string | null>(null);

  // Spell system states
  const [candleMode, setCandleMode] = useState<CeilingCandleMode>('lit');
  const [smokeBurstKey, setSmokeBurstKey] = useState(0);
  const [hallLighting, setHallLighting] = useState<'normal' | 'moonlight'>('normal');
  const [isLevitating, setIsLevitating] = useState(false);
  const [isRiddikulusActive, setIsRiddikulusActive] = useState(false);
  const [riddikulusBurstKey, setRiddikulusBurstKey] = useState(0);
  const [riddikulusJoke, setRiddikulusJoke] = useState<RiddikulusJokeState | null>(null);
  const [accioOpen, setAccioOpen] = useState(false);
  const [accioQuery, setAccioQuery] = useState('');
  const [revelioNote, setRevelioNote] = useState<RevelioNoteState | null>(null);

  const [booksPerRow, setBooksPerRow] = useState(() =>
    typeof window !== 'undefined' ? getBooksPerRow(window.innerWidth) : 4,
  );

  useEffect(() => {
    const handleResize = () => setBooksPerRow(getBooksPerRow(window.innerWidth));
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      if (felixTimerRef.current !== null) window.clearTimeout(felixTimerRef.current);
      if (leviosaTimerRef.current !== null) window.clearTimeout(leviosaTimerRef.current);
      if (riddikulusTimerRef.current !== null) window.clearTimeout(riddikulusTimerRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (keyResetTimerRef.current !== null) window.clearTimeout(keyResetTimerRef.current);
    };
  }, []);

  const showSpellNotice = useCallback((message: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setSpellBannerMessage(message);
    toastTimerRef.current = window.setTimeout(() => {
      setSpellBannerMessage(null);
      toastTimerRef.current = null;
    }, 3800);
  }, []);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (files && files.length > 0) {
      onAddFiles(files);
    }
    event.target.value = '';
  };

  const triggerFilePicker = () => {
    fileInputRef.current?.click();
  };

  const stats = useMemo(() => {
    let readingCount = 0;
    let finishedCount = 0;
    for (const book of books) {
      if (isBookFinished(book)) finishedCount += 1;
      else readingCount += 1;
    }
    return {total: books.length, readingCount, finishedCount};
  }, [books]);

  const wizardRank = useMemo(() => getWizardRank(stats.finishedCount), [stats.finishedCount]);
  const houseDef = useMemo(() => getHouseDefinition(selectedHouse), [selectedHouse]);

  const scrollToShelfBook = useCallback((bookId: string) => {
    window.requestAnimationFrame(() => {
      const target = document.querySelector(`[data-book-id="${bookId}"]`);
      if (target instanceof HTMLElement) {
        target.scrollIntoView({behavior: 'smooth', block: 'center'});
      }
    });
  }, []);

  const handleFelixFelicisPick = useCallback(() => {
    if (felixTimerRef.current !== null) {
      window.clearTimeout(felixTimerRef.current);
      felixTimerRef.current = null;
    }

    const ongoingPool = books.filter((book) => !isBookFinished(book));
    if (ongoingPool.length === 0) {
      showSpellNotice(
        'Felix Felicis iksiri şu an "Okumaya Devam Edilen Büyülü Kitaplar" rafında açık bir eser bulamadı. Önce bir kitap ekleyebilirsin.',
      );
      return;
    }

    setSpellBannerMessage(null);
    setFilter('all');
    setSearchQuery('');
    const picked = ongoingPool[Math.floor(Math.random() * ongoingPool.length)];
    setFelixGlowingBookId(picked.id);
    setFelixRevealedBook(picked);
    scrollToShelfBook(picked.id);

    felixTimerRef.current = window.setTimeout(() => {
      setFelixRevealedBook(null);
      setFelixGlowingBookId(null);
      felixTimerRef.current = null;
      onOpenBook(picked);
    }, 1000);
  }, [books, onOpenBook, scrollToShelfBook, showSpellNotice]);

  const handleCastSpell = useCallback(
    (spell: SpellId) => {
      if (spell === 'felix') {
        handleFelixFelicisPick();
        return;
      }

      if (spell === 'riddikulus') {
        if (riddikulusTimerRef.current !== null) {
          window.clearTimeout(riddikulusTimerRef.current);
        }
        setIsRiddikulusActive(true);
        setRiddikulusBurstKey((k) => k + 1);
        const pickedJoke =
          RIDDIKULUS_FUNNY_NOTES[Math.floor(Math.random() * RIDDIKULUS_FUNNY_NOTES.length)];
        setRiddikulusJoke(pickedJoke);
        riddikulusTimerRef.current = window.setTimeout(() => {
          setIsRiddikulusActive(false);
          riddikulusTimerRef.current = null;
        }, 3200);
        return;
      }

      if (spell === 'nox') {
        if (candleMode === 'extinguished') {
          setCandleMode('lit');
          setHallLighting('normal');
          showSpellNotice('Tavan mumları yeniden yumuşak kehribar ışığıyla tutuştu.');
        } else {
          setCandleMode('extinguished');
          setSmokeBurstKey((k) => k + 1);
          setHallLighting('moonlight');
          showSpellNotice('Nox! Mumlar söndü, fitillerden duman yükseliyor ve salon ay ışığına büründü.');
        }
        return;
      }

      if (spell === 'accio') {
        setFilter('all');
        setSearchQuery('');
        setAccioOpen(true);
        window.setTimeout(() => {
          accioInputRef.current?.focus();
        }, 40);
        return;
      }

      if (spell === 'leviosa') {
        if (leviosaTimerRef.current !== null) {
          window.clearTimeout(leviosaTimerRef.current);
        }
        setIsLevitating(true);
        showSpellNotice('Wingardium Leviosa! Raftaki kitaplar 3 saniye boyunca havada süzülüyor.');
        leviosaTimerRef.current = window.setTimeout(() => {
          setIsLevitating(false);
          leviosaTimerRef.current = null;
        }, 3000);
        return;
      }

      if (spell === 'revelio') {
        void (async () => {
          try {
            const allHighlights = await getAllHighlights();
            if (allHighlights.length > 0) {
              const randomHl = allHighlights[Math.floor(Math.random() * allHighlights.length)];
              const matchedBook = books.find((b) => b.id === randomHl.bookId);
              const pageSuffix = randomHl.page ? ` · Sayfa ${randomHl.page}` : '';
              setRevelioNote({
                quote: randomHl.text,
                sourceLabel: `${matchedBook?.title ?? 'Kayıtlı Eser'}${pageSuffix}`,
                isWisdomFallback: false,
              });
              return;
            }
          } catch {}

          const fallback =
            WIZARD_WISDOM_QUOTES[Math.floor(Math.random() * WIZARD_WISDOM_QUOTES.length)];
          setRevelioNote({
            quote: fallback.quote,
            sourceLabel: fallback.author,
            isWisdomFallback: true,
          });
        })();
      }
    },
    [books, handleFelixFelicisPick, showSpellNotice],
  );

  // Desktop keyboard shortcut listener: riddikulus, accio, felix
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const active = document.activeElement;
      if (
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        active instanceof HTMLSelectElement ||
        (active instanceof HTMLElement && active.isContentEditable)
      ) {
        return;
      }

      if (event.key.length !== 1) return;
      const char = event.key.toLowerCase();
      if (!/[a-z]/.test(char)) return;

      keyBufferRef.current = (keyBufferRef.current + char).slice(-16);
      if (keyResetTimerRef.current !== null) {
        window.clearTimeout(keyResetTimerRef.current);
      }
      keyResetTimerRef.current = window.setTimeout(() => {
        keyBufferRef.current = '';
      }, 1800);

      const buf = keyBufferRef.current;
      if (buf.endsWith('riddikulus') || buf.endsWith('ridikulus')) {
        keyBufferRef.current = '';
        handleCastSpell('riddikulus');
      } else if (buf.endsWith('nox')) {
        keyBufferRef.current = '';
        handleCastSpell('nox');
      } else if (buf.endsWith('accio')) {
        keyBufferRef.current = '';
        handleCastSpell('accio');
      } else if (buf.endsWith('felix')) {
        keyBufferRef.current = '';
        handleCastSpell('felix');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleCastSpell]);

  const accioMatches = useMemo(() => {
    if (!accioOpen) return [];
    const q = accioQuery.trim().toLocaleLowerCase('tr');
    if (!q) return [];
    return books.filter((book) => {
      const t = book.title.toLocaleLowerCase('tr').includes(q);
      const a = book.author?.toLocaleLowerCase('tr').includes(q) ?? false;
      return t || a;
    });
  }, [accioOpen, accioQuery, books]);

  const accioMatchedIds = useMemo(
    () => new Set(accioMatches.map((b) => b.id)),
    [accioMatches],
  );

  useEffect(() => {
    if (accioMatches.length > 0) {
      scrollToShelfBook(accioMatches[0].id);
    }
  }, [accioMatches, scrollToShelfBook]);

  const lastReadBook = useMemo(() => {
    const ongoingOpened = books.filter((b) => b.lastReadAt !== null && !isBookFinished(b));
    if (ongoingOpened.length === 0) return null;
    ongoingOpened.sort((a, b) => (b.lastReadAt ?? 0) - (a.lastReadAt ?? 0));
    return ongoingOpened[0];
  }, [books]);

  const searchMatchedBooks = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase('tr');
    if (!query) return books;
    return books.filter((book) => {
      const matchesTitle = book.title.toLocaleLowerCase('tr').includes(query);
      const matchesAuthor = book.author?.toLocaleLowerCase('tr').includes(query) ?? false;
      return matchesTitle || matchesAuthor;
    });
  }, [books, searchQuery]);

  const ongoingBooks = useMemo(
    () => searchMatchedBooks.filter((book) => !isBookFinished(book)),
    [searchMatchedBooks],
  );

  const ongoingRows = useMemo(() => {
    const chunks: BookMeta[][] = [];
    for (let i = 0; i < ongoingBooks.length; i += booksPerRow) {
      chunks.push(ongoingBooks.slice(i, i + booksPerRow));
    }
    return chunks;
  }, [ongoingBooks, booksPerRow]);

  const finishedBooks = useMemo(
    () => searchMatchedBooks.filter((book) => isBookFinished(book)),
    [searchMatchedBooks],
  );

  const showOngoingSection = filter === 'all' || filter === 'reading';
  const showFinishedSection = filter === 'all' || filter === 'finished';

  const pendingDeleteBook = useMemo(
    () => books.find((b) => b.id === confirmDeleteId) ?? null,
    [books, confirmDeleteId],
  );

  const selectedFinishedBook = useMemo(
    () => books.find((b) => b.id === selectedFinishedBookId) ?? null,
    [books, selectedFinishedBookId],
  );

  const hallLightingClass = hallLighting === 'moonlight' ? 'hall-lighting-moonlight' : '';

  return (
    <div
      className={`magic-library-hall flex flex-col transition-all duration-700 ${hallLightingClass} ${
        isLevitating ? 'wingardium-leviosa-active' : ''
      } ${isRiddikulusActive ? 'riddikulus-joy-active' : ''}`}
    >
      {/* Fixed Top Ceiling Candles (hidden completely when reader opens) */}
      <FloatingCeilingCandles mode={candleMode} smokeBurstKey={smokeBurstKey} />

      {/* Atmospheric Vignette, Moonlight Tint & Corner Hearth Glow (strictly pointer-events: none) */}
      <div className="magic-hall-vignette" aria-hidden="true" />
      <div className="hearth-glow-corner" aria-hidden="true" />
      {hallLighting === 'moonlight' && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-[3] pointer-events-none bg-[radial-gradient(ellipse_at_top,rgba(78,116,184,0.18),rgba(4,7,18,0.56))] transition-opacity duration-500"
        />
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.epub,application/pdf,application/epub+zip"
        multiple
        onChange={handleFileChange}
        className="sr-only"
        aria-label="PDF veya EPUB dosyası seç"
      />

      {/* Sticky Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-[#D4AF37]/20 bg-[#120C0A]/90 backdrop-blur-md pt-safe">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 min-h-16 py-2 flex flex-wrap items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <span className="font-magic text-base sm:text-2xl font-bold tracking-wider text-[#D4AF37] whitespace-nowrap truncate select-none drop-shadow-[0_2px_8px_rgba(212,175,55,0.28)]">
              Büyülü Kütüphane
            </span>

            {/* Gold-framed Wizard Rank & House Points Profile Badge */}
            <div
              aria-label={`Büyücü rütbesi: ${wizardRank.title}, ${housePoints} Bina Puanı`}
              title={`${houseDef.name} · ${wizardRank.title} · ${housePoints} Bina Puanı`}
              className="inline-flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-1 rounded-xl border border-[#D4AF37]/60 bg-[#1B100B]/95 shadow-[0_4px_14px_rgba(0,0,0,0.45)] shrink-0"
            >
              <span
                aria-hidden="true"
                className="w-5 h-5 rounded-md border flex items-center justify-center font-magic text-[10px] font-bold shrink-0"
                style={{
                  backgroundColor: houseDef.crestBg,
                  borderColor: houseDef.crestBorder,
                  color: houseDef.crestText,
                }}
              >
                {houseDef.name[0]}
              </span>
              <div className="flex items-center gap-1.5 leading-none">
                <Award className="hidden sm:block w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                <span className="hidden md:inline font-magic text-[11px] font-semibold text-[#F5E3BA] whitespace-nowrap">
                  {wizardRank.title}
                </span>
                <span className="md:hidden font-magic text-[10px] font-semibold text-[#F5E3BA] whitespace-nowrap">
                  {wizardRank.shortTitle}
                </span>
                <span className="text-[#D4AF37]/50 text-[10px]" aria-hidden="true">
                  ·
                </span>
                <span className="font-lore text-[11px] sm:text-xs font-semibold text-[#E7C663] tabular-nums whitespace-nowrap">
                  {housePoints} Puan
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0 ml-auto">
            <PWAInstallButton />

            <button
              type="button"
              onClick={handleFelixFelicisPick}
              disabled={isLoadingLibrary || Boolean(felixRevealedBook)}
              title="Okumaya devam edilen kitaplardan rastgele birini seç ve aç"
              className="felix-shimmer-btn inline-flex items-center justify-center gap-1 sm:gap-1.5 min-h-[40px] sm:min-h-[42px] px-2.5 sm:px-3.5 rounded-xl border border-[#F3D37A]/70 text-[#FFF4CE] font-magic text-[11px] sm:text-xs font-bold tracking-wide shadow-[0_6px_18px_-4px_rgba(246,211,101,0.38)] hover:brightness-110 transition-all cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <FlaskConical className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#F6D365] shrink-0" />
              <span className="hidden sm:inline">Felix Felicis (Rastgele Seç)</span>
              <span className="sm:hidden">Felix Felicis</span>
            </button>

            <button
              type="button"
              onClick={triggerFilePicker}
              disabled={isImporting}
              className="inline-flex items-center justify-center gap-1 sm:gap-1.5 min-h-[40px] sm:min-h-[42px] px-2.5 sm:px-4 rounded-xl bg-gradient-to-b from-[#D4AF37] to-[#B08A22] hover:from-[#DFBD4D] hover:to-[#BC9429] text-[#170F0B] font-magic text-[11px] sm:text-xs font-bold tracking-wide shadow-[0_6px_18px_-4px_rgba(212,175,55,0.45)] transition-all cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {isImporting ? <Loader2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 animate-spin shrink-0" /> : <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />}
              <span>Büyülü Kitap Ekle</span>
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>(PDF)</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Hall Content */}
      <main className="relative z-10 flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 pb-24 space-y-8">
        {spellBannerMessage && (
          <div
            role="status"
            className="flex items-start justify-between gap-3 px-4 py-3 rounded-xl bg-[#2A1B0C]/95 border border-[#F5D76E]/45 text-[#F9E7A8] text-sm shadow-lg"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <Sparkles className="w-4 h-4 mt-0.5 shrink-0 text-[#F5D76E]" />
              <p className="font-lore text-base leading-relaxed">{spellBannerMessage}</p>
            </div>
            <button
              type="button"
              onClick={() => setSpellBannerMessage(null)}
              aria-label="Kapat"
              className="min-w-[32px] min-h-[32px] -my-1 -mr-1 inline-flex items-center justify-center rounded-lg hover:bg-black/20 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 px-4 py-3 rounded-xl bg-[#3B1714]/90 border border-[#D9726A]/40 text-[#F8D0CB] text-sm shadow-lg"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-[#F29C94]" />
              <p className="font-lore text-base leading-relaxed">{errorMessage}</p>
            </div>
            <button
              type="button"
              onClick={onDismissError}
              aria-label="Kapat"
              className="min-w-[32px] min-h-[32px] -my-1 -mr-1 inline-flex items-center justify-center rounded-lg hover:bg-black/20 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {isImporting && (
          <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-[#22150F]/95 border border-[#D4AF37]/30 text-sm text-[#EFE2C6] shadow-lg">
            <Loader2 className="w-4 h-4 animate-spin text-[#D4AF37] shrink-0" />
            <span className="font-lore text-base truncate">
              {importStatus ?? 'Eser mahzen arşivine işleniyor...'}
            </span>
          </div>
        )}

        {/* Atmospheric 5-Image Enchanted Hall Showcase */}
        <section aria-label="Büyülü kütüphane salonu" className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
          {/* Primary Flourish & Blotts / Archive Hall Portrait */}
          <div className="lg:col-span-7 relative rounded-2xl overflow-hidden border border-[#D4AF37]/25 bg-gradient-to-br from-[#23140D] to-[#0E0907] shadow-[0_22px_44px_-16px_rgba(0,0,0,0.85)] min-h-[260px] sm:min-h-[300px] flex flex-col justify-end">
            <img
              src={HALL_IMAGES.flourishBlotts}
              alt="Yüksek kitap rafları ve kitap kuleleri arasında büyülü kitap dükkanı"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover object-[50%_18%]"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-[#0D0806]/95 via-[#0D0806]/60 to-[#0D0806]/20"
            />

            <div className="relative z-10 p-5 sm:p-7 space-y-3">
              <div className="space-y-1.5">
                <h1 className="font-magic text-2xl sm:text-3xl font-bold tracking-wide text-[#F3DFB1] drop-shadow-sm">
                  Özel Arşiv Salonu
                </h1>
                <p className="font-lore text-sm sm:text-base text-[#D7C3A3] max-w-xl leading-relaxed">
                  {books.length > 0 ? (
                    <span className="tabular-nums">
                      {stats.total} cilt · {stats.readingCount} okunuyor · {stats.finishedCount} tamamlandı
                    </span>
                  ) : (
                    <span>
                      Cihazınızdaki PDF ve EPUB kitaplarınızı maun raflara dizin ve seçtiğiniz okuma moduyla çevrimdışı okuyun.
                    </span>
                  )}
                </p>
              </div>
            </div>
          </div>

          {/* Right Companion 2x2 Mosaic Gallery */}
          <div className="lg:col-span-5 grid grid-cols-2 gap-3.5 items-stretch">
            <div className="relative rounded-2xl overflow-hidden border border-[#D4AF37]/25 bg-[#1B100B] shadow-xl min-h-[140px]">
              <img
                src={HALL_IMAGES.libraryAisle}
                alt="Yıldızlı gece penceresi önünde yüksek maun kitaplık koridoru"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover object-center"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#0D0806]/90 via-[#0D0806]/30 to-transparent"
              />
              <div className="relative z-10 h-full flex flex-col justify-end p-3 sm:p-3.5">
                <p className="font-magic text-xs font-semibold text-[#F1DFB6] leading-tight">
                  Kütüphane Koridoru
                </p>
              </div>
            </div>

            <div className="relative rounded-2xl overflow-hidden border border-[#D4AF37]/25 bg-[#1B100B] shadow-xl min-h-[140px]">
              <img
                src={HALL_IMAGES.commonRoom}
                alt="Şömine ateşi başında kadife koltuk ve açık kitap"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover object-center"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#0D0806]/90 via-[#0D0806]/30 to-transparent"
              />
              <div className="relative z-10 h-full flex flex-col justify-end p-3 sm:p-3.5">
                <p className="font-magic text-xs font-semibold text-[#F1DFB6] leading-tight">
                  Şömine Salonu
                </p>
              </div>
            </div>

            <div className="relative rounded-2xl overflow-hidden border border-[#D4AF37]/25 bg-[#1B100B] shadow-xl min-h-[140px]">
              <img
                src={HALL_IMAGES.greatHallChess}
                alt="Büyük salonda büyücü satrancı masasında okuma ve çalışma"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover object-[50%_24%]"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#0D0806]/90 via-[#0D0806]/30 to-transparent"
              />
              <div className="relative z-10 h-full flex flex-col justify-end p-3 sm:p-3.5">
                <p className="font-magic text-xs font-semibold text-[#F1DFB6] leading-tight">
                  Büyük Salon
                </p>
              </div>
            </div>

            <div className="relative rounded-2xl overflow-hidden border border-[#D4AF37]/25 bg-[#1B100B] shadow-xl min-h-[140px]">
              <img
                src={HALL_IMAGES.restrictedSection}
                alt="Loş mum ışığında kadim eserleri inceleyen öğrenciler"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover object-[50%_20%]"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#0D0806]/90 via-[#0D0806]/30 to-transparent"
              />
              <div className="relative z-10 h-full flex flex-col justify-end p-3 sm:p-3.5">
                <p className="font-magic text-xs font-semibold text-[#F1DFB6] leading-tight">
                  Yasak Bölüm
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Integrated Theme & Reading Modes Strip */}
        <section
          aria-label="Okuma modları ve ekran parlaklığı"
          className="rounded-xl bg-[#1A100B]/92 border border-[#D4AF37]/22 p-3.5 sm:px-5 sm:py-3.5 shadow-lg space-y-3"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <h2 className="font-magic text-xs sm:text-sm font-semibold tracking-wide text-[#EBD7A7]">
                  Büyücüler için okuma modu / Gece Koruması ayarı
                </h2>
                <p className="font-lore text-xs text-[#B69F7D]">
                  Seçtiğiniz mod hem salon ambiyansına hem de kitap sayfalarına doğrudan uygulanır
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowLightControls((v) => !v)}
                aria-expanded={showLightControls}
                className="lg:hidden inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg bg-[#271710] border border-[#D4AF37]/25 text-xs font-lore text-[#EFE2C6] cursor-pointer whitespace-nowrap shrink-0"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>Işık</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <LumosNoxToggle theme={theme} onChange={onThemeChange} variant="hall" />

              <div
                role="radiogroup"
                aria-label="Okuma modu seçimi"
                className="flex flex-wrap items-center gap-1.5"
              >
                {THEME_OPTIONS.map((opt) => {
                  const active = theme === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      title={opt.title}
                      onClick={() => onThemeChange(opt.id)}
                      className={`inline-flex items-center gap-2 min-h-[38px] px-3 rounded-lg border text-xs transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-[#2C1810] border-[#D4AF37] text-[#F5E3BA] shadow-[0_0_12px_rgba(212,175,55,0.22)]'
                          : 'bg-[#140B08]/80 border-[#D4AF37]/18 text-[#C4AE8B] hover:border-[#D4AF37]/45 hover:text-[#F5E3BA]'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="w-3.5 h-3.5 rounded-full border border-white/25 shrink-0"
                        style={{backgroundColor: opt.bgSwatch}}
                      />
                      <span className="font-magic text-[11px] font-semibold tracking-wide">
                        {opt.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setShowLightControls((v) => !v)}
                aria-expanded={showLightControls}
                className="hidden lg:inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg bg-[#271710] hover:bg-[#331E15] border border-[#D4AF37]/25 text-xs font-lore text-[#EFE2C6] cursor-pointer whitespace-nowrap shrink-0"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>Işık &amp; Karartma</span>
              </button>
            </div>
          </div>

          {showLightControls && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2.5 border-t border-[#D4AF37]/15">
              <label className="flex items-center gap-3">
                <span className="font-lore text-sm text-[#D6C3A5] whitespace-nowrap w-36">
                  Kehribar Sıcaklığı
                </span>
                <input
                  type="range"
                  min={0}
                  max={90}
                  value={screenWarmth}
                  onChange={(e) => onWarmthChange(Number(e.target.value))}
                  className="flex-1 accent-[#D4AF37] cursor-pointer"
                />
                <span className="text-xs font-semibold tabular-nums text-[#E8D7B4] w-9 text-right">
                  %{screenWarmth}
                </span>
              </label>

              <label className="flex items-center gap-3">
                <span className="font-lore text-sm text-[#D6C3A5] whitespace-nowrap w-36">
                  Ekran Karartma
                </span>
                <input
                  type="range"
                  min={0}
                  max={70}
                  value={screenDimmer}
                  onChange={(e) => onDimmerChange(Number(e.target.value))}
                  className="flex-1 accent-[#D4AF37] cursor-pointer"
                />
                <span className="text-xs font-semibold tabular-nums text-[#E8D7B4] w-9 text-right">
                  %{screenDimmer}
                </span>
              </label>
            </div>
          )}
        </section>

        {/* Warm yellow Muggle note right before Sorting Hat and reading sections */}
        <p className="font-lore italic text-center text-sm sm:text-base text-[#F5D76E] px-4 py-2 rounded-xl bg-[#24170C]/85 border border-[#F5D76E]/25 shadow-sm">
          Muggle isen telaş etmene gerek yok, sen de kütüphanemizden faydalanabilirsin 🪄✨
        </p>

        {/* Equal-Size Sorting Hat & Aged Parchment "Temel Büyüler" Panels Side by Side */}
        <section
          aria-label="Seçmen Şapka ve Temel Büyüler"
          className="-mt-3 grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch"
        >
          <SortingHatCard
            imageSrc={HALL_IMAGES.sortingHat}
            selectedHouse={selectedHouse}
            onSelectHouse={onSelectHouse}
            housePoints={housePoints}
            rankTitle={wizardRank.title}
          />
          <BasicSpellsParchment
            candleMode={candleMode}
            isLevitating={isLevitating}
            isRiddikulusActive={isRiddikulusActive}
            onCastSpell={handleCastSpell}
          />
        </section>

        {/* Accio Stylish Parchment Search Bar (triggered by Accio spell or typing 'accio') */}
        {accioOpen && (
          <section
            aria-label="Accio kitap çağırma parşömeni"
            className="aged-parchment-panel rounded-2xl p-4 sm:p-5 text-[#2C180B] space-y-3"
          >
            <div className="relative z-10 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#7A4A17]" />
                <h3 className="font-magic text-sm sm:text-base font-bold text-[#271307]">
                  Accio — Kitap Çağır
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAccioOpen(false);
                  setAccioQuery('');
                }}
                aria-label="Accio parşömenini kapat"
                className="min-w-[32px] min-h-[32px] inline-flex items-center justify-center rounded-lg text-[#5E3B1B] hover:bg-[#6F471C]/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative z-10 flex items-center gap-2">
              <Search className="w-4 h-4 text-[#6E4923] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={accioInputRef}
                type="search"
                value={accioQuery}
                onChange={(e) => setAccioQuery(e.target.value)}
                placeholder="Çağırmak istediğin kitabın adını veya yazarını yaz..."
                className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-[#FFF9EB]/85 border border-[#7A5128]/45 font-lore text-base text-[#271307] placeholder:text-[#7E5B38] focus:border-[#7A4A17]"
              />
            </div>

            {accioQuery.trim() && (
              <div className="relative z-10 space-y-1.5">
                {accioMatches.length === 0 ? (
                  <p className="font-lore italic text-sm text-[#5E3B1B]">
                    Raflarda &ldquo;{accioQuery}&rdquo; ile eşleşen bir kitap bulunamadı.
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-lore text-xs font-semibold text-[#5E3B1B]">
                      Raftan öne çağrıldı ({accioMatches.length}):
                    </span>
                    {accioMatches.slice(0, 5).map((book) => (
                      <button
                        key={`accio_chip_${book.id}`}
                        type="button"
                        onClick={() => {
                          scrollToShelfBook(book.id);
                          onOpenBook(book);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#3D220E] text-[#F5DC86] font-magic text-[11px] font-semibold border border-[#B08328]/70 hover:brightness-110 cursor-pointer"
                      >
                        <BookOpen className="w-3 h-3" />
                        <span className="max-w-[180px] truncate">{book.title}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {isLoadingLibrary ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3 text-[#C2AD8D]">
            <Loader2 className="w-6 h-6 animate-spin text-[#D4AF37]" />
            <p className="font-lore text-base">Büyülü arşiv açılıyor...</p>
          </div>
        ) : books.length === 0 ? (
          <div className="mahogany-bookcase">
            <div className="mahogany-shelf-back pb-7 text-center space-y-3">
              <p className="font-magic text-base sm:text-lg text-[#EBD7A7] pt-2">
                Maun Raflarınız İlk Eserini Bekliyor
              </p>
              <p className="font-lore text-sm sm:text-base text-[#C4AE8B] max-w-md mx-auto">
                Cihazınızdan bir PDF veya EPUB seçerek kişisel kitaplığınızı oluşturmaya başlayabilirsiniz.
              </p>
            </div>
            <div className="mahogany-shelf-plank" aria-hidden="true" />
            <div className="mahogany-shelf-lip" aria-hidden="true" />
            <div className="h-3" />
          </div>
        ) : (
          <div className="space-y-10">
            {/* Last Read Lectern Spotlight */}
            {lastReadBook && (
              <section aria-label="Son okunan kitap">
                <div className="flex items-center gap-4 sm:gap-7 p-4 sm:p-6 rounded-xl bg-gradient-to-r from-[#21130D]/95 via-[#1A100B]/95 to-[#150C08]/95 border border-[#D4AF37]/25 shadow-[0_18px_40px_-14px_rgba(0,0,0,0.85)]">
                  <button
                    type="button"
                    onClick={() => onOpenBook(lastReadBook)}
                    className={`spotlight-book-cover w-20 sm:w-28 shrink-0 cursor-pointer transition-all duration-300 ${
                      felixGlowingBookId === lastReadBook.id
                        ? 'felix-glow-highlight'
                        : accioMatchedIds.has(lastReadBook.id)
                          ? 'accio-summoned'
                          : ''
                    }`}
                  >
                    <BookCover
                      title={lastReadBook.title}
                      author={lastReadBook.author}
                      source={lastReadBook.source}
                      house={selectedHouse}
                      coverDataUrl={lastReadBook.coverDataUrl}
                    />
                  </button>

                  <div className="flex-1 min-w-0 space-y-3">
                    <div className="space-y-1 min-w-0">
                      <p className="font-lore italic text-sm text-[#D4AF37]/90">
                        Okuma rahlesinde açık duran eser
                      </p>
                      <h2 className="font-magic text-lg sm:text-2xl font-semibold text-[#F4E6C8] line-clamp-2">
                        {lastReadBook.title}
                      </h2>
                    </div>

                    <div className="space-y-2 max-w-md">
                      {(() => {
                        const pct = calculateProgressPercent(lastReadBook.currentPage, lastReadBook.totalPages);
                        return (
                          <>
                            <div className="gold-progress-track">
                              <div className="gold-progress-fill" style={{width: `${pct}%`}} />
                            </div>
                            <p className="font-lore text-sm text-[#C4AE8B] tabular-nums">
                              Sayfa {lastReadBook.currentPage} / {lastReadBook.totalPages} · %{pct} ·{' '}
                              {formatFileSize(lastReadBook.fileSize)}
                            </p>
                          </>
                        );
                      })()}
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenBook(lastReadBook)}
                      className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-lg bg-gradient-to-b from-[#D4AF37] to-[#B08A22] hover:from-[#DFBD4D] hover:to-[#BC9429] text-[#170F0B] font-magic text-xs font-bold tracking-wide shadow-md cursor-pointer whitespace-nowrap"
                    >
                      <BookOpen className="w-4 h-4 shrink-0" />
                      <span>Okumaya Devam Et</span>
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* Filter Tabs & Archive Search */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="inline-flex items-center p-1 rounded-lg bg-[#19100C]/90 border border-[#D4AF37]/20">
                {FILTER_OPTIONS.map((opt) => {
                  const active = filter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setFilter(opt.id)}
                      className={`min-h-[38px] px-4 rounded-md font-magic text-xs font-semibold tracking-wide transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#2E1B12] text-[#EBD7A7] border border-[#D4AF37]/30 shadow-sm'
                          : 'text-[#A89171] hover:text-[#EBD7A7]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {books.length >= 2 && (
                <div className="relative w-full sm:w-72">
                  <Search className="w-4 h-4 text-[#A89171] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Kütüphanede ara..."
                    className="w-full min-h-[42px] pl-9 pr-3 rounded-lg bg-[#19100C]/95 border border-[#D4AF37]/22 font-lore text-base text-[#EFE2C6] placeholder:text-[#8E785B] focus:border-[#D4AF37]"
                  />
                </div>
              )}
            </div>

            {/* Mahogany Shelves Sections */}
            <div className="space-y-12">
              {showOngoingSection && (
                <section className="space-y-4">
                  <div className="flex items-baseline justify-between">
                    <h2 className="font-magic text-xl sm:text-2xl font-semibold tracking-wide text-[#EBD7A7]">
                      Okumaya Devam Edilen Büyülü Kitaplar
                    </h2>
                    <span className="font-lore text-sm text-[#B69F7D] tabular-nums">
                      {ongoingBooks.length} cilt
                    </span>
                  </div>

                  {ongoingBooks.length === 0 ? (
                    <div className="mahogany-bookcase">
                      <div className="mahogany-shelf-back pb-6 text-center space-y-2">
                        <p className="font-lore text-base text-[#C4AE8B] py-3">
                          Bu maun rafta henüz açık bir eser bulunmuyor. Sağ üstten kitap ekleyebilirsiniz.
                        </p>
                      </div>
                      <div className="mahogany-shelf-plank" aria-hidden="true" />
                      <div className="mahogany-shelf-lip" aria-hidden="true" />
                      <div className="h-3" />
                    </div>
                  ) : (
                    <div className="mahogany-bookcase">
                      {ongoingRows.map((row, rowIndex) => (
                        <div key={`ongoing_row_${rowIndex}`} className="relative">
                          <div className="mahogany-shelf-back">
                            <div
                              className="grid items-end gap-x-5 sm:gap-x-7"
                              style={{
                                gridTemplateColumns: `repeat(${booksPerRow}, minmax(0, 1fr))`,
                              }}
                            >
                              {row.map((book) => {
                                const isFelixGlowing = felixGlowingBookId === book.id;
                                const isAccioSummoned = accioMatchedIds.has(book.id);
                                return (
                                  <button
                                    key={book.id}
                                    type="button"
                                    data-book-id={book.id}
                                    onClick={() => onOpenBook(book)}
                                    className={`shelf-book-item group flex flex-col items-center text-left focus-visible:rounded-lg cursor-pointer min-w-0 pb-0 ${
                                      isFelixGlowing
                                        ? 'felix-glow-highlight'
                                        : isAccioSummoned
                                          ? 'accio-summoned'
                                          : ''
                                    }`}
                                    aria-label={`${book.title} — Oku`}
                                  >
                                    <div className="relative z-10 w-full">
                                      <BookCover
                                        title={book.title}
                                        author={book.author}
                                        source={book.source}
                                        house={selectedHouse}
                                        coverDataUrl={book.coverDataUrl}
                                      />
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div className="mahogany-shelf-plank" aria-hidden="true" />
                          <div className="mahogany-shelf-lip" aria-hidden="true" />

                          {/* Caption, golden shimmer ribbon & quick actions */}
                          <div
                            className="mahogany-shelf-caption-row grid gap-x-5 sm:gap-x-7 px-4 sm:px-[26px] pt-3 pb-4"
                            style={{
                              gridTemplateColumns: `repeat(${booksPerRow}, minmax(0, 1fr))`,
                            }}
                          >
                            {row.map((book) => {
                              const pct =
                                book.lastReadAt === null
                                  ? 0
                                  : calculateProgressPercent(book.currentPage, book.totalPages);
                              const formatLabel = book.source === 'epub' ? 'EPUB' : 'PDF';

                              return (
                                <div key={`meta_${book.id}`} className="flex flex-col gap-1.5 min-w-0">
                                  <button
                                    type="button"
                                    onClick={() => onOpenBook(book)}
                                    className="text-left font-magic text-xs font-semibold leading-snug text-[#EFE2C6] line-clamp-2 hover:text-[#D4AF37] transition-colors cursor-pointer"
                                  >
                                    {book.title}
                                  </button>

                                  <div className="gold-progress-track mt-0.5">
                                    <div className="gold-progress-fill" style={{width: `${pct}%`}} />
                                  </div>

                                  <p className="font-lore text-xs text-[#C4AE8B] tabular-nums truncate">
                                    Sayfa {book.currentPage} / {book.totalPages} · %{pct}
                                  </p>

                                  <div className="flex items-center justify-between pt-1 border-t border-[#D4AF37]/15">
                                    <span className="font-lore text-xs text-[#9E8769] tabular-nums truncate">
                                      {formatLabel} · {formatFileSize(book.fileSize)}
                                    </span>
                                    <div className="flex items-center gap-0.5 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => onToggleFinished(book.id, true)}
                                        title="Bitirdim olarak işaretle"
                                        aria-label={`${book.title} kitabını bitirdim olarak işaretle`}
                                        className="p-1.5 rounded-md text-[#B69F7D] hover:text-[#D4AF37] hover:bg-[#2C1810] cursor-pointer"
                                      >
                                        <CheckCircle2 className="w-4 h-4" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteId(book.id)}
                                        title="Kitabı Sil"
                                        aria-label={`${book.title} kitabını sil`}
                                        className="p-1.5 rounded-md text-[#B69F7D] hover:text-[#E27870] hover:bg-[#3A1714] cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {showFinishedSection && (
                <section className="space-y-4 pt-2">
                  <div className="flex items-baseline justify-between">
                    <h2 className="font-magic text-xl sm:text-2xl font-semibold tracking-wide text-[#EBD7A7]">
                      Bitirilen Büyü Kitapları
                    </h2>
                    <span className="font-lore text-sm text-[#B69F7D] tabular-nums">
                      {finishedBooks.length} cilt
                    </span>
                  </div>

                  {finishedBooks.length > 0 ? (
                    <WoodenBookshelf
                      books={finishedBooks}
                      house={selectedHouse}
                      summonedBookIds={accioMatchedIds}
                      onSelectBook={(book) => setSelectedFinishedBookId(book.id)}
                    />
                  ) : (
                    <div className="mahogany-bookcase">
                      <div className="mahogany-shelf-back pb-5 text-center">
                        <p className="font-lore text-sm sm:text-base text-[#C4AE8B] max-w-md mx-auto py-3">
                          Bitirdiğiniz veya &ldquo;Bitirdim&rdquo; olarak işaretlediğiniz eserler bu koyu maun rafta yerini alır.
                        </p>
                      </div>
                      <div className="mahogany-shelf-plank" aria-hidden="true" />
                      <div className="mahogany-shelf-lip" aria-hidden="true" />
                      <div className="h-3" />
                    </div>
                  )}
                </section>
              )}
            </div>
          </div>
        )}

        {/* Companion Hall Scenes Near Bitirilen Büyü Kitapları */}
        <section aria-label="Büyülü salon sahneleri" className="pt-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
            <div className="relative rounded-2xl overflow-hidden border border-[#D4AF37]/25 bg-[#1B100B] shadow-xl h-56 sm:h-64">
              <img
                src={HALL_IMAGES.greatHallFeast}
                alt="Yüzen mumlarla aydınlanan Büyük Şölen Salonu"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover object-center"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#0D0806]/90 via-[#0D0806]/30 to-transparent"
              />
              <div className="relative z-10 h-full flex flex-col justify-end p-3.5 sm:p-4">
                <p className="font-magic text-xs font-semibold text-[#F1DFB6] leading-tight">
                  Büyük Şölen Salonu
                </p>
              </div>
            </div>

            <div className="relative rounded-2xl overflow-hidden border border-[#D4AF37]/25 bg-[#1B100B] shadow-xl h-56 sm:h-64">
              <img
                src={HALL_IMAGES.hogwartsLetters}
                alt="Uçan kabul mektupları arasında Hogwarts daveti"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover object-[50%_18%]"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#0D0806]/90 via-[#0D0806]/30 to-transparent"
              />
              <div className="relative z-10 h-full flex flex-col justify-end p-3.5 sm:p-4">
                <p className="font-magic text-xs font-semibold text-[#F1DFB6] leading-tight">
                  Kabul Mektupları
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Finished Book Dialog */}
      {selectedFinishedBook && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-black/65 backdrop-blur-[2px]"
          onClick={() => setSelectedFinishedBookId(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[#1C110C] border border-[#D4AF37]/30 p-6 shadow-2xl space-y-5 text-[#EFE2C6]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-4">
              <div className="w-16 shrink-0">
                <BookCover
                  title={selectedFinishedBook.title}
                  author={selectedFinishedBook.author}
                  source={selectedFinishedBook.source}
                  house={selectedHouse}
                  coverDataUrl={selectedFinishedBook.coverDataUrl}
                />
              </div>
              <div className="flex-1 min-w-0 space-y-1">
                <p className="font-lore text-xs text-[#D4AF37] inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Tamamlandı</span>
                </p>
                <h2 className="font-magic text-base font-semibold text-[#F4E6C8] line-clamp-2">
                  {selectedFinishedBook.title}
                </h2>
                <p className="font-lore text-xs text-[#B69F7D] tabular-nums">
                  {formatFileSize(selectedFinishedBook.fileSize)} · {selectedFinishedBook.source.toUpperCase()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedFinishedBookId(null)}
                aria-label="Kapat"
                className="p-1.5 rounded-lg text-[#B69F7D] hover:bg-[#2C1810] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  const target = selectedFinishedBook;
                  setSelectedFinishedBookId(null);
                  onRereadBook(target);
                }}
                className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-gradient-to-b from-[#D4AF37] to-[#B08A22] text-[#170F0B] font-magic text-xs font-bold tracking-wide cursor-pointer"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span>Baştan Tekrar Oku</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = selectedFinishedBook;
                  setSelectedFinishedBookId(null);
                  onOpenBookQuotes(target);
                }}
                className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#271710] hover:bg-[#331E15] border border-[#D4AF37]/25 text-[#EFE2C6] font-lore text-base font-medium cursor-pointer"
              >
                <Highlighter className="w-4 h-4 text-[#D4AF37] shrink-0" />
                <span>Çizdiklerime Bak</span>
              </button>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const id = selectedFinishedBook.id;
                    setSelectedFinishedBookId(null);
                    onToggleFinished(id, false);
                  }}
                  className="flex-1 min-h-[40px] px-3 rounded-lg font-lore text-sm text-[#C4AE8B] hover:bg-[#271710] cursor-pointer"
                >
                  Devam Edilenlere Al
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const id = selectedFinishedBook.id;
                    setSelectedFinishedBookId(null);
                    setConfirmDeleteId(id);
                  }}
                  className="min-h-[40px] px-3 rounded-lg font-lore text-sm text-[#E27870] hover:bg-[#3A1714] cursor-pointer"
                >
                  Kitabı Sil
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {pendingDeleteBook && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-[2px]"
          onClick={() => setConfirmDeleteId(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[#1C110C] border border-[#D4AF37]/30 p-6 shadow-2xl space-y-4 text-[#EFE2C6]"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-magic text-lg font-semibold text-[#F4E6C8]">
              Eseri arşivden kaldır?
            </h2>
            <p className="font-lore text-base text-[#C4AE8B] leading-relaxed">
              <strong className="font-semibold text-[#F4E6C8]">{pendingDeleteBook.title}</strong>{' '}
              ({formatFileSize(pendingDeleteBook.fileSize)}) ve tüm alıntılarınız cihazınızdan silinecek.
            </p>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="min-h-[42px] px-4 rounded-lg font-lore text-base text-[#C4AE8B] hover:bg-[#271710] cursor-pointer"
              >
                Vazgeç
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = pendingDeleteBook.id;
                  setConfirmDeleteId(null);
                  onDeleteBook(id);
                }}
                className="min-h-[42px] px-4 rounded-lg bg-[#9E352D] hover:bg-[#B23D34] text-white font-magic text-xs font-semibold tracking-wide cursor-pointer"
              >
                Sil
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Revelio Secret Parchment Note Modal */}
      {revelioNote && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="revelio-note-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-[2px]"
          onClick={() => setRevelioNote(null)}
        >
          <div
            className="aged-parchment-panel felix-reveal-card max-w-md w-full rounded-2xl p-6 text-[#2C180B] space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <span aria-hidden="true" className="aged-parchment-curl" />

            <div className="relative z-10 flex items-start justify-between gap-3 pb-2.5 border-b border-[#6E4923]/30">
              <div className="flex items-center gap-2">
                <Eye className="w-5 h-5 text-[#7A4A17] shrink-0" />
                <h2 id="revelio-note-title" className="font-magic text-base sm:text-lg font-bold text-[#271307]">
                  Revelio — Gizli Parşömen Notu
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setRevelioNote(null)}
                aria-label="Kapat"
                className="min-w-[32px] min-h-[32px] -mt-1 -mr-1 inline-flex items-center justify-center rounded-lg text-[#5E3B1B] hover:bg-[#6F471C]/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <blockquote className="relative z-10 rounded-xl bg-[#FFF8E6]/60 border border-[#7A5128]/30 p-4 space-y-2">
              <p className="font-lore italic text-base sm:text-lg text-[#271307] leading-relaxed">
                &ldquo;{revelioNote.quote}&rdquo;
              </p>
              <footer className="font-magic text-xs font-semibold text-[#643A16] text-right">
                — {revelioNote.sourceLabel}{' '}
                {revelioNote.isWisdomFallback ? '(Bilgelik Sözü)' : '(Fosforlu Alıntın)'}
              </footer>
            </blockquote>

            <div className="relative z-10 rounded-xl bg-[#271307]/90 border border-[#D4AF37]/50 px-4 py-3 flex items-center justify-between gap-3 text-[#F5E3BA]">
              <div className="flex items-center gap-2 min-w-0">
                <Award className="w-4 h-4 text-[#D4AF37] shrink-0" />
                <div className="min-w-0">
                  <p className="font-magic text-xs font-bold truncate">
                    {wizardRank.title}
                  </p>
                  <p className="font-lore text-xs text-[#D6C3A5]">
                    {houseDef.name} · {stats.finishedCount} kitap tamamlandı
                  </p>
                </div>
              </div>
              <span className="font-lore text-sm font-bold text-[#F5D76E] tabular-nums shrink-0">
                {housePoints} Puan
              </span>
            </div>

            <button
              type="button"
              onClick={() => setRevelioNote(null)}
              className="relative z-10 w-full min-h-[42px] rounded-xl bg-[#3D220E] hover:bg-[#4F2D13] text-[#F5DC86] font-magic text-xs font-bold tracking-wide border border-[#B08328]/60 cursor-pointer"
            >
              Parşömeni Kapat
            </button>
          </div>
        </div>
      )}

      {/* Colorful Magical Sparkles Burst Overlay for Riddikulus */}
      {isRiddikulusActive && (
        <div
          key={`riddikulus_burst_${riddikulusBurstKey}`}
          aria-hidden="true"
          className="fixed inset-0 z-[70] pointer-events-none overflow-hidden"
        >
          {RIDDIKULUS_SPARKS.map((spark) => (
            <span
              key={`sp_${riddikulusBurstKey}_${spark.id}`}
              className="riddikulus-spark-particle"
              style={
                {
                  left: `${spark.x}%`,
                  top: `${spark.y}%`,
                  width: `${spark.size}px`,
                  height: `${spark.size}px`,
                  animationDelay: `${spark.delay}ms`,
                  '--dx': `${spark.dx}px`,
                  '--dy': `${spark.dy}px`,
                } as React.CSSProperties
              }
            >
              <svg viewBox="0 0 24 24" className="w-full h-full" fill={spark.color}>
                <path d="M12 1L14.8 9.2L23 12L14.8 14.8L12 23L9.2 14.8L1 12L9.2 9.2Z" />
              </svg>
            </span>
          ))}
        </div>
      )}

      {/* Riddikulus (Neşe Büyüsü) Witty Joke / Quirky Hogwarts Rule Modal */}
      {riddikulusJoke && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="riddikulus-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-[2px]"
          onClick={() => setRiddikulusJoke(null)}
        >
          <div
            className="aged-parchment-panel felix-reveal-card max-w-md w-full rounded-2xl p-6 text-[#2C180B] space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <span aria-hidden="true" className="aged-parchment-curl" />

            <div className="relative z-10 flex items-start justify-between gap-3 pb-2.5 border-b border-[#6E4923]/30">
              <div className="flex items-center gap-2">
                <PartyPopper className="w-5 h-5 text-[#9A3412] shrink-0" />
                <div>
                  <h2 id="riddikulus-title" className="font-magic text-base sm:text-lg font-bold text-[#271307]">
                    Riddikulus — Neşe Büyüsü!
                  </h2>
                  <p className="font-lore text-xs font-semibold text-[#7A4A17]">
                    {riddikulusJoke.category}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRiddikulusJoke(null)}
                aria-label="Kapat"
                className="min-w-[32px] min-h-[32px] -mt-1 -mr-1 inline-flex items-center justify-center rounded-lg text-[#5E3B1B] hover:bg-[#6F471C]/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative z-10 rounded-xl bg-[#FFF8E6]/70 border border-[#7A5128]/35 p-4">
              <p className="font-lore text-base sm:text-lg text-[#271307] leading-relaxed">
                {riddikulusJoke.text}
              </p>
            </div>

            <div className="relative z-10 flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => handleCastSpell('riddikulus')}
                className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#3D220E] hover:bg-[#4F2D13] text-[#F5DC86] font-magic text-xs font-bold tracking-wide border border-[#B08328]/60 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Yeni Şaka Patlat</span>
              </button>
              <button
                type="button"
                onClick={() => setRiddikulusJoke(null)}
                className="min-h-[42px] px-4 rounded-xl bg-[#6F471C]/15 hover:bg-[#6F471C]/25 text-[#271307] font-magic text-xs font-bold cursor-pointer"
              >
                Kapat
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Felix Felicis Golden Shimmer Reveal Toast/Overlay */}
      {felixRevealedBook && (
        <div
          aria-live="polite"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px] pointer-events-none"
        >
          <div className="felix-reveal-card max-w-sm w-full rounded-2xl border border-[#F5D76E]/80 bg-gradient-to-br from-[#2B190C] via-[#1C100A] to-[#120A07] p-6 text-center shadow-[0_0_48px_rgba(245,215,110,0.35)] space-y-2.5">
            <div className="mx-auto w-11 h-11 rounded-full bg-[#F5D76E]/15 border border-[#F5D76E]/60 flex items-center justify-center">
              <FlaskConical className="w-5 h-5 text-[#F6D365] animate-pulse" />
            </div>
            <p className="font-magic text-xs tracking-[0.18em] uppercase text-[#F6D365]">
              Felix Felicis Şansını Seçti
            </p>
            <p className="font-magic text-lg font-bold text-[#FFF3D1] line-clamp-2">
              {felixRevealedBook.title}
            </p>
            <p className="font-lore italic text-sm text-[#D6C3A5]">
              Sayfalar altın ışıkla aralanıyor...
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
