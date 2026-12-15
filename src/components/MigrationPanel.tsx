import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  ExternalLink,
  HelpCircle,
  Loader2,
  PackagePlus,
  Search,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type {
  MigrationModResult,
  MigrationModStatus,
  MigrationSummary,
  ModLoader,
  ModpackEnvironment,
  ParsedMod,
  StagedArchiveSummary,
} from '../types/modpack';
import { formatBytes } from '../utils/modParser';
import { ArchiveReadyBar } from './ArchiveReadyBar';

type MigrationFilter = 'all' | 'ready' | 'missing_deps' | 'missing_mod';

const LOADERS: Array<{ value: ModLoader; label: string }> = [
  { value: 'neoforge', label: 'NeoForge' },
  { value: 'fabric', label: 'Fabric' },
  { value: 'forge', label: 'Forge' },
  { value: 'quilt', label: 'Quilt' },
];

interface MigrationPanelProps {
  env: ModpackEnvironment;
  mods: ParsedMod[];
  availableMcVersions: string[];
  targetMcVersion: string;
  targetLoader: ModLoader;
  onChangeTargetMcVersion: (v: string) => void;
  onChangeTargetLoader: (l: ModLoader) => void;
  onCheckMigration: () => void;
  isCheckingMigration: boolean;
  migrationSummary: MigrationSummary | null;
  migrationResults: MigrationModResult[];
  selectedIds: Set<string>;
  includeReadyDeps: boolean;
  onToggleIncludeReadyDeps: (checked: boolean) => void;
  onToggleSelect: (id: string) => void;
  onSelectAllReady: (checked: boolean) => void;
  onAddSelectedToArchive: () => void;
  isApplyingMigration: boolean;
  applyProgress: { done: number; total: number } | null;
  stagedSummary: StagedArchiveSummary;
  isPackingFullMods: boolean;
  onDownloadFullModsFolder: () => void;
  onDownloadStagedOnlyBundle: () => void;
}

function renderStatusCell(status: MigrationModStatus, addedToArchive?: boolean, errorMsg?: string) {
  if (addedToArchive) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300 whitespace-nowrap">
        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
        Добавлен в архив
      </span>
    );
  }
  switch (status) {
    case 'ready':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 whitespace-nowrap">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Готов к переносу
        </span>
      );
    case 'missing_deps':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300 whitespace-nowrap">
          <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" aria-hidden="true" />
          Нет зависимостей
        </span>
      );
    case 'missing_mod':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-slate-400 whitespace-nowrap">
          <XCircle className="h-3.5 w-3.5 text-slate-500 shrink-0" aria-hidden="true" />
          Нет под версию
        </span>
      );
    case 'error':
      return (
        <span title={errorMsg} className="inline-flex items-center gap-1.5 text-xs text-red-400 whitespace-nowrap">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Ошибка
        </span>
      );
  }
}

