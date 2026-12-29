import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  HelpCircle,
  Loader2,
  Monitor,
  Server,
  ShieldCheck,
} from 'lucide-react';
import type {
  ModpackEnvironment,
  ModSideCategory,
  ServerModClassification,
} from '../types/modpack';
import { formatBytes } from '../utils/modParser';
import { summarizeServerClassification } from '../utils/serverPackLogic';
import { useI18n } from '../i18n/I18nContext';

interface ServerPackPanelProps {
  env: ModpackEnvironment;
  modsCount: number;
  classifications: ServerModClassification[];
  isClassifying: boolean;
  isBuildingZip: boolean;
  buildProgress: number;
  buildCurrentFile: string;
  includeConfig: boolean;
  includeScripts: boolean;
  onToggleIncludeConfig: (v: boolean) => void;
  onToggleIncludeScripts: (v: boolean) => void;
  onClassifyMods: () => void;
  onToggleModInclude: (id: string) => void;
  onSelectCategory: (mode: 'recommended' | 'all' | 'none') => void;
  onBuildServerZip: () => void;
}

type SideFilter = 'all' | 'server_included' | 'client_only' | 'unknown';

function renderSideBadge(side: ModSideCategory) {
  switch (side) {
    case 'client_only':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300 whitespace-nowrap">
          <Monitor className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Только клиент
        </span>
      );
    case 'server_only':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300 whitespace-nowrap">
          <Server className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Только сервер
        </span>
      );
    case 'both':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400 whitespace-nowrap">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Клиент + сервер
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-slate-400 whitespace-nowrap">
          <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Нужна проверка
        </span>
      );
  }
}

