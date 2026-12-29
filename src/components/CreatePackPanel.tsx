import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  CheckCircle2,
  Download,
  FileArchive,
  FolderPlus,
  Image as ImageIcon,
  Layers,
  Loader2,
  RefreshCw,
  Upload,
} from 'lucide-react';
import type {
  LoaderVersionOption,
  ModLoader,
  PreparedLoaderBundle,
} from '../types/modpack';
import { formatBytes } from '../utils/modParser';
import { useI18n } from '../i18n/I18nContext';

interface CreatePackPanelProps {
  availableMcVersions: string[];
  onPackCreated: (
    bundle: PreparedLoaderBundle,
    starterMods: File[],
    starterResourcePacks: File[]
  ) => Promise<void>;
  onGoToMods: () => void;
  onGoToResourcePacks: () => void;
  onDownloadFullPackZip: () => void;
  isPackingFullPack: boolean;
}

const LOADER_OPTIONS: Array<{ value: Exclude<ModLoader, 'unknown'>; label: string; hint: string }> = [
  { value: 'neoforge', label: 'NeoForge', hint: 'Современное ядро для 1.20.2–1.21+' },
  { value: 'fabric', label: 'Fabric', hint: 'Лёгкое и быстрое ядро' },
  { value: 'forge', label: 'Forge', hint: 'Классическое ядро для старых и новых версий' },
  { value: 'quilt', label: 'Quilt', hint: 'Форк Fabric с расширенным API' },
];

