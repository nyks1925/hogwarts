import {useState} from 'react';
import {Download, Share, Smartphone, X} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = () => {
    if (isInstallable) {
      void install();
      return;
    }
    setShowGuideModal(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        aria-label="Uygulamayı Cihaza Kur"
        title="Uygulamayı Cihaza Kur"
        className="inline-flex items-center justify-center gap-1.5 min-h-[40px] sm:min-h-[42px] px-2.5 sm:px-3.5 rounded-xl bg-[#211510] border border-[#D4AF37]/35 text-[#F1D88A] hover:bg-[#2E1C15] hover:border-[#D4AF37]/65 font-magic text-[10px] sm:text-xs font-semibold tracking-wide whitespace-nowrap shrink-0 transition-all cursor-pointer shadow-sm"
      >
        <Download className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
        <span className="hidden lg:inline">Uygulamayı Cihaza Kur</span>
        <span className="lg:hidden">Cihaza Kur</span>
      </button>

      {showGuideModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-black/65 backdrop-blur-[2px]"
          onClick={() => setShowGuideModal(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[#1C110C] border border-[#D4AF37]/35 p-6 shadow-2xl space-y-4 text-[#EFE2C6]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-[#D4AF37] shrink-0" />
                <h2
                  id="pwa-install-title"
                  className="font-magic text-base font-bold text-[#F4E6C8]"
                >
                  Uygulamayı Cihaza Kur
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Kapat"
                className="min-w-[34px] min-h-[34px] -mt-1 -mr-1 inline-flex items-center justify-center rounded-lg text-[#B69F7D] hover:bg-[#2C1810] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="space-y-2.5 font-lore text-sm sm:text-base text-[#D7C3A3] leading-relaxed">
                <p>
                  iPhone veya iPad cihazında tam ekran uygulama deneyimi için:
                </p>
                <ol className="space-y-2 list-decimal list-inside rounded-xl bg-[#140B08] border border-[#D4AF37]/20 p-3.5">
                  <li>
                    Safari araç çubuğundaki{' '}
                    <span className="inline-flex items-center gap-1 font-semibold text-[#F5E3BA]">
                      <Share className="w-3.5 h-3.5 text-[#D4AF37]" /> Paylaş
                    </span>{' '}
                    simgesine dokunun.
                  </li>
                  <li>
                    Aşağı kaydırıp{' '}
                    <strong className="font-semibold text-[#F5E3BA]">
                      Ana Ekrana Ekle
                    </strong>{' '}
                    seçeneğini seçin.
                  </li>
                </ol>
              </div>
            ) : (
              <div className="space-y-2.5 font-lore text-sm sm:text-base text-[#D7C3A3] leading-relaxed">
                <p>
                  Büyülü Kütüphane&apos;yi adres çubuğu olmadan tam ekran mobil veya masaüstü uygulama olarak kurabilirsiniz:
                </p>
                <ul className="space-y-1.5 rounded-xl bg-[#140B08] border border-[#D4AF37]/20 p-3.5 text-sm">
                  <li>
                    • <strong className="text-[#F5E3BA]">Android (Chrome):</strong> Sağ üst menü →{' '}
                    <em>&ldquo;Uygulamayı yükle&rdquo;</em> veya <em>&ldquo;Ana ekrana ekle&rdquo;</em>.
                  </li>
                  <li>
                    • <strong className="text-[#F5E3BA]">iPhone / iPad (Safari):</strong>{' '}
                    <em>Paylaş → Ana Ekrana Ekle</em>.
                  </li>
                  <li>
                    • <strong className="text-[#F5E3BA]">Bilgisayar (Chrome / Edge):</strong> Adres çubuğunun sağındaki{' '}
                    <em>Yükle</em> simgesine tıklayın.
                  </li>
                </ul>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="w-full min-h-[42px] rounded-xl bg-gradient-to-b from-[#D4AF37] to-[#B08A22] text-[#170F0B] font-magic text-xs font-bold tracking-wide cursor-pointer"
            >
              Anladım
            </button>
          </div>
        </div>
      )}
    </>
  );
}
