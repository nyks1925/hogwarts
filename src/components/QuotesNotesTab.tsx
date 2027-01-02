import {useMemo, useState} from 'react';
import {
  Check,
  Download,
  FileText,
  MessageSquarePlus,
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  downloadTextFile,
  exportAnnotationsAsMarkdown,
  exportAnnotationsAsText,
  formatQuoteLocation,
  getHighlightColorMeta,
  HIGHLIGHT_COLORS,
  sortAnnotationsChronological,
} from '../lib/annotationStore';
import type {BookHighlight, HighlightColor} from '../types';

interface QuotesNotesTabProps {
  bookTitle: string;
  highlights: BookHighlight[];
  onNavigateToHighlight: (highlight: BookHighlight) => void;
  onUpdateNote: (id: string, note: string | undefined) => void;
  onDeleteHighlight: (highlight: BookHighlight) => void;
}

function formatShortDate(ts: number): string {
  try {
    return new Intl.DateTimeFormat('tr-TR', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export function QuotesNotesTab({
  bookTitle,
  highlights,
  onNavigateToHighlight,
  onUpdateNote,
  onDeleteHighlight,
}: QuotesNotesTabProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [colorFilter, setColorFilter] = useState<HighlightColor | 'all'>('all');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  const chronological = useMemo(
    () => sortAnnotationsChronological(highlights),
    [highlights],
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('tr-TR');
    return chronological.filter((h) => {
      if (colorFilter !== 'all' && h.color !== colorFilter) return false;
      if (!q) return true;
      const inText = h.text.toLocaleLowerCase('tr-TR').includes(q);
      const inNote = (h.note ?? '').toLocaleLowerCase('tr-TR').includes(q);
      const inLoc = formatQuoteLocation(h).toLocaleLowerCase('tr-TR').includes(q);
      return inText || inNote || inLoc;
    });
  }, [chronological, colorFilter, searchQuery]);

  const safeSlug = useMemo(
    () =>
      bookTitle
        .toLowerCase()
        .replace(/[^a-z0-9çğıöşü]+/gi, '-')
        .replace(/^-|-$/g, '') || 'kitap',
    [bookTitle],
  );

  const handleExportTxt = () => {
    const target = filtered.length > 0 ? filtered : chronological;
    const content = exportAnnotationsAsText(bookTitle, target);
    downloadTextFile(`${safeSlug}-alintilar.txt`, content, 'text/plain;charset=utf-8');
  };

  const handleExportMd = () => {
    const target = filtered.length > 0 ? filtered : chronological;
    const content = exportAnnotationsAsMarkdown(bookTitle, target);
    downloadTextFile(`${safeSlug}-alintilar.md`, content, 'text/markdown;charset=utf-8');
  };

  const startEditNote = (hl: BookHighlight) => {
    setEditingNoteId(hl.id);
    setNoteDraft(hl.note ?? '');
  };

  const commitNote = (hlId: string) => {
    const trimmed = noteDraft.trim();
    onUpdateNote(hlId, trimmed.length > 0 ? trimmed : undefined);
    setEditingNoteId(null);
    setNoteDraft('');
  };

  return (
    <div className="flex flex-col gap-3 h-full">
      {/* Search & Export Row */}
      <div className="space-y-2.5 shrink-0">
        <div className="relative">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Alıntı, not veya bölüm ara..."
            aria-label="Alıntılarda ara"
            className="w-full pl-9 pr-8 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Aramayı temizle"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Color Filter Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          <button
            type="button"
            onClick={() => setColorFilter('all')}
            aria-pressed={colorFilter === 'all'}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors shrink-0 cursor-pointer ${
              colorFilter === 'all'
                ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]'
                : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            Tümü ({chronological.length})
          </button>
          {HIGHLIGHT_COLORS.map((c) => {
            const count = chronological.filter((h) => h.color === c.id).length;
            const active = colorFilter === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setColorFilter(active ? 'all' : c.id)}
                aria-pressed={active}
                title={`${c.label} (${count})`}
                aria-label={`${c.label} filtresi (${count})`}
                className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-medium border transition-all shrink-0 cursor-pointer ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)] ring-1 ring-[var(--accent)]'
                    : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="w-3 h-3 rounded-full shrink-0"
                  style={{backgroundColor: c.swatch, border: `1px solid ${c.border}`}}
                />
                <span>{c.label.split(' ')[1] ?? c.label}</span>
                {count > 0 && <span className="text-[10px] opacity-75 tabular-nums">{count}</span>}
              </button>
            );
          })}
        </div>

        {/* 1-Click Export Controls */}
        {chronological.length > 0 && (
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
              {filtered.length} / {chronological.length} kayıt
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleExportTxt}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--text-primary)] cursor-pointer"
                title="Tüm alıntıları Metin (.txt) olarak dışa aktar"
              >
                <FileText className="w-3 h-3" />
                <span>.txt İndir</span>
              </button>
              <button
                type="button"
                onClick={handleExportMd}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--text-primary)] cursor-pointer"
                title="Tüm alıntıları Markdown (.md) olarak dışa aktar"
              >
                <Download className="w-3 h-3" />
                <span>.md İndir</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Quotes List */}
      <div className="flex-1 overflow-y-auto space-y-2.5 pr-0.5">
        {chronological.length === 0 ? (
          <div className="text-center py-12 px-4 space-y-2">
            <p className="text-sm font-medium text-[var(--text-secondary)]">
              Henüz fosforlu kalemle çizilmiş alıntı yok.
            </p>
            <p className="text-xs text-[var(--text-muted)]">
              Kalem modunu açıp kelimelere dokunun veya normal okuma modunda bir cümle seçin.
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)] text-center py-10">
            Arama veya renk filtresine uyan alıntı bulunamadı.
          </p>
        ) : (
          filtered.map((h) => {
            const colorMeta = getHighlightColorMeta(h.color);
            const locationLabel = formatQuoteLocation(h);
            const dateLabel = formatShortDate(h.createdAt);
            const isEditing = editingNoteId === h.id;

            return (
              <div
                key={h.id}
                className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-2"
              >
                {/* Metadata row */}
                <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      aria-hidden="true"
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{backgroundColor: colorMeta.swatch, border: `1px solid ${colorMeta.border}`}}
                    />
                    <span className="font-semibold text-[var(--text-secondary)] truncate">
                      {colorMeta.label}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-[var(--accent)] truncate">
                      {locationLabel}
                    </span>
                    {dateLabel && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums shrink-0">{dateLabel}</span>
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onDeleteHighlight(h)}
                    aria-label="Alıntıyı sil"
                    title="Alıntıyı sil"
                    className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Quote Text (Click to Jump) */}
                <button
                  type="button"
                  onClick={() => onNavigateToHighlight(h)}
                  className="w-full text-left text-xs sm:text-sm font-medium text-[var(--text-primary)] hover:text-[var(--accent)] leading-relaxed cursor-pointer rounded-md px-1.5 py-1 transition-colors"
                  style={{backgroundColor: colorMeta.rgba}}
                  title="Bu alıntının bulunduğu sayfaya/bölüme git"
                >
                  &ldquo;{h.text}&rdquo;
                </button>

                {/* Personal Note View or Inline Editor */}
                {isEditing ? (
                  <div className="space-y-1.5 pt-1">
                    <textarea
                      rows={2}
                      autoFocus
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      placeholder="Bu alıntıyla ilgili notunuzu yazın..."
                      className="w-full p-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--accent)] text-xs text-[var(--text-primary)]"
                    />
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingNoteId(null);
                          setNoteDraft('');
                        }}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-pointer"
                      >
                        Vazgeç
                      </button>
                      <button
                        type="button"
                        onClick={() => commitNote(h.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[var(--accent)] text-[var(--accent-fg)] cursor-pointer"
                      >
                        <Check className="w-3 h-3" />
                        <span>Kaydet</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-2 pt-0.5">
                    {h.note ? (
                      <p className="flex-1 text-xs text-[var(--text-primary)] bg-[var(--bg-elevated)] px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] leading-relaxed">
                        <span className="font-semibold text-[var(--accent)] mr-1">Not:</span>
                        {h.note}
                      </p>
                    ) : (
                      <span />
                    )}
                    <button
                      type="button"
                      onClick={() => startEditNote(h)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                    >
                      {h.note ? (
                        <>
                          <Pencil className="w-3 h-3" />
                          <span>Düzenle</span>
                        </>
                      ) : (
                        <>
                          <MessageSquarePlus className="w-3 h-3" />
                          <span>Not Ekle</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