export function ServerPackPanel({
  env,
  modsCount,
  classifications,
  isClassifying,
  isBuildingZip,
  buildProgress,
  buildCurrentFile,
  includeConfig,
  includeScripts,
  onToggleIncludeConfig,
  onToggleIncludeScripts,
  onClassifyMods,
  onToggleModInclude,
  onSelectCategory,
  onBuildServerZip,
}: ServerPackPanelProps) {
  const { t } = useI18n();
  const [filter, setFilter] = useState<SideFilter>('all');

  const summary = useMemo(
    () => summarizeServerClassification(classifications),
    [classifications]
  );

  const filtered = useMemo(() => {
    return classifications.filter((c) => {
      if (filter === 'server_included') return c.include;
      if (filter === 'client_only') return c.side === 'client_only';
      if (filter === 'unknown') return c.side === 'unknown';
      return true;
    });
  }, [classifications, filter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col xl:flex-row xl:items-end xl:justify-between gap-4 pb-5 border-b border-slate-800/80">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-100">
            {t('server.title')}
          </h1>
          <p className="text-sm text-slate-400 max-w-2xl">
            Проверяет каждый мод по данным Modrinth, CurseForge, GitHub и манифестам, автоматически исключает клиентские
            моды (шейдеры, миникарты, интерфейс, оптимизация рендера) и собирает чистый ZIP-архив для запуска сервера.
          </p>
        </div>

        <button
          type="button"
          disabled={isClassifying || modsCount === 0}
          onClick={onClassifyMods}
          data-testid="classify-server-mods-btn"
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-medium text-slate-950 hover:bg-emerald-400 disabled:opacity-45 whitespace-nowrap shrink-0"
        >
          {isClassifying ? (
            <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
          ) : (
            <Server className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          {isClassifying
            ? 'Проверка модов (Modrinth / CurseForge / GitHub)...'
            : classifications.length > 0
              ? t('server.recheckBtn')
              : t('server.checkBtn', { count: modsCount })}
        </button>
      </div>

      {/* Options & Summary */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-800 bg-[#131920] px-4 py-3.5 space-y-1">
            <div className="text-xs text-slate-400">Всего модов</div>
            <div className="font-mono text-2xl font-semibold text-slate-100 tabular-nums">
              {classifications.length || modsCount}
            </div>
            <div className="text-xs text-slate-500">В клиентской</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#131920] px-4 py-3.5 space-y-1">
            <div className="text-xs text-slate-400">Берём на сервер</div>
            <div className="font-mono text-2xl font-semibold text-emerald-400 tabular-nums">
              {summary.selectedForServer}
            </div>
            <div className="text-xs text-slate-500">
              {formatBytes(summary.selectedBytes)}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#131920] px-4 py-3.5 space-y-1">
            <div className="text-xs text-slate-400">Клиентские</div>
            <div className="font-mono text-2xl font-semibold text-amber-400 tabular-nums">
              {summary.clientOnly}
            </div>
            <div className="text-xs text-slate-500">Исключены по умолч.</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#131920] px-4 py-3.5 space-y-1">
            <div className="text-xs text-slate-400">Не определено</div>
            <div className="font-mono text-2xl font-semibold text-slate-300 tabular-nums">
              {summary.unknown}
            </div>
            <div className="text-xs text-slate-500">Проверьте вручную</div>
          </div>
        </div>

        <section className="xl:col-span-5 rounded-xl border border-slate-800 bg-[#131920] p-4 flex flex-col justify-between gap-3">
          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-200">Состав серверного архива</div>
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeConfig}
                onChange={(e) => onToggleIncludeConfig(e.target.checked)}
                className="h-4 w-4 rounded border-slate-600 bg-slate-900 accent-emerald-500"
              />
              <span>Включить <code className="text-slate-200">config/</code> и <code className="text-slate-200">defaultconfigs/</code></span>
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeScripts}
                onChange={(e) => onToggleIncludeScripts(e.target.checked)}
                className="h-4 w-4 rounded border-slate-600 bg-slate-900 accent-emerald-500"
              />
              <span>Включить <code className="text-slate-200">kubejs/</code>, <code className="text-slate-200">scripts/</code> и <code className="text-slate-200">datapacks/</code></span>
            </label>
            <div className="text-[11px] text-slate-500">
              Папки <code className="text-slate-400">resourcepacks</code>, <code className="text-slate-400">shaderpacks</code>, <code className="text-slate-400">saves</code>, <code className="text-slate-400">logs</code> и <code className="text-slate-400">options.txt</code> автоматически не попадают в сервер.
            </div>
          </div>
        </section>
      </div>

      {/* Classification Preview & Confirmation */}
      {classifications.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-[#131920] p-8 text-center space-y-3">
          <ShieldCheck className="h-8 w-8 text-emerald-400 mx-auto" aria-hidden="true" />
          <div className="text-base font-medium text-slate-100">
            Готово к анализу сборки «{env.packName}» ({env.mcVersion} · {env.loader})
          </div>
          <p className="text-sm text-slate-400 max-w-xl mx-auto">
            Нажмите «Проверить моды для сервера» выше — система определит, какие моды работают только на клиенте, покажет
            итоговый список, и вы сможете подтвердить или поправить состав перед скачиванием ZIP-архива.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Action / Confirmation Bar */}
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-0.5 text-sm text-emerald-100">
              <div className="font-medium">
                В финальный серверный архив войдут {summary.selectedForServer} из {summary.total} модов
              </div>
              <div className="text-xs text-emerald-200/80 font-mono tabular-nums">
                Исключено клиентских/невыбранных: {summary.total - summary.selectedForServer} · Объём модов: {formatBytes(summary.selectedBytes)} · + SERVER_README.txt и start-server.bat
              </div>
            </div>

            <button
              type="button"
              disabled={isBuildingZip || summary.selectedForServer === 0}
              onClick={onBuildServerZip}
              data-testid="build-server-zip-btn"
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-medium text-slate-950 hover:bg-emerald-400 disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              {isBuildingZip ? (
                <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
              ) : (
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              {isBuildingZip
                ? `ZIP (${buildProgress}%)...`
                : t('server.buildBtn', { count: summary.selectedForServer })}
            </button>
          </div>

          {isBuildingZip && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-400 font-mono">
                <span className="truncate max-w-[75%]">{buildCurrentFile}</span>
                <span className="tabular-nums text-emerald-400">{buildProgress}%</span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-emerald-500 transition-all duration-150"
                  style={{ width: `${buildProgress}%` }}
                />
              </div>
            </div>
          )}

          {/* Filters & Quick selection */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Фильтр модов по стороне"
              className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#131920] border border-slate-800"
            >
              {(
                [
                  { id: 'all', label: `Все (${summary.total})` },
                  { id: 'server_included', label: `Берём на сервер (${summary.selectedForServer})` },
                  { id: 'client_only', label: `Клиентские (${summary.clientOnly})` },
                  { id: 'unknown', label: `Проверить (${summary.unknown})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={filter === tab.id}
                  onClick={() => setFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap tabular-nums ${
                    filter === tab.id
                      ? 'bg-slate-800 text-slate-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => onSelectCategory('recommended')}
                className="rounded-md border border-slate-800 bg-[#131920] px-2.5 py-1 text-slate-300 hover:bg-slate-800 whitespace-nowrap"
              >
                Автовыбор (без клиентских)
              </button>
              <button
                type="button"
                onClick={() => onSelectCategory('all')}
                className="rounded-md border border-slate-800 bg-[#131920] px-2.5 py-1 text-slate-300 hover:bg-slate-800 whitespace-nowrap"
              >
                Выбрать все
              </button>
              <button
                type="button"
                onClick={() => onSelectCategory('none')}
                className="rounded-md border border-slate-800 bg-[#131920] px-2.5 py-1 text-slate-300 hover:bg-slate-800 whitespace-nowrap"
              >
                Снять все
              </button>
            </div>
          </div>

          {/* Preview Table */}
          <div className="rounded-xl border border-slate-800 bg-[#131920] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 bg-[#0F141B] text-xs font-medium text-slate-400">
                    <th className="py-3 pl-4 pr-2 whitespace-nowrap">На сервер</th>
                    <th className="py-3 px-3">Мод и файл</th>
                    <th className="py-3 px-3">Тип</th>
                    <th className="py-3 px-3">Источник и причина</th>
                    <th className="py-3 px-3 text-right">Размер</th>
                    <th className="py-3 pl-3 pr-4 text-right">Ссылка</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-sm">
                  {filtered.map((item) => (
                    <tr
                      key={item.id}
                      data-testid={`server-mod-row-${item.modId}`}
                      className={`transition-colors ${
                        item.include ? 'hover:bg-slate-800/35' : 'opacity-65 bg-[#0C1015]/60 hover:opacity-90'
                      }`}
                    >
                      <td className="py-2.5 pl-4 pr-2 align-middle">
                        <input
                          type="checkbox"
                          aria-label={`Включить ${item.name} на сервер`}
                          checked={item.include}
                          onChange={() => onToggleModInclude(item.id)}
                          className="h-4 w-4 rounded border-slate-600 bg-slate-900 accent-emerald-500"
                        />
                      </td>
                      <td className="py-2.5 px-3 align-middle max-w-[260px]">
                        <div className="font-medium text-slate-100 truncate">{item.name}</div>
                        <div className="font-mono text-xs text-slate-500 truncate">
                          {item.modId} · {item.fileName}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 align-middle">
                        {renderSideBadge(item.side)}
                      </td>
                      <td className="py-2.5 px-3 align-middle text-xs text-slate-400 max-w-[340px]">
                        {item.reason}
                      </td>
                      <td className="py-2.5 px-3 align-middle text-right font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap">
                        {formatBytes(item.fileSize)}
                      </td>
                      <td className="py-2.5 pl-3 pr-4 align-middle text-right">
                        {item.projectUrl ? (
                          <a
                            href={item.projectUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/60 px-2 py-1 text-xs text-slate-200 hover:bg-slate-700 whitespace-nowrap"
                          >
                            <span className="capitalize">{item.source === 'known_list' ? 'Сайт' : item.source}</span>
                            <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                          </a>
                        ) : (
                          <span className="text-xs text-slate-500">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
