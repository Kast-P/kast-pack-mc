import { FolderOpen, FolderPlus, Layers, Play, RefreshCw, ShieldCheck } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import { DEMO_PACK_PRESETS } from '../utils/demoModpack';

interface EmptyPackStateProps {
  selectedPresetId: string;
  onChangePreset: (id: string) => void;
  onPickDirectoryInput: () => void;
  onOpenCreatePack: () => void;
  onLoadDemo: () => void;
  isLoading: boolean;
  loadNotice: string | null;
}

export function EmptyPackState({
  selectedPresetId,
  onChangePreset,
  onPickDirectoryInput,
  onOpenCreatePack,
  onLoadDemo,
  isLoading,
  loadNotice,
}: EmptyPackStateProps) {
  const { t } = useI18n();

  return (
    <div className="max-w-5xl mx-auto py-8 space-y-10">
      <section className="space-y-4">
        <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-slate-100 text-balance">
          {t('empty.title')}
        </h1>
        <p className="text-base text-slate-400 max-w-2xl leading-relaxed">
          {t('empty.subtitle')}
        </p>
      </section>

      {loadNotice && (
        <div
          role="status"
          className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200"
        >
          {loadNotice}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
        <div className="rounded-xl border border-slate-800 bg-[#131920] p-6 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5 text-slate-100 font-display text-lg font-medium">
              <FolderOpen className="h-5 w-5 text-emerald-400 shrink-0" aria-hidden="true" />
              <h2>{t('empty.openTitle')}</h2>
            </div>
            <p className="text-sm text-slate-400 leading-relaxed">{t('empty.openDesc')}</p>
          </div>

          <button
            type="button"
            disabled={isLoading}
            onClick={onPickDirectoryInput}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-medium text-slate-950 hover:bg-emerald-400 transition-colors disabled:opacity-50 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <FolderOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t('empty.openBtn')}
          </button>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#131920] p-6 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5 text-slate-100 font-display text-lg font-medium">
              <FolderPlus className="h-5 w-5 text-emerald-400 shrink-0" aria-hidden="true" />
              <h2>{t('empty.createTitle')}</h2>
            </div>
            <p className="text-sm text-slate-400 leading-relaxed">{t('empty.createDesc')}</p>
          </div>

          <button
            type="button"
            onClick={onOpenCreatePack}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-4 py-2.5 text-sm font-medium text-emerald-200 hover:bg-emerald-500/25 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <FolderPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t('empty.createBtn')}
          </button>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#131920] p-6 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5 text-slate-100 font-display text-lg font-medium">
              <Play className="h-5 w-5 text-slate-300 shrink-0" aria-hidden="true" />
              <h2>{t('empty.demoTitle')}</h2>
            </div>
            <p className="text-sm text-slate-400 leading-relaxed">{t('empty.demoDesc')}</p>
            <div className="pt-1">
              <label htmlFor="demo-preset-select" className="block text-xs font-medium text-slate-400 mb-1.5">
                {t('empty.demoLabel')}
              </label>
              <select
                id="demo-preset-select"
                value={selectedPresetId}
                onChange={(e) => onChangePreset(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#0C1015] px-3 py-2 text-sm text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                {DEMO_PACK_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="button"
            disabled={isLoading}
            onClick={onLoadDemo}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800/80 px-4 py-2.5 text-sm font-medium text-slate-100 hover:bg-slate-700 transition-colors disabled:opacity-50 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <Play className="h-4 w-4 shrink-0" aria-hidden="true" />
            {isLoading ? t('common.loading') : t('empty.demoBtn')}
          </button>
        </div>
      </div>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4 border-t border-slate-800/80">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-200">
            <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <span>{t('empty.feat1Title')}</span>
          </div>
          <p className="text-sm text-slate-400">{t('empty.feat1Desc')}</p>
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-200">
            <Layers className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <span>{t('empty.feat2Title')}</span>
          </div>
          <p className="text-sm text-slate-400">{t('empty.feat2Desc')}</p>
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-200">
            <RefreshCw className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <span>{t('empty.feat3Title')}</span>
          </div>
          <p className="text-sm text-slate-400">{t('empty.feat3Desc')}</p>
        </div>
      </section>
    </div>
  );
}
