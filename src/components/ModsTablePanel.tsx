import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpCircle,
  CalendarClock,
  CheckCircle2,
  Download,
  ExternalLink,
  GitFork,
  Globe,
  HelpCircle,
  Loader2,
  PackageCheck,
  PackagePlus,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  DateCompatibilityWarning,
  DependencyIssue,
  ModpackEnvironment,
  ModUpdateStatus,
  ParsedMod,
  StagedArchiveSummary,
  WebModSearchResult,
} from '../types/modpack';
import type { ExternalSearchLink } from '../utils/webModSources';
import { formatReleaseDateRu, getModPageUrl } from '../utils/modManagement';
import { formatBytes } from '../utils/modParser';
import { ArchiveReadyBar } from './ArchiveReadyBar';

type FilterMode = 'all' | 'update_available' | 'problems' | 'up_to_date' | 'not_found';

interface ModsTablePanelProps {
  env: ModpackEnvironment;
  mods: ParsedMod[];
  dependencyIssues: DependencyIssue[];
  dateWarnings: DateCompatibilityWarning[];
  isChecking: boolean;
  isApplying: boolean;
  applyProgress: { done: number; total: number } | null;
  stagedSummary: StagedArchiveSummary;
  isPackingFullMods: boolean;
  onDownloadFullModsFolder: () => void;
  onDownloadStagedOnlyBundle: () => void;
  onCheckUpdates: () => void;
  onToggleSelect: (id: string) => void;
  onSelectAllUpdates: (checked: boolean) => void;
  onApplySelectedUpdates: () => void;
  onDownloadSingleMod: (mod: ParsedMod) => void;
  onRequestDeleteMod: (id: string) => void;
  onOpenInstallModal: () => void;
  onAddLocalModFiles: (files: File[]) => void;
  isResolvingDeps: boolean;
  isInstallingDeps: boolean;
  installDepsProgress: { done: number; total: number } | null;
  onResolveDependencies: () => void;
  onToggleIssueSelect: (id: string) => void;
  onInstallSelectedDeps: () => void;
  webSearchQuery: string;
  onChangeWebSearchQuery: (q: string) => void;
  onWebSearch: (queryOverride?: string) => void;
  isWebSearching: boolean;
  webSearchResults: WebModSearchResult[];
  webSearchExternalLinks: ExternalSearchLink[];
  webSearchNote: string | null;
  installingWebModId: string | null;
  onInstallWebMod: (item: WebModSearchResult) => void;
  onExportCsv: () => void;
  onExportMarkdown: () => void;
  onExportJson: () => void;
}

function renderStatusCell(status: ModUpdateStatus, errorMsg?: string) {
  switch (status) {
    case 'checking':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-slate-300 whitespace-nowrap">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400 shrink-0" aria-hidden="true" />
          Проверка...
        </span>
      );
    case 'update_available':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300 whitespace-nowrap">
          <ArrowUpCircle className="h-3.5 w-3.5 text-amber-400 shrink-0" aria-hidden="true" />
          Есть обновление
        </span>
      );
    case 'up_to_date':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400 whitespace-nowrap">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Актуально
        </span>
      );
    case 'updated':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300 whitespace-nowrap">
          <PackageCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
          Обновлён
        </span>
      );
    case 'not_found':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-slate-400 whitespace-nowrap">
          <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Не найден
        </span>
      );
    case 'error':
      return (
        <span
          title={errorMsg}
          className="inline-flex items-center gap-1.5 text-xs text-red-400 whitespace-nowrap"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Ошибка
        </span>
      );
    default:
      return <span className="text-xs text-slate-500 whitespace-nowrap">Не проверялся</span>;
  }
}

