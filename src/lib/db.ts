import type {
  BookBookmark,
  BookFileRecord,
  BookHighlight,
  BookMeta,
  HighlightColor,
} from '../types';

const DB_NAME = 'sayfa_reader_library_v2';
const DB_VERSION = 3;
const BOOKS_STORE = 'books';
const FILES_STORE = 'bookFiles';
const HIGHLIGHTS_STORE = 'highlights';
const BOOKMARKS_STORE = 'bookmarks';
const NOTES_STORE = 'notes';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Tarayıcınız IndexedDB depolamasını desteklemiyor.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(BOOKS_STORE)) {
        db.createObjectStore(BOOKS_STORE, {keyPath: 'id'});
      }
      if (!db.objectStoreNames.contains(FILES_STORE)) {
        db.createObjectStore(FILES_STORE, {keyPath: 'id'});
      }
      if (!db.objectStoreNames.contains(HIGHLIGHTS_STORE)) {
        const hlStore = db.createObjectStore(HIGHLIGHTS_STORE, {keyPath: 'id'});
        hlStore.createIndex('by_book', 'bookId', {unique: false});
      }
      if (!db.objectStoreNames.contains(BOOKMARKS_STORE)) {
        const bmStore = db.createObjectStore(BOOKMARKS_STORE, {keyPath: 'id'});
        bmStore.createIndex('by_book', 'bookId', {unique: false});
      }
      if (!db.objectStoreNames.contains(NOTES_STORE)) {
        const noteStore = db.createObjectStore(NOTES_STORE, {keyPath: 'id'});
        noteStore.createIndex('by_book', 'bookId', {unique: false});
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Yerel veritabanı açılamadı.'));
    };
  });

  return dbPromise;
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Veritabanı işlemi başarısız.'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Veritabanı işlemi tamamlanamadı.'));
    tx.onabort = () => reject(tx.error ?? new Error('Veritabanı işlemi iptal edildi.'));
  });
}

export async function getAllBooks(): Promise<BookMeta[]> {
  const db = await openDb();
  const tx = db.transaction(BOOKS_STORE, 'readonly');
  const store = tx.objectStore(BOOKS_STORE);
  const items = await requestToPromise<BookMeta[]>(store.getAll());
  return items.sort((a, b) => {
    const aTime = a.lastReadAt ?? a.addedAt;
    const bTime = b.lastReadAt ?? b.addedAt;
    return bTime - aTime;
  });
}

export async function saveBook(meta: BookMeta, data: ArrayBuffer): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([BOOKS_STORE, FILES_STORE], 'readwrite');
  const bookType = meta.type ?? meta.source;
  tx.objectStore(BOOKS_STORE).put({...meta, type: bookType});
  const fileRecord: BookFileRecord = {id: meta.id, type: bookType, data};
  tx.objectStore(FILES_STORE).put(fileRecord);
  await transactionDone(tx);
}

export async function getBookFile(id: string): Promise<ArrayBuffer | null> {
  const db = await openDb();
  const tx = db.transaction(FILES_STORE, 'readonly');
  const record = await requestToPromise<BookFileRecord | undefined>(
    tx.objectStore(FILES_STORE).get(id),
  );
  return record?.data ?? null;
}

export async function updateBookProgress(
  id: string,
  currentPage: number,
  lastReadAt: number,
  totalPages?: number,
  currentCfi?: string,
): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(BOOKS_STORE, 'readwrite');
  const store = tx.objectStore(BOOKS_STORE);
  const existing = await requestToPromise<BookMeta | undefined>(store.get(id));
  if (existing) {
    if (typeof totalPages === 'number' && totalPages > 0) {
      existing.totalPages = totalPages;
    }
    const clampedPage = Math.max(1, Math.min(existing.totalPages, currentPage));
    existing.currentPage = clampedPage;
    existing.lastReadAt = lastReadAt;
    if (currentCfi) {
      existing.currentCfi = currentCfi;
    }
    if (existing.totalPages > 1 && clampedPage >= existing.totalPages) {
      existing.isFinished = true;
    }
    store.put(existing);
  }
  await transactionDone(tx);
}

