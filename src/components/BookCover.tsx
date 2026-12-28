import {useState} from 'react';
import {isPlainWhiteOrTextImageElement} from '../lib/pdf';
import type {BookSource, HogwartsHouseId} from '../types';

interface BookCoverProps {
  title: string;
  author?: string;
  source?: BookSource;
  house?: HogwartsHouseId;
  coverDataUrl: string | null;
  className?: string;
}

interface LeatherPalette {
  bgFrom: string;
  bgTo: string;
  spine: string;
  accent: string;
  titleColor: string;
}

const HOUSE_LEATHER_PALETTES: Record<HogwartsHouseId, LeatherPalette> = {
  // Bordo (Gryffindor)
  gryffindor: {
    bgFrom: '#5E1520',
    bgTo: '#29070D',
    spine: '#3B0B13',
    accent: '#D4AF37',
    titleColor: '#F5E2B8',
  },
  // Zümrüt (Slytherin)
  slytherin: {
    bgFrom: '#12442F',
    bgTo: '#061F15',
    spine: '#0A2C1E',
    accent: '#D4AF37',
    titleColor: '#EDE6CE',
  },
  // Lacivert (Ravenclaw)
  ravenclaw: {
    bgFrom: '#172A52',
    bgTo: '#091226',
    spine: '#0E1C38',
    accent: '#D4AF37',
    titleColor: '#EFE5CD',
  },
  // Kehribar (Hufflepuff)
  hufflepuff: {
    bgFrom: '#724712',
    bgTo: '#301C06',
    spine: '#4A2D0B',
    accent: '#E2BE4D',
    titleColor: '#F7E7C4',
  },
};

export function BookCover({
  title,
  author,
  source,
  house = 'gryffindor',
  coverDataUrl,
  className = '',
}: BookCoverProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [isWhiteTextCover, setIsWhiteTextCover] = useState(false);

  const showImage = Boolean(coverDataUrl) && !imgFailed && !isWhiteTextCover;
  const palette = HOUSE_LEATHER_PALETTES[house] ?? HOUSE_LEATHER_PALETTES.gryffindor;

  return (
    <div
      className={`book-cover-frame aspect-[2/3] w-full bg-[#1C100C] select-none ${className}`}
    >
      {showImage ? (
        <img
          src={coverDataUrl ?? undefined}
          alt={`${title} kapağı`}
          referrerPolicy="no-referrer"
          loading="lazy"
          onLoad={(e) => {
            if (isPlainWhiteOrTextImageElement(e.currentTarget)) {
              setIsWhiteTextCover(true);
            }
          }}
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover object-top block bg-[#180E0A]"
        />
      ) : (
        <div
          className="relative w-full h-full flex flex-col justify-between p-3.5 sm:p-4 overflow-hidden"
          style={{
            background: `radial-gradient(circle at 65% 30%, ${palette.bgFrom} 0%, ${palette.bgTo} 100%)`,
            color: palette.titleColor,
          }}
        >
          {/* Subtle leather grain sheen */}
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none opacity-25"
            style={{
              backgroundImage:
                'radial-gradient(rgba(255,255,255,0.06) 1px, transparent 0), radial-gradient(rgba(0,0,0,0.22) 1px, transparent 0)',
              backgroundSize: '12px 12px',
              backgroundPosition: '0 0, 6px 6px',
            }}
          />

          {/* Left raised leather spine with horizontal cord ribs */}
          <div
            aria-hidden="true"
            className="absolute inset-y-0 left-0 w-3 sm:w-3.5 flex flex-col justify-evenly py-4 pointer-events-none"
            style={{
              background: `linear-gradient(90deg, rgba(0,0,0,0.45) 0%, ${palette.spine} 60%, rgba(255,255,255,0.08) 100%)`,
              borderRight: '1px solid rgba(0,0,0,0.45)',
            }}
          >
            <span className="h-[2px] w-full bg-[#D4AF37]/50 shadow-xs" />
            <span className="h-[2px] w-full bg-[#D4AF37]/50 shadow-xs" />
            <span className="h-[2px] w-full bg-[#D4AF37]/50 shadow-xs" />
            <span className="h-[2px] w-full bg-[#D4AF37]/50 shadow-xs" />
          </div>

          {/* Outer & inner gold-foil embossed border */}
          <div
            aria-hidden="true"
            className="absolute inset-2 left-4 sm:left-4.5 pointer-events-none rounded-[2px]"
            style={{
              border: `1px solid ${palette.accent}88`,
              boxShadow: `inset 0 0 0 2px rgba(0,0,0,0.26), inset 0 0 0 3px ${palette.accent}38`,
            }}
          />

          {/* Four Brass / Gold Bookbinding Corner Plates (Altın Köşebentler) */}
          <span
            aria-hidden="true"
            className="absolute top-1.5 left-3.5 sm:left-4 w-3.5 h-3.5 border-t-2 border-l-2 border-[#E7C663] rounded-tl-[2px] pointer-events-none"
          />
          <span
            aria-hidden="true"
            className="absolute top-1.5 right-1.5 w-3.5 h-3.5 border-t-2 border-r-2 border-[#E7C663] rounded-tr-[2px] pointer-events-none"
          />
          <span
            aria-hidden="true"
            className="absolute bottom-1.5 left-3.5 sm:left-4 w-3.5 h-3.5 border-b-2 border-l-2 border-[#E7C663] rounded-bl-[2px] pointer-events-none"
          />
          <span
            aria-hidden="true"
            className="absolute bottom-1.5 right-1.5 w-3.5 h-3.5 border-b-2 border-r-2 border-[#E7C663] rounded-br-[2px] pointer-events-none"
          />

          {/* Top embossed tag */}
          <div aria-hidden="true" className="relative z-10 pl-2 flex items-center justify-center pt-0.5">
            <span className="font-magic text-[8px] sm:text-[9px] tracking-[0.22em] uppercase text-[#E7C663]/90">
              {source === 'epub' ? 'EPUB' : 'PDF'}
            </span>
          </div>

          {/* Embossed gold title & ornament */}
          <div className="relative z-10 pl-2.5 pr-1 my-auto text-center space-y-2">
            <div className="mx-auto w-9 h-px bg-gradient-to-r from-transparent via-[#E7C663]/85 to-transparent" />
            <p
              className="font-magic text-xs sm:text-sm font-semibold leading-snug line-clamp-4 tracking-wide"
              style={{
                color: palette.titleColor,
                textShadow: '0 1px 2px rgba(0,0,0,0.82)',
              }}
            >
              {title}
            </p>
            <div className="mx-auto w-9 h-px bg-gradient-to-r from-transparent via-[#E7C663]/85 to-transparent" />
          </div>

          {/* Bottom diamond ornament + author */}
          <div className="relative z-10 pl-2 flex items-center justify-center gap-1 pb-0.5">
            {author && author !== 'Bilinmeyen Yazar' ? (
              <span className="font-lore italic text-[10px] sm:text-[11px] text-[#E6D4AE]/85 line-clamp-1 text-center">
                {author}
              </span>
            ) : (
              <span className="w-1.5 h-1.5 rotate-45 bg-[#E7C663]/75" />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