export function ModsTablePanel({
  env,
  mods,
  dependencyIssues,
  dateWarnings,
  isChecking,
  isApplying,
  applyProgress,
  stagedSummary,
  isPackingFullMods,
  onDownloadFullModsFolder,
  onDownloadStagedOnlyBundle,
  onCheckUpdates,
  onToggleSelect,
  onSelectAllUpdates,
  onApplySelectedUpdates,
  onDownloadSingleMod,
  onRequestDeleteMod,
  onOpenInstallModal,
  onAddLocalModFiles,
  isResolvingDeps,
  isInstallingDeps,
  installDepsProgress,
  onResolveDependencies,
  onToggleIssueSelect,
  onInstallSelectedDeps,
  webSearchQuery,
  onChangeWebSearchQuery,
  onWebSearch,
  isWebSearching,
  webSearchResults,
  webSearchExternalLinks,
  webSearchNote,
  installingWebModId,
  onInstallWebMod,
  onExportCsv,
  onExportMarkdown,
  onExportJson,
}: ModsTablePanelProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [webSourceFilter, setWebSourceFilter] = useState<'all' | 'curseforge' | 'modrinth' | 'github' | 'other'>('all');
  const localModInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setWebSourceFilter('all');
  }, [webSearchResults]);

  const webSourceStats = useMemo(() => {
    let curseforge = 0;
    let modrinth = 0;
    let github = 0;
    let other = 0;
    for (const item of webSearchResults) {
      if (item.source === 'curseforge') curseforge++;
      else if (item.source === 'modrinth') modrinth++;
      else if (item.source === 'github') github++;
      else other++;
    }
    return { all: webSearchResults.length, curseforge, modrinth, github, other };
  }, [webSearchResults]);

  const filteredWebResults = useMemo(() => {
    if (webSourceFilter === 'all') return webSearchResults;
    if (webSourceFilter === 'other') {
      return webSearchResults.filter((r) => r.source === 'minecraft-inside' || r.source === 'web');
    }
    return webSearchResults.filter((r) => r.source === webSourceFilter);
  }, [webSearchResults, webSourceFilter]);

  const problemModIds = useMemo(() => {
    const ids = new Set<string>();
    for (const iss of dependencyIssues) {
      ids.add(iss.sourceModId.toLowerCase());
      ids.add(iss.targetModId.toLowerCase());
      if (iss.embeddedHostModId) ids.add(iss.embeddedHostModId.toLowerCase());
    }
    for (const dw of dateWarnings) {
      ids.add(dw.modId.toLowerCase());
      ids.add(dw.dependencyModId.toLowerCase());
    }
    return ids;
  }, [dependencyIssues, dateWarnings]);

  const counts = useMemo(() => {
    let updates = 0;
    let upToDate = 0;
    let notFound = 0;
    let selected = 0;
    let problems = 0;
    for (const m of mods) {
      if (m.updateStatus === 'update_available') updates++;
      else if (m.updateStatus === 'up_to_date' || m.updateStatus === 'updated') upToDate++;
      else if (m.updateStatus === 'not_found' || m.updateStatus === 'error') notFound++;
      if (m.selected && m.updateStatus === 'update_available') selected++;
      if (problemModIds.has(m.modId.toLowerCase())) problems++;
    }
    return { total: mods.length, updates, upToDate, notFound, selected, problems };
  }, [mods, problemModIds]);

  const filteredMods = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return mods.filter((m) => {
      if (filterMode === 'update_available' && m.updateStatus !== 'update_available') return false;
      if (filterMode === 'problems' && !problemModIds.has(m.modId.toLowerCase())) return false;
      if (filterMode === 'up_to_date' && m.updateStatus !== 'up_to_date' && m.updateStatus !== 'updated') {
        return false;
      }
      if (filterMode === 'not_found' && m.updateStatus !== 'not_found' && m.updateStatus !== 'error') {
        return false;
      }
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.modId.toLowerCase().includes(q) ||
        m.fileName.toLowerCase().includes(q)
      );
    });
  }, [mods, searchQuery, filterMode, problemModIds]);

  const allUpdatesSelected = counts.updates > 0 && counts.selected === counts.updates;
  const missingIssues = dependencyIssues.filter((i) => i.kind !== 'incompatible');
  const conflictIssues = dependencyIssues.filter((i) => i.kind === 'incompatible');
  const installableDepsCount = dependencyIssues.filter(
    (i) => i.selected && i.resolveStatus === 'found' && i.match?.downloadUrl
  ).length;
  const hasAnyReleaseDate = mods.some((m) => Boolean(m.installedDatePublished));

  return (
    <div className="space-y-6">
      <input
        ref={localModInputRef}
        type="file"
        accept=".jar"
        multiple
        className="hidden"
        onChange={(e) => {
          const list = e.target.files ? Array.from(e.target.files) : [];
          if (list.length > 0) onAddLocalModFiles(list);
          e.target.value = '';
        }}
      />
      {/* Header & Unified Primary Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 pb-5 border-b border-slate-800/80">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-100">
            Моды сборки
          </h1>
          <div className="text-sm text-slate-400 font-mono tabular-nums">
            Minecraft {env.mcVersion} · {env.loader} · Модов: {counts.total}
            {dependencyIssues.length > 0 ? ` · Зависимости/конфликты: ${dependencyIssues.length}` : ''}
            {dateWarnings.length > 0 ? ` · Предупреждения по датам: ${dateWarnings.length}` : ''}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={isChecking || isApplying || mods.length === 0}
            onClick={onCheckUpdates}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/80 px-3.5 py-2 text-sm font-medium text-slate-100 hover:bg-slate-700 transition-colors disabled:opacity-50 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <RefreshCw className={`h-4 w-4 shrink-0 ${isChecking ? 'animate-spin' : ''}`} aria-hidden="true" />
            {isChecking ? 'Проверка...' : 'Проверить обновления и даты'}
          </button>

          <button
            type="button"
            disabled={isResolvingDeps || isInstallingDeps || dependencyIssues.length === 0}
            onClick={onResolveDependencies}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/80 px-3.5 py-2 text-sm font-medium text-slate-100 hover:bg-slate-700 transition-colors disabled:opacity-40 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            {isResolvingDeps ? (
              <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
            ) : (
              <GitFork className="h-4 w-4 text-amber-400 shrink-0" aria-hidden="true" />
            )}
            {isResolvingDeps
              ? 'Поиск зависимостей...'
              : `Проверить зависимости (${dependencyIssues.length})`}
          </button>

          <button
            type="button"
            onClick={() => localModInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/80 px-3.5 py-2 text-sm font-medium text-slate-100 hover:bg-slate-700 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <Upload className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
            Добавить .jar с ПК
          </button>

          <button
            type="button"
            onClick={onOpenInstallModal}
            className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-3.5 py-2 text-sm font-medium text-emerald-200 hover:bg-emerald-500/25 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            Установить мод
          </button>

          <button
            type="button"
            disabled={counts.selected === 0 || isApplying || isChecking}
            onClick={onApplySelectedUpdates}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-emerald-400 transition-colors disabled:opacity-40 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <PackagePlus className="h-4 w-4 shrink-0" aria-hidden="true" />
            {isApplying && applyProgress
              ? `Добавление (${applyProgress.done}/${applyProgress.total})...`
              : env.accessMode === 'fs_access'
                ? `Обновить в папке (${counts.selected})`
                : `Добавить в архив (${counts.selected})`}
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

      {/* Filters, Search & Table Export */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 w-full xl:w-auto">
          <div className="relative w-full sm:w-auto">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500"
              aria-hidden="true"
            />
            <label htmlFor="mods-search-input" className="sr-only">
              Поиск по модам
            </label>
            <input
              id="mods-search-input"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Поиск по названию, ID или файлу..."
              className="w-full sm:w-64 rounded-lg border border-slate-800 bg-[#131920] pl-9 pr-3 py-1.5 text-sm text-slate-200 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            />
          </div>

          <div
            role="tablist"
            aria-label="Фильтр статуса модов"
            className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#131920] border border-slate-800 w-full sm:w-auto"
          >
            {(
              [
                { id: 'all', label: `Все (${counts.total})` },
                { id: 'update_available', label: `Обновления (${counts.updates})` },
                { id: 'problems', label: `Проблемы / даты (${counts.problems})` },
                { id: 'up_to_date', label: `Актуальные (${counts.upToDate})` },
                { id: 'not_found', label: `Не найдены (${counts.notFound})` },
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
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                    active ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onExportCsv}
            className="rounded-lg border border-slate-800 bg-[#131920] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            CSV
          </button>
          <button
            type="button"
            onClick={onExportMarkdown}
            className="rounded-lg border border-slate-800 bg-[#131920] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            Markdown
          </button>
          <button
            type="button"
            onClick={onExportJson}
            className="rounded-lg border border-slate-800 bg-[#131920] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            JSON
          </button>
        </div>
      </div>

      {/* High-density Unified Mods Table */}
      <div className="rounded-xl border border-slate-800 bg-[#131920] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 bg-[#0F141B] text-xs font-medium text-slate-400">
                <th className="py-3 pl-4 pr-2 w-10">
                  <input
                    type="checkbox"
                    aria-label="Выбрать все моды с обновлениями"
                    checked={allUpdatesSelected}
                    disabled={counts.updates === 0}
                    onChange={(e) => onSelectAllUpdates(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-emerald-500 focus:ring-emerald-500"
                  />
                </th>
                <th className="py-3 px-3">Мод и файл</th>
                <th className="py-3 px-3">Установлено</th>
                <th className="py-3 px-3">Дата выхода</th>
                <th className="py-3 px-3">Статус</th>
                <th className="py-3 px-3">Новая версия</th>
                <th className="py-3 px-3 text-right">Размер</th>
                <th className="py-3 pl-3 pr-4 text-right">Действия</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-sm">
              {filteredMods.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 px-4 text-center text-sm text-slate-400">
                    {mods.length === 0
                      ? 'В папке mods/ не найдено ни одного .jar файла.'
                      : 'По текущему фильтру моды не найдены.'}
                  </td>
                </tr>
              ) : (
                filteredMods.map((mod) => {
                  const canSelect = mod.updateStatus === 'update_available';
                  const pageInfo = getModPageUrl(mod, env.mcVersion, env.loader);
                  const modLower = mod.modId.toLowerCase();
                  const hasIssue = problemModIds.has(modLower);

                  return (
                    <tr
                      key={mod.id}
                      data-testid={`mod-row-${mod.modId}`}
                      className="hover:bg-slate-800/35 transition-colors"
                    >
                      <td className="py-2.5 pl-4 pr-2 align-middle">
                        <input
                          type="checkbox"
                          aria-label={`Выбрать ${mod.name}`}
                          disabled={!canSelect}
                          checked={mod.selected && canSelect}
                          onChange={() => onToggleSelect(mod.id)}
                          className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-emerald-500 disabled:opacity-25 focus:ring-emerald-500"
                        />
                      </td>
                      <td className="py-2.5 px-3 align-middle max-w-[280px]">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-medium text-slate-100 truncate">{mod.name}</span>
                          {hasIssue && (
                            <AlertTriangle
                              className="h-3.5 w-3.5 text-amber-400 shrink-0"
                              aria-label="Есть замечание по зависимостям или дате выхода"
                            />
                          )}
                        </div>
                        <div className="text-xs text-slate-500 font-mono truncate" title={mod.fileName}>
                          {mod.modId} · {mod.fileName}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 align-middle">
                        <div className="font-mono text-xs text-slate-200 tabular-nums">
                          {mod.currentVersion}
                        </div>
                        <div className="text-xs text-slate-500 capitalize">{mod.loader}</div>
                      </td>
                      <td className="py-2.5 px-3 align-middle whitespace-nowrap">
                        <div className="font-mono text-xs text-slate-300 tabular-nums">
                          {formatReleaseDateRu(mod.installedDatePublished)}
                        </div>
                        {mod.updateInfo?.datePublished && mod.updateStatus === 'update_available' && (
                          <div className="font-mono text-[11px] text-emerald-400/90 tabular-nums">
                            Новая: {formatReleaseDateRu(mod.updateInfo.datePublished)}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 align-middle">
                        {renderStatusCell(mod.updateStatus, mod.updateError)}
                      </td>
                      <td className="py-2.5 px-3 align-middle">
                        {mod.updateInfo ? (
                          <div className="space-y-0.5">
                            <div className="font-mono text-xs text-emerald-300 tabular-nums">
                              {mod.updateInfo.latestVersionNumber}
                            </div>
                            <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                              {mod.updateInfo.source === 'modrinth' ? 'Modrinth' : 'CurseForge'}
                              {mod.updateInfo.datePublished
                                ? ` · ${formatReleaseDateRu(mod.updateInfo.datePublished)}`
                                : ''}
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-500">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 align-middle text-right font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap">
                        {formatBytes(mod.fileSize)}
                      </td>
                      <td className="py-2.5 pl-3 pr-4 align-middle text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <a
                            href={pageInfo.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={pageInfo.isDirect ? 'Открыть страницу мода' : 'Найти страницу мода в каталоге'}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/60 px-2 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors whitespace-nowrap"
                          >
                            <span>{pageInfo.label}</span>
                            <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                          </a>

                          {mod.updateInfo?.downloadUrl && (
                            <button
                              type="button"
                              onClick={() => onDownloadSingleMod(mod)}
                              title="Скачать .jar отдельно"
                              className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/60 px-2 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors whitespace-nowrap"
                            >
                              <Download className="h-3 w-3 shrink-0" aria-hidden="true" />
                              .jar
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => onRequestDeleteMod(mod.id)}
                            aria-label={`Удалить ${mod.name}`}
                            title="Удалить мод из сборки"
                            data-testid={`delete-mod-btn-${mod.modId}`}
                            className="inline-flex items-center gap-1 rounded-md border border-red-500/35 bg-red-500/10 px-2 py-1 text-xs font-medium text-red-300 hover:bg-red-500/20 transition-colors whitespace-nowrap"
                          >
                            <Trash2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>Удалить</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Unified Dependencies, Conflicts & Release-Date Compatibility Section */}
      <section className="rounded-xl border border-slate-800 bg-[#131920] p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-base font-medium text-slate-100">
              <GitFork className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
              <h2>Зависимости, конфликты и совместимость по датам выхода</h2>
            </div>
            <p className="text-xs text-slate-400">
              Проверяет обязательные библиотеки из манифестов модов и сравнивает даты релиза аддонов с базовыми модами.
            </p>
          </div>

          {dependencyIssues.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isResolvingDeps || isInstallingDeps}
                onClick={onResolveDependencies}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0C1015] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors disabled:opacity-40 whitespace-nowrap"
              >
                {isResolvingDeps ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
                ) : (
                  <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                Найти недостающие в сети
              </button>

              <button
                type="button"
                disabled={installableDepsCount === 0 || isInstallingDeps || isResolvingDeps}
                onClick={onInstallSelectedDeps}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-medium text-slate-950 hover:bg-emerald-400 transition-colors disabled:opacity-40 whitespace-nowrap"
              >
                <PackagePlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {isInstallingDeps && installDepsProgress
                  ? `Добавление (${installDepsProgress.done}/${installDepsProgress.total})...`
                  : env.accessMode === 'fs_access'
                    ? `Установить зависимости (${installableDepsCount})`
                    : `Добавить зависимости в архив (${installableDepsCount})`}
              </button>
            </div>
          )}
        </div>

        {/* Date-based Compatibility Results */}
        {dateWarnings.length > 0 ? (
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-medium text-amber-300">
              <CalendarClock className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Расхождения по датам выхода ({dateWarnings.length})</span>
            </div>
            <div className="space-y-2">
              {dateWarnings.map((w) => (
                <div
                  key={w.id}
                  data-testid="date-compat-warning"
                  className={`rounded-lg border px-3.5 py-2.5 text-xs space-y-1 ${
                    w.severity === 'high'
                      ? 'border-red-500/35 bg-red-500/10 text-red-100'
                      : 'border-amber-500/35 bg-amber-500/10 text-amber-100'
                  }`}
                >
                  <div className="font-medium flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span>{w.modName}</span>
                    <span className="font-mono text-[11px] opacity-80">
                      ({formatReleaseDateRu(w.modDate)})
                    </span>
                    <span aria-hidden="true">→</span>
                    <span>{w.dependencyName}</span>
                    <span className="font-mono text-[11px] opacity-80">
                      ({formatReleaseDateRu(w.dependencyDate)})
                    </span>
                    <span className="font-mono text-[11px] text-amber-300 tabular-nums">
                      · разница {w.diffDays} дн.
                    </span>
                  </div>
                  <p className="opacity-90">{w.message}</p>
                </div>
              ))}
            </div>
          </div>
        ) : hasAnyReleaseDate ? (
          <div className="rounded-lg border border-slate-800 bg-[#0C1015] px-3.5 py-2.5 text-xs text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <span>Критических расхождений по датам выхода между модами и зависимостями не обнаружено.</span>
          </div>
        ) : (
          <div className="rounded-lg border border-slate-800 bg-[#0C1015] px-3.5 py-2.5 text-xs text-slate-400 flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-slate-500 shrink-0" aria-hidden="true" />
            <span>
              Нажмите «Проверить обновления и даты», чтобы загрузить даты выхода установленных модов и проверить совместимость аддонов с базовыми модами.
            </span>
          </div>
        )}

        {/* Missing Required Dependencies */}
        {missingIssues.length > 0 && (
          <div className="space-y-2.5">
            <div className="text-xs font-medium text-amber-300">
              Недостающие обязательные зависимости ({missingIssues.length})
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#0F141B] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-xs font-medium text-slate-400">
                      <th className="py-2.5 pl-3 pr-2 w-10">Выбор</th>
                      <th className="py-2.5 px-3">Требуемый мод</th>
                      <th className="py-2.5 px-3">Нужен для</th>
                      <th className="py-2.5 px-3">Версия</th>
                      <th className="py-2.5 px-3">Найдено в сети</th>
                      <th className="py-2.5 pl-3 pr-3 text-right">Поиск</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 text-xs">
                    {missingIssues.map((issue) => {
                      const canSelect = issue.resolveStatus === 'found' && Boolean(issue.match?.downloadUrl);
                      return (
                        <tr key={issue.id} className="hover:bg-slate-800/35">
                          <td className="py-2 pl-3 pr-2 align-middle">
                            <input
                              type="checkbox"
                              aria-label={`Выбрать зависимость ${issue.targetModId}`}
                              disabled={!canSelect}
                              checked={issue.selected && canSelect}
                              onChange={() => onToggleIssueSelect(issue.id)}
                              className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-emerald-500 disabled:opacity-25"
                            />
                          </td>
                          <td className="py-2 px-3 align-middle">
                            <div className="font-mono font-medium text-amber-300">{issue.targetModId}</div>
                            <div className="text-slate-500">
                              {issue.kind === 'version_mismatch'
                                ? `Установлено: ${issue.installedVersion}`
                                : 'Не установлен'}
                            </div>
                          </td>
                          <td className="py-2 px-3 align-middle text-slate-200">{issue.sourceModName}</td>
                          <td className="py-2 px-3 align-middle font-mono text-slate-300 tabular-nums">
                            {issue.requiredRange || 'Любая'}
                          </td>
                          <td className="py-2 px-3 align-middle">
                            {issue.resolveStatus === 'searching' ? (
                              <span className="inline-flex items-center gap-1.5 text-slate-300">
                                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
                                Поиск...
                              </span>
                            ) : issue.match ? (
                              <div>
                                <div className="font-medium text-emerald-300">
                                  {issue.match.projectTitle} · {issue.match.latestVersionNumber}
                                </div>
                                <div className="font-mono text-[11px] text-slate-500 truncate max-w-[240px]">
                                  {issue.match.latestFileName} · {formatBytes(issue.match.latestFileSize)}
                                </div>
                              </div>
                            ) : issue.resolveStatus === 'not_found' ? (
                              <span className="text-slate-400">Не найден автоматически</span>
                            ) : (
                              <span className="text-slate-500">Нажмите «Проверить зависимости»</span>
                            )}
                          </td>
                          <td className="py-2 pl-3 pr-3 align-middle text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onWebSearch(issue.targetModId)}
                                className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800/70 px-2 py-1 text-slate-200 hover:bg-slate-700 whitespace-nowrap"
                              >
                                <Globe className="h-3 w-3 shrink-0" aria-hidden="true" />
                                Искать в сети
                              </button>
                              {(issue.match?.projectUrl || issue.searchHintUrl) && (
                                <a
                                  href={issue.match?.projectUrl ?? issue.searchHintUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800/70 px-2 py-1 text-slate-200 hover:bg-slate-700 whitespace-nowrap"
                                >
                                  <span>{issue.match ? issue.match.source : 'Modrinth'}</span>
                                  <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                                </a>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Incompatible / Embedded Library Conflicts */}
        {conflictIssues.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-medium text-red-300">
              <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Обнаруженные конфликты ({conflictIssues.length})</span>
            </div>
            <div className="space-y-2">
              {conflictIssues.map((issue) => (
                <div
                  key={issue.id}
                  className="rounded-lg border border-red-500/30 bg-[#0F141B] p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="font-medium text-red-200">
                      {issue.sourceModName} несовместим с{' '}
                      <code className="font-mono">{issue.targetModId}</code>{' '}
                      {issue.requiredRange ? `(${issue.requiredRange})` : ''}
                    </div>
                    <div className="font-mono text-slate-400">
                      Установлено: {issue.targetModId} {issue.installedVersion}
                      {issue.embeddedInHost ? ` · встроен в ${issue.embeddedInHost}` : ''}
                    </div>
                    {issue.reason && <div className="text-slate-400">{issue.reason}</div>}
                    {issue.match && (
                      <div className="text-emerald-300">
                        Найдена совместимая версия: {issue.match.projectTitle} ({issue.match.latestVersionNumber})
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {issue.match && (
                      <label className="inline-flex items-center gap-2 rounded border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-emerald-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={issue.selected}
                          onChange={() => onToggleIssueSelect(issue.id)}
                          className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-emerald-500"
                        />
                        <span>Заменить на {issue.match.latestVersionNumber}</span>
                      </label>
                    )}
                    <button
                      type="button"
                      onClick={() => onWebSearch(issue.embeddedHostModName || issue.targetModId)}
                      className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800/60 px-2.5 py-1 text-slate-200 hover:bg-slate-700 whitespace-nowrap"
                    >
                      <Globe className="h-3 w-3 shrink-0" aria-hidden="true" />
                      Искать в сети
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {dependencyIssues.length === 0 && (
          <div className="rounded-lg border border-slate-800 bg-[#0C1015] px-3.5 py-2.5 text-xs text-slate-400 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <span>Недостающих зависимостей и явных конфликтов в манифестах не обнаружено.</span>
          </div>
        )}
      </section>

      {/* Multi-Source Internet & Direct URL Mod Search */}
      <section className="rounded-xl border border-slate-800 bg-[#131920] p-5 space-y-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-base font-medium text-slate-100">
            <Globe className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <h2>Поиск модов в интернете (Modrinth, CurseForge, GitHub и веб-поиск)</h2>
          </div>
          <p className="text-xs text-slate-400">
            Если свежей версии или редкого мода нет на Modrinth, введите название или вставьте прямую ссылку — программа
            проверит CurseForge, GitHub Releases, Minecraft-Inside и веб-поиск.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onWebSearch();
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <div className="flex-1">
            <label htmlFor="web-mod-search-input" className="sr-only">
              Название мода, зависимости или ссылка на сайт
            </label>
            <input
              id="web-mod-search-input"
              type="text"
              value={webSearchQuery}
              onChange={(e) => onChangeWebSearchQuery(e.target.value)}
              placeholder="Название мода или ссылка (например: Create, CurseForge или minecraft-inside.ru/...)"
              className="w-full rounded-lg border border-slate-700 bg-[#0C1015] px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={isWebSearching || !webSearchQuery.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-100 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-white transition-colors disabled:opacity-40 whitespace-nowrap"
          >
            {isWebSearching ? (
              <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
            ) : (
              <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            {isWebSearching ? 'Поиск в интернете...' : 'Найти на сайтах'}
          </button>
        </form>

        {webSearchNote && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
            {webSearchNote}
          </div>
        )}

        {webSearchResults.length > 0 && (
          <div className="space-y-3">
            <div
              role="tablist"
              aria-label="Фильтр результатов по источнику"
              className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#0C1015] border border-slate-800 w-fit"
            >
              {(
                [
                  { id: 'all', label: `Все (${webSourceStats.all})` },
                  { id: 'curseforge', label: `CurseForge (${webSourceStats.curseforge})` },
                  { id: 'modrinth', label: `Modrinth (${webSourceStats.modrinth})` },
                  { id: 'github', label: `GitHub (${webSourceStats.github})` },
                  ...(webSourceStats.other > 0
                    ? [{ id: 'other' as const, label: `Сайты (${webSourceStats.other})` }]
                    : []),
                ] as const
              ).map((tab) => {
                const active = webSourceFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setWebSourceFilter(tab.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap tabular-nums ${
                      active ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#0F141B] divide-y divide-slate-800/80">
              {filteredWebResults.length === 0 ? (
                <div className="p-4 text-xs text-slate-400">
                  В выбранном источнике результатов нет — переключитесь на «Все».
                </div>
              ) : (
                filteredWebResults.map((item) => {
                  const isAdding = installingWebModId === item.id;
                  const sourceLabel =
                    item.source === 'curseforge'
                      ? 'CurseForge'
                      : item.source === 'modrinth'
                        ? 'Modrinth'
                        : item.source === 'github'
                          ? 'GitHub'
                          : item.source === 'minecraft-inside'
                            ? 'Minecraft-Inside'
                            : 'Веб';
                  const sourceColor =
                    item.source === 'curseforge'
                      ? 'text-amber-300'
                      : item.source === 'github'
                        ? 'text-sky-300'
                        : item.source === 'modrinth'
                          ? 'text-emerald-400'
                          : 'text-slate-300';
                  return (
                    <div
                      key={item.id}
                      data-testid={`web-result-${item.source}`}
                      className="p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                          <span className="font-medium text-slate-100">{item.title}</span>
                          <span className={`text-xs font-mono ${sourceColor}`}>
                            {sourceLabel}
                            {item.versionNumber ? ` · ${item.versionNumber}` : ''}
                          </span>
                        </div>
                        {item.fileName && (
                          <div className="font-mono text-xs text-slate-400 truncate">
                            {item.fileName}
                            {item.fileSize ? ` · ${formatBytes(item.fileSize)}` : ''}
                          </div>
                        )}
                        {item.note && <div className="text-xs text-slate-500">{item.note}</div>}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <a
                          href={item.projectUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/70 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors whitespace-nowrap"
                        >
                          <span>Открыть сайт</span>
                          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                        </a>
                        {item.downloadUrl && (
                          <button
                            type="button"
                            disabled={Boolean(installingWebModId)}
                            onClick={() => onInstallWebMod(item)}
                            className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-medium text-slate-950 hover:bg-emerald-400 transition-colors disabled:opacity-40 whitespace-nowrap"
                          >
                            {isAdding ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
                            ) : (
                              <PackagePlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            )}
                            {isAdding ? 'Добавление...' : 'Добавить в архив'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {webSearchExternalLinks.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-slate-400">
            <span>Открыть поиск в браузере:</span>
            {webSearchExternalLinks.map((link) => (
              <a
                key={link.label}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-[#0C1015] px-2.5 py-1 text-slate-300 hover:text-white hover:border-slate-700 transition-colors"
              >
                <span>{link.label}</span>
                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
              </a>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
