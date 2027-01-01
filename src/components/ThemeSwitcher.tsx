import {BookOpen, Contrast, Eclipse, Flame, Moon, ScrollText, Sparkles, Sun} from 'lucide-react';
import type {ThemeMode} from '../types';

interface ThemeSwitcherProps {
  theme: ThemeMode;
  onChange: (theme: ThemeMode) => void;
  compact?: boolean;
  variant?: 'pills' | 'grid';
}

export const THEME_OPTIONS: Array<{
  id: ThemeMode;
  label: string;
  spellLabel?: 'Lumos' | 'Nox';
  subtitle: string;
  title: string;
  bgSwatch: string;
  fgSwatch: string;
  Icon: typeof Sun;
}> = [
  {
    id: 'day',
    label: 'Gündüz · Beyaz',
    spellLabel: 'Lumos',
    subtitle: 'Kindle Gündüz · Lumos',
    title: 'Gündüz (Beyaz) — #FFFFFF / #111111',
    bgSwatch: '#FFFFFF',
    fgSwatch: '#111111',
    Icon: Sun,
  },
  {
    id: 'sepia',
    label: 'Sepya · Kindle',
    spellLabel: 'Lumos',
    subtitle: 'Kağıt Tonu · Lumos',
    title: 'Sepya (Kindle Kağıt Tonu) — #FBF0D9 / #5F4B32',
    bgSwatch: '#FBF0D9',
    fgSwatch: '#5F4B32',
    Icon: ScrollText,
  },
  {
    id: 'cream',
    label: 'Krem · Lumos',
    spellLabel: 'Lumos',
    subtitle: 'Yumuşak Kağıt · Lumos',
    title: 'Krem / Kağıt Modu (Lumos)',
    bgSwatch: '#F4EFE6',
    fgSwatch: '#2A241D',
    Icon: BookOpen,
  },
  {
    id: 'lowcontrast',
    label: 'Düşük Kontrast',
    spellLabel: 'Lumos',
    subtitle: 'Açık Gri · Göz Dostu',
    title: 'Düşük Kontrast (Açık Gri) — #E5E5E5 / #222222',
    bgSwatch: '#E5E5E5',
    fgSwatch: '#222222',
    Icon: Contrast,
  },
  {
    id: 'night',
    label: 'Gece · Nox',
    spellLabel: 'Nox',
    subtitle: 'Karanlık Mod · Nox',
    title: 'Gece (Karanlık Mod) — #121212 / #E0E0E0',
    bgSwatch: '#121212',
    fgSwatch: '#E0E0E0',
    Icon: Moon,
  },
  {
    id: 'amoled',
    label: 'AMOLED Saf Siyah · Nox',
    spellLabel: 'Nox',
    subtitle: 'Göz Korumalı · Nox',
    title: 'AMOLED Saf Siyah (Nox - Göz Korumalı)',
    bgSwatch: '#000000',
    fgSwatch: '#B0ACA4',
    Icon: Eclipse,
  },
  {
    id: 'rednight',
    label: 'Gece Kızılı',
    spellLabel: 'Nox',
    subtitle: 'Zero Blue Light · Nox',
    title: 'Gece Kızılı (Zero Blue Light · Nox)',
    bgSwatch: '#140C08',
    fgSwatch: '#D99B66',
    Icon: Flame,
  },
];

interface LumosNoxToggleProps {
  theme: ThemeMode;
  onChange: (theme: ThemeMode) => void;
  variant?: 'hall' | 'reader';
}

