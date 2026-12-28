import {useEffect, useRef, useState} from 'react';
import {Award, Sparkles} from 'lucide-react';
import {getHouseDefinition, HOGWARTS_HOUSES} from '../lib/wizardProfile';
import type {HogwartsHouseId} from '../types';

interface SortingHatCardProps {
  imageSrc: string;
  selectedHouse: HogwartsHouseId;
  onSelectHouse: (house: HogwartsHouseId) => void;
  housePoints: number;
  rankTitle: string;
}

export function SortingHatCard({
  imageSrc,
  selectedHouse,
  onSelectHouse,
  housePoints,
  rankTitle,
}: SortingHatCardProps) {
  const [isSorting, setIsSorting] = useState(false);
  const intervalRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (intervalRef.current !== null) {
        window.clearInterval(intervalRef.current);
      }
    };
  }, []);

  const handleRandomSort = () => {
    if (isSorting) return;
    setIsSorting(true);

    if (intervalRef.current !== null) {
      window.clearInterval(intervalRef.current);
    }

    let ticks = 0;
    const totalTicks = 7;

    intervalRef.current = window.setInterval(() => {
      ticks += 1;
      const randomHouse = HOGWARTS_HOUSES[Math.floor(Math.random() * HOGWARTS_HOUSES.length)];
      onSelectHouse(randomHouse.id);

      if (ticks >= totalTicks) {
        if (intervalRef.current !== null) {
          window.clearInterval(intervalRef.current);
          intervalRef.current = null;
        }
        const finalHouse = HOGWARTS_HOUSES[Math.floor(Math.random() * HOGWARTS_HOUSES.length)];
        onSelectHouse(finalHouse.id);
        setIsSorting(false);
      }
    }, 85);
  };

  const activeHouse = getHouseDefinition(selectedHouse);

  return (
    <div className="relative w-full h-full flex flex-col justify-between rounded-2xl overflow-hidden border border-[#D4AF37]/30 bg-[#180F0B]/95 shadow-[0_20px_42px_-16px_rgba(0,0,0,0.86)]">
      {/* Gold-Framed Wizard Rank & House Points Badge (Top-Right Corner) */}
      <div
        aria-label={`Büyücü rütbesi: ${rankTitle}, ${housePoints} Bina Puanı`}
        className="absolute top-3 right-3 z-20 flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[#D4AF37]/70 bg-[#130B07]/90 backdrop-blur-sm shadow-[0_6px_18px_rgba(0,0,0,0.65)] pointer-events-none"
      >
        <Award className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
        <div className="text-right leading-tight">
          <p className="font-magic text-[10px] sm:text-[11px] font-bold text-[#F5E3BA] whitespace-nowrap">
            {rankTitle}
          </p>
          <p className="font-lore text-[11px] text-[#E7C663] tabular-nums whitespace-nowrap">
            {housePoints} Bina Puanı
          </p>
        </div>
      </div>

      {/* Sorting Hat Photo */}
      <button
        type="button"
        onClick={handleRandomSort}
        aria-label="Seçmen Şapka Binamı Seçsin"
        className="relative block w-full flex-1 min-h-[240px] sm:min-h-[290px] overflow-hidden bg-[#120A07] cursor-pointer group"
      >
        <img
          src={imageSrc}
          alt="Yüzen mumların altında Seçmen Şapka"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.02]"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#180F0B] via-[#0D0806]/25 to-transparent"
        />
        <div className="relative z-10 h-full flex flex-col justify-end p-3.5 sm:p-4 text-left">
          <p className="font-magic text-xs sm:text-sm font-semibold text-[#F1DFB6] leading-tight">
            Seçmen Şapka
          </p>
        </div>
      </button>

      {/* House Options Immediately Below the Sorting Hat */}
      <div className="p-4 sm:p-5 space-y-3 shrink-0">
        <div
          role="radiogroup"
          aria-label="Hogwarts binaları"
          className="grid grid-cols-2 sm:grid-cols-4 gap-2"
        >
          {HOGWARTS_HOUSES.map((house) => {
            const active = selectedHouse === house.id;
            return (
              <button
                key={house.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => {
                  if (!isSorting) onSelectHouse(house.id);
                }}
                className={`min-h-[38px] px-2.5 py-1.5 rounded-lg border font-magic text-xs font-bold tracking-wide transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? house.activeClass
                    : 'bg-[#120A07]/90 border-[#D4AF37]/20 text-[#C4AE8B] hover:border-[#D4AF37]/45 hover:text-[#F5E3BA]'
                }`}
              >
                {house.name}
              </button>
            );
          })}
        </div>

        {/* Selected House Trait Sentence */}
        <div
          aria-live="polite"
          className={`rounded-xl border p-3 sm:p-3.5 space-y-1 transition-colors duration-200 ${activeHouse.panelBorderClass}`}
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className={`font-magic text-sm sm:text-base font-bold ${activeHouse.accentTextClass}`}>
              {activeHouse.name}
            </h3>
            <span className="font-lore text-xs text-[#D6C3A5]/85">
              {activeHouse.traits}
            </span>
          </div>
          <p className="font-lore text-xs sm:text-sm text-[#F3E6CC] leading-relaxed">
            {activeHouse.sentence}
          </p>
        </div>

        <div className="flex justify-center pt-0.5">
          <button
            type="button"
            onClick={handleRandomSort}
            disabled={isSorting}
            className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 rounded-xl bg-gradient-to-b from-[#D4AF37] to-[#B08A22] hover:from-[#DFBD4D] hover:to-[#BC9429] text-[#170F0B] font-magic text-xs font-bold tracking-wide shadow-[0_6px_18px_-4px_rgba(212,175,55,0.4)] transition-all cursor-pointer disabled:opacity-70 whitespace-nowrap"
          >
            <Sparkles className={`w-3.5 h-3.5 shrink-0 ${isSorting ? 'animate-spin' : ''}`} />
            <span>{isSorting ? 'Şapka Karar Veriyor...' : 'Seçmen Şapka Binamı Seçsin'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
