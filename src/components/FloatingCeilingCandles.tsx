export type CeilingCandleMode = 'lit' | 'bright' | 'extinguished';

interface FloatingCeilingCandlesProps {
  mode: CeilingCandleMode;
  smokeBurstKey: number;
}

interface CandleSpec {
  id: string;
  leftPercent: number;
  topPx: number;
  heightPx: number;
  floatDurationSec: number;
  floatDelaySec: number;
  flickerDelaySec: number;
  hideOnSmall?: boolean;
}

// 8 slender cream candles distributed across left & right ceiling edges
// leaving center clear for navigation header text & controls
const CEILING_CANDLES: CandleSpec[] = [
  {id: 'cl1', leftPercent: 2.2, topPx: 8, heightPx: 36, floatDurationSec: 6.2, floatDelaySec: 0, flickerDelaySec: 0.1},
  {id: 'cl2', leftPercent: 7.4, topPx: 28, heightPx: 28, floatDurationSec: 7.1, floatDelaySec: -1.4, flickerDelaySec: 0.6},
  {id: 'cl3', leftPercent: 13.0, topPx: 14, heightPx: 34, floatDurationSec: 5.9, floatDelaySec: -2.8, flickerDelaySec: 0.3, hideOnSmall: true},
  {id: 'cl4', leftPercent: 18.8, topPx: 40, heightPx: 25, floatDurationSec: 6.8, floatDelaySec: -0.9, flickerDelaySec: 0.8, hideOnSmall: true},
  {id: 'cr1', leftPercent: 81.2, topPx: 38, heightPx: 26, floatDurationSec: 6.5, floatDelaySec: -1.8, flickerDelaySec: 0.4, hideOnSmall: true},
  {id: 'cr2', leftPercent: 87.0, topPx: 15, heightPx: 35, floatDurationSec: 7.3, floatDelaySec: -0.5, flickerDelaySec: 0.9, hideOnSmall: true},
  {id: 'cr3', leftPercent: 92.6, topPx: 29, heightPx: 29, floatDurationSec: 6.1, floatDelaySec: -3.1, flickerDelaySec: 0.2},
  {id: 'cr4', leftPercent: 97.6, topPx: 9, heightPx: 37, floatDurationSec: 6.9, floatDelaySec: -2.1, flickerDelaySec: 0.7},
];

export function FloatingCeilingCandles({mode, smokeBurstKey}: FloatingCeilingCandlesProps) {
  const isExtinguished = mode === 'extinguished';
  const isBright = mode === 'bright';

  return (
    <div
      aria-hidden="true"
      className="fixed top-[8px] left-0 w-full h-[130px] z-40 pointer-events-none select-none overflow-visible"
    >
      {CEILING_CANDLES.map((candle) => (
        <div
          key={candle.id}
          style={{
            left: `${candle.leftPercent}%`,
            top: `${candle.topPx}px`,
            animationDuration: `${candle.floatDurationSec}s`,
            animationDelay: `${candle.floatDelaySec}s`,
          }}
          className={`ceiling-candle-float absolute -translate-x-1/2 flex flex-col items-center ${
            candle.hideOnSmall ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {/* Wick / Flame / Nox Smoke Zone */}
          <div className="relative flex flex-col items-center justify-end w-7 h-9">
            {/* Soft warm amber/gold glow & flame */}
            {!isExtinguished && (
              <>
                <span
                  style={{animationDelay: `${candle.flickerDelaySec}s`}}
                  className={`ceiling-candle-halo absolute -bottom-1 rounded-full ${
                    isBright ? 'w-11 h-11 opacity-90' : 'w-7 h-7 opacity-65'
                  }`}
                />
                <span
                  style={{animationDelay: `${candle.flickerDelaySec}s`}}
                  className={`ceiling-candle-flame relative mb-[2px] rounded-full ${
                    isBright ? 'w-[8px] h-[16px] opacity-95' : 'w-[6px] h-[13px] opacity-75'
                  }`}
                />
              </>
            )}

            {/* 1.5s thin grey smoke wisp when Nox extinguishes flames */}
            {isExtinguished && smokeBurstKey > 0 && (
              <div
                key={`smoke_${candle.id}_${smokeBurstKey}`}
                className="ceiling-wick-smoke absolute bottom-[4px] flex flex-col items-center"
              >
                <span className="w-[3px] h-[28px] rounded-full bg-gradient-to-t from-[#B8B4AC]/70 via-[#9C978F]/40 to-transparent blur-[1.2px]" />
              </div>
            )}

            {/* Dark slender wick */}
            <span className="w-[1.5px] h-[5px] rounded-full bg-[#241A13] shadow-xs" />
          </div>

          {/* Slim cream wax body */}
          <div
            style={{height: `${candle.heightPx}px`}}
            className="relative w-[6px] sm:w-[7px] rounded-t-[2px] rounded-b-[4px] bg-gradient-to-b from-[#FAF0DA] via-[#E8D8B7] to-[#C8B288] shadow-[0_6px_12px_rgba(0,0,0,0.45)] border-x border-[#FFF8E8]/25"
          >
            {/* Subtle wax drip detail */}
            <span className="absolute top-0 left-[1px] w-[1.5px] h-[7px] rounded-b-full bg-[#FFF9EB]/70" />
            <span className="absolute top-0 right-[1px] w-[1.5px] h-[4px] rounded-b-full bg-[#FFF9EB]/55" />
          </div>
        </div>
      ))}
    </div>
  );
}