export function LumosNoxToggle({theme, onChange, variant = 'reader'}: LumosNoxToggleProps) {
  const isLumos = theme === 'cream' || theme === 'sepia' || theme === 'day' || theme === 'lowcontrast';
  const isNox = !isLumos;

  const activateLumos = () => {
    if (isLumos) return;
    onChange('sepia');
  };

  const activateNox = () => {
    if (theme === 'night' || theme === 'rednight' || theme === 'amoled') {
      onChange(theme);
    } else {
      onChange('night');
    }
  };

  if (variant === 'hall') {
    return (
      <div
        role="group"
        aria-label="Lumos ve Nox hızlı tema anahtarı"
        className="inline-flex items-center p-1 rounded-lg bg-[#120A07] border border-[#D4AF37]/30 shrink-0"
      >
        <button
          type="button"
          onClick={activateLumos}
          aria-pressed={isLumos}
          title="Lumos — Aydınlık / Krem moduna geç"
          className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-md font-magic text-[11px] font-bold tracking-wide transition-all cursor-pointer whitespace-nowrap ${
            isLumos
              ? 'bg-gradient-to-b from-[#F5E1A4] to-[#D4AF37] text-[#170F0B] shadow-[0_0_12px_rgba(245,225,164,0.45)]'
              : 'text-[#C4AE8B] hover:text-[#F5E3BA]'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          <span>Lumos</span>
        </button>

        <button
          type="button"
          onClick={activateNox}
          aria-pressed={isNox}
          title="Nox — Gece / AMOLED moduna geç"
          className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-md font-magic text-[11px] font-bold tracking-wide transition-all cursor-pointer whitespace-nowrap ${
            isNox
              ? 'bg-[#2C1810] text-[#F5E3BA] border border-[#D4AF37]/45 shadow-inner'
              : 'text-[#C4AE8B] hover:text-[#F5E3BA]'
          }`}
        >
          <Moon className="w-3.5 h-3.5 shrink-0" />
          <span>Nox</span>
        </button>
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label="Lumos ve Nox hızlı tema anahtarı"
      className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]"
    >
      <button
        type="button"
        onClick={activateLumos}
        aria-pressed={isLumos}
        title="Lumos (Aydınlık / Krem)"
        className={`inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
          isLumos
            ? 'bg-[var(--accent)] text-[var(--accent-fg)] shadow-sm'
            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
        }`}
      >
        <Sun className="w-3.5 h-3.5 shrink-0" />
        <span>Lumos (Krem)</span>
      </button>

      <button
        type="button"
        onClick={activateNox}
        aria-pressed={isNox}
        title="Nox (Gece / AMOLED)"
        className={`inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
          isNox
            ? 'bg-[var(--accent)] text-[var(--accent-fg)] shadow-sm'
            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
        }`}
      >
        <Moon className="w-3.5 h-3.5 shrink-0" />
        <span>Nox (AMOLED)</span>
      </button>
    </div>
  );
}

export function ThemeSwitcher({
  theme,
  onChange,
  compact = false,
  variant = 'pills',
}: ThemeSwitcherProps) {
  if (variant === 'grid') {
    return (
      <div className="space-y-2">
        <LumosNoxToggle theme={theme} onChange={onChange} variant="reader" />

        <div role="radiogroup" aria-label="Okuma teması" className="grid grid-cols-1 gap-1.5">
          {THEME_OPTIONS.map((opt) => {
            const active = theme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onChange(opt.id)}
                className={`flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl border text-left transition-all cursor-pointer ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    aria-hidden="true"
                    className="w-6 h-6 rounded-full shrink-0 flex items-center justify-center border border-white/20 shadow-xs text-[10px] font-bold"
                    style={{backgroundColor: opt.bgSwatch, color: opt.fgSwatch}}
                  >
                    Aa
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold leading-tight truncate">{opt.label}</div>
                    <div className="text-[10px] text-[var(--text-secondary)] leading-tight truncate">
                      {opt.subtitle}
                    </div>
                  </div>
                </div>
                {active && (
                  <span className="w-2 h-2 rounded-full bg-[var(--accent)] shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div
      role="radiogroup"
      aria-label="Okuma teması"
      className="inline-flex items-center p-0.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] shrink-0 max-w-full overflow-x-auto no-scrollbar"
    >
      {THEME_OPTIONS.map(({id, label, title, Icon}) => {
        const active = theme === id;
        const shortLabel =
          id === 'amoled'
            ? 'AMOLED · Nox'
            : id === 'rednight'
              ? 'Kızıl'
              : label;

        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={title}
            title={title}
            onClick={() => onChange(id)}
            className={`inline-flex items-center justify-center gap-1 rounded-md font-medium whitespace-nowrap shrink-0 transition-all duration-150 cursor-pointer ${
              compact
                ? 'min-h-[36px] min-w-[36px] px-2 text-xs'
                : 'min-h-[36px] px-2 sm:px-2.5 text-xs'
            } ${
              active
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={active ? 2.2 : 1.8} />
            <span className="hidden md:inline">{shortLabel}</span>
          </button>
        );
      })}
    </div>
  );
}
