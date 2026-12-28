import type {BookMeta, HogwartsHouseId} from '../types';

const HOUSE_STORAGE_KEY = 'sayfa_wizard_house';
const POINTS_STORAGE_KEY = 'sayfa_house_points';
const LEDGER_STORAGE_KEY = 'sayfa_points_ledger';

export const POINTS_PER_NEW_PAGE = 2;
export const POINTS_PER_FINISHED_BOOK = 50;

export interface HouseDefinition {
  id: HogwartsHouseId;
  name: string;
  traits: string;
  sentence: string;
  activeClass: string;
  panelBorderClass: string;
  accentTextClass: string;
  crestBg: string;
  crestBorder: string;
  crestText: string;
}

export const HOGWARTS_HOUSES: HouseDefinition[] = [
  {
    id: 'gryffindor',
    name: 'Gryffindor',
    traits: 'Cesaret · Yiğitlik · Atılganlık',
    sentence:
      'Cesaretin, yiğitliğin ve atılganlığınla en zorlu anlarda bile öne çıkmaktan çekinmeyen gerçek bir Gryffindor ruhuna sahipsin.',
    activeClass:
      'bg-gradient-to-b from-[#7F1D1D] to-[#450A0A] border-[#D4AF37] text-[#FDE68A] shadow-[0_0_16px_rgba(212,175,55,0.3)]',
    panelBorderClass: 'border-[#B91C1C]/45 bg-[#2A0E0E]/85',
    accentTextClass: 'text-[#FCA5A5]',
    crestBg: '#5A141E',
    crestBorder: '#D4AF37',
    crestText: '#FDE68A',
  },
  {
    id: 'slytherin',
    name: 'Slytherin',
    traits: 'Hırs · Kurnazlık · Liderlik · Kararlılık',
    sentence:
      'Hırsın, kurnazlığın, doğal liderliğin ve sarsılmaz kararlılığınla hedeflerine mutlaka ulaşacak bir Slytherin yüreği taşıyorsun.',
    activeClass:
      'bg-gradient-to-b from-[#14532D] to-[#052E16] border-[#6EE7B7] text-[#D1FAE5] shadow-[0_0_16px_rgba(110,231,183,0.25)]',
    panelBorderClass: 'border-[#15803D]/45 bg-[#092214]/85',
    accentTextClass: 'text-[#86EFAC]',
    crestBg: '#11422E',
    crestBorder: '#6EE7B7',
    crestText: '#D1FAE5',
  },
  {
    id: 'ravenclaw',
    name: 'Ravenclaw',
    traits: 'Zekâ · Bilgelik · Öğrenme Tutkusu · Yaratıcılık',
    sentence:
      'Keskin zekân, derin bilgeliğin, bitmeyen öğrenme tutkun ve yaratıcılığınla bilginin sınırlarını aşan bir Ravenclaw zihnine sahipsin.',
    activeClass:
      'bg-gradient-to-b from-[#1E3A8A] to-[#172554] border-[#93C5FD] text-[#DBEAFE] shadow-[0_0_16px_rgba(147,197,253,0.25)]',
    panelBorderClass: 'border-[#1D4ED8]/45 bg-[#0D1A3A]/85',
    accentTextClass: 'text-[#93C5FD]',
    crestBg: '#15284E',
    crestBorder: '#93C5FD',
    crestText: '#DBEAFE',
  },
  {
    id: 'hufflepuff',
    name: 'Hufflepuff',
    traits: 'Sadakat · Çalışkanlık · Sabır · Adalet',
    sentence:
      'Sarsılmaz sadakatin, çalışkanlığın, sabrın ve güçlü adalet duygunla her zaman güven veren gerçek bir Hufflepuff kalbine sahipsin.',
    activeClass:
      'bg-gradient-to-b from-[#854D0E] to-[#422006] border-[#FDE047] text-[#FEF08A] shadow-[0_0_16px_rgba(253,224,71,0.28)]',
    panelBorderClass: 'border-[#CA8A04]/45 bg-[#241606]/85',
    accentTextClass: 'text-[#FDE047]',
    crestBg: '#6E4511',
    crestBorder: '#FDE047',
    crestText: '#FEF08A',
  },
];

export function getHouseDefinition(houseId: HogwartsHouseId): HouseDefinition {
  return HOGWARTS_HOUSES.find((h) => h.id === houseId) ?? HOGWARTS_HOUSES[0];
}

export interface BookPointsLedgerEntry {
  maxPage: number;
  finishedAwarded: boolean;
}

export type BookPointsLedger = Record<string, BookPointsLedgerEntry>;

