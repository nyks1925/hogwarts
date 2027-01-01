import {
  ArrowDownUp,
  ArrowLeftRight,
  BookOpen,
  FileText,
  Focus,
  Highlighter,
  Ruler,
} from 'lucide-react';
import {
  DOUBLE_COLUMN_MIN_WIDTH,
  type ColumnMode,
  type FlowMode,
  type ReaderLayoutSettings,
  type RulerHeightLines,
  type RulerStyle,
} from '../lib/readerLayoutSettings';

interface ReaderLayoutControlsProps {
  layout: ReaderLayoutSettings;
  onChange: (patch: Partial<ReaderLayoutSettings>) => void;
  viewportWidth: number;
}

export function ReaderLayoutControls({
  layout,
  onChange,
  viewportWidth,
}: ReaderLayoutControlsProps) {
  const isNarrow = viewportWidth < DOUBLE_COLUMN_MIN_WIDTH;

  const columnOptions: Array<{id: ColumnMode; label: string; sub: string}> = [
    {id: 'single', label: 'Tek Sütun', sub: 'Klasik'},
    {id: 'double', label: 'Çift Sütun', sub: 'Açık Kitap'},
  ];

  const flowOptions: Array<{id: FlowMode; label: string; sub: string}> = [
    {id: 'paginated', label: 'Sayfalı', sub: 'Yatay'},
    {id: 'scrolled', label: 'Sürekli Akış', sub: 'Dikey'},
  ];

  const rulerStyles: Array<{id: RulerStyle; label: string}> = [
    {id: 'highlight', label: 'Vurgu Şeridi'},
    {id: 'focus', label: 'Odak Maskesi'},
  ];

  const lineOptions: RulerHeightLines[] = [1, 2, 3];

  return (
    <div className="space-y-4 pt-3 border-t border-[var(--border-subtle)]">
      {/* Sayfa Düzeni */}
      <div className="space-y-2.5">
        <label className="text-xs font-semibold text-[var(--text-primary)] block">
          Sayfa Düzeni
        </label>

        {/* Sütun Seçeneği */}
        <div className="space-y-1">
          <span className="text-[11px] font-medium text-[var(--text-secondary)]">
            Sütun Görünümü
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            {columnOptions.map((opt) => {
              const active = layout.columnMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChange({columnMode: opt.id})}
                  aria-pressed={active}
                  className={`flex flex-col items-center justify-center gap-0.5 py-2 px-2 rounded-xl border text-xs font-medium transition-all cursor-pointer ${
                    active
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)] shadow-xs'
                      : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    {opt.id === 'single' ? (
                      <FileText className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <BookOpen className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{opt.label}</span>
                  </span>
                  <span
                    className={`text-[10px] leading-tight ${
                      active ? 'opacity-80' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {opt.sub}
                  </span>
                </button>
              );
            })}
          </div>
          {layout.columnMode === 'double' && isNarrow && (
            <p className="text-[10px] text-[var(--text-muted)] leading-snug pt-0.5">
              Dar ekranda okunabilirlik için otomatik tek sütuna geçilir.
            </p>
          )}
          {layout.columnMode === 'double' && layout.flowMode === 'scrolled' && !isNarrow && (
            <p className="text-[10px] text-[var(--text-muted)] leading-snug pt-0.5">
              Açık kitap (çift sütun) görünümü sayfalı yatay modda aktiftir.
            </p>
          )}
        </div>

        {/* Okuma Yönü */}
        <div className="space-y-1">
          <span className="text-[11px] font-medium text-[var(--text-secondary)]">
            Okuma Yönü
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            {flowOptions.map((opt) => {
              const active = layout.flowMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChange({flowMode: opt.id})}
                  aria-pressed={active}
                  className={`flex flex-col items-center justify-center gap-0.5 py-2 px-2 rounded-xl border text-xs font-medium transition-all cursor-pointer ${
                    active
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)] shadow-xs'
                      : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    {opt.id === 'paginated' ? (
                      <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <ArrowDownUp className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{opt.label}</span>
                  </span>
                  <span
                    className={`text-[10px] leading-tight ${
                      active ? 'opacity-80' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {opt.sub}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Okuma Cetveli */}
      <div className="space-y-2.5 pt-3 border-t border-[var(--border-subtle)]">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
            <Ruler className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>Okuma Cetveli</span>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={layout.rulerEnabled}
            onClick={() => onChange({rulerEnabled: !layout.rulerEnabled})}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
              layout.rulerEnabled
                ? 'bg-[var(--accent)] border-[var(--accent)]'
                : 'bg-[var(--bg-surface)] border-[var(--border-strong)]'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                layout.rulerEnabled ? 'translate-x-5.5' : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>

        <div className={`space-y-2 transition-opacity ${layout.rulerEnabled ? 'opacity-100' : 'opacity-60'}`}>
          <div className="space-y-1">
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">
              Görsel Stil
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {rulerStyles.map((opt) => {
                const active = layout.rulerStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChange({rulerStyle: opt.id, rulerEnabled: true})}
                    aria-pressed={active}
                    className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-xl border text-[11px] font-medium transition-all cursor-pointer ${
                      active
                        ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)] shadow-xs'
                        : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    {opt.id === 'highlight' ? (
                      <Highlighter className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Focus className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">
              Cetvel Yüksekliği
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {lineOptions.map((lines) => {
                const active = layout.rulerHeightLines === lines;
                return (
                  <button
                    key={lines}
                    type="button"
                    onClick={() => onChange({rulerHeightLines: lines, rulerEnabled: true})}
                    aria-pressed={active}
                    className={`py-1.5 px-1 rounded-xl border text-[11px] font-medium transition-all cursor-pointer ${
                      active
                        ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)] shadow-xs'
                        : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    {lines} Satır
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">
              Hareket Modu
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onChange({rulerMoveMode: 'drag', rulerEnabled: true})}
                aria-pressed={layout.rulerMoveMode === 'drag'}
                className={`py-1.5 px-2 rounded-xl border text-[11px] font-medium transition-all cursor-pointer ${
                  layout.rulerMoveMode === 'drag'
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)] shadow-xs'
                    : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                Serbest Sürükle
              </button>
              <button
                type="button"
                onClick={() => onChange({rulerMoveMode: 'follow', rulerEnabled: true})}
                aria-pressed={layout.rulerMoveMode === 'follow'}
                className={`py-1.5 px-2 rounded-xl border text-[11px] font-medium transition-all cursor-pointer ${
                  layout.rulerMoveMode === 'follow'
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)] shadow-xs'
                    : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                İmleç Takibi
              </button>
            </div>
            <p className="text-[10px] text-[var(--text-muted)] leading-snug pt-0.5">
              Sol/sağ kenar tutamaçlarıyla sürükleyin veya Shift + ↑/↓ tuşlarını kullanın.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