export function MigrationPanel({
  env,
  mods,
  availableMcVersions,
  targetMcVersion,
  targetLoader,
  onChangeTargetMcVersion,
  onChangeTargetLoader,
  onCheckMigration,
  isCheckingMigration,
  migrationSummary,
  migrationResults,
  selectedIds,
  includeReadyDeps,
  onToggleIncludeReadyDeps,
  onToggleSelect,
  onSelectAllReady,
  onAddSelectedToArchive,
  isApplyingMigration,
  applyProgress,
  stagedSummary,
  isPackingFullMods,
  onDownloadFullModsFolder,
  onDownloadStagedOnlyBundle,
}: MigrationPanelProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<MigrationFilter>('all');
  const [customMode, setCustomMode] = useState(false);

  const resultById = useMemo(() => {
    const map = new Map<string, MigrationModResult>();
    for (const r of migrationResults) {
      map.set(r.id, r);
    }
    return map;
  }, [migrationResults]);

  const rows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return mods
      .map((m) => ({ mod: m, result: resultById.get(m.id) }))
      .filter(({ mod, result }) => {
        if (filterMode !== 'all' && result && result.status !== filterMode) return false;
        if (filterMode !== 'all' && !result) return false;
        if (!q) return true;
        return (
          mod.name.toLowerCase().includes(q) ||
          mod.modId.toLowerCase().includes(q) ||
          mod.fileName.toLowerCase().includes(q)
        );
      });
  }, [mods, resultById, searchQuery, filterMode]);

  const readyRows = migrationResults.filter(
    (r) => !r.addedToArchive && r.status === 'ready' && r.targetMatch?.downloadUrl
  );
  const selectableRows = migrationResults.filter(
    (r) => !r.addedToArchive && Boolean(r.targetMatch?.downloadUrl)
  );
  const selectedDownloadableCount = selectableRows.filter((r) => selectedIds.has(r.id)).length;
  const allReadySelected =
    readyRows.length > 0 && readyRows.every((r) => selectedIds.has(r.id));

  const isCustomVersionValue = customMode || !availableMcVersions.includes(targetMcVersion);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 pb-5 border-b border-slate-800/80">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-100">
            Проверка и перенос сборки на другую версию
          </h1>
          <div className="text-sm text-slate-400 font-mono tabular-nums">
            Текущая папка: Minecraft {env.mcVersion} · {env.loader} · {mods.length} модов
          </div>
        </div>

        <button
          type="button"
          disabled={selectedDownloadableCount === 0 || isApplyingMigration || isCheckingMigration}
          onClick={onAddSelectedToArchive}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-emerald-400 transition-colors disabled:opacity-40 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
        >
          <PackagePlus className="h-4 w-4 shrink-0" aria-hidden="true" />
          {isApplyingMigration && applyProgress
            ? `Добавление (${applyProgress.done}/${applyProgress.total})...`
            : `Добавить готовые в архив (${selectedDownloadableCount})`}
        </button>
      </div>

      <ArchiveReadyBar
        env={env}
        summary={stagedSummary}
        isPackingFullMods={isPackingFullMods}
        onDownloadFullModsFolder={onDownloadFullModsFolder}
        onDownloadStagedOnlyBundle={onDownloadStagedOnlyBundle}
      />

      {/* Target Version & Loader Control Strip */}
      <section className="rounded-xl border border-slate-800 bg-[#131920] p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-4">
            <label htmlFor="migration-mc-select" className="block text-xs font-medium text-slate-400 mb-1.5">
              Целевая версия Minecraft
            </label>
            <div className="flex items-center gap-2">
              <select
                id="migration-mc-select"
                value={isCustomVersionValue ? '__custom__' : targetMcVersion}
                onChange={(e) => {
                  if (e.target.value === '__custom__') {
                    setCustomMode(true);
                  } else {
                    setCustomMode(false);
                    onChangeTargetMcVersion(e.target.value);
                  }
                }}
                className="w-full rounded-lg border border-slate-700 bg-[#0C1015] px-3 py-2 text-sm font-mono text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                {availableMcVersions.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
                <option value="__custom__">Указать вручную...</option>
              </select>

              {isCustomVersionValue && (
                <input
                  type="text"
                  aria-label="Своя версия Minecraft"
                  value={targetMcVersion}
                  onChange={(e) => onChangeTargetMcVersion(e.target.value)}
                  placeholder="1.21.10"
                  className="w-32 shrink-0 rounded-lg border border-slate-700 bg-[#0C1015] px-3 py-2 text-sm font-mono text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                />
              )}
            </div>
          </div>

          <div className="md:col-span-4">
            <label htmlFor="migration-loader-select" className="block text-xs font-medium text-slate-400 mb-1.5">
              Целевое ядро (Mod Loader)
            </label>
            <select
              id="migration-loader-select"
              value={targetLoader}
              onChange={(e) => onChangeTargetLoader(e.target.value as ModLoader)}
              className="w-full rounded-lg border border-slate-700 bg-[#0C1015] px-3 py-2 text-sm text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              {LOADERS.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4 flex items-center justify-end">
            <button
              type="button"
              disabled={isCheckingMigration || isApplyingMigration || mods.length === 0 || !targetMcVersion.trim()}
              onClick={onCheckMigration}
              className="w-full md:w-auto inline-flex items-center justify-center gap-2 rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-4 py-2 text-sm font-medium text-emerald-300 hover:bg-emerald-500/25 transition-colors disabled:opacity-40 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              {isCheckingMigration ? (
                <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
              ) : (
                <ArrowRightLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              {isCheckingMigration ? 'Проверка переноса...' : 'Проверить перенос'}
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-800/80 text-xs text-slate-400">
          <span>
            Проверяется наличие каждого мода под <code className="text-slate-200">{targetMcVersion}</code> ({targetLoader}) и готовность всех его обязательных зависимостей.
          </span>
          <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={includeReadyDeps}
              onChange={(e) => onToggleIncludeReadyDeps(e.target.checked)}
              className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-emerald-500"
            />
            <span>Также добавлять готовые зависимости в архив</span>
          </label>
        </div>
      </section>

      {/* Pack Verdict Banner */}
      {migrationSummary && (
        <section
          data-testid="migration-verdict"
          className={`rounded-xl border px-4 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
            migrationSummary.verdict === 'ready'
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-100'
              : migrationSummary.verdict === 'partial'
                ? 'border-amber-500/35 bg-amber-500/10 text-amber-100'
                : 'border-red-500/35 bg-red-500/10 text-red-100'
          }`}
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold">
              {migrationSummary.verdict === 'ready' ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
              ) : migrationSummary.verdict === 'partial' ? (
                <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" aria-hidden="true" />
              ) : (
                <XCircle className="h-4 w-4 text-red-400 shrink-0" aria-hidden="true" />
              )}
              <span>
                {migrationSummary.verdict === 'ready'
                  ? `Можно переносить на ${migrationSummary.targetMcVersion} (${migrationSummary.targetLoader})`
                  : migrationSummary.verdict === 'partial'
                    ? `Частичная совместимость с ${migrationSummary.targetMcVersion} (${migrationSummary.targetLoader})`
                    : `Перенос на ${migrationSummary.targetMcVersion} (${migrationSummary.targetLoader}) пока заблокирован`}
              </span>
            </div>
            <p className="text-xs opacity-90">
              Полностью готовы с зависимостями: {migrationSummary.readyCount} из {migrationSummary.totalMods}
              {migrationSummary.missingDepsCount > 0
                ? ` · Мод есть, но нет зависимостей: ${migrationSummary.missingDepsCount}`
                : ''}
              {migrationSummary.missingModCount > 0
                ? ` · Нет сборки мода: ${migrationSummary.missingModCount}`
                : ''}
              {migrationSummary.missingDependencyNames.length > 0
                ? ` · Не хватает библиотек: ${migrationSummary.missingDependencyNames.join(', ')}`
                : ''}
            </p>
          </div>
        </section>
      )}

      {/* Search & Status Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative w-full sm:w-auto">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500"
            aria-hidden="true"
          />
          <label htmlFor="migration-search-input" className="sr-only">
            Поиск модов при переносе
          </label>
          <input
            id="migration-search-input"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Поиск по модам сборки..."
            className="w-full sm:w-72 rounded-lg border border-slate-800 bg-[#131920] pl-9 pr-3 py-1.5 text-sm text-slate-200 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          />
        </div>

        {migrationSummary && (
          <div
            role="tablist"
            aria-label="Фильтр готовности переноса"
            className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#131920] border border-slate-800"
          >
            {(
              [
                { id: 'all', label: `Все (${migrationSummary.totalMods})` },
                { id: 'ready', label: `Готовы (${migrationSummary.readyCount})` },
                { id: 'missing_deps', label: `Без зависимостей (${migrationSummary.missingDepsCount})` },
                { id: 'missing_mod', label: `Нет мода (${migrationSummary.missingModCount})` },
              ] as const
            ).map((tab) => {
              const active = filterMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilterMode(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap tabular-nums ${
                    active ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Mods Migration Readiness Table */}
      <div className="rounded-xl border border-slate-800 bg-[#131920] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 bg-[#0F141B] text-xs font-medium text-slate-400">
                <th className="py-3 pl-4 pr-2 w-10">
                  <input
                    type="checkbox"
                    aria-label="Выбрать все готовые к переносу моды"
                    checked={allReadySelected}
                    disabled={readyRows.length === 0}
                    onChange={(e) => onSelectAllReady(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-emerald-500 focus:ring-emerald-500"
                  />
                </th>
                <th className="py-3 px-3">Мод в текущей папке</th>
                <th className="py-3 px-3">Совместимость</th>
                <th className="py-3 px-3">Сборка под {targetMcVersion}</th>
                <th className="py-3 pl-3 pr-4">Зависимости под {targetMcVersion}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-sm">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 px-4 text-center text-sm text-slate-400">
                    По текущему фильтру моды не найдены.
                  </td>
                </tr>
              ) : (
                rows.map(({ mod, result }) => {
                  const canSelect = Boolean(result && !result.addedToArchive && result.targetMatch?.downloadUrl);
                  return (
                    <tr key={mod.id} className="hover:bg-slate-800/35 transition-colors">
                      <td className="py-2.5 pl-4 pr-2 align-middle">
                        <input
                          type="checkbox"
                          aria-label={`Выбрать ${mod.name} для переноса`}
                          disabled={!canSelect}
                          checked={canSelect && selectedIds.has(mod.id)}
                          onChange={() => onToggleSelect(mod.id)}
                          className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-emerald-500 disabled:opacity-25 focus:ring-emerald-500"
                        />
                      </td>
                      <td className="py-2.5 px-3 align-middle max-w-[260px]">
                        <div className="font-medium text-slate-100 truncate">{mod.name}</div>
                        <div className="font-mono text-xs text-slate-500 truncate">
                          {mod.modId} · {mod.currentVersion}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 align-middle">
                        {isCheckingMigration ? (
                          <span className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                            <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
                            Проверка...
                          </span>
                        ) : result ? (
                          renderStatusCell(result.status, result.addedToArchive, result.error)
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                            <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            Нажмите «Проверить перенос»
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 align-middle max-w-[260px]">
                        {result?.targetMatch ? (
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1.5 font-mono text-xs text-emerald-300 tabular-nums">
                              <span className="truncate">{result.targetMatch.latestVersionNumber}</span>
                              <a
                                href={result.targetMatch.projectUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Открыть ${mod.name} на ${result.targetMatch.source}`}
                                className="text-slate-400 hover:text-slate-200 shrink-0"
                              >
                                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                              </a>
                            </div>
                            <div className="font-mono text-xs text-slate-500 truncate" title={result.targetMatch.latestFileName}>
                              {result.targetMatch.latestFileName} · {formatBytes(result.targetMatch.latestFileSize)}
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-500">—</span>
                        )}
                      </td>
                      <td className="py-2.5 pl-3 pr-4 align-middle">
                        {!result ? (
                          <span className="text-xs text-slate-600">—</span>
                        ) : result.status === 'missing_mod' ? (
                          <span className="text-xs text-slate-500">Мод ещё не портирован</span>
                        ) : result.dependencies.length === 0 ? (
                          <span className="text-xs text-slate-400">Не требуются</span>
                        ) : (
                          <div className="space-y-1">
                            {result.dependencies.map((dep) => (
                              <div key={dep.id} className="flex items-center gap-1.5 text-xs">
                                {dep.ready ? (
                                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                                ) : (
                                  <XCircle className="h-3.5 w-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                                )}
                                <span className={dep.ready ? 'text-slate-200' : 'text-amber-300 font-medium'}>
                                  {dep.name}
                                </span>
                                <span className="font-mono text-slate-500">
                                  {dep.ready && dep.match ? `· ${dep.match.latestVersionNumber}` : `· нет на ${targetMcVersion}`}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
