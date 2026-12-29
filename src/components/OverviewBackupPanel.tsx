import { Archive, ArrowRightLeft, Download, Image as ImageIcon, RefreshCw, Search, Server } from 'lucide-react';
import type { ModLoader, ModpackEnvironment, ParsedMod, StagedArchiveSummary } from '../types/modpack';
import { formatBytes } from '../utils/modParser';
import { ArchiveReadyBar } from './ArchiveReadyBar';
import { useI18n } from '../i18n/I18nContext';

export type BackupDestination = 'download' | 'subfolder' | 'custom_folder';

interface OverviewBackupPanelProps {
  env: ModpackEnvironment;
  mods: ParsedMod[];
  availableMcVersions: string[];
  onOverrideEnv: (mcVersion: string, loader: ModLoader) => void;
  onCreateBackup: () => void;
  isBackingUp: boolean;
  backupProgress: number;
  backupCurrentFile: string;
  onGoToModsAndCheck: () => void;
  onGoToResourcePacks: () => void;
  onGoToServerPack: () => void;
  onGoToMigration: () => void;
  onExportCsv: () => void;
  onExportMarkdown: () => void;
  stagedSummary: StagedArchiveSummary;
  isPackingFullMods: boolean;
  onDownloadFullModsFolder: () => void;
  onDownloadStagedOnlyBundle: () => void;
}

const LOADERS: Array<{ value: ModLoader; label: string }> = [
  { value: 'fabric', label: 'Fabric' },
  { value: 'neoforge', label: 'NeoForge' },
  { value: 'forge', label: 'Forge' },
  { value: 'quilt', label: 'Quilt' },
];

