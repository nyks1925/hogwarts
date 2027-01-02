import {useEffect, useState} from 'react';
import {
  ArrowLeft,
  Bookmark,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Menu,
  Minimize2,
} from 'lucide-react';

interface FullscreenQuickDockProps {
  visible: boolean;
  isFullScreen: boolean;
  isBookmarked: boolean;
  isAaOpen: boolean;
  onBackToLibrary: () => void;
  onToggleBookmark: () => void;
  onToggleAa: () => void;
  onOpenMenu: () => void;
  onShowBars: () => void;
  onExitFullScreen?: () => void;
}

/**
 * Collapsible quick-action dock for full-screen / focus mode.
 * Starts tucked as a slim translucent edge tab so it never covers the book text;
 * tapping expands the controls, and tapping an action or collapse button tucks it away again.
 */
export function FullscreenQuickDock({
  visible,
  isFullScreen,
  isBookmarked,
  isAaOpen,
  onBackToLibrary,
  onToggleBookmark,
  onToggleAa,
  onOpenMenu,
  onShowBars,
  onExitFullScreen,
}: FullscreenQuickDockProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  // Always tuck back to the slim edge tab whenever the dock hides or bars reappear
  useEffect(() => {
    if (!visible) {
      setIsExpanded(false);
    }
  }, [visible]);

  useEffect(() => {
    if (!visible || !isExpanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        setIsExpanded(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [visible, isExpanded]);

  if (!visible) return null;

  const runAndCollapse = (fn?: () => void) => {
    setIsExpanded(false);
    fn?.();
  };

  if (!isExpanded) {
    return (
      <div
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        className="fixed top-2.5 right-0 z-[55] pt-safe"
      >
        <button
          type="button"
          onClick={() => setIsExpanded(true)}
          title="Hızlı menüyü aç"
          aria-label="Tam ekran hızlı menüyü aç"
          aria-expanded={false}
          className="flex items-center justify-center w-7 h-10 rounded-l-xl bg-[var(--bg-elevated)]/80 backdrop-blur-md border border-r-0 border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:w-8 hover:bg-[var(--bg-elevated)] shadow-md opacity-60 hover:opacity-100 focus:opacity-100 cursor-pointer transition-all"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <div
      role="toolbar"
      aria-label="Tam ekran hızlı erişim çubuğu"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed top-2.5 right-0 z-[55] flex items-center gap-0.5 pl-1.5 pr-1 py-1 rounded-l-xl bg-[var(--bg-elevated)]/92 backdrop-blur-md border border-r-0 border-[var(--border-strong)] shadow-lg transition-all pt-safe"
    >
      <button
        type="button"
        onClick={() => runAndCollapse(onBackToLibrary)}
        title="Kütüphaneye dön"
        aria-label="Kütüphaneye dön"
        className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
      </button>

      <div className="w-px h-4 bg-[var(--border-subtle)] mx-0.5" />

      <button
        type="button"
        onClick={onToggleBookmark}
        title={isBookmarked ? 'Ayraç kaldır' : 'Ayraç ekle'}
        aria-label={isBookmarked ? 'Ayraç kaldır' : 'Ayraç ekle'}
        className={`p-1.5 rounded-lg cursor-pointer transition-colors ${
          isBookmarked
            ? 'text-red-600 bg-red-500/10'
            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
        }`}
      >
        <Bookmark className="w-4 h-4 fill-current" />
      </button>

      <button
        type="button"
        onClick={() => runAndCollapse(onToggleAa)}
        title="Yazı ve Görünüm Ayarları (Aa)"
        aria-label="Yazı ve Görünüm Ayarları"
        aria-pressed={isAaOpen}
        className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
          isAaOpen
            ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
            : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
        }`}
      >
        Aa
      </button>

      <button
        type="button"
        onClick={() => runAndCollapse(onOpenMenu)}
        title="İçindekiler, Alıntılar & Notlar"
        aria-label="İçindekiler, Alıntılar ve Notlar"
        className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
      >
        <Menu className="w-4 h-4" />
      </button>

      <div className="w-px h-4 bg-[var(--border-subtle)] mx-0.5" />

      <button
        type="button"
        onClick={() => runAndCollapse(onShowBars)}
        title="Üst ve alt çubuğu göster"
        aria-label="Üst ve alt çubuğu göster"
        className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
      >
        <ChevronDown className="w-4 h-4" />
      </button>

      {isFullScreen && onExitFullScreen && (
        <button
          type="button"
          onClick={() => runAndCollapse(onExitFullScreen)}
          title="Tam ekrandan çık"
          aria-label="Tam ekrandan çık"
          className="p-1.5 rounded-lg text-[var(--accent)] hover:bg-[var(--accent-soft)] cursor-pointer transition-colors"
        >
          <Minimize2 className="w-4 h-4" />
        </button>
      )}

      <div className="w-px h-4 bg-[var(--border-subtle)] mx-0.5" />

      <button
        type="button"
        onClick={() => setIsExpanded(false)}
        title="Hızlı menüyü kapat"
        aria-label="Tam ekran hızlı menüyü kapat"
        aria-expanded={true}
        className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
      >
        <ChevronRight className="w-4 h-4" />
      </button>
    </div>
  );
}
