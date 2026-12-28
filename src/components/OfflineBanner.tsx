import {useEffect, useState} from 'react';
import {WifiOff} from 'lucide-react';

export function OfflineBanner() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] shadow-lg text-xs font-medium text-[var(--text-primary)] whitespace-nowrap"
    >
      <WifiOff className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
      <span>Çevrimdışı mod — kayıtlı kitaplarınız kullanılabilir</span>
    </div>
  );
}
