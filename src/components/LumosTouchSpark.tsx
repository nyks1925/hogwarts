import {useEffect, useRef, useState} from 'react';

interface SparkItem {
  id: number;
  x: number;
  y: number;
  rotation: number;
}

export function emitLumosSpark(x: number, y: number) {
  window.dispatchEvent(new CustomEvent('sayfa:lumos-spark', {detail: {x, y}}));
}

export function LumosTouchSpark() {
  const [sparks, setSparks] = useState<SparkItem[]>([]);
  const idRef = useRef(1);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    const spawn = (x: number, y: number) => {
      const id = idRef.current++;
      const rotation = Math.round(Math.random() * 45 - 22);

      setSparks((prev) => [...prev.slice(-10), {id, x, y, rotation}]);

      const timer = window.setTimeout(() => {
        setSparks((prev) => prev.filter((item) => item.id !== id));
      }, 520);
      timersRef.current.push(timer);
    };

    const handleTouchStart = (event: TouchEvent) => {
      for (let i = 0; i < event.changedTouches.length; i += 1) {
        const touch = event.changedTouches[i];
        spawn(touch.clientX, touch.clientY);
      }
    };

    const handleCustomSpark = (event: Event) => {
      const custom = event as CustomEvent<{x: number; y: number}>;
      if (custom.detail && typeof custom.detail.x === 'number' && typeof custom.detail.y === 'number') {
        spawn(custom.detail.x, custom.detail.y);
      }
    };

    window.addEventListener('touchstart', handleTouchStart, {passive: true});
    window.addEventListener('sayfa:lumos-spark', handleCustomSpark);

    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('sayfa:lumos-spark', handleCustomSpark);
      timersRef.current.forEach((t) => window.clearTimeout(t));
      timersRef.current = [];
    };
  }, []);

  if (sparks.length === 0) return null;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-[95] pointer-events-none overflow-hidden"
    >
      {sparks.map((spark) => (
        <div
          key={spark.id}
          className="lumos-spark-node"
          style={{
            left: `${spark.x}px`,
            top: `${spark.y}px`,
            ['--spark-rot' as string]: `${spark.rotation}deg`,
          }}
        >
          <span className="lumos-spark-halo" />
          <svg
            viewBox="0 0 36 36"
            className="w-9 h-9 block"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            {/* Central 4-point Lumos star */}
            <path
              d="M18 3L20.6 15.4L33 18L20.6 20.6L18 33L15.4 20.6L3 18L15.4 15.4L18 3Z"
              fill="#FFF3C4"
              stroke="#D4AF37"
              strokeWidth="0.9"
            />
            {/* Secondary warm dust motes */}
            <circle cx="7" cy="8" r="1.4" fill="#F3D37A" />
            <circle cx="29" cy="9" r="1.1" fill="#F8E29D" />
            <circle cx="27" cy="28" r="1.3" fill="#D4AF37" />
            <circle cx="8" cy="27" r="1" fill="#FFF3C4" />
          </svg>
        </div>
      ))}
    </div>
  );
}
