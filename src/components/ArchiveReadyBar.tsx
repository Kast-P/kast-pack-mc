import { Download, Loader2, PackageCheck } from 'lucide-react';
import type { ModpackEnvironment, StagedArchiveSummary } from '../types/modpack';

interface ArchiveReadyBarProps {
  env: ModpackEnvironment;
  summary: StagedArchiveSummary;
  isPackingFullMods: boolean;
  onDownloadFullModsFolder: () => void;
  onDownloadStagedOnlyBundle: () => void;
}

export function ArchiveReadyBar({
  env,
  summary,
  isPackingFullMods,
  onDownloadFullModsFolder,
  onDownloadStagedOnlyBundle,
}: ArchiveReadyBarProps) {
  if (summary.totalStagedCount === 0) return null;

  const breakdownParts: string[] = [];
  if (summary.updatedCount > 0) breakdownParts.push(`обновлений: ${summary.updatedCount}`);
  if (summary.dependencyCount > 0) breakdownParts.push(`новых/зависимостей: ${summary.dependencyCount}`);
  if (summary.migratedCount > 0) breakdownParts.push(`перенесено: ${summary.migratedCount}`);

  return (
    <div
      data-testid="unified-archive-bar"
      className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3"
    >
      <div className="flex items-center gap-3 min-w-0">
        <PackageCheck className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
        <div className="text-xs text-emerald-100 min-w-0">
          <span className="font-medium">
            {env.accessMode === 'fs_access'
              ? 'Изменения применены к папке mods:'
              : 'Готово к скачиванию:'}
          </span>{' '}
          <span className="font-mono tabular-nums text-emerald-300">
            {summary.totalStagedCount} изм.
            {breakdownParts.length > 0 ? ` (${breakdownParts.join(' · ')})` : ''} · всего в папке mods: {summary.totalModsInArchive}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <button
          type="button"
          disabled={isPackingFullMods}
          onClick={onDownloadFullModsFolder}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-medium text-slate-950 hover:bg-emerald-400 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
        >
          {isPackingFullMods ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
          ) : (
            <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>
            {isPackingFullMods
              ? 'Сборка ZIP...'
              : `Скачать всю папку mods (${summary.totalModsInArchive} шт., .zip)`}
          </span>
        </button>

        <button
          type="button"
          disabled={isPackingFullMods}
          onClick={onDownloadStagedOnlyBundle}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/40 bg-[#0C1015] px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-slate-900 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
        >
          <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Только добавленные ({summary.totalStagedCount} шт., .zip)</span>
        </button>
      </div>
    </div>
  );
}