export function getInitialHouse(): HogwartsHouseId {
  try {
    const stored = window.localStorage.getItem(HOUSE_STORAGE_KEY);
    if (
      stored === 'gryffindor' ||
      stored === 'slytherin' ||
      stored === 'ravenclaw' ||
      stored === 'hufflepuff'
    ) {
      return stored;
    }
  } catch {}

  const chosen = HOGWARTS_HOUSES[Math.floor(Math.random() * HOGWARTS_HOUSES.length)].id;
  saveSelectedHouse(chosen);
  return chosen;
}

export function saveSelectedHouse(house: HogwartsHouseId): void {
  try {
    window.localStorage.setItem(HOUSE_STORAGE_KEY, house);
  } catch {}
}

export function getStoredHousePoints(): number {
  try {
    const raw = window.localStorage.getItem(POINTS_STORAGE_KEY);
    if (raw !== null) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed) && parsed >= 0) return Math.floor(parsed);
    }
  } catch {}
  return 0;
}

export function saveStoredHousePoints(points: number): void {
  try {
    window.localStorage.setItem(POINTS_STORAGE_KEY, String(Math.max(0, Math.floor(points))));
  } catch {}
}

export function getPointsLedger(): BookPointsLedger {
  try {
    const raw = window.localStorage.getItem(LEDGER_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object') {
        return parsed as BookPointsLedger;
      }
    }
  } catch {}
  return {};
}

export function savePointsLedger(ledger: BookPointsLedger): void {
  try {
    window.localStorage.setItem(LEDGER_STORAGE_KEY, JSON.stringify(ledger));
  } catch {}
}

/**
 * Awards +2 House Points per newly reached unique page (never re-awards already reached pages)
 * and +50 House Points the first time a book reaches completion.
 */
export function recordBookPagePoints(
  book: BookMeta,
  newPage: number,
  currentTotalPoints: number,
): number {
  const ledger = getPointsLedger();
  const prevEntry = ledger[book.id] ?? {
    maxPage: Math.max(1, book.currentPage || 1),
    finishedAwarded: Boolean(book.isFinished),
  };

  const clampedPage = Math.max(1, Math.min(Math.max(1, book.totalPages), newPage));
  let delta = 0;

  if (clampedPage > prevEntry.maxPage) {
    delta += (clampedPage - prevEntry.maxPage) * POINTS_PER_NEW_PAGE;
    prevEntry.maxPage = clampedPage;
  }

  const reachedEnd = book.totalPages > 1 && clampedPage >= book.totalPages;
  if (reachedEnd && !prevEntry.finishedAwarded) {
    delta += POINTS_PER_FINISHED_BOOK;
    prevEntry.finishedAwarded = true;
  }

  ledger[book.id] = prevEntry;
  savePointsLedger(ledger);

  if (delta > 0) {
    const updated = currentTotalPoints + delta;
    saveStoredHousePoints(updated);
    return updated;
  }
  return currentTotalPoints;
}

/**
 * Awards +50 House Points once when a book is marked as finished.
 */
export function recordBookFinishedPoints(
  book: BookMeta,
  isFinished: boolean,
  currentTotalPoints: number,
): number {
  if (!isFinished) return currentTotalPoints;

  const ledger = getPointsLedger();
  const prevEntry = ledger[book.id] ?? {
    maxPage: Math.max(1, book.currentPage || 1),
    finishedAwarded: false,
  };

  if (prevEntry.finishedAwarded) {
    return currentTotalPoints;
  }

  prevEntry.finishedAwarded = true;
  ledger[book.id] = prevEntry;
  savePointsLedger(ledger);

  const updated = currentTotalPoints + POINTS_PER_FINISHED_BOOK;
  saveStoredHousePoints(updated);
  return updated;
}

export interface WizardRank {
  title: string;
  shortTitle: string;
  minBooks: number;
}

export function getWizardRank(finishedBooksCount: number): WizardRank {
  if (finishedBooksCount >= 126) {
    return {
      title: 'Hogwarts Başbüyücüsü',
      shortTitle: 'Başbüyücü',
      minBooks: 126,
    };
  }
  if (finishedBooksCount >= 51) {
    return {
      title: 'Seherbaz (Auror) Adayı',
      shortTitle: 'Seherbaz Adayı',
      minBooks: 51,
    };
  }
  if (finishedBooksCount >= 16) {
    return {
      title: 'Sıradan Büyücülük Düzeyi (S.B.D.) Adayı',
      shortTitle: 'S.B.D. Adayı',
      minBooks: 16,
    };
  }
  return {
    title: '1. Sınıf Öğrenci',
    shortTitle: '1. Sınıf',
    minBooks: 0,
  };
}
