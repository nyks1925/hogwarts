import {useEffect, useMemo, useState} from 'react';
import {CheckCircle2} from 'lucide-react';
import {formatFileSize} from '../lib/pdf';
import type {BookMeta} from '../types';
import {BookCover} from './BookCover';
import type {HogwartsHouseId} from '../types';

interface WoodenBookshelfProps {
  books: BookMeta[];
  house?: HogwartsHouseId;
  summonedBookIds?: Set<string>;
  onSelectBook: (book: BookMeta) => void;
}

export function getBooksPerRow(width: number): number {
  if (width >= 1280) return 6;
  if (width >= 1024) return 5;
  if (width >= 768) return 4;
  if (width >= 640) return 3;
  return 2;
}

export function WoodenBookshelf({
  books,
  house = 'gryffindor',
  summonedBookIds,
  onSelectBook,
}: WoodenBookshelfProps) {
  const [booksPerRow, setBooksPerRow] = useState(() =>
    typeof window !== 'undefined' ? getBooksPerRow(window.innerWidth) : 4,
  );

  useEffect(() => {
    const handleResize = () => {
      setBooksPerRow(getBooksPerRow(window.innerWidth));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const rows = useMemo(() => {
    const chunks: BookMeta[][] = [];
    for (let i = 0; i < books.length; i += booksPerRow) {
      chunks.push(books.slice(i, i + booksPerRow));
    }
    return chunks;
  }, [books, booksPerRow]);

  return (
    <div className="mahogany-bookcase">
      {rows.map((row, rowIndex) => (
        <div key={`shelf_row_${rowIndex}`} className="relative">
          {/* Carved Dark Mahogany Recessed Cavity */}
          <div className="mahogany-shelf-back">
            <div
              className="grid items-end gap-x-5 sm:gap-x-7"
              style={{
                gridTemplateColumns: `repeat(${booksPerRow}, minmax(0, 1fr))`,
              }}
            >
              {row.map((book) => {
                const isSummoned = summonedBookIds?.has(book.id) ?? false;
                return (
                  <button
                    key={book.id}
                    type="button"
                    data-book-id={book.id}
                    onClick={() => onSelectBook(book)}
                    className={`shelf-book-item group flex flex-col items-center text-left focus-visible:rounded-lg cursor-pointer min-w-0 pb-0 ${
                      isSummoned ? 'accio-summoned' : ''
                    }`}
                    aria-label={`${book.title} — Tamamlandı (${formatFileSize(book.fileSize)})`}
                  >
                    <div className="relative z-10 w-full">
                      <BookCover
                        title={book.title}
                        author={book.author}
                        source={book.source}
                        house={house}
                        coverDataUrl={book.coverDataUrl}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Carved Mahogany Plank & Lip */}
          <div className="mahogany-shelf-plank" aria-hidden="true" />
          <div className="mahogany-shelf-lip" aria-hidden="true" />

          {/* Clean Unboxed Title + Metadata Strip */}
          <div
            className="mahogany-shelf-caption-row grid gap-x-5 sm:gap-x-7 px-4 sm:px-[26px] pt-2.5 pb-4"
            style={{
              gridTemplateColumns: `repeat(${booksPerRow}, minmax(0, 1fr))`,
            }}
          >
            {row.map((book) => {
              const formatLabel = book.source === 'epub' ? 'EPUB' : 'PDF';
              return (
                <button
                  key={`cap_${book.id}`}
                  type="button"
                  onClick={() => onSelectBook(book)}
                  className="text-left min-w-0 cursor-pointer group space-y-0.5"
                >
                  <p className="font-magic text-xs font-semibold text-[#EFE2C6] line-clamp-1 group-hover:text-[#D4AF37] transition-colors">
                    {book.title}
                  </p>
                  <p className="font-lore text-xs text-[#B69F7D] tabular-nums truncate flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3 text-[#D4AF37] shrink-0" />
                    <span>{formatLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatFileSize(book.fileSize)}</span>
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