export function OverviewBackupPanel({
  env,
  mods,
  availableMcVersions,
  onOverrideEnv,
  onCreateBackup,
  isBackingUp,
  backupProgress,
  backupCurrentFile,
  onGoToModsAndCheck,
  onGoToResourcePacks,
  onGoToServerPack,
  onGoToMigration,
  onExportCsv,
  onExportMarkdown,
  stagedSummary,
  isPackingFullMods,
  onDownloadFullModsFolder,
  onDownloadStagedOnlyBundle,
}: OverviewBackupPanelProps) {
  const { t } = useI18n();
  const updatesCount = mods.filter((m) => m.updateStatus === 'update_available').length;
  const updatedCount = mods.filter((m) => m.updateStatus === 'updated').length;

  return (
    <div className="space-y-8">
      {/* Header summary */}
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4 pb-6 border-b border-slate-800/80">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-100">
            {env.packName}
          </h1>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-slate-400">
            <span className="font-mono text-slate-200 tabular-nums">Minecraft {env.mcVersion}</span>
            <span aria-hidden="true">·</span>
            <span className="capitalize text-slate-200">{env.loader}</span>
            {env.loaderVersion && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{env.loaderVersion}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>Определено: {env.detectedFrom}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/60 px-3.5 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
            Таблица модов (CSV)
          </button>
          <button
            type="button"
            onClick={onExportMarkdown}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/60 px-3.5 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
            Отчёт (Markdown)
          </button>
        </div>
      </div>

      <ArchiveReadyBar
        env={env}
        summary={stagedSummary}
        isPackingFullMods={isPackingFullMods}
        onDownloadFullModsFolder={onDownloadFullModsFolder}
        onDownloadStagedOnlyBundle={onDownloadStagedOnlyBundle}
      />

      {/* 4-column metric strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-800 bg-[#131920] px-5 py-4 space-y-1">
          <div className="text-xs text-slate-400">Модов (.jar)</div>
          <div className="font-mono text-2xl font-semibold text-slate-100 tabular-nums">{env.modsCount}</div>
          <div className="text-xs text-slate-500">
            {updatesCount > 0 ? `Доступно обновлений: ${updatesCount}` : updatedCount > 0 ? `Обновлено: ${updatedCount}` : 'Готово к проверке'}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#131920] px-5 py-4 space-y-1">
          <div className="text-xs text-slate-400">Всего файлов в папке</div>
          <div className="font-mono text-2xl font-semibold text-slate-100 tabular-nums">{env.totalFiles}</div>
          <div className="text-xs text-slate-500">Включая миры и конфиги</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#131920] px-5 py-4 space-y-1">
          <div className="text-xs text-slate-400">Размер сборки</div>
          <div className="font-mono text-2xl font-semibold text-slate-100 tabular-nums">
            {formatBytes(env.totalSizeBytes)}
          </div>
          <div className="text-xs text-slate-500">До сжатия в ZIP</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#131920] px-5 py-4 space-y-1">
          <div className="text-xs text-slate-400">Ресурспаков / миров</div>
          <div className="font-mono text-2xl font-semibold text-slate-100 tabular-nums">
            {env.resourcePacksCount ?? 0} / {env.savesCount}
          </div>
          <div className="text-xs text-slate-500">
            {[env.hasConfig && 'config', env.hasResourcePacks && 'resourcepacks', env.hasShaderPacks && 'shaders']
              .filter(Boolean)
              .join(', ') || 'Базовая структура'}
          </div>
        </div>
      </div>

      {/* Main 2-column workflow: Backup + Environment Target */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Step 1: Backup */}
        <section className="xl:col-span-7 rounded-xl border border-slate-800 bg-[#131920] p-6 flex flex-col justify-between gap-6">
          <div className="space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <h2 className="font-display text-xl font-semibold text-slate-100">
                  {t('overview.backupTitle')}
                </h2>
                <p className="text-sm text-slate-400">
                  Архивирует всю папку (сохранения, моды, настройки, ресурспаки) с DEFLATE-сжатием,
                  исключая старые бэкапы.
                </p>
              </div>
              <Archive className="h-5 w-5 text-emerald-400 shrink-0 mt-1" aria-hidden="true" />
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#0C1015] p-3.5 text-xs text-slate-400 leading-relaxed">
              Исходная папка на вашем компьютере не изменяется — программа собирает полный архив{' '}
              <code className="text-slate-200">.zip</code> и скачивает его через браузер.
            </div>

            {isBackingUp && (
              <div className="space-y-2 pt-2">
                <div className="flex items-center justify-between text-xs text-slate-300">
                  <span className="truncate max-w-[75%] font-mono">{backupCurrentFile}</span>
                  <span className="font-mono tabular-nums text-emerald-400">{backupProgress}%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 transition-all duration-150"
                    style={{ width: `${backupProgress}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-800/80">
            <span className="text-xs text-slate-400">
              Рекомендуется сделать копию перед заменой модов
            </span>
            <button
              type="button"
              disabled={isBackingUp}
              onClick={onCreateBackup}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-medium text-slate-950 hover:bg-emerald-400 transition-colors disabled:opacity-50 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              <Archive className="h-4 w-4 shrink-0" aria-hidden="true" />
              {isBackingUp ? 'Архивация...' : t('overview.backupBtn')}
            </button>
          </div>
        </section>

        {/* Step 2: Target Environment & Launch Update Check */}
        <section className="xl:col-span-5 rounded-xl border border-slate-800 bg-[#131920] p-6 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="space-y-1">
              <h2 className="font-display text-xl font-semibold text-slate-100">
                {t('overview.compatTitle')}
              </h2>
              <p className="text-sm text-slate-400">
                Программа автоматически определила версию игры и загрузчик. При желании вы можете скорректировать их вручную.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="env-mc-version" className="block text-xs font-medium text-slate-400 mb-1.5">
                  Версия Minecraft
                </label>
                <select
                  id="env-mc-version"
                  value={availableMcVersions.includes(env.mcVersion) ? env.mcVersion : '__custom__'}
                  onChange={(e) => {
                    if (e.target.value !== '__custom__') {
                      onOverrideEnv(e.target.value, env.loader);
                    }
                  }}
                  className="w-full rounded-lg border border-slate-700 bg-[#0C1015] px-3 py-2 text-sm font-mono text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                >
                  {!availableMcVersions.includes(env.mcVersion) && (
                    <option value="__custom__">{env.mcVersion}</option>
                  )}
                  {availableMcVersions.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="env-loader" className="block text-xs font-medium text-slate-400 mb-1.5">
                  Ядро (Mod Loader)
                </label>
                <select
                  id="env-loader"
                  value={env.loader === 'unknown' ? 'fabric' : env.loader}
                  onChange={(e) => onOverrideEnv(env.mcVersion, e.target.value as ModLoader)}
                  className="w-full rounded-lg border border-slate-700 bg-[#0C1015] px-3 py-2 text-sm text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                >
                  {LOADERS.map((l) => (
                    <option key={l.value} value={l.value}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#0C1015] px-4 py-3 text-xs text-slate-400 space-y-1">
              <div className="text-slate-200 font-medium">Как работает поиск обновлений</div>
              <p>
                Сначала отправляются SHA-1 хеши каждого <code className="text-slate-300">.jar</code> в Modrinth API.
                Если мод из другого источника, выполняется точный поиск по <code className="text-slate-300">modId</code> и названию.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-4 border-t border-slate-800/80">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onGoToResourcePacks}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0C1015] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <ImageIcon className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                Ресурспаки ({env.resourcePacksCount ?? 0})
              </button>
              <button
                type="button"
                onClick={onGoToServerPack}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0C1015] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <Server className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                Сделать серверную сборку
              </button>
              <button
                type="button"
                onClick={onGoToMigration}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0C1015] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <ArrowRightLeft className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                Перенести версию
              </button>
            </div>
            <button
              type="button"
              onClick={onGoToModsAndCheck}
              className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-3.5 py-2 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {t('overview.checkUpdatesBtn', { count: env.modsCount })}
              <RefreshCw className="h-3.5 w-3.5 shrink-0 opacity-75" aria-hidden="true" />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
