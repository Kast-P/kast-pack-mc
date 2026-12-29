import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Globe,
  HelpCircle,
  Loader2,
  PackageCheck,
  PackagePlus,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  ModpackEnvironment,
  ModUpdateStatus,
  ParsedResourcePack,
  StagedResourcePackItem,
  WebResourcePackSearchResult,
} from '../types/modpack';
import type { ExternalSearchLink } from '../utils/webModSources';
import { formatReleaseDateRu } from '../utils/modManagement';
import { formatBytes } from '../utils/modParser';
import { ResourcePackIcon } from './ResourcePackModals';
import { useI18n } from '../i18n/I18nContext';

interface ResourcePacksPanelProps {
  env: ModpackEnvironment;
  packs: ParsedResourcePack[];
  stagedPacks: StagedResourcePackItem[];
  isChecking: boolean;
  isApplying: boolean;
  isPacking: boolean;
  onCheckUpdates: () => void;
  onToggleSelect: (id: string) => void;
  onSelectAllUpdates: (checked: boolean) => void;
  onApplySelectedUpdates: () => void;
  onDownloadSingle: (pack: ParsedResourcePack) => void;
  onDownloadFullArchive: () => void;
  onDownloadStagedArchive: () => void;
  onRequestDelete: (id: string) => void;
  onOpenInstallModal: () => void;
  onAddLocalFiles: (files: File[]) => void;
  webSearchQuery: string;
  onChangeWebSearchQuery: (q: string) => void;
  onWebSearch: (qOverride?: string) => void;
  isWebSearching: boolean;
  webSearchResults: WebResourcePackSearchResult[];
  webSearchExternalLinks: ExternalSearchLink[];
  webSearchNote: string | null;
  installingWebId: string | null;
  onInstallWebPack: (item: WebResourcePackSearchResult) => void;
  onExportCsv: () => void;
  onExportMarkdown: () => void;
  onExportJson: () => void;
}

function renderStatus(status: ModUpdateStatus, err?: string) {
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
        <span title={err} className="inline-flex items-center gap-1.5 text-xs text-red-400 whitespace-nowrap">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Ошибка
        </span>
      );
    default:
      return <span className="text-xs text-slate-500 whitespace-nowrap">Не проверялся</span>;
  }
}

