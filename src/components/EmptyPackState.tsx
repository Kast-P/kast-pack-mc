import { FolderOpen, FolderUp, Play, ShieldCheck, Layers, RefreshCw } from 'lucide-react';
import { DEMO_PACK_PRESETS } from '../utils/demoModpack';

interface EmptyPackStateProps {
  selectedPresetId: string;
  onChangePreset: (id: string) => void;
  onPickDirectoryFs: () => void;
  onPickDirectoryInput: () => void;
  onLoadDemo: () => void;
  isLoading: boolean;
  loadNotice: string | null;
  supportsFsAccess: boolean;
}

export function EmptyPackState({
  selectedPresetId,
  onChangePreset,
  onPickDirectoryFs,
  onPickDirectoryInput,
  onLoadDemo,
  isLoading,
  loadNotice,
  supportsFsAccess,
}: EmptyPackStateProps) {
  return (
    <div className="max-w-4xl mx-auto py-8 space-y-10">
      <section className="space-y-4">
        <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-slate-100 text-balance">
          Резервная копия и обновление вашей сборки Minecraft
        </h1>
        <p className="text-base text-slate-400 max-w-2xl leading-relaxed">
          Выберите папку вашей сборки, чтобы автоматически заархивировать сохранения и моды в ZIP,
          составить полную таблицу установленных версий и обновить устаревшие моды через Modrinth и CurseForge
          под ваше ядро и версию игры.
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

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
        <div className="rounded-xl border border-slate-800 bg-[#131920] p-6 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5 text-slate-100 font-display text-lg font-medium">
              <FolderOpen className="h-5 w-5 text-emerald-400 shrink-0" aria-hidden="true" />
              <h2>Открыть локальную сборку</h2>
            </div>
            <p className="text-sm text-slate-400 leading-relaxed">
              Укажите корневую папку экземпляра Minecraft (например <code className="text-slate-300">.minecraft</code> или
              папку профиля Prism / CurseForge / Modrinth). Файлы читаются локально в вашем браузере.
            </p>
          </div>

          <div className="space-y-3">
            {supportsFsAccess && (
              <button
                type="button"
                disabled={isLoading}
                onClick={onPickDirectoryFs}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-medium text-slate-950 hover:bg-emerald-400 transition-colors disabled:opacity-50 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              >
                <FolderOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                Выбрать папку (прямая запись)
              </button>
            )}
            <button
              type="button"
              disabled={isLoading}
              onClick={onPickDirectoryInput}
              className={`w-full inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors disabled:opacity-50 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                supportsFsAccess
                  ? 'border border-slate-700 bg-slate-800/60 text-slate-200 hover:bg-slate-800'
                  : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
              }`}
            >
              <FolderUp className="h-4 w-4 shrink-0" aria-hidden="true" />
              Выбрать папку через проводник
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#131920] p-6 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5 text-slate-100 font-display text-lg font-medium">
              <Play className="h-5 w-5 text-slate-300 shrink-0" aria-hidden="true" />
              <h2>Проверить на тестовой сборке</h2>
            </div>
            <p className="text-sm text-slate-400 leading-relaxed">
              Загрузите демонстрационную сборку с устаревшими модами, чтобы сразу увидеть архивацию в ZIP,
              таблицу версий и живой поиск обновлений через API Modrinth.
            </p>
            <div className="pt-1">
              <label htmlFor="demo-preset-select" className="block text-xs font-medium text-slate-400 mb-1.5">
                Профиль демо-сборки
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
            {isLoading ? 'Загрузка сборки...' : 'Загрузить демо-сборку'}
          </button>
        </div>
      </div>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4 border-t border-slate-800/80">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-200">
            <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <span>1. Полный ZIP-бэкап</span>
          </div>
          <p className="text-sm text-slate-400">
            Сжимает миры <code className="text-slate-300">saves</code>, конфиги и <code className="text-slate-300">mods</code> в один архив и сохраняет в выбранную папку.
          </p>
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-200">
            <Layers className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <span>2. Инвентаризация модов</span>
          </div>
          <p className="text-sm text-slate-400">
            Читает манифесты внутри каждого <code className="text-slate-300">.jar</code>, определяет версию игры и ядро, экспортирует таблицу.
          </p>
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-200">
            <RefreshCw className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <span>3. Сверка и обновление</span>
          </div>
          <p className="text-sm text-slate-400">
            Ищет новые релизы строго под ваш загрузчик и версию Minecraft, затем скачивает и заменяет файлы.
          </p>
        </div>
      </section>
    </div>
  );
}
