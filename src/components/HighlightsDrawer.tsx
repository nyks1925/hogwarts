import {useMemo, useState} from 'react';
import {Highlighter, Trash2, X} from 'lucide-react';
import {getHighlightColorLabel, getHighlightSwatch, HIGHLIGHT_COLORS} from '../lib/highlights';
import type {BookHighlight, HighlightColor} from '../types';

interface HighlightsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  highlights: BookHighlight[];
  currentPage: number;
  onJumpToHighlight: (highlight: BookHighlight) => void;
  onDeleteHighlight: (id: string) => void;
}

type FilterColor = 'all' | HighlightColor;

export function HighlightsDrawer({
  isOpen,
  onClose,
  highlights,
  currentPage,
  onJumpToHighlight,
  onDeleteHighlight,
}: HighlightsDrawerProps) {
  const [colorFilter, setColorFilter] = useState<FilterColor>('all');

  const filtered = useMemo(() => {
    if (colorFilter === 'all') return highlights;
    return highlights.filter((h) => h.color === colorFilter);
  }, [highlights, colorFilter]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Çizdiklerim ve Alıntılar"
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Çekmeceyi kapat"
        onClick={onClose}
        className="absolute inset-0 bg-black/40 backdrop-blur-[1.5px] cursor-pointer"
      />

      {/* Drawer Panel */}
      <aside className="relative z-10 w-full max-w-md sm:w-[390px] h-full flex flex-col bg-[var(--bg-elevated)] border-l border-[var(--border-subtle)] shadow-2xl pt-safe pb-safe">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold text-[var(--text-primary)] leading-tight truncate">
              Çizdiklerim / Alıntılar
            </h2>
            <p className="text-xs text-[var(--text-muted)] tabular-nums mt-0.5">
              {highlights.length} alıntı
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="min-w-[42px] min-h-[42px] -mr-2 inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Color Filter Bar */}
        {highlights.length > 0 && (
          <div className="px-5 py-3 border-b border-[var(--border-subtle)] shrink-0">
            <div
              role="tablist"
              aria-label="Alıntı rengine göre filtrele"
              className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={colorFilter === 'all'}
                onClick={() => setColorFilter('all')}
                className={`min-h-[34px] px-3 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  colorFilter === 'all'
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Tümü
              </button>
              {HIGHLIGHT_COLORS.map((color) => {
                const active = colorFilter === color.id;
                return (
                  <button
                    key={color.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setColorFilter(color.id)}
                    className={`inline-flex items-center gap-1.5 min-h-[34px] px-2.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-sm'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{
                        backgroundColor: color.swatch,
                        border: `1px solid ${color.border}`,
                      }}
                    />
                    <span>{color.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Highlights List */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          {highlights.length === 0 ? (
            <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center px-4 gap-3">
              <div className="w-12 h-12 rounded-xl bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-muted)]">
                <Highlighter className="w-5 h-5" strokeWidth={1.7} />
              </div>
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Henüz alıntı yok
              </p>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)] max-w-xs">
                Sayfa üzerinde herhangi bir cümleyi parmağınızla veya farenizle seçip sarı, yeşil ya da pembe renkle çizebilirsiniz.
              </p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-sm text-[var(--text-secondary)]">
                Bu renkte alıntı bulunamadı.
              </p>
              <button
                type="button"
                onClick={() => setColorFilter('all')}
                className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
              >
                Tümünü göster
              </button>
            </div>
          ) : (
            filtered.map((item) => {
              const isCurrentPage = item.page === currentPage;
              const swatch = getHighlightSwatch(item.color);
              const colorLabel = getHighlightColorLabel(item.color);
              return (
                <article
                  key={item.id}
                  className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3.5 transition-colors hover:border-[var(--border-strong)]"
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <button
                      type="button"
                      onClick={() => onJumpToHighlight(item)}
                      className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] hover:text-[var(--accent)] transition-colors cursor-pointer tabular-nums"
                    >
                      <span
                        aria-hidden="true"
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{backgroundColor: swatch}}
                      />
                      <span className="font-semibold text-[var(--text-primary)]">
                        Sayfa {item.page}
                      </span>
                      <span aria-hidden="true" className="opacity-45">·</span>
                      <span>{colorLabel}</span>
                      {isCurrentPage && (
                        <>
                          <span aria-hidden="true" className="opacity-45">·</span>
                          <span className="text-[var(--accent)]">Buradasınız</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteHighlight(item.id)}
                      aria-label="Alıntıyı sil"
                      title="Alıntıyı sil"
                      className="min-w-[32px] min-h-[32px] -my-1 -mr-1 inline-flex items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onJumpToHighlight(item)}
                    className="w-full text-left text-sm leading-relaxed text-[var(--text-primary)] line-clamp-5 hover:text-[var(--accent)] transition-colors cursor-pointer"
                  >
                    “{item.text}”
                  </button>
                </article>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