export async function setBookFinished(
  id: string,
  isFinished: boolean,
  resetToFirstPage = false,
): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(BOOKS_STORE, 'readwrite');
  const store = tx.objectStore(BOOKS_STORE);
  const existing = await requestToPromise<BookMeta | undefined>(store.get(id));
  if (existing) {
    existing.isFinished = isFinished;
    if (resetToFirstPage) {
      existing.currentPage = 1;
      existing.currentCfi = undefined;
      existing.lastReadAt = Date.now();
    } else if (isFinished && existing.lastReadAt === null) {
      existing.lastReadAt = Date.now();
    }
    store.put(existing);
  }
  await transactionDone(tx);
}

export async function deleteBook(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(
    [BOOKS_STORE, FILES_STORE, HIGHLIGHTS_STORE, BOOKMARKS_STORE, NOTES_STORE],
    'readwrite',
  );
  tx.objectStore(BOOKS_STORE).delete(id);
  tx.objectStore(FILES_STORE).delete(id);

  const clearStoreByBook = (storeName: string) => {
    const store = tx.objectStore(storeName);
    const index = store.index('by_book');
    const req = index.openKeyCursor(IDBKeyRange.only(id));
    req.onsuccess = () => {
      const cursor = req.result;
      if (cursor) {
        store.delete(cursor.primaryKey);
        cursor.continue();
      }
    };
  };

  clearStoreByBook(HIGHLIGHTS_STORE);
  clearStoreByBook(BOOKMARKS_STORE);
  clearStoreByBook(NOTES_STORE);

  await transactionDone(tx);
  try {
    window.localStorage.removeItem(`sayfa_book_highlights_v1_${id}`);
  } catch {}
}

export async function getAllHighlights(): Promise<BookHighlight[]> {
  const db = await openDb();
  const tx = db.transaction(HIGHLIGHTS_STORE, 'readonly');
  const items = await requestToPromise<BookHighlight[]>(
    tx.objectStore(HIGHLIGHTS_STORE).getAll(),
  );
  return sortHighlights(items);
}

export async function getHighlightsByBook(bookId: string): Promise<BookHighlight[]> {
  const db = await openDb();
  const tx = db.transaction(HIGHLIGHTS_STORE, 'readonly');
  const index = tx.objectStore(HIGHLIGHTS_STORE).index('by_book');
  const items = await requestToPromise<BookHighlight[]>(index.getAll(IDBKeyRange.only(bookId)));
  return sortHighlights(items);
}

export async function saveHighlight(highlight: BookHighlight): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(HIGHLIGHTS_STORE, 'readwrite');
  tx.objectStore(HIGHLIGHTS_STORE).put(highlight);
  await transactionDone(tx);
}

export async function updateHighlightColor(id: string, color: HighlightColor): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(HIGHLIGHTS_STORE, 'readwrite');
  const store = tx.objectStore(HIGHLIGHTS_STORE);
  const existing = await requestToPromise<BookHighlight | undefined>(store.get(id));
  if (existing) {
    existing.color = color;
    store.put(existing);
  }
  await transactionDone(tx);
}

export async function deleteHighlight(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(HIGHLIGHTS_STORE, 'readwrite');
  tx.objectStore(HIGHLIGHTS_STORE).delete(id);
  await transactionDone(tx);
}

export async function getBookBookmarks(bookId: string): Promise<BookBookmark[]> {
  const db = await openDb();
  const tx = db.transaction(BOOKMARKS_STORE, 'readonly');
  const index = tx.objectStore(BOOKMARKS_STORE).index('by_book');
  const items = await requestToPromise<BookBookmark[]>(index.getAll(IDBKeyRange.only(bookId)));
  return items.sort((a, b) => a.createdAt - b.createdAt);
}

export async function saveBookmark(bookmark: BookBookmark): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(BOOKMARKS_STORE, 'readwrite');
  tx.objectStore(BOOKMARKS_STORE).put(bookmark);
  await transactionDone(tx);
}

export async function deleteBookmark(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(BOOKMARKS_STORE, 'readwrite');
  tx.objectStore(BOOKMARKS_STORE).delete(id);
  await transactionDone(tx);
}

export function sortHighlights(items: BookHighlight[]): BookHighlight[] {
  return [...items].sort((a, b) => {
    if (a.page !== undefined && b.page !== undefined && a.page !== b.page) {
      return a.page - b.page;
    }
    return a.createdAt - b.createdAt;
  });
}
