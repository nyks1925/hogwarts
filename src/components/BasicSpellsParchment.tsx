import {Eye, Feather, FlaskConical, Moon, PartyPopper, Search, Sparkles} from 'lucide-react';
import type {CeilingCandleMode} from './FloatingCeilingCandles';

export type SpellId = 'felix' | 'riddikulus' | 'nox' | 'accio' | 'leviosa' | 'revelio';

interface BasicSpellsParchmentProps {
  candleMode: CeilingCandleMode;
  isLevitating: boolean;
  isRiddikulusActive: boolean;
  onCastSpell: (spell: SpellId) => void;
}

interface SpellEntry {
  id: SpellId;
  name: string;
  subtitle: string;
  description: string;
  icon: typeof Sparkles;
}

const SPELLS: SpellEntry[] = [
  {
    id: 'felix',
    name: 'Felix Felicis',
    subtitle: 'Rastgele Kitap Seç',
    description:
      '"Okumaya Devam Edilen Büyülü Kitaplar" rafından rastgele bir kitabı 1 saniye altın ışıkla parlatıp okuma ekranını açar.',
    icon: FlaskConical,
  },
  {
    id: 'riddikulus',
    name: 'Riddikulus',
    subtitle: 'Neşe Büyüsü',
    description:
      'Raflardaki kitap kapakları neşeyle zıplar, ekranda rengârenk sihirli kıvılcımlar patlar ve Harry Potter evreninden esprili, gülümseten bir büyücü fıkrası veya tuhaf bir Hogwarts kuralı ekrana gelir.',
    icon: PartyPopper,
  },
  {
    id: 'nox',
    name: 'Nox',
    subtitle: 'Mumları Söndür',
    description:
      'Ekrandaki tüm sabit tavan mumlarının alevini söndürür, fitillerinden 1.5 saniye incecik gri duman çıkarır ve salonu derin ay ışığı karanlığına geçirir.',
    icon: Moon,
  },
  {
    id: 'accio',
    name: 'Accio',
    subtitle: 'Kitap Çağır',
    description:
      'Ekrana şık bir parşömen arama kutusu açar; yazılan kelimeyle eşleşen kitabı raftan öne doğru zıplatıp altın ışıkla işaretler.',
    icon: Search,
  },
  {
    id: 'leviosa',
    name: 'Wingardium Leviosa',
    subtitle: 'Kitapları Uçur',
    description:
      'Raflardaki kitap kapaklarının 3 saniye boyunca yerçekimsiz ortamda havada süzülüp sallanmasını sağlayan eğlenceli bir animasyon başlatır.',
    icon: Feather,
  },
  {
    id: 'revelio',
    name: 'Revelio',
    subtitle: 'Gizli Alıntıyı Göster',
    description:
      'Kullanıcının kitaplarda fosforlu kalemle çizdiği alıntılardan rastgele birini (henüz çizimi yoksa ünlü bir bilgelik sözünü) ve mevcut rütbe durumunu gösteren gizli bir parşömen notu açar.',
    icon: Eye,
  },
];

export function BasicSpellsParchment({
  candleMode,
  isLevitating,
  isRiddikulusActive,
  onCastSpell,
}: BasicSpellsParchmentProps) {
  return (
    <section
      aria-label="Temel Büyüler parşömen paneli"
      className="aged-parchment-panel relative h-full flex flex-col justify-between rounded-2xl p-5 sm:p-6 text-[#2C180B] shadow-[0_24px_48px_-16px_rgba(0,0,0,0.85)]"
    >
      {/* Curled corner visual edge */}
      <span aria-hidden="true" className="aged-parchment-curl" />

      <div className="relative z-10 flex flex-col h-full justify-between space-y-3.5">
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#6E4923]/30">
          <h2 className="font-magic text-lg sm:text-xl font-bold tracking-wide text-[#2A1508]">
            Temel Büyüler
          </h2>
          <span className="font-lore italic text-xs text-[#5E3B1B]">
            Klavye: riddikulus · nox · accio · felix
          </span>
        </div>

        {/* Single-column vertical list (alt alta) */}
        <div className="flex-1 flex flex-col justify-evenly gap-2 py-0.5">
          {SPELLS.map((spell) => {
            const Icon = spell.icon;
            const isActiveState =
              (spell.id === 'riddikulus' && isRiddikulusActive) ||
              (spell.id === 'nox' && candleMode === 'extinguished') ||
              (spell.id === 'leviosa' && isLevitating);

            return (
              <button
                key={spell.id}
                type="button"
                onClick={() => onCastSpell(spell.id)}
                className={`group w-full text-left flex items-start gap-3 px-3.5 py-2.5 rounded-xl border transition-all cursor-pointer ${
                  isActiveState
                    ? 'bg-[#6F471C]/18 border-[#7A4A17]/60 shadow-[inset_0_0_0_1px_rgba(122,74,23,0.28)]'
                    : 'bg-[#FFF7E2]/35 hover:bg-[#FFF7E2]/65 border-[#7A5128]/25 hover:border-[#7A5128]/55'
                }`}
              >
                <span className="mt-0.5 w-7 h-7 rounded-lg bg-[#3D220E] text-[#F4D87E] border border-[#B08328]/60 flex items-center justify-center shrink-0 shadow-xs group-hover:scale-105 transition-transform">
                  <Icon className="w-3.5 h-3.5" />
                </span>

                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="font-magic text-xs sm:text-[13px] font-bold text-[#271307] leading-snug">
                    {spell.name}{' '}
                    <span className="font-lore font-semibold text-[#643A16]">
                      ({spell.subtitle}):
                    </span>
                  </p>
                  <p className="font-lore text-xs sm:text-[13.5px] text-[#3F2511] leading-snug">
                    {spell.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