export function ResourcePacksPanel({
  env,
  packs,
  stagedPacks,
  isChecking,
  isApplying,
  isPacking,
  onCheckUpdates,
  onToggleSelect,
  onSelectAllUpdates,
  onApplySelectedUpdates,
  onDownloadSingle,
  onDownloadFullArchive,
  onDownloadStagedArchive,
  onRequestDelete,
  onOpenInstallModal,
  onAddLocalFiles,
  webSearchQuery,
  onChangeWebSearchQuery,
  onWebSearch,
  isWebSearching,
  webSearchResults,
  webSearchExternalLinks,
  webSearchNote,
  installingWebId,
  onInstallWebPack,
  onExportCsv,
  onExportMarkdown,
  onExportJson,
}: ResourcePacksPanelProps) {
  const { t } = useI18n();
  const [searchFilter, setSearchFilter] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const counts = useMemo(() => {
    let updates = 0;
    let selected = 0;
    for (const p of packs) {
      if (p.updateStatus === 'update_available') {
        updates++;
        if (p.selected) selected++;
      }
    }
    return { total: packs.length, updates, selected };
  }, [packs]);

  const filtered = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    if (!q) return packs;
    return packs.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.fileName.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q)
    );
  }, [packs, searchFilter]);

  const allSelected = counts.updates > 0 && counts.selected === counts.updates;

  const handleLocalChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files ? Array.from(e.target.files) : [];
    if (list.length > 0) onAddLocalFiles(list);
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      <input
        ref={fileInputRef}
        type="file"
        accept=".zip"
        multiple
        className="hidden"
        onChange={handleLocalChange}
      />

      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-5 border-b border-slate-800/80">
        <div className="space-y-1 min-w-0">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-100">
            {t('rp.title')}
          </h1>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-slate-400 font-mono tabular-nums">
            <span className="whitespace-nowrap">Minecraft {env.mcVersion}</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">{t('nav.resourcepacks')}: {counts.total}</span>
            {counts.updates > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="whitespace-nowrap text-amber-300">+{counts.updates}</span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isChecking || isApplying || packs.length === 0}
            onClick={onCheckUpdates}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs sm:text-sm font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`h-4 w-4 shrink-0 ${isChecking ? 'animate-spin' : ''}`} aria-hidden="true" />
            {isChecking ? '...' : t('rp.checkUpdatesBtn')}
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs sm:text-sm font-medium text-slate-100 hover:bg-slate-700 whitespace-nowrap"
          >
            <Upload className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
            {t('rp.addLocalBtn')}
          </button>

          <button
            type="button"
            onClick={onOpenInstallModal}
            className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-3 py-2 text-xs sm:text-sm font-medium text-emerald-200 hover:bg-emerald-500/25 whitespace-nowrap"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t('rp.installBtn')}
          </button>

          <button
            type="button"
            disabled={counts.selected === 0 || isApplying || isChecking}
            onClick={onApplySelectedUpdates}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-950 hover:bg-emerald-400 disabled:opacity-40 whitespace-nowrap"
          >
            <PackagePlus className="h-4 w-4 shrink-0" aria-hidden="true" />
            {isApplying ? 'Обновление...' : `Обновить (${counts.selected})`}
          </button>
        </div>
      </div>

      {/* Download Bar */}
      {(packs.length > 0 || stagedPacks.length > 0) && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#131920] px-4 py-3">
          <div className="text-xs text-slate-300 font-mono tabular-nums">
            В папке <code className="text-slate-200">resourcepacks/</code>: {packs.length} шт.
            {stagedPacks.length > 0 ? ` · Новых/обновлённых: +${stagedPacks.length}` : ''}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isPacking || packs.length === 0}
              onClick={onDownloadFullArchive}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-medium text-slate-950 hover:bg-emerald-400 disabled:opacity-45 whitespace-nowrap"
            >
              {isPacking ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
              ) : (
                <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              Скачать все ресурспаки (.zip)
            </button>
            {stagedPacks.length > 0 && (
              <button
                type="button"
                disabled={isPacking}
                onClick={onDownloadStagedArchive}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-[#0C1015] px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-slate-900 disabled:opacity-45 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Только добавленные ({stagedPacks.length} шт.)
              </button>
            )}
          </div>
        </div>
      )}

      {/* Search & Export */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative w-full sm:w-72">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500"
            aria-hidden="true"
          />
          <label htmlFor="rp-filter-input" className="sr-only">
            Фильтр ресурспаков
          </label>
          <input
            id="rp-filter-input"
            type="search"
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            placeholder="Поиск по установленным..."
            className="w-full rounded-lg border border-slate-800 bg-[#131920] pl-9 pr-3 py-1.5 text-sm text-slate-200 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onExportCsv}
            className="rounded-lg border border-slate-800 bg-[#131920] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
          >
            CSV
          </button>
          <button
            type="button"
            onClick={onExportMarkdown}
            className="rounded-lg border border-slate-800 bg-[#131920] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
          >
            Markdown
          </button>
          <button
            type="button"
            onClick={onExportJson}
            className="rounded-lg border border-slate-800 bg-[#131920] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
          >
            JSON
          </button>
        </div>
      </div>

      {/* Resource Packs Table with Icons */}
      <div className="rounded-xl border border-slate-800 bg-[#131920] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 bg-[#0F141B] text-xs font-medium text-slate-400">
                <th className="py-3 pl-4 pr-2 w-10">
                  <input
                    type="checkbox"
                    aria-label="Выбрать все ресурспаки с обновлениями"
                    checked={allSelected}
                    disabled={counts.updates === 0}
                    onChange={(e) => onSelectAllUpdates(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-600 bg-slate-900 accent-emerald-500"
                  />
                </th>
                <th className="py-3 px-3">Ресурспак и иконка</th>
                <th className="py-3 px-3">Формат / MC</th>
                <th className="py-3 px-3">Статус</th>
                <th className="py-3 px-3">Новая версия</th>
                <th className="py-3 px-3 text-right">Размер</th>
                <th className="py-3 pl-3 pr-4 text-right">Действия</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 px-4 text-center text-sm text-slate-400">
                    {packs.length === 0
                      ? 'В папке resourcepacks/ пока пусто. Загрузите локальный .zip или найдите ресурспак в интернете ниже.'
                      : 'По текущему фильтру ресурспаки не найдены.'}
                  </td>
                </tr>
              ) : (
                filtered.map((rp) => {
                  const canSelect = rp.updateStatus === 'update_available';
                  const pageUrl =
                    rp.homepageUrl ||
                    rp.updateInfo?.projectUrl ||
                    `https://modrinth.com/resourcepacks?q=${encodeURIComponent(rp.name)}`;

                  return (
                    <tr key={rp.id} className="hover:bg-slate-800/35 transition-colors">
                      <td className="py-2.5 pl-4 pr-2 align-middle">
                        <input
                          type="checkbox"
                          aria-label={`Выбрать ${rp.name}`}
                          disabled={!canSelect}
                          checked={rp.selected && canSelect}
                          onChange={() => onToggleSelect(rp.id)}
                          className="h-4 w-4 rounded border-slate-600 bg-slate-900 accent-emerald-500 disabled:opacity-25"
                        />
                      </td>
                      <td className="py-2.5 px-3 align-middle max-w-[340px]">
                        <div className="flex items-center gap-3 min-w-0">
                          <ResourcePackIcon
                            localDataUrl={rp.iconDataUrl}
                            remoteUrl={rp.updateInfo?.iconUrl}
                            alt={rp.name}
                            sizeClass="h-10 w-10"
                          />
                          <div className="min-w-0 space-y-0.5">
                            <div className="font-medium text-slate-100 truncate">{rp.name}</div>
                            {rp.description && (
                              <div className="text-xs text-slate-400 truncate">{rp.description}</div>
                            )}
                            <div className="font-mono text-[11px] text-slate-500 truncate">
                              {rp.isDirectory ? `папка: ${rp.fileName}` : rp.fileName}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 align-middle whitespace-nowrap">
                        <div className="font-mono text-xs text-slate-200 tabular-nums">
                          {rp.packFormat > 0 ? `format ${rp.packFormat}` : '—'}
                        </div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums">
                          {rp.mcVersionHint || 'Не указана'}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 align-middle">
                        {renderStatus(rp.updateStatus, rp.updateError)}
                      </td>
                      <td className="py-2.5 px-3 align-middle">
                        {rp.updateInfo ? (
                          <div className="space-y-0.5">
                            <div className="font-mono text-xs text-emerald-300 tabular-nums">
                              {rp.updateInfo.latestVersionNumber}
                            </div>
                            <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                              {rp.updateInfo.source === 'modrinth' ? 'Modrinth' : 'CurseForge'}
                              {rp.updateInfo.datePublished
                                ? ` · ${formatReleaseDateRu(rp.updateInfo.datePublished)}`
                                : ''}
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-500">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 align-middle text-right font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap">
                        {formatBytes(rp.fileSize)}
                      </td>
                      <td className="py-2.5 pl-3 pr-4 align-middle text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <a
                            href={pageUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/60 px-2 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap"
                          >
                            <span>Страница</span>
                            <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                          </a>
                          {rp.updateInfo?.downloadUrl && (
                            <button
                              type="button"
                              onClick={() => onDownloadSingle(rp)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/60 px-2 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap"
                            >
                              <Download className="h-3 w-3 shrink-0" aria-hidden="true" />
                              .zip
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onRequestDelete(rp.id)}
                            aria-label={`Удалить ${rp.name}`}
                            className="inline-flex items-center gap-1 rounded-md border border-red-500/35 bg-red-500/10 px-2 py-1 text-xs font-medium text-red-300 hover:bg-red-500/20 whitespace-nowrap"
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

      {/* Online Resource Pack Search with Icons */}
      <section className="rounded-xl border border-slate-800 bg-[#131920] p-5 space-y-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-base font-medium text-slate-100">
            <Globe className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <h2>Поиск ресурспаков в интернете (с превью-иконками)</h2>
          </div>
          <p className="text-xs text-slate-400">
            Введите название (например, Faithful, Fresh Animations, Bare Bones) или вставьте ссылку на Modrinth, CurseForge,
            Minecraft-Inside или прямой .zip.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onWebSearch();
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <input
            type="text"
            aria-label="Поиск ресурспаков в интернете"
            value={webSearchQuery}
            onChange={(e) => onChangeWebSearchQuery(e.target.value)}
            placeholder="Название ресурспака или ссылка..."
            className="flex-1 rounded-lg border border-slate-700 bg-[#0C1015] px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={isWebSearching || !webSearchQuery.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-100 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-white disabled:opacity-40 whitespace-nowrap"
          >
            {isWebSearching ? (
              <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
            ) : (
              <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            {isWebSearching ? 'Поиск...' : 'Найти ресурспак'}
          </button>
        </form>

        {webSearchNote && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
            {webSearchNote}
          </div>
        )}

        {webSearchResults.length > 0 && (
          <div className="rounded-lg border border-slate-800 bg-[#0F141B] divide-y divide-slate-800/80">
            {webSearchResults.map((item) => {
              const isAdding = installingWebId === item.id;
              return (
                <div
                  key={item.id}
                  className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <ResourcePackIcon
                      remoteUrl={item.iconUrl}
                      alt={item.title}
                      sizeClass="h-12 w-12"
                    />
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-sm font-medium text-slate-100 truncate">
                        {item.title}
                        <span className="ml-2 font-mono text-[11px] text-emerald-400 capitalize">
                          · {item.source}
                        </span>
                      </div>
                      {item.description && (
                        <div className="text-xs text-slate-400 line-clamp-2">{item.description}</div>
                      )}
                      <div className="font-mono text-[11px] text-slate-500 flex flex-wrap gap-x-2">
                        {item.note && <span>{item.note}</span>}
                        {item.versionNumber && <span>· {item.versionNumber}</span>}
                        {item.fileSize ? <span>· {formatBytes(item.fileSize)}</span> : null}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={item.projectUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/60 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap"
                    >
                      <span>Открыть</span>
                      <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                    </a>
                    {item.downloadUrl && (
                      <button
                        type="button"
                        disabled={isAdding}
                        onClick={() => onInstallWebPack(item)}
                        className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-medium text-slate-950 hover:bg-emerald-400 disabled:opacity-50 whitespace-nowrap"
                      >
                        {isAdding ? (
                          <Loader2 className="h-3 w-3 animate-spin shrink-0" aria-hidden="true" />
                        ) : (
                          <Download className="h-3 w-3 shrink-0" aria-hidden="true" />
                        )}
                        {isAdding ? 'Загрузка...' : 'Добавить'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {webSearchExternalLinks.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
            <span className="text-slate-500">Открыть поиск напрямую:</span>
            {webSearchExternalLinks.map((link) => (
              <a
                key={link.label}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-[#0C1015] px-2.5 py-1 text-slate-300 hover:border-slate-600 hover:text-white"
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