export function CreatePackPanel({
  availableMcVersions,
  onPackCreated,
  onGoToMods,
  onGoToResourcePacks,
  onDownloadFullPackZip,
  isPackingFullPack,
}: CreatePackPanelProps) {
  const { t } = useI18n();
  const [packName, setPackName] = useState('Моя сборка Kast-Pack');
  const [mcVersion, setMcVersion] = useState(
    availableMcVersions.includes('1.21.1') ? '1.21.1' : availableMcVersions[0] || '1.21.1'
  );
  const [loader, setLoader] = useState<Exclude<ModLoader, 'unknown'>>('neoforge');
  const [loaderFilter, setLoaderFilter] = useState('');
  const [includeInstallerJar, setIncludeInstallerJar] = useState(false);

  const [loaderVersions, setLoaderVersions] = useState<LoaderVersionOption[]>([]);
  const [selectedLoaderVersion, setSelectedLoaderVersion] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [isLoadingVersions, setIsLoadingVersions] = useState(false);
  const [versionsError, setVersionsError] = useState<string | null>(null);

  const [starterMods, setStarterMods] = useState<File[]>([]);
  const [starterRps, setStarterRps] = useState<File[]>([]);

  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createdBundle, setCreatedBundle] = useState<PreparedLoaderBundle | null>(null);

  const modsInputRef = useRef<HTMLInputElement | null>(null);
  const rpsInputRef = useRef<HTMLInputElement | null>(null);

  const fetchVersions = async (targetMc: string, targetLoader: Exclude<ModLoader, 'unknown'>) => {
    setIsLoadingVersions(true);
    setVersionsError(null);
    try {
      const res = await fetch(
        `/api/loaders/versions?mcVersion=${encodeURIComponent(targetMc)}&loader=${encodeURIComponent(targetLoader)}`
      );
      const data = (await res.json()) as {
        versions?: LoaderVersionOption[];
        sourceUrl?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      const list = Array.isArray(data.versions) ? data.versions : [];
      setLoaderVersions(list);
      setSourceUrl(data.sourceUrl || '');
      const rec = list.find((v) => v.tag === 'recommended') ?? list[0];
      setSelectedLoaderVersion(rec?.version || '');
    } catch (err) {
      setLoaderVersions([]);
      setSelectedLoaderVersion('');
      setVersionsError(
        err instanceof Error ? err.message : 'Не удалось загрузить список версий ядра.'
      );
    } finally {
      setIsLoadingVersions(false);
    }
  };

  useEffect(() => {
    fetchVersions(mcVersion, loader);
  }, [mcVersion, loader]);

  const filteredVersions = useMemo(() => {
    const q = loaderFilter.trim().toLowerCase();
    if (!q) return loaderVersions;
    return loaderVersions.filter((v) => v.version.toLowerCase().includes(q));
  }, [loaderVersions, loaderFilter]);

  const handleAddStarterMods = (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files ? Array.from(e.target.files) : [];
    if (list.length === 0) return;
    setStarterMods((prev) => {
      const map = new Map(prev.map((f) => [f.name.toLowerCase(), f]));
      for (const f of list) {
        if (f.name.toLowerCase().endsWith('.jar')) map.set(f.name.toLowerCase(), f);
      }
      return Array.from(map.values());
    });
    e.target.value = '';
  };

  const handleAddStarterRps = (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files ? Array.from(e.target.files) : [];
    if (list.length === 0) return;
    setStarterRps((prev) => {
      const map = new Map(prev.map((f) => [f.name.toLowerCase(), f]));
      for (const f of list) {
        if (f.name.toLowerCase().endsWith('.zip')) map.set(f.name.toLowerCase(), f);
      }
      return Array.from(map.values());
    });
    e.target.value = '';
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLoaderVersion || isCreating) return;
    setIsCreating(true);
    setCreateError(null);
    try {
      const res = await fetch('/api/loaders/prepare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          packName: packName.trim() || 'Kast-Pack-Custom',
          mcVersion,
          loader,
          loaderVersion: selectedLoaderVersion,
          includeInstallerJar,
        }),
      });
      const data = (await res.json()) as PreparedLoaderBundle & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      await onPackCreated(data, starterMods, starterRps);
      setCreatedBundle(data);
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : 'Не удалось скачать и распаковать выбранное ядро.'
      );
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4 pb-5 border-b border-slate-800/80">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-100">
            {t('create.title')}
          </h1>
          <p className="text-sm text-slate-400 max-w-2xl">
            Выберите версию Minecraft, ядро и точную сборку загрузчика. Kast-Pack скачает профиль и
            конфигурацию ядра с официального источника, распакует их в рабочее пространство, после чего
            сразу откроются вкладки модов, ресурспаков, серверной сборки и скачивания готового ZIP-архива.
          </p>
        </div>
      </div>

      <form onSubmit={handleCreate} className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Core Configuration */}
        <section className="xl:col-span-7 rounded-xl border border-slate-800 bg-[#131920] p-6 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-base font-medium text-slate-100">
              <Box className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
              <h2>Параметры сборки и выбор ядра</h2>
            </div>
            <button
              type="button"
              disabled={isLoadingVersions}
              onClick={() => fetchVersions(mcVersion, loader)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0C1015] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 shrink-0 ${isLoadingVersions ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Обновить версии
            </button>
          </div>

          <div className="space-y-4">
            <div>
              <label htmlFor="create-pack-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                Название сборки
              </label>
              <input
                id="create-pack-name"
                type="text"
                value={packName}
                onChange={(e) => setPackName(e.target.value)}
                placeholder="Например: Техно-магия 1.21.1"
                className="w-full rounded-lg border border-slate-700 bg-[#0C1015] px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="create-mc-version" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Версия Minecraft
                </label>
                <select
                  id="create-mc-version"
                  value={mcVersion}
                  onChange={(e) => setMcVersion(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#0C1015] px-3 py-2 text-sm font-mono text-slate-100 focus:border-emerald-500 focus:outline-none"
                >
                  {availableMcVersions.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="create-loader" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Ядро (Mod Loader)
                </label>
                <select
                  id="create-loader"
                  value={loader}
                  onChange={(e) => setLoader(e.target.value as Exclude<ModLoader, 'unknown'>)}
                  className="w-full rounded-lg border border-slate-700 bg-[#0C1015] px-3 py-2 text-sm text-slate-100 focus:border-emerald-500 focus:outline-none"
                >
                  {LOADER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="create-loader-version" className="text-xs font-medium text-slate-300">
                  Версия ядра ({loader})
                </label>
                {sourceUrl && (
                  <span className="font-mono text-[11px] text-slate-500 truncate max-w-[260px]">
                    {sourceUrl.replace(/^https?:\/\//, '').split('/')[0]}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="search"
                  aria-label="Фильтр версий ядра"
                  value={loaderFilter}
                  onChange={(e) => setLoaderFilter(e.target.value)}
                  placeholder="Фильтр (напр. 21.1.90)"
                  className="rounded-lg border border-slate-700 bg-[#0C1015] px-3 py-2 text-xs font-mono text-slate-200 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
                <select
                  id="create-loader-version"
                  value={selectedLoaderVersion}
                  disabled={isLoadingVersions || filteredVersions.length === 0}
                  onChange={(e) => setSelectedLoaderVersion(e.target.value)}
                  className="sm:col-span-2 rounded-lg border border-slate-700 bg-[#0C1015] px-3 py-2 text-sm font-mono text-slate-100 disabled:opacity-50 focus:border-emerald-500 focus:outline-none"
                >
                  {isLoadingVersions ? (
                    <option value="">Загрузка официальных версий...</option>
                  ) : filteredVersions.length === 0 ? (
                    <option value="">Версии не найдены</option>
                  ) : (
                    filteredVersions.map((opt) => (
                      <option key={opt.version} value={opt.version}>
                        {opt.version}
                        {opt.tag === 'recommended'
                          ? ' — рекомендуемая'
                          : opt.tag === 'latest'
                            ? ' — последняя'
                            : !opt.stable
                              ? ' — beta'
                              : ''}
                      </option>
                    ))
                  )}
                </select>
              </div>

              {versionsError && (
                <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  {versionsError}
                </div>
              )}
              {!isLoadingVersions && !versionsError && loaderVersions.length === 0 && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  Для Minecraft {mcVersion} нет официальных сборок {loader}. Выберите другую версию игры или другое ядро (например, NeoForge доступен с 1.20.2).
                </div>
              )}
            </div>

            <label className="flex items-start gap-2.5 rounded-lg border border-slate-800 bg-[#0C1015] p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={includeInstallerJar}
                onChange={(e) => setIncludeInstallerJar(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-600 bg-slate-900 text-emerald-500"
              />
              <div className="text-xs space-y-0.5">
                <div className="font-medium text-slate-200">
                  Включить оригинальный installer.jar и скрипт запуска в ZIP-архив
                </div>
                <div className="text-slate-400">
                  Полезно, если вы будете устанавливать профиль вручную вне Prism/Modrinth Launcher.
                </div>
              </div>
            </label>
          </div>

          {createError && (
            <div className="rounded-lg border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
              {createError}
            </div>
          )}

          <div className="pt-4 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-400">
              Файлы распакуются прямо в рабочее пространство браузера — затем сборку можно скачать одним ZIP.
            </div>
            <button
              type="submit"
              disabled={isCreating || isLoadingVersions || !selectedLoaderVersion}
              data-testid="create-pack-submit-btn"
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-medium text-slate-950 hover:bg-emerald-400 transition-colors disabled:opacity-45 whitespace-nowrap"
            >
              {isCreating ? (
                <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
              ) : (
                <FolderPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              {isCreating
                ? 'Скачивание и распаковка ядра...'
                : t('create.submitBtn')}
            </button>
          </div>
        </section>

        {/* Right: Optional Starter Files */}
        <section className="xl:col-span-5 rounded-xl border border-slate-800 bg-[#131920] p-6 space-y-5">
          <div className="space-y-1">
            <h2 className="text-base font-medium text-slate-100">
              Стартовые файлы (необязательно)
            </h2>
            <p className="text-xs text-slate-400">
              Можно сразу добавить локальные .jar моды и .zip ресурспаки или установить их позже из интернета во вкладках «Моды» и «Ресурспаки».
            </p>
          </div>

          <input
            ref={modsInputRef}
            type="file"
            accept=".jar"
            multiple
            className="hidden"
            onChange={handleAddStarterMods}
          />
          <input
            ref={rpsInputRef}
            type="file"
            accept=".zip"
            multiple
            className="hidden"
            onChange={handleAddStarterRps}
          />

          <div className="space-y-3">
            <div className="rounded-lg border border-slate-800 bg-[#0C1015] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
                  <Layers className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>Моды (.jar): {starterMods.length}</span>
                </div>
                <button
                  type="button"
                  onClick={() => modsInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/70 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap"
                >
                  <Upload className="h-3 w-3 shrink-0" aria-hidden="true" />
                  Выбрать .jar
                </button>
              </div>
              {starterMods.length > 0 && (
                <ul className="space-y-1 max-h-28 overflow-y-auto text-[11px] font-mono text-slate-400">
                  {starterMods.map((f) => (
                    <li key={f.name} className="flex items-center justify-between gap-2">
                      <span className="truncate">{f.name}</span>
                      <span className="shrink-0 tabular-nums">{formatBytes(f.size)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#0C1015] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
                  <ImageIcon className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>Ресурспаки (.zip): {starterRps.length}</span>
                </div>
                <button
                  type="button"
                  onClick={() => rpsInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/70 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap"
                >
                  <Upload className="h-3 w-3 shrink-0" aria-hidden="true" />
                  Выбрать .zip
                </button>
              </div>
              {starterRps.length > 0 && (
                <ul className="space-y-1 max-h-28 overflow-y-auto text-[11px] font-mono text-slate-400">
                  {starterRps.map((f) => (
                    <li key={f.name} className="flex items-center justify-between gap-2">
                      <span className="truncate">{f.name}</span>
                      <span className="shrink-0 tabular-nums">{formatBytes(f.size)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-[#0F141B] p-3.5 text-xs text-slate-400 space-y-1.5">
            <div className="font-medium text-slate-200">Что скачивается и распаковывается</div>
            <p className="leading-relaxed">
              Загружается официальный профиль ядра (<code className="text-slate-300">version.json</code>,{' '}
              <code className="text-slate-300">install_profile.json</code> из установщика), а также создаются{' '}
              <code className="text-slate-300">mmc-pack.json</code> и <code className="text-slate-300">instance.cfg</code> для
              быстрого импорта в Prism / MultiMC / Modrinth или ручного запуска.
            </p>
          </div>
        </section>
      </form>

      {createdBundle && (
        <section
          data-testid="created-pack-summary"
          className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-5 space-y-4"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <h3 className="text-base font-medium text-emerald-100">
                  Сборка «{createdBundle.packName}» создана и открыта в рабочем пространстве
                </h3>
                <div className="text-xs font-mono text-emerald-200/90 tabular-nums">
                  Minecraft {createdBundle.mcVersion} · {createdBundle.loader} {createdBundle.loaderVersion} · Профиль: {createdBundle.profileId}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onGoToMods}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-[#0C1015] px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-slate-900 whitespace-nowrap"
              >
                <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Добавить моды
              </button>
              <button
                type="button"
                onClick={onGoToResourcePacks}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-[#0C1015] px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-slate-900 whitespace-nowrap"
              >
                <ImageIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Добавить ресурспаки
              </button>
              <button
                type="button"
                disabled={isPackingFullPack}
                onClick={onDownloadFullPackZip}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-medium text-slate-950 hover:bg-emerald-400 disabled:opacity-50 whitespace-nowrap"
              >
                {isPackingFullPack ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
                ) : (
                  <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                Скачать всю сборку (.zip)
              </button>
            </div>
          </div>

          <div className="rounded-lg border border-emerald-500/20 bg-[#0C1015]/80 p-3 space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <FileArchive className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
              <span>Распакованные файлы ядра ({createdBundle.unpackedFiles.length}):</span>
            </div>
            <ul className="grid grid-cols-1 md:grid-cols-2 gap-1 text-[11px] font-mono text-slate-400">
              {createdBundle.unpackedFiles.map((fp) => (
                <li key={fp} className="truncate">
                  · {fp}
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </div>
  );
}
