import { useEffect, useMemo, useRef, useState } from 'react';
import { FolderOpen, FolderSync, Menu, X } from 'lucide-react';
import type {
  BackupRecord,
  DependencyIssue,
  InstallInspectionResult,
  MigrationModResult,
  MigrationSummary,
  ModLoader,
  ModpackEnvironment,
  ModUpdateMatch,
  ParsedMod,
  ParsedResourcePack,
  PreparedLoaderBundle,
  ResourcePackInstallInspection,
  ResourcePackUpdateMatch,
  ServerModClassification,
  StagedArchiveItem,
  StagedResourcePackItem,
  VirtualPackFile,
  WebModSearchResult,
  WebResourcePackSearchResult,
} from './types/modpack';
import type { ExternalSearchLink } from './utils/webModSources';
import {
  analyzeLocalDependencies,
  detectModpackEnvironment,
  exportModsToCsv,
  exportModsToMarkdown,
  parseJarMetadata,
} from './utils/modParser';
import {
  exportResourcePacksToCsv,
  exportResourcePacksToMarkdown,
  parseResourcePackArchive,
} from './utils/resourcePackParser';
import {
  analyzeDateCompatibility,
  computeDeletionPlan,
} from './utils/modManagement';
import {
  DEFAULT_MC_VERSIONS,
  collectMigrationDownloadQueue,
  mergeMcVersionLists,
  summarizeStagedArchive,
} from './utils/migrationLogic';
import { createDemoModpackFiles } from './utils/demoModpack';
import {
  buildModpackZipArchive,
  buildModsZipArchive,
  buildResourcePacksZipArchive,
  buildServerPackZipArchive,
  computeSha1Hex,
  mergeUpdatedPackFiles,
  mergeUpdatedResourcePackFiles,
  parseAllModsFromFiles,
  parseAllResourcePacksFromFiles,
  readFilesFromFileList,
  removeModsFromPackFiles,
  removeResourcePacksFromPackFiles,
  triggerBlobDownload,
  triggerTextDownload,
  type UpdatedModEntry,
} from './utils/packOperations';
import { Sidebar, type ActiveTab } from './components/Sidebar';
import { EmptyPackState } from './components/EmptyPackState';
import { OverviewBackupPanel } from './components/OverviewBackupPanel';
import { ModsTablePanel } from './components/ModsTablePanel';
import { ModDeleteModal, ModInstallModal } from './components/ModActionModals';
import { BackupsHistoryPanel } from './components/BackupsHistoryPanel';
import { SettingsPanel } from './components/SettingsPanel';
import { MigrationPanel } from './components/MigrationPanel';
import { CreatePackPanel } from './components/CreatePackPanel';
import { ResourcePacksPanel } from './components/ResourcePacksPanel';
import { ResourcePackDeleteModal, ResourcePackInstallModal } from './components/ResourcePackModals';
import { ServerPackPanel } from './components/ServerPackPanel';
import { useI18n } from './i18n/I18nContext';

export default function App() {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [env, setEnv] = useState<ModpackEnvironment | null>(null);
  const [packFiles, setPackFiles] = useState<VirtualPackFile[]>([]);
  const [mods, setMods] = useState<ParsedMod[]>([]);
  const [resourcePacks, setResourcePacks] = useState<ParsedResourcePack[]>([]);
  const [stagedResourcePacks, setStagedResourcePacks] = useState<StagedResourcePackItem[]>([]);
  const [isCheckingRpUpdates, setIsCheckingRpUpdates] = useState(false);
  const [isApplyingRpUpdates, setIsApplyingRpUpdates] = useState(false);
  const [isPackingResourcePacks, setIsPackingResourcePacks] = useState(false);
  const [pendingDeleteRpId, setPendingDeleteRpId] = useState<string | null>(null);
  const [isDeletingRp, setIsDeletingRp] = useState(false);
  const [isRpInstallModalOpen, setIsRpInstallModalOpen] = useState(false);
  const [rpWebSearchQuery, setRpWebSearchQuery] = useState('');
  const [rpWebSearchResults, setRpWebSearchResults] = useState<WebResourcePackSearchResult[]>([]);
  const [rpWebSearchExternalLinks, setRpWebSearchExternalLinks] = useState<ExternalSearchLink[]>([]);
  const [rpWebSearchNote, setRpWebSearchNote] = useState<string | null>(null);
  const [isRpWebSearching, setIsRpWebSearching] = useState(false);
  const [installingWebRpId, setInstallingWebRpId] = useState<string | null>(null);

  const [serverClassifications, setServerClassifications] = useState<ServerModClassification[]>([]);
  const [isClassifyingServer, setIsClassifyingServer] = useState(false);
  const [isBuildingServerZip, setIsBuildingServerZip] = useState(false);
  const [serverBuildProgress, setServerBuildProgress] = useState(0);
  const [serverBuildCurrentFile, setServerBuildCurrentFile] = useState('');
  const [serverIncludeConfig, setServerIncludeConfig] = useState(true);
  const [serverIncludeScripts, setServerIncludeScripts] = useState(true);

  const [selectedPresetId, setSelectedPresetId] = useState('fabric-1-20-1');
  const [isLoadingPack, setIsLoadingPack] = useState(false);
  const [loadNotice, setLoadNotice] = useState<string | null>(null);

  const [isBackingUp, setIsBackingUp] = useState(false);
  const [backupProgress, setBackupProgress] = useState(0);
  const [backupCurrentFile, setBackupCurrentFile] = useState('');
  const [backups, setBackups] = useState<BackupRecord[]>([]);

  const [isCheckingUpdates, setIsCheckingUpdates] = useState(false);
  const [isApplyingUpdates, setIsApplyingUpdates] = useState(false);
  const [applyProgress, setApplyProgress] = useState<{ done: number; total: number } | null>(null);
  const [stagedItems, setStagedItems] = useState<StagedArchiveItem[]>([]);
  const [isPackingFullMods, setIsPackingFullMods] = useState(false);

  const [dependencyIssues, setDependencyIssues] = useState<DependencyIssue[]>([]);
  const [isResolvingDeps, setIsResolvingDeps] = useState(false);
  const [isInstallingDeps, setIsInstallingDeps] = useState(false);
  const [installDepsProgress, setInstallDepsProgress] = useState<{ done: number; total: number } | null>(null);

  const [pendingDeleteModId, setPendingDeleteModId] = useState<string | null>(null);
  const [isDeletingMod, setIsDeletingMod] = useState(false);
  const [isInstallModalOpen, setIsInstallModalOpen] = useState(false);

  const [availableMcVersions, setAvailableMcVersions] = useState<string[]>(DEFAULT_MC_VERSIONS);
  const [targetMcVersion, setTargetMcVersion] = useState('1.21.4');
  const [targetLoader, setTargetLoader] = useState<ModLoader>('neoforge');
  const [isCheckingMigration, setIsCheckingMigration] = useState(false);
  const [migrationSummary, setMigrationSummary] = useState<MigrationSummary | null>(null);
  const [migrationResults, setMigrationResults] = useState<MigrationModResult[]>([]);
  const [selectedMigrationIds, setSelectedMigrationIds] = useState<Set<string>>(new Set());
  const [includeReadyDeps, setIncludeReadyDeps] = useState(true);
  const [isApplyingMigration, setIsApplyingMigration] = useState(false);
  const [migrationApplyProgress, setMigrationApplyProgress] = useState<{ done: number; total: number } | null>(null);

  const [webSearchQuery, setWebSearchQuery] = useState('');
  const [webSearchResults, setWebSearchResults] = useState<WebModSearchResult[]>([]);
  const [webSearchExternalLinks, setWebSearchExternalLinks] = useState<ExternalSearchLink[]>([]);
  const [webSearchNote, setWebSearchNote] = useState<string | null>(null);
  const [isWebSearching, setIsWebSearching] = useState(false);
  const [installingWebModId, setInstallingWebModId] = useState<string | null>(null);

  const [curseforgeConfigured, setCurseforgeConfigured] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const directoryInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    fetch('/api/capabilities')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.curseforgeConfigured) {
          setCurseforgeConfigured(true);
        }
      })
      .catch(() => {});

    fetch('/api/mc-versions')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { versions?: string[] } | null) => {
        if (Array.isArray(data?.versions) && data.versions.length > 0) {
          setAvailableMcVersions(data.versions);
        }
      })
      .catch(() => {});
  }, []);

  const syncEnvCounts = (
    nextMods: ParsedMod[],
    nextFiles: VirtualPackFile[],
    nextRps?: ParsedResourcePack[]
  ) => {
    setEnv((prev) =>
      prev
        ? {
            ...prev,
            modsCount: nextMods.length,
            resourcePacksCount: nextRps !== undefined ? nextRps.length : prev.resourcePacksCount ?? resourcePacks.length,
            hasResourcePacks: (nextRps !== undefined ? nextRps.length : resourcePacks.length) > 0 || prev.hasResourcePacks,
            totalFiles: nextFiles.length,
            totalSizeBytes: nextFiles.reduce((sum, f) => sum + f.size, 0),
          }
        : prev
    );
  };

  const appendStagedItems = (newItems: StagedArchiveItem[], replacedFileNames: string[] = []) => {
    if (newItems.length === 0 && replacedFileNames.length === 0) return;
    setStagedItems((prev) => {
      const map = new Map<string, StagedArchiveItem>();
      for (const item of prev) {
        map.set(item.fileName.toLowerCase(), item);
      }
      for (const oldName of replacedFileNames) {
        if (oldName) {
          map.delete(oldName.toLowerCase());
        }
      }
      for (const item of newItems) {
        map.set(item.fileName.toLowerCase(), item);
      }
      return Array.from(map.values());
    });
  };

  const stagedSummary = useMemo(
    () => summarizeStagedArchive(stagedItems, mods.length),
    [stagedItems, mods.length]
  );

  const dateWarnings = useMemo(() => analyzeDateCompatibility(mods), [mods]);

  const pendingDeletePlan = useMemo(
    () => (pendingDeleteModId ? computeDeletionPlan(pendingDeleteModId, mods) : null),
    [pendingDeleteModId, mods]
  );

  const mergedMcVersions = useMemo(
    () => mergeMcVersionLists(availableMcVersions, env?.mcVersion),
    [availableMcVersions, env?.mcVersion]
  );

  const loadWorkspaceFiles = async (
    packName: string,
    files: VirtualPackFile[],
    accessMode: ModpackEnvironment['accessMode'],
    targetTabAfterLoad: ActiveTab = 'overview'
  ) => {
    setIsLoadingPack(true);
    setLoadNotice(null);
    setStatusBanner(null);
    setStagedItems([]);
    setStagedResourcePacks([]);
    setPendingDeleteModId(null);
    setPendingDeleteRpId(null);
    setMigrationSummary(null);
    setMigrationResults([]);
    setSelectedMigrationIds(new Set());
    setWebSearchResults([]);
    setWebSearchExternalLinks([]);
    setWebSearchNote(null);
    setRpWebSearchResults([]);
    setRpWebSearchExternalLinks([]);
    setRpWebSearchNote(null);
    setServerClassifications([]);
    try {
      const skippedMods: string[] = [];
      const [parsedMods, parsedRps] = await Promise.all([
        parseAllModsFromFiles(files, undefined, skippedMods),
        parseAllResourcePacksFromFiles(files),
      ]);
      const detectedEnv = await detectModpackEnvironment(packName, files, parsedMods, accessMode);
      detectedEnv.resourcePacksCount = parsedRps.length;
      if (parsedRps.length > 0) detectedEnv.hasResourcePacks = true;
      const localIssues = analyzeLocalDependencies(parsedMods);
      setPackFiles(files);
      setMods(parsedMods);
      setResourcePacks(parsedRps);
      setDependencyIssues(localIssues);
      setEnv(detectedEnv);
      setTargetLoader(detectedEnv.loader === 'unknown' ? 'neoforge' : detectedEnv.loader);
      setTargetMcVersion(detectedEnv.mcVersion === '1.21.4' ? '1.21.10' : '1.21.4');
      if (skippedMods.length > 0) {
        setStatusBanner({
          type: 'error',
          text: `Часть файлов модов (${skippedMods.length}) оказалась заблокирована системой или облаком и была пропущена.`,
        });
      }
      setActiveTab(targetTabAfterLoad);
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '';
      const friendlyMsg =
        rawMsg.toLowerCase().includes('permission') || rawMsg.toLowerCase().includes('could not be read')
          ? 'Браузер потерял доступ к файлам. Попробуйте выбрать папку заново.'
          : rawMsg || 'Не удалось прочитать папку сборки.';
      setLoadNotice(friendlyMsg);
    } finally {
      setIsLoadingPack(false);
    }
  };

  const handlePickDirectoryInput = () => {
    directoryInputRef.current?.click();
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const { packName, files } = readFilesFromFileList(fileList);
    await loadWorkspaceFiles(packName, files, 'directory_input');
    e.target.value = '';
  };

  const handleLoadDemo = async () => {
    setIsLoadingPack(true);
    try {
      const { packName, files } = await createDemoModpackFiles(selectedPresetId);
      await loadWorkspaceFiles(packName, files, 'demo');
    } finally {
      setIsLoadingPack(false);
    }
  };

  const handleOverrideEnv = (mcVersion: string, loader: ModLoader) => {
    setEnv((prev) => (prev ? { ...prev, mcVersion, loader, detectedFrom: 'Указано вручную' } : prev));
    setMods((prev) =>
      prev.map((m) => ({
        ...m,
        updateStatus: 'pending',
        updateInfo: undefined,
        installedDatePublished: undefined,
        selected: false,
      }))
    );
  };

  const handleCreateBackup = async () => {
    if (!env || packFiles.length === 0) return;
    setIsBackingUp(true);
    setBackupProgress(0);
    setBackupCurrentFile('Подготовка файлов...');
    setStatusBanner(null);

    try {
      const result = await buildModpackZipArchive(packFiles, (pct, file) => {
        setBackupProgress(pct);
        setBackupCurrentFile(file);
      });

      const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
      const safeName = env.packName.replace(/[^a-zA-Z0-9._-]+/g, '_');
      const fileName = `${safeName}-backup-${stamp}.zip`;
      const destinationLabel = 'Скачано в браузере';
      triggerBlobDownload(result.blob, fileName);

      const blobUrl = URL.createObjectURL(result.blob);
      const record: BackupRecord = {
        id: `${Date.now()}`,
        fileName,
        createdAt: new Date().toLocaleString('ru-RU'),
        fileCount: result.fileCount,
        originalSizeBytes: result.originalSizeBytes,
        compressedSizeBytes: result.compressedSizeBytes,
        destinationLabel,
        blobUrl,
      };
      setBackups((prev) => [record, ...prev]);
      const skippedHint =
        result.skippedFiles.length > 0
          ? ` Пропущено заблокированных системой файлов: ${result.skippedFiles.length}.`
          : '';
      setStatusBanner({
        type: 'success',
        text: `Резервная копия ${fileName} успешно создана (${destinationLabel}).${skippedHint}`,
      });
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '';
      setStatusBanner({
        type: 'error',
        text:
          rawMsg.toLowerCase().includes('permission') || rawMsg.toLowerCase().includes('could not be read')
            ? 'Браузер потерял доступ к части файлов в папке (обычно если лаунчер/игра или OneDrive изменили файлы после выбора папки). Нажмите «Сменить папку» и выберите папку снова.'
            : rawMsg || 'Не удалось создать резервную копию.',
      });
    } finally {
      setIsBackingUp(false);
    }
  };

  const handleCheckUpdates = async () => {
    if (!env || mods.length === 0) return;
    setIsCheckingUpdates(true);
    setStatusBanner(null);
    setMods((prev) => prev.map((m) => ({ ...m, updateStatus: 'checking', updateError: undefined })));

    try {
      const payload = {
        mcVersion: env.mcVersion,
        loader: env.loader === 'unknown' ? 'fabric' : env.loader,
        mods: mods.map((m) => ({
          id: m.id,
          fileName: m.fileName,
          modId: m.modId,
          name: m.name,
          currentVersion: m.currentVersion,
          sha1: m.sha1,
        })),
      };

      const res = await fetch('/api/mods/check-updates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        throw new Error(`Ошибка сервера (${res.status})`);
      }

      const data = (await res.json()) as {
        results: Record<
          string,
          {
            status: 'update_available' | 'up_to_date' | 'not_found' | 'error';
            match?: ModUpdateMatch;
            installedDatePublished?: string;
            installedProjectUrl?: string;
            error?: string;
          }
        >;
      };

      const foundUpdates = Object.values(data.results).filter(
        (item) => item.status === 'update_available'
      ).length;

      setMods((prev) =>
        prev.map((m) => {
          const item = data.results[m.id];
          if (!item) return { ...m, updateStatus: 'not_found' };
          return {
            ...m,
            updateStatus: item.status,
            updateInfo: item.match,
            installedDatePublished: item.installedDatePublished ?? m.installedDatePublished,
            homepageUrl: m.homepageUrl ?? item.installedProjectUrl ?? item.match?.projectUrl,
            updateError: item.error,
            selected: item.status === 'update_available',
          };
        })
      );

      setStatusBanner({
        type: 'success',
        text:
          foundUpdates > 0
            ? `Проверка завершена: найдено обновлений для ${foundUpdates} модов под ${env.mcVersion} (${env.loader}).`
            : `Проверка завершена: все найденные моды уже актуальны для ${env.mcVersion} (${env.loader}).`,
      });
    } catch (err) {
      setMods((prev) =>
        prev.map((m) => ({
          ...m,
          updateStatus: 'error',
          updateError: err instanceof Error ? err.message : 'Сбой сети',
        }))
      );
      setStatusBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Не удалось проверить обновления.',
      });
    } finally {
      setIsCheckingUpdates(false);
    }
  };

  const handleToggleSelect = (id: string) => {
    setMods((prev) => prev.map((m) => (m.id === id ? { ...m, selected: !m.selected } : m)));
  };

  const handleSelectAllUpdates = (checked: boolean) => {
    setMods((prev) =>
      prev.map((m) => (m.updateStatus === 'update_available' ? { ...m, selected: checked } : m))
    );
  };

  const handleDownloadSingleMod = (mod: ParsedMod) => {
    if (!mod.updateInfo?.downloadUrl) return;
    const url = `/api/download-mod?url=${encodeURIComponent(
      mod.updateInfo.downloadUrl
    )}&filename=${encodeURIComponent(mod.updateInfo.latestFileName)}`;
    const a = document.createElement('a');
    a.href = url;
    a.download = mod.updateInfo.latestFileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleDownloadFullModsFolder = async () => {
    if (!env || packFiles.length === 0) return;
    setIsPackingFullMods(true);
    setStatusBanner(null);

    try {
      const { blob, fileCount, skippedFiles } = await buildModsZipArchive(packFiles);
      const safeName = env.packName.replace(/[^a-zA-Z0-9._-]+/g, '_');
      const archiveName = `${safeName}-mods-full.zip`;
      triggerBlobDownload(blob, archiveName);

      const skippedMsg =
        skippedFiles.length > 0
          ? ` Пропущено недоступных файлов (${skippedFiles.length}).`
          : '';
      setStatusBanner({
        type: 'success',
        text: `Архив всей папки mods (${fileCount} файлов) скачан: ${archiveName}.${skippedMsg}`,
      });
    } catch (err) {
      setStatusBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Не удалось собрать архив папки mods.',
      });
    } finally {
      setIsPackingFullMods(false);
    }
  };

  const handleDownloadStagedOnlyBundle = async () => {
    if (!env || stagedItems.length === 0) return;
    setIsPackingFullMods(true);
    setStatusBanner(null);

    try {
      const virtualStagedFiles: VirtualPackFile[] = stagedItems.map((item) => ({
        relativePath: `mods/${item.fileName}`,
        size: item.bytes.byteLength,
        cachedBytes: item.bytes,
        getBytes: async () => item.bytes,
      }));
      const { blob, fileCount } = await buildModsZipArchive(virtualStagedFiles);
      const safeName = env.packName.replace(/[^a-zA-Z0-9._-]+/g, '_');
      const archiveName = `${safeName}-new-mods.zip`;
      triggerBlobDownload(blob, archiveName);
      setStatusBanner({
        type: 'success',
        text: `Архив только добавленных/обновлённых файлов (${fileCount} шт.) скачан: ${archiveName}.`,
      });
    } catch (err) {
      setStatusBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Не удалось собрать архив добавленных модов.',
      });
    } finally {
      setIsPackingFullMods(false);
    }
  };

  const handleApplySelectedUpdates = async () => {
    if (!env) return;
    const targets = mods.filter((m) => m.selected && m.updateStatus === 'update_available' && m.updateInfo);
    if (targets.length === 0) return;

    setIsApplyingUpdates(true);
    setApplyProgress({ done: 0, total: targets.length });
    setStatusBanner(null);

    const updatedMap = new Map<
      string,
      {
        newFileName: string;
        newVersion: string;
        newSize: number;
        newSha1: string;
        newBytes: Uint8Array;
        dependencies: ParsedMod['dependencies'];
        embeddedMods: ParsedMod['embeddedMods'];
        homepageUrl?: string;
        installedDatePublished?: string;
      }
    >();
    const updatedEntries: UpdatedModEntry[] = [];
    const newlyStaged: StagedArchiveItem[] = [];
    let failedCount = 0;

    for (let i = 0; i < targets.length; i++) {
      const mod = targets[i];
      const info = mod.updateInfo!;
      try {
        const dlRes = await fetch(
          `/api/download-mod?url=${encodeURIComponent(info.downloadUrl)}&filename=${encodeURIComponent(
            info.latestFileName
          )}`
        );
        if (!dlRes.ok) throw new Error(`HTTP ${dlRes.status}`);
        const buf = new Uint8Array(await dlRes.arrayBuffer());
        const [meta, sha1] = await Promise.all([
          parseJarMetadata(info.latestFileName, buf),
          computeSha1Hex(buf),
        ]);

        const prevStaged = stagedItems.find(
          (s) => s.fileName.toLowerCase() === mod.fileName.toLowerCase()
        );
        const originalModSnapshot: ParsedMod = prevStaged?.replacedMod ?? { ...mod };
        const originalPackFile =
          prevStaged?.replacedPackFile ??
          packFiles.find(
            (f) => f.relativePath.replace(/\\/g, '/').toLowerCase() === mod.relativePath.toLowerCase()
          );

        updatedEntries.push({
          oldRelativePath: mod.relativePath,
          newFileName: info.latestFileName,
          newBytes: buf,
        });
        newlyStaged.push({
          fileName: info.latestFileName,
          kind: 'update',
          bytes: buf,
          replacedMod: originalModSnapshot,
          replacedPackFile: originalPackFile,
        });

        updatedMap.set(mod.id, {
          newFileName: info.latestFileName,
          newVersion: meta.version !== 'unknown' ? meta.version : info.latestVersionNumber,
          newSize: buf.byteLength,
          newSha1: sha1,
          newBytes: buf,
          dependencies: meta.dependencies,
          embeddedMods: meta.embeddedMods,
          homepageUrl: meta.homepageUrl ?? info.projectUrl,
          installedDatePublished: info.datePublished,
        });
      } catch {
        failedCount++;
      }
      setApplyProgress({ done: i + 1, total: targets.length });
    }

    const nextMods = mods.map((m) => {
      const upd = updatedMap.get(m.id);
      if (!upd) return m;
      return {
        ...m,
        id: upd.newFileName,
        fileName: upd.newFileName,
        relativePath: `mods/${upd.newFileName}`,
        currentVersion: upd.newVersion,
        fileSize: upd.newSize,
        sha1: upd.newSha1,
        dependencies: upd.dependencies,
        embeddedMods: upd.embeddedMods,
        homepageUrl: upd.homepageUrl ?? m.homepageUrl,
        installedDatePublished: upd.installedDatePublished ?? m.installedDatePublished,
        selected: false,
        updateStatus: 'updated' as const,
      };
    });

    setMods(nextMods);
    const nextIssues = analyzeLocalDependencies(nextMods);
    setDependencyIssues(nextIssues);

    if (updatedEntries.length > 0) {
      const nextFiles = mergeUpdatedPackFiles(packFiles, updatedEntries);
      setPackFiles(nextFiles);
      syncEnvCounts(nextMods, nextFiles);
      const replacedNames = updatedEntries.map((e) => e.oldRelativePath.split('/').pop() || '');
      appendStagedItems(newlyStaged, replacedNames);
    }

    setIsApplyingUpdates(false);
    setApplyProgress(null);

    if (updatedMap.size > 0) {
      const depWarn =
        nextIssues.length > 0
          ? ` Обнаружено проблем с зависимостями: ${nextIssues.length} — проверьте блок зависимостей ниже.`
          : '';
      setStatusBanner({
        type: 'success',
        text:
          (env.accessMode === 'fs_access'
            ? `Заменено модов в папке сборки: ${updatedMap.size}${failedCount ? ` (ошибок: ${failedCount})` : ''}.`
            : `Добавлено обновлений: ${updatedMap.size}. Вы можете скачать всю папку mods целиком (${nextMods.length} шт.) или только добавленные файлы.`) +
          depWarn,
      });
    } else if (failedCount > 0) {
      setStatusBanner({
        type: 'error',
        text: `Не удалось скачать выбранные обновления (${failedCount}).`,
      });
    }
  };

  const handleConfirmDeleteMod = async (deleteOrphanDependencies: boolean) => {
    if (!env || !pendingDeletePlan) return;
    setIsDeletingMod(true);
    setStatusBanner(null);

    const modsToDelete: ParsedMod[] = [
      pendingDeletePlan.targetMod,
      ...(deleteOrphanDependencies ? pendingDeletePlan.removableDependencies : []),
    ];
    const deleteIds = new Set(modsToDelete.map((m) => m.id));
    const deleteFileNames = modsToDelete.map((m) => m.fileName);
    const deleteFileLower = new Set(deleteFileNames.map((fn) => fn.toLowerCase()));

    try {
      const nextMods = mods.filter((m) => !deleteIds.has(m.id));
      const nextFiles = removeModsFromPackFiles(packFiles, deleteFileNames);
      setMods(nextMods);
      setPackFiles(nextFiles);
      setStagedItems((prev) => prev.filter((item) => !deleteFileLower.has(item.fileName.toLowerCase())));
      setDependencyIssues(analyzeLocalDependencies(nextMods));
      syncEnvCounts(nextMods, nextFiles);

      setPendingDeleteModId(null);
      setStatusBanner({
        type: 'success',
        text:
          modsToDelete.length > 1
            ? `Удалено из сборки: ${pendingDeletePlan.targetMod.name} и ещё ${modsToDelete.length - 1} неиспользуемых зависимостей. Они не попадут в будущие архивы.`
            : `Мод «${pendingDeletePlan.targetMod.name}» удалён из сборки и исключён из будущих архивов.`,
      });
    } catch (err) {
      setStatusBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Не удалось удалить выбранный мод.',
      });
    } finally {
      setIsDeletingMod(false);
    }
  };

  const handleInspectModInstall = async (query: string, url: string): Promise<InstallInspectionResult> => {
    if (!env) {
      throw new Error('Сначала выберите папку сборки.');
    }
    const res = await fetch('/api/mods/inspect-install', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query,
        url,
        mcVersion: env.mcVersion,
        loader: env.loader === 'unknown' ? 'neoforge' : env.loader,
        installedModIds: mods.map((m) => m.modId),
      }),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(errBody?.error || `Ошибка сервера (${res.status})`);
    }
    return (await res.json()) as InstallInspectionResult;
  };

  const handleConfirmModInstall = async (items: Array<{ match: ModUpdateMatch; isMain: boolean }>) => {
    if (!env || items.length === 0) return;

    const addedEntries: UpdatedModEntry[] = [];
    const addedMods: ParsedMod[] = [];
    const newlyStaged: StagedArchiveItem[] = [];
    const replacedOldModIds = new Set<string>();
    const replacedFileNames: string[] = [];

    for (const item of items) {
      const match = item.match;
      const dlRes = await fetch(
        `/api/download-mod?url=${encodeURIComponent(match.downloadUrl)}&filename=${encodeURIComponent(
          match.latestFileName
        )}`
      );
      if (!dlRes.ok) {
        const errBody = (await dlRes.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errBody?.error || `Ошибка скачивания ${match.latestFileName} (HTTP ${dlRes.status})`);
      }
      const buf = new Uint8Array(await dlRes.arrayBuffer());
      const [meta, sha1] = await Promise.all([
        parseJarMetadata(match.latestFileName, buf),
        computeSha1Hex(buf),
      ]);

      const resolvedModId =
        meta.modId !== 'unknown'
          ? meta.modId
          : match.projectSlug || match.latestFileName.replace(/\.jar$/i, '');
      const existingOld = mods.find((m) => m.modId.toLowerCase() === resolvedModId.toLowerCase());

      if (existingOld) {
        replacedOldModIds.add(existingOld.modId.toLowerCase());
        replacedFileNames.push(existingOld.fileName);
      }

      const prevStaged = existingOld
        ? stagedItems.find((s) => s.fileName.toLowerCase() === existingOld.fileName.toLowerCase())
        : undefined;
      const originalModSnapshot = prevStaged?.replacedMod ?? (existingOld ? { ...existingOld } : undefined);
      const originalPackFile =
        prevStaged?.replacedPackFile ??
        (existingOld
          ? packFiles.find(
              (f) => f.relativePath.replace(/\\/g, '/').toLowerCase() === existingOld.relativePath.toLowerCase()
            )
          : undefined);

      addedEntries.push({
        oldRelativePath: existingOld?.relativePath ?? '',
        newFileName: match.latestFileName,
        newBytes: buf,
      });
      newlyStaged.push({
        fileName: match.latestFileName,
        kind: existingOld ? 'update' : 'dependency',
        bytes: buf,
        replacedMod: originalModSnapshot,
        replacedPackFile: originalPackFile,
      });

      addedMods.push({
        id: match.latestFileName,
        fileName: match.latestFileName,
        relativePath: `mods/${match.latestFileName}`,
        modId: resolvedModId,
        name: meta.name || match.projectTitle,
        currentVersion: meta.version !== 'unknown' ? meta.version : match.latestVersionNumber,
        loader: meta.loader !== 'unknown' ? meta.loader : env.loader,
        mcVersionHint: meta.mcVersionHint ?? env.mcVersion,
        authors: meta.authors,
        description: meta.description,
        homepageUrl: meta.homepageUrl ?? match.projectUrl,
        installedDatePublished: match.datePublished,
        fileSize: buf.byteLength,
        sha1,
        dependencies: meta.dependencies,
        embeddedMods: meta.embeddedMods,
        selected: false,
        updateStatus: 'up_to_date',
        updateInfo: match,
      });
    }

    const newModIdsLower = new Set(addedMods.map((am) => am.modId.toLowerCase()));
    const mergedMods = [
      ...mods.filter(
        (m) => !replacedOldModIds.has(m.modId.toLowerCase()) && !newModIdsLower.has(m.modId.toLowerCase())
      ),
      ...addedMods,
    ].sort((a, b) => a.name.localeCompare(b.name, 'ru'));

    const nextFiles = mergeUpdatedPackFiles(packFiles, addedEntries);
    setPackFiles(nextFiles);
    setMods(mergedMods);
    setDependencyIssues(analyzeLocalDependencies(mergedMods));
    appendStagedItems(newlyStaged, replacedFileNames);
    syncEnvCounts(mergedMods, nextFiles);

    setStatusBanner({
      type: 'success',
      text:
        env.accessMode === 'fs_access'
          ? `Установлено модов/зависимостей в папку mods: ${addedMods.length}.`
          : `Скачано и добавлено в сборку: ${addedMods.length} шт. Скачайте всю папку mods (${mergedMods.length} шт.) или только новые файлы.`,
    });
  };

  const handleResolveDependencies = async () => {
    if (!env || dependencyIssues.length === 0) return;
    setIsResolvingDeps(true);
    setStatusBanner(null);
    setDependencyIssues((prev) => prev.map((iss) => ({ ...iss, resolveStatus: 'searching', error: undefined })));

    try {
      const modsById = new Map(mods.map((m) => [m.modId.toLowerCase(), m]));
      const payload = {
        mcVersion: env.mcVersion,
        loader: env.loader === 'unknown' ? 'fabric' : env.loader,
        issues: dependencyIssues.map((iss) => {
          const srcMod = modsById.get(iss.sourceModId.toLowerCase());
          return {
            id: iss.id,
            kind: iss.kind,
            targetModId: iss.targetModId,
            requiredRange: iss.requiredRange,
            installedVersion: iss.installedVersion,
            embeddedHostModId: iss.embeddedHostModId,
            embeddedHostModName: iss.embeddedHostModName,
            sourceModId: iss.sourceModId,
            sourceCurrentVersion: srcMod?.currentVersion,
            sourceProjectId: srcMod?.updateInfo?.projectId,
            sourceSha1: srcMod?.sha1,
          };
        }),
      };

      const res = await fetch('/api/mods/resolve-dependencies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(`Ошибка сервера (${res.status})`);

      const data = (await res.json()) as {
        results: Record<
          string,
          {
            status: 'found' | 'not_found' | 'error';
            match?: ModUpdateMatch;
            suggestedAction?: 'update_target' | 'update_host' | 'downgrade_source';
            replaceModId?: string;
            searchHintUrl: string;
            error?: string;
          }
        >;
      };

      const foundCount = Object.values(data.results).filter((r) => r.status === 'found').length;
      setDependencyIssues((prev) =>
        prev.map((iss) => {
          const r = data.results[iss.id];
          if (!r) return { ...iss, resolveStatus: 'not_found' };
          return {
            ...iss,
            resolveStatus: r.status,
            match: r.match,
            suggestedAction: r.suggestedAction,
            replaceModId: r.replaceModId,
            searchHintUrl: r.searchHintUrl,
            error: r.error,
            selected: r.status === 'found',
          };
        })
      );

      setStatusBanner({
        type: foundCount > 0 ? 'success' : 'error',
        text:
          foundCount > 0
            ? `Поиск зависимостей завершён: найдено файлов в сети — ${foundCount} из ${dependencyIssues.length}.`
            : 'Не удалось автоматически найти файлы зависимостей — воспользуйтесь веб-поиском ниже.',
      });
    } catch (err) {
      setDependencyIssues((prev) =>
        prev.map((iss) => ({
          ...iss,
          resolveStatus: 'error',
          error: err instanceof Error ? err.message : 'Сбой сети',
        }))
      );
      setStatusBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Ошибка поиска зависимостей.',
      });
    } finally {
      setIsResolvingDeps(false);
    }
  };

  const handleToggleIssueSelect = (id: string) => {
    setDependencyIssues((prev) =>
      prev.map((iss) => (iss.id === id ? { ...iss, selected: !iss.selected } : iss))
    );
  };

  const handleInstallSelectedDependencies = async () => {
    if (!env) return;
    const targets = dependencyIssues.filter(
      (iss) => iss.selected && iss.resolveStatus === 'found' && iss.match?.downloadUrl
    );
    if (targets.length === 0) return;

    setIsInstallingDeps(true);
    setInstallDepsProgress({ done: 0, total: targets.length });
    setStatusBanner(null);

    const addedEntries: UpdatedModEntry[] = [];
    const addedMods: ParsedMod[] = [];
    const newlyStaged: StagedArchiveItem[] = [];
    const seenFileNames = new Set<string>();

    for (let i = 0; i < targets.length; i++) {
      const iss = targets[i];
      const match = iss.match!;
      if (seenFileNames.has(match.latestFileName)) {
        setInstallDepsProgress({ done: i + 1, total: targets.length });
        continue;
      }

      try {
        const dlRes = await fetch(
          `/api/download-mod?url=${encodeURIComponent(match.downloadUrl)}&filename=${encodeURIComponent(
            match.latestFileName
          )}`
        );
        if (!dlRes.ok) throw new Error(`HTTP ${dlRes.status}`);
        const buf = new Uint8Array(await dlRes.arrayBuffer());
        const [meta, sha1] = await Promise.all([
          parseJarMetadata(match.latestFileName, buf),
          computeSha1Hex(buf),
        ]);

        const modIdToReplace = iss.replaceModId || iss.embeddedHostModId || iss.targetModId;
        const existingOld = mods.find(
          (m) => m.modId.toLowerCase() === modIdToReplace.toLowerCase()
        );

        const prevStaged = existingOld
          ? stagedItems.find((s) => s.fileName.toLowerCase() === existingOld.fileName.toLowerCase())
          : undefined;
        const originalModSnapshot = prevStaged?.replacedMod ?? (existingOld ? { ...existingOld } : undefined);
        const originalPackFile =
          prevStaged?.replacedPackFile ??
          (existingOld
            ? packFiles.find(
                (f) =>
                  f.relativePath.replace(/\\/g, '/').toLowerCase() ===
                  existingOld.relativePath.toLowerCase()
              )
            : undefined);

        addedEntries.push({
          oldRelativePath: existingOld?.relativePath ?? '',
          newFileName: match.latestFileName,
          newBytes: buf,
        });
        newlyStaged.push({
          fileName: match.latestFileName,
          kind: existingOld ? 'update' : 'dependency',
          bytes: buf,
          replacedMod: originalModSnapshot,
          replacedPackFile: originalPackFile,
        });

        addedMods.push({
          id: match.latestFileName,
          fileName: match.latestFileName,
          relativePath: `mods/${match.latestFileName}`,
          modId: meta.modId !== 'unknown' ? meta.modId : modIdToReplace,
          name: meta.name || match.projectTitle,
          currentVersion: meta.version !== 'unknown' ? meta.version : match.latestVersionNumber,
          loader: meta.loader !== 'unknown' ? meta.loader : env.loader,
          mcVersionHint: meta.mcVersionHint ?? env.mcVersion,
          authors: meta.authors,
          description: meta.description,
          homepageUrl: meta.homepageUrl ?? match.projectUrl,
          installedDatePublished: match.datePublished,
          fileSize: buf.byteLength,
          sha1,
          dependencies: meta.dependencies,
          embeddedMods: meta.embeddedMods,
          selected: false,
          updateStatus: 'up_to_date',
          updateInfo: match,
        });

        seenFileNames.add(match.latestFileName);
      } catch {
        // leave unresolved if download fails
      }
      setInstallDepsProgress({ done: i + 1, total: targets.length });
    }

    if (addedEntries.length > 0) {
      const nextFiles = mergeUpdatedPackFiles(packFiles, addedEntries);
      setPackFiles(nextFiles);

      const replacedModIds = new Set(addedMods.map((am) => am.modId.toLowerCase()));
      const mergedMods = [
        ...mods.filter((m) => !replacedModIds.has(m.modId.toLowerCase())),
        ...addedMods,
      ].sort((a, b) => a.name.localeCompare(b.name, 'ru'));

      setMods(mergedMods);
      const replacedNames = addedEntries.map((e) => e.oldRelativePath.split('/').pop() || '');
      appendStagedItems(newlyStaged, replacedNames);
      syncEnvCounts(mergedMods, nextFiles);

      const remainingIssues = analyzeLocalDependencies(mergedMods);
      setDependencyIssues(remainingIssues);

      setStatusBanner({
        type: 'success',
        text:
          env.accessMode === 'fs_access'
            ? `Установлено зависимостей в папку mods: ${addedEntries.length}.`
            : `Добавлено зависимостей: ${addedEntries.length}. Скачайте всю папку mods целиком (${mergedMods.length} шт.) или только новые файлы.`,
      });
    } else {
      setStatusBanner({
        type: 'error',
        text: 'Не удалось скачать выбранные зависимости.',
      });
    }

    setIsInstallingDeps(false);
    setInstallDepsProgress(null);
  };

  const handleWebSearch = async (queryOverride?: string) => {
    if (!env) return;
    const q = (queryOverride ?? webSearchQuery).trim();
    if (!q) return;
    if (queryOverride !== undefined) {
      setWebSearchQuery(queryOverride);
    }
    setIsWebSearching(true);
    setWebSearchNote(null);
    setStatusBanner(null);

    try {
      const res = await fetch('/api/mods/web-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: q,
          mcVersion: env.mcVersion,
          loader: env.loader === 'unknown' ? 'neoforge' : env.loader,
        }),
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errBody?.error || `Ошибка сервера (${res.status})`);
      }
      const data = (await res.json()) as {
        results: WebModSearchResult[];
        parsedSiteNote?: string;
        externalSearchLinks?: ExternalSearchLink[];
      };
      setWebSearchResults(data.results ?? []);
      setWebSearchExternalLinks(data.externalSearchLinks ?? []);
      setWebSearchNote(data.parsedSiteNote ?? null);
    } catch (err) {
      setStatusBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Не удалось выполнить поиск по сайтам.',
      });
    } finally {
      setIsWebSearching(false);
    }
  };

  const handleInstallWebMod = async (item: WebModSearchResult) => {
    if (!env || !item.downloadUrl) return;
    const fileName = item.fileName || `${item.title.replace(/[^a-zA-Z0-9._-]+/g, '_')}.jar`;
    setInstallingWebModId(item.id);
    setStatusBanner(null);

    try {
      const dlRes = await fetch(
        `/api/download-mod?url=${encodeURIComponent(item.downloadUrl)}&filename=${encodeURIComponent(
          fileName
        )}`
      );
      if (!dlRes.ok) {
        const errBody = (await dlRes.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errBody?.error || `HTTP ${dlRes.status}`);
      }
      const buf = new Uint8Array(await dlRes.arrayBuffer());
      const [meta, sha1] = await Promise.all([
        parseJarMetadata(fileName, buf),
        computeSha1Hex(buf),
      ]);

      const resolvedModId =
        meta.modId !== 'unknown' ? meta.modId : fileName.replace(/\.jar$/i, '').toLowerCase();
      const existingOld = mods.find((m) => m.modId.toLowerCase() === resolvedModId.toLowerCase());

      const newEntry: UpdatedModEntry = {
        oldRelativePath: existingOld?.relativePath ?? '',
        newFileName: fileName,
        newBytes: buf,
      };
      const nextFiles = mergeUpdatedPackFiles(packFiles, [newEntry]);
      setPackFiles(nextFiles);

      const newMod: ParsedMod = {
        id: fileName,
        fileName,
        relativePath: `mods/${fileName}`,
        modId: resolvedModId,
        name: meta.name || item.title,
        currentVersion: meta.version !== 'unknown' ? meta.version : item.versionNumber || 'unknown',
        loader: meta.loader !== 'unknown' ? meta.loader : env.loader,
        mcVersionHint: meta.mcVersionHint ?? env.mcVersion,
        authors: meta.authors,
        description: meta.description,
        homepageUrl: meta.homepageUrl ?? item.projectUrl,
        installedDatePublished: item.datePublished,
        fileSize: buf.byteLength,
        sha1,
        dependencies: meta.dependencies,
        embeddedMods: meta.embeddedMods,
        selected: false,
        updateStatus: 'up_to_date',
      };

      const mergedMods = [
        ...mods.filter((m) => m.modId.toLowerCase() !== resolvedModId.toLowerCase()),
        newMod,
      ].sort((a, b) => a.name.localeCompare(b.name, 'ru'));

      const prevStaged = existingOld
        ? stagedItems.find((s) => s.fileName.toLowerCase() === existingOld.fileName.toLowerCase())
        : undefined;
      const originalModSnapshot = prevStaged?.replacedMod ?? (existingOld ? { ...existingOld } : undefined);
      const originalPackFile =
        prevStaged?.replacedPackFile ??
        (existingOld
          ? packFiles.find(
              (f) =>
                f.relativePath.replace(/\\/g, '/').toLowerCase() ===
                existingOld.relativePath.toLowerCase()
            )
          : undefined);

      setMods(mergedMods);
      setDependencyIssues(analyzeLocalDependencies(mergedMods));
      appendStagedItems(
        [
          {
            fileName,
            kind: existingOld ? 'update' : 'dependency',
            bytes: buf,
            replacedMod: originalModSnapshot,
            replacedPackFile: originalPackFile,
          },
        ],
        existingOld ? [existingOld.fileName] : []
      );
      syncEnvCounts(mergedMods, nextFiles);

      setStatusBanner({
        type: 'success',
        text:
          env.accessMode === 'fs_access'
            ? `Мод «${newMod.name}» (${fileName}) скачан и добавлен в папку mods.`
            : `Мод «${newMod.name}» (${fileName}) добавлен в набор. Скачайте всю папку mods целиком (${mergedMods.length} шт.).`,
      });
    } catch (err) {
      setStatusBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Не удалось скачать выбранный мод.',
      });
    } finally {
      setInstallingWebModId(null);
    }
  };

  const handleCheckMigration = async () => {
    if (!env || mods.length === 0 || !targetMcVersion.trim()) return;
    setIsCheckingMigration(true);
    setStatusBanner(null);

    try {
      const res = await fetch('/api/mods/check-migration', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetMcVersion: targetMcVersion.trim(),
          targetLoader,
          sourceLoader: env.loader === 'unknown' ? targetLoader : env.loader,
          mods: mods.map((m) => ({
            id: m.id,
            fileName: m.fileName,
            modId: m.modId,
            name: m.name,
            currentVersion: m.currentVersion,
            sha1: m.sha1,
            requiredDepIds: m.dependencies
              .filter((d) => d.type === 'required')
              .map((d) => d.modId),
          })),
        }),
      });

      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errBody?.error || `Ошибка сервера (${res.status})`);
      }

      const data = (await res.json()) as {
        summary: MigrationSummary;
        results: MigrationModResult[];
      };

      setMigrationSummary(data.summary);
      setMigrationResults(data.results);
      setSelectedMigrationIds(
        new Set(data.results.filter((r) => r.status === 'ready').map((r) => r.id))
      );

      setStatusBanner({
        type: data.summary.verdict === 'blocked' ? 'error' : 'success',
        text: `Проверка переноса на ${data.summary.targetMcVersion} (${data.summary.targetLoader}) завершена: полностью готовы ${data.summary.readyCount} из ${data.summary.totalMods} модов.`,
      });
    } catch (err) {
      setStatusBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Не удалось проверить совместимость переноса.',
      });
    } finally {
      setIsCheckingMigration(false);
    }
  };

  const handleToggleMigrationSelect = (id: string) => {
    setSelectedMigrationIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAllReadyMigration = (checked: boolean) => {
    if (!checked) {
      setSelectedMigrationIds(new Set());
      return;
    }
    setSelectedMigrationIds(
      new Set(
        migrationResults
          .filter((r) => r.status === 'ready' && r.targetMatch?.downloadUrl)
          .map((r) => r.id)
      )
    );
  };

  const handleAddMigrationToArchive = async () => {
    if (!env) return;
    const queue = collectMigrationDownloadQueue(
      migrationResults,
      selectedMigrationIds,
      includeReadyDeps
    );
    if (queue.length === 0) return;

    setIsApplyingMigration(true);
    setMigrationApplyProgress({ done: 0, total: queue.length });
    setStatusBanner(null);

    const addedEntries: UpdatedModEntry[] = [];
    const stagedToAppend: StagedArchiveItem[] = [];
    const replacementMods: ParsedMod[] = [];
    const replacedOldIds = new Set<string>();
    const replacedOldModIds = new Set<string>();
    const migratedOldToNewId = new Map<string, string>();
    let failedCount = 0;

    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      const match = item.match;
      try {
        const dlRes = await fetch(
          `/api/download-mod?url=${encodeURIComponent(match.downloadUrl)}&filename=${encodeURIComponent(
            match.latestFileName
          )}`
        );
        if (!dlRes.ok) throw new Error(`HTTP ${dlRes.status}`);
        const buf = new Uint8Array(await dlRes.arrayBuffer());
        const [meta, sha1] = await Promise.all([
          parseJarMetadata(match.latestFileName, buf),
          computeSha1Hex(buf),
        ]);

        const existingMod = item.oldFileId
          ? mods.find((m) => m.id === item.oldFileId)
          : mods.find(
              (m) =>
                m.modId.toLowerCase() ===
                (meta.modId !== 'unknown' ? meta.modId : match.projectSlug || '').toLowerCase()
            );

        const prevStaged = existingMod
          ? stagedItems.find((s) => s.fileName.toLowerCase() === existingMod.fileName.toLowerCase())
          : undefined;
        const originalModSnapshot = prevStaged?.replacedMod ?? (existingMod ? { ...existingMod } : undefined);
        const originalPackFile =
          prevStaged?.replacedPackFile ??
          (existingMod
            ? packFiles.find(
                (f) =>
                  f.relativePath.replace(/\\/g, '/').toLowerCase() ===
                  existingMod.relativePath.toLowerCase()
              )
            : undefined);

        addedEntries.push({
          oldRelativePath: existingMod?.relativePath ?? '',
          newFileName: match.latestFileName,
          newBytes: buf,
        });
        stagedToAppend.push({
          fileName: match.latestFileName,
          kind: item.kind,
          bytes: buf,
          replacedMod: originalModSnapshot,
          replacedPackFile: originalPackFile,
          originalMigrationId: item.oldFileId,
        });

        const resolvedModId =
          meta.modId !== 'unknown'
            ? meta.modId
            : item.localModId || match.projectSlug || match.latestFileName.replace(/\.jar$/i, '');

        if (existingMod) {
          replacedOldIds.add(existingMod.id);
          migratedOldToNewId.set(existingMod.id, match.latestFileName);
        }
        if (item.oldFileId) {
          migratedOldToNewId.set(item.oldFileId, match.latestFileName);
        }
        replacedOldModIds.add(resolvedModId.toLowerCase());

        replacementMods.push({
          id: match.latestFileName,
          fileName: match.latestFileName,
          relativePath: `mods/${match.latestFileName}`,
          modId: resolvedModId,
          name: meta.name || match.projectTitle,
          currentVersion: meta.version !== 'unknown' ? meta.version : match.latestVersionNumber,
          loader: meta.loader !== 'unknown' ? meta.loader : targetLoader,
          mcVersionHint: meta.mcVersionHint ?? targetMcVersion,
          authors: meta.authors,
          description: meta.description,
          homepageUrl: meta.homepageUrl ?? match.projectUrl,
          installedDatePublished: match.datePublished,
          fileSize: buf.byteLength,
          sha1,
          dependencies: meta.dependencies,
          embeddedMods: meta.embeddedMods,
          selected: false,
          updateStatus: 'updated',
          updateInfo: match,
        });
      } catch {
        failedCount++;
      }
      setMigrationApplyProgress({ done: i + 1, total: queue.length });
    }

    if (addedEntries.length > 0) {
      const nextFiles = mergeUpdatedPackFiles(packFiles, addedEntries);
      setPackFiles(nextFiles);
      const mergedMods = [
        ...mods.filter(
          (m) => !replacedOldIds.has(m.id) && !replacedOldModIds.has(m.modId.toLowerCase())
        ),
        ...replacementMods,
      ].sort((a, b) => a.name.localeCompare(b.name, 'ru'));

      setMods(mergedMods);
      setDependencyIssues(analyzeLocalDependencies(mergedMods));
      const replacedNames = addedEntries.map((e) => e.oldRelativePath.split('/').pop() || '');
      appendStagedItems(stagedToAppend, replacedNames);
      syncEnvCounts(mergedMods, nextFiles);

      setMigrationResults((prev) =>
        prev.map((r) => {
          const newId = migratedOldToNewId.get(r.id);
          if (!newId) return r;
          return {
            ...r,
            id: newId,
            addedToArchive: true,
          };
        })
      );
      setSelectedMigrationIds((prev) => {
        const next = new Set(prev);
        for (const oldId of migratedOldToNewId.keys()) {
          next.delete(oldId);
        }
        return next;
      });

      const migratedCount = stagedToAppend.filter((s) => s.kind === 'migration').length;
      const depCount = stagedToAppend.filter((s) => s.kind === 'dependency').length;

      setStatusBanner({
        type: 'success',
        text:
          env.accessMode === 'fs_access'
            ? `Перенесено в папку mods для ${targetMcVersion} (${targetLoader}): модов ${migratedCount}, зависимостей ${depCount}.`
            : `Добавлено в набор для ${targetMcVersion} (${targetLoader}): модов ${migratedCount}, зависимостей ${depCount}. Скачайте всю папку mods (${mergedMods.length} шт.) одним архивом.`,
      });
    } else if (failedCount > 0) {
      setStatusBanner({
        type: 'error',
        text: `Не удалось скачать файлы для переноса (${failedCount}).`,
      });
    }

    setIsApplyingMigration(false);
    setMigrationApplyProgress(null);
  };

  const handleExportCsv = () => {
    if (!env) return;
    triggerTextDownload(exportModsToCsv(mods), `${env.packName}-mods.csv`, 'text/csv;charset=utf-8');
  };

  const handleExportMarkdown = () => {
    if (!env) return;
    triggerTextDownload(
      exportModsToMarkdown(mods, env),
      `${env.packName}-mods.md`,
      'text/markdown;charset=utf-8'
    );
  };

  const handleExportJson = () => {
    if (!env) return;
    triggerTextDownload(
      JSON.stringify({ environment: env, mods }, null, 2),
      `${env.packName}-mods.json`,
      'application/json;charset=utf-8'
    );
  };

  // ===========================
  // Create New Pack & Local Adders
  // ===========================
  const handlePackCreated = async (
    bundle: PreparedLoaderBundle,
    starterMods: File[],
    starterRps: File[]
  ) => {
    const newFiles: VirtualPackFile[] = bundle.files.map((f) => {
      const binStr = atob(f.base64);
      const bytes = Uint8Array.from(binStr, (c) => c.charCodeAt(0));
      return {
        relativePath: f.relativePath,
        size: bytes.byteLength,
        cachedBytes: bytes,
        getBytes: async () => bytes,
      };
    });

    for (const modFile of starterMods) {
      const bytes = new Uint8Array(await modFile.arrayBuffer());
      newFiles.push({
        relativePath: `mods/${modFile.name}`,
        size: bytes.byteLength,
        cachedBytes: bytes,
        getBytes: async () => bytes,
      });
    }
    for (const rpFile of starterRps) {
      const bytes = new Uint8Array(await rpFile.arrayBuffer());
      newFiles.push({
        relativePath: `resourcepacks/${rpFile.name}`,
        size: bytes.byteLength,
        cachedBytes: bytes,
        getBytes: async () => bytes,
      });
    }

    await loadWorkspaceFiles(bundle.packName, newFiles, 'created', 'create');
    setEnv((prev) =>
      prev
        ? {
            ...prev,
            mcVersion: bundle.mcVersion,
            loader: bundle.loader,
            loaderVersion: bundle.loaderVersion,
            detectedFrom: `Создано в Kast-Pack (${bundle.loader} ${bundle.loaderVersion})`,
          }
        : prev
    );
    setStatusBanner({
      type: 'success',
      text: `Сборка «${bundle.packName}» (${bundle.mcVersion} · ${bundle.loader} ${bundle.loaderVersion}) создана. Все вкладки активны — добавляйте моды, ресурспаки и скачивайте готовый ZIP.`,
    });
  };

  const handleAddLocalModFiles = async (fileList: File[]) => {
    if (!env || fileList.length === 0) return;
    const entries: UpdatedModEntry[] = [];
    const addedMods: ParsedMod[] = [];
    const staged: StagedArchiveItem[] = [];
    for (const file of fileList) {
      if (!file.name.toLowerCase().endsWith('.jar')) continue;
      const buf = new Uint8Array(await file.arrayBuffer());
      const [meta, sha1] = await Promise.all([parseJarMetadata(file.name, buf), computeSha1Hex(buf)]);
      entries.push({ oldRelativePath: `mods/${file.name}`, newFileName: file.name, newBytes: buf });
      staged.push({ fileName: file.name, kind: 'dependency', bytes: buf });
      addedMods.push({
        id: file.name,
        fileName: file.name,
        relativePath: `mods/${file.name}`,
        modId: meta.modId !== 'unknown' ? meta.modId : file.name.replace(/\.jar$/i, '').toLowerCase(),
        name: meta.name || file.name,
        currentVersion: meta.version,
        loader: meta.loader !== 'unknown' ? meta.loader : env.loader,
        mcVersionHint: meta.mcVersionHint ?? env.mcVersion,
        authors: meta.authors,
        description: meta.description,
        homepageUrl: meta.homepageUrl,
        environment: meta.environment,
        fileSize: buf.byteLength,
        sha1,
        dependencies: meta.dependencies,
        embeddedMods: meta.embeddedMods,
        selected: false,
        updateStatus: 'pending',
      });
    }
    if (addedMods.length === 0) return;
    const addedIds = new Set(addedMods.map((m) => m.id.toLowerCase()));
    const mergedMods = [...mods.filter((m) => !addedIds.has(m.id.toLowerCase())), ...addedMods].sort((a, b) =>
      a.name.localeCompare(b.name, 'ru')
    );
    const nextFiles = mergeUpdatedPackFiles(packFiles, entries);
    setPackFiles(nextFiles);
    setMods(mergedMods);
    setDependencyIssues(analyzeLocalDependencies(mergedMods));
    appendStagedItems(staged);
    syncEnvCounts(mergedMods, nextFiles);
    setServerClassifications([]);
    setStatusBanner({
      type: 'success',
      text: `Добавлено локальных модов: ${addedMods.length}.`,
    });
  };

  // ===========================
  // Resource Packs Handlers
  // ===========================
  const handleAddLocalResourcePacks = async (fileList: File[]) => {
    if (!env || fileList.length === 0) return;
    const updates: Array<{ oldRelativePath: string; newFileName: string; newBytes: Uint8Array }> = [];
    const addedRps: ParsedResourcePack[] = [];
    const newlyStaged: StagedResourcePackItem[] = [];
    for (const file of fileList) {
      if (!file.name.toLowerCase().endsWith('.zip')) continue;
      const buf = new Uint8Array(await file.arrayBuffer());
      const [meta, sha1] = await Promise.all([parseResourcePackArchive(file.name, buf), computeSha1Hex(buf)]);
      updates.push({ oldRelativePath: `resourcepacks/${file.name}`, newFileName: file.name, newBytes: buf });
      newlyStaged.push({ fileName: file.name, kind: 'install', bytes: buf });
      addedRps.push({
        id: file.name,
        fileName: file.name,
        relativePath: `resourcepacks/${file.name}`,
        name: meta.name,
        description: meta.description,
        packFormat: meta.packFormat,
        mcVersionHint: meta.mcVersionHint,
        iconDataUrl: meta.iconDataUrl,
        fileSize: buf.byteLength,
        sha1,
        selected: false,
        updateStatus: 'pending',
      });
    }
    if (addedRps.length === 0) return;
    const addedIds = new Set(addedRps.map((p) => p.id.toLowerCase()));
    const nextRps = [...resourcePacks.filter((p) => !addedIds.has(p.id.toLowerCase())), ...addedRps].sort((a, b) =>
      a.name.localeCompare(b.name, 'ru')
    );
    const nextFiles = mergeUpdatedResourcePackFiles(packFiles, updates);
    setPackFiles(nextFiles);
    setResourcePacks(nextRps);
    setStagedResourcePacks((prev) => {
      const m = new Map(prev.map((s) => [s.fileName.toLowerCase(), s]));
      for (const s of newlyStaged) m.set(s.fileName.toLowerCase(), s);
      return Array.from(m.values());
    });
    syncEnvCounts(mods, nextFiles, nextRps);
    setStatusBanner({
      type: 'success',
      text: `Добавлено ресурспаков: ${addedRps.length}.`,
    });
  };

  const handleCheckResourcePackUpdates = async () => {
    if (!env || resourcePacks.length === 0) return;
    setIsCheckingRpUpdates(true);
    setStatusBanner(null);
    setResourcePacks((prev) => prev.map((p) => ({ ...p, updateStatus: 'checking', updateError: undefined })));
    try {
      const res = await fetch('/api/resourcepacks/check-updates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mcVersion: env.mcVersion,
          packs: resourcePacks.map((p) => ({
            id: p.id,
            fileName: p.fileName,
            name: p.name,
            sha1: p.sha1,
          })),
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        results: Record<
          string,
          {
            status: 'update_available' | 'up_to_date' | 'not_found' | 'error';
            match?: ResourcePackUpdateMatch;
            installedDatePublished?: string;
            installedProjectUrl?: string;
            error?: string;
          }
        >;
      };
      const found = Object.values(data.results).filter((r) => r.status === 'update_available').length;
      setResourcePacks((prev) =>
        prev.map((p) => {
          const item = data.results[p.id];
          if (!item) return { ...p, updateStatus: 'not_found' };
          return {
            ...p,
            updateStatus: item.status,
            updateInfo: item.match,
            installedDatePublished: item.installedDatePublished ?? p.installedDatePublished,
            homepageUrl: p.homepageUrl ?? item.installedProjectUrl ?? item.match?.projectUrl,
            updateError: item.error,
            selected: item.status === 'update_available',
          };
        })
      );
      setStatusBanner({
        type: 'success',
        text:
          found > 0
            ? `Проверка ресурспаков завершена: найдено обновлений — ${found}.`
            : 'Проверка ресурспаков завершена: все найденные пакеты актуальны.',
      });
    } catch (err) {
      setStatusBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Ошибка проверки обновлений ресурспаков.',
      });
    } finally {
      setIsCheckingRpUpdates(false);
    }
  };

  const handleInstallResourcePackMatch = async (match: ResourcePackUpdateMatch, replacePack?: ParsedResourcePack) => {
    if (!env) return;
    const fileName = match.latestFileName || `${match.projectTitle.replace(/[^a-zA-Z0-9._-]+/g, '_')}.zip`;
    const dlRes = await fetch(
      `/api/download-resourcepack?url=${encodeURIComponent(match.downloadUrl)}&filename=${encodeURIComponent(fileName)}`
    );
    if (!dlRes.ok) {
      const errBody = (await dlRes.json().catch(() => null)) as { error?: string } | null;
      throw new Error(errBody?.error || `HTTP ${dlRes.status}`);
    }
    const buf = new Uint8Array(await dlRes.arrayBuffer());
    const [meta, sha1] = await Promise.all([parseResourcePackArchive(fileName, buf), computeSha1Hex(buf)]);
    const newPack: ParsedResourcePack = {
      id: fileName,
      fileName,
      relativePath: `resourcepacks/${fileName}`,
      name: meta.name || match.projectTitle,
      description: meta.description,
      packFormat: meta.packFormat,
      mcVersionHint: meta.mcVersionHint ?? env.mcVersion,
      iconDataUrl: meta.iconDataUrl,
      installedDatePublished: match.datePublished,
      homepageUrl: match.projectUrl,
      fileSize: buf.byteLength,
      sha1,
      selected: false,
      updateStatus: replacePack ? 'updated' : 'up_to_date',
      updateInfo: match,
    };
    const nextFiles = mergeUpdatedResourcePackFiles(packFiles, [
      { oldRelativePath: replacePack?.relativePath ?? '', newFileName: fileName, newBytes: buf },
    ]);
    const nextRps = [
      ...resourcePacks.filter((p) => p.id !== replacePack?.id && p.id.toLowerCase() !== fileName.toLowerCase()),
      newPack,
    ].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    setPackFiles(nextFiles);
    setResourcePacks(nextRps);
    setStagedResourcePacks((prev) => {
      const m = new Map(prev.map((s) => [s.fileName.toLowerCase(), s]));
      if (replacePack) m.delete(replacePack.fileName.toLowerCase());
      m.set(fileName.toLowerCase(), { fileName, kind: replacePack ? 'update' : 'install', bytes: buf });
      return Array.from(m.values());
    });
    syncEnvCounts(mods, nextFiles, nextRps);
  };

  const handleApplySelectedRpUpdates = async () => {
    const targets = resourcePacks.filter((p) => p.selected && p.updateStatus === 'update_available' && p.updateInfo);
    if (targets.length === 0) return;
    setIsApplyingRpUpdates(true);
    setStatusBanner(null);
    let okCount = 0;
    let failCount = 0;
    for (const rp of targets) {
      try {
        await handleInstallResourcePackMatch(rp.updateInfo!, rp);
        okCount++;
      } catch {
        failCount++;
      }
    }
    setIsApplyingRpUpdates(false);
    setStatusBanner({
      type: okCount > 0 ? 'success' : 'error',
      text:
        okCount > 0
          ? `Обновлено ресурспаков: ${okCount}${failCount ? ` (ошибок: ${failCount})` : ''}.`
          : 'Не удалось обновить выбранные ресурспаки.',
    });
  };

  const handleConfirmDeleteRp = () => {
    const target = resourcePacks.find((p) => p.id === pendingDeleteRpId);
    if (!target) return;
    setIsDeletingRp(true);
    const nextRps = resourcePacks.filter((p) => p.id !== target.id);
    const nextFiles = removeResourcePacksFromPackFiles(packFiles, [target.relativePath]);
    setResourcePacks(nextRps);
    setPackFiles(nextFiles);
    setStagedResourcePacks((prev) => prev.filter((s) => s.fileName.toLowerCase() !== target.fileName.toLowerCase()));
    syncEnvCounts(mods, nextFiles, nextRps);
    setIsDeletingRp(false);
    setPendingDeleteRpId(null);
    setStatusBanner({
      type: 'success',
      text: `Ресурспак «${target.name}» удалён и исключён из будущих архивов.`,
    });
  };

  const handleDownloadFullResourcePacks = async () => {
    if (!env || resourcePacks.length === 0) return;
    setIsPackingResourcePacks(true);
    try {
      const { blob, fileCount } = await buildResourcePacksZipArchive(packFiles);
      const safeName = env.packName.replace(/[^a-zA-Z0-9._-]+/g, '_');
      triggerBlobDownload(blob, `${safeName}-resourcepacks.zip`);
      setStatusBanner({ type: 'success', text: `Архив ресурспаков (${fileCount} шт.) скачан.` });
    } catch (err) {
      setStatusBanner({ type: 'error', text: err instanceof Error ? err.message : 'Ошибка сборки ZIP.' });
    } finally {
      setIsPackingResourcePacks(false);
    }
  };

  const handleDownloadStagedResourcePacks = async () => {
    if (!env || stagedResourcePacks.length === 0) return;
    setIsPackingResourcePacks(true);
    try {
      const vFiles: VirtualPackFile[] = stagedResourcePacks.map((s) => ({
        relativePath: `resourcepacks/${s.fileName}`,
        size: s.bytes.byteLength,
        cachedBytes: s.bytes,
        getBytes: async () => s.bytes,
      }));
      const { blob, fileCount } = await buildResourcePacksZipArchive(vFiles);
      const safeName = env.packName.replace(/[^a-zA-Z0-9._-]+/g, '_');
      triggerBlobDownload(blob, `${safeName}-new-resourcepacks.zip`);
      setStatusBanner({ type: 'success', text: `Архив новых ресурспаков (${fileCount} шт.) скачан.` });
    } catch (err) {
      setStatusBanner({ type: 'error', text: err instanceof Error ? err.message : 'Ошибка сборки ZIP.' });
    } finally {
      setIsPackingResourcePacks(false);
    }
  };

  const handleWebSearchResourcePacks = async (queryOverride?: string) => {
    if (!env) return;
    const q = (queryOverride ?? rpWebSearchQuery).trim();
    if (!q) return;
    if (queryOverride !== undefined) setRpWebSearchQuery(queryOverride);
    setIsRpWebSearching(true);
    setRpWebSearchNote(null);
    try {
      const res = await fetch('/api/resourcepacks/web-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q, mcVersion: env.mcVersion }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        results?: WebResourcePackSearchResult[];
        externalSearchLinks?: ExternalSearchLink[];
        parsedSiteNote?: string;
      };
      setRpWebSearchResults(data.results ?? []);
      setRpWebSearchExternalLinks(data.externalSearchLinks ?? []);
      setRpWebSearchNote(data.parsedSiteNote ?? null);
    } catch (err) {
      setStatusBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Ошибка поиска ресурспаков.',
      });
    } finally {
      setIsRpWebSearching(false);
    }
  };

  const handleInspectRpInstall = async (query: string, url: string): Promise<ResourcePackInstallInspection> => {
    if (!env) throw new Error('Сначала выберите или создайте сборку.');
    const res = await fetch('/api/resourcepacks/inspect-install', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, url, mcVersion: env.mcVersion }),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(errBody?.error || `HTTP ${res.status}`);
    }
    return (await res.json()) as ResourcePackInstallInspection;
  };

  const handleInstallWebResourcePack = async (item: WebResourcePackSearchResult) => {
    if (!item.downloadUrl) return;
    setInstallingWebRpId(item.id);
    setStatusBanner(null);
    try {
      await handleInstallResourcePackMatch({
        source: item.source === 'curseforge' ? 'curseforge' : item.source === 'modrinth' ? 'modrinth' : 'unknown',
        projectId: item.id,
        projectTitle: item.title,
        projectUrl: item.projectUrl,
        iconUrl: item.iconUrl,
        latestVersionNumber: item.versionNumber || 'latest',
        latestVersionId: item.id,
        latestFileName: item.fileName || `${item.title.replace(/[^a-zA-Z0-9._-]+/g, '_')}.zip`,
        latestFileSize: item.fileSize || 0,
        downloadUrl: item.downloadUrl,
        datePublished: item.datePublished || new Date().toISOString(),
        gameVersions: item.gameVersions ?? [],
        matchedBy: 'name_search',
      });
      setStatusBanner({
        type: 'success',
        text: `Ресурспак «${item.title}» добавлен в сборку.`,
      });
    } catch (err) {
      setStatusBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Не удалось скачать ресурспак.',
      });
    } finally {
      setInstallingWebRpId(null);
    }
  };

  // ===========================
  // Server Pack Handlers
  // ===========================
  const handleClassifyServerMods = async () => {
    if (!env || mods.length === 0) return;
    setIsClassifyingServer(true);
    setStatusBanner(null);
    try {
      const res = await fetch('/api/serverpack/classify-mods', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mcVersion: env.mcVersion,
          loader: env.loader === 'unknown' ? 'neoforge' : env.loader,
          mods: mods.map((m) => ({
            id: m.id,
            fileName: m.fileName,
            modId: m.modId,
            name: m.name,
            currentVersion: m.currentVersion,
            fileSize: m.fileSize,
            sha1: m.sha1,
            environment: m.environment,
            homepageUrl: m.homepageUrl,
          })),
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { classifications?: ServerModClassification[] };
      const list = Array.isArray(data.classifications) ? data.classifications : [];
      setServerClassifications(list);
      const clientCount = list.filter((c) => c.side === 'client_only').length;
      const keepCount = list.filter((c) => c.include).length;
      setStatusBanner({
        type: 'success',
        text: `Анализ завершён: для сервера выбрано ${keepCount} модов, автоматически исключено клиентских — ${clientCount}. Проверьте список и нажмите «Да, собрать серверный ZIP».`,
      });
    } catch (err) {
      setStatusBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Ошибка проверки стороны модов.',
      });
    } finally {
      setIsClassifyingServer(false);
    }
  };

  const handleBuildServerZip = async () => {
    if (!env || serverClassifications.length === 0) return;
    setIsBuildingServerZip(true);
    setServerBuildProgress(0);
    setServerBuildCurrentFile('Подготовка серверной сборки...');
    setStatusBanner(null);
    try {
      const { blob, fileCount } = await buildServerPackZipArchive({
        packName: env.packName,
        mcVersion: env.mcVersion,
        loader: env.loader,
        loaderVersion: env.loaderVersion,
        files: packFiles,
        classifications: serverClassifications,
        includeConfig: serverIncludeConfig,
        includeScripts: serverIncludeScripts,
        onProgress: (pct, f) => {
          setServerBuildProgress(pct);
          setServerBuildCurrentFile(f);
        },
      });
      const safeName = env.packName.replace(/[^a-zA-Z0-9._-]+/g, '_');
      const archiveName = `${safeName}-server-${env.mcVersion}.zip`;
      triggerBlobDownload(blob, archiveName);
      setStatusBanner({
        type: 'success',
        text: `Серверная сборка ${archiveName} собрана (${fileCount} файлов + SERVER_README.txt и start-server.bat).`,
      });
    } catch (err) {
      setStatusBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Не удалось собрать серверный ZIP-архив.',
      });
    } finally {
      setIsBuildingServerZip(false);
    }
  };

  const updatesCount = mods.filter((m) => m.updateStatus === 'update_available').length;
  const rpUpdatesCount = resourcePacks.filter((p) => p.updateStatus === 'update_available').length;
  const totalIssuesCount = dependencyIssues.length + dateWarnings.length;

  const handleSelectTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    setStatusBanner(null);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen flex bg-[#0C1015] text-slate-100">
      <input
        ref={directoryInputRef}
        type="file"
        className="hidden"
        onChange={handleFileInputChange}
        {...({ webkitdirectory: '', directory: '', multiple: true } as Record<string, unknown>)}
      />

      <Sidebar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        env={env}
        modsCount={mods.length}
        resourcePacksCount={resourcePacks.length}
        resourcePackUpdatesCount={rpUpdatesCount}
        updatesCount={updatesCount}
        issuesCount={totalIssuesCount}
        migrationReadyCount={migrationSummary?.readyCount ?? 0}
        stagedCount={stagedSummary.totalStagedCount + stagedResourcePacks.length}
        backupsCount={backups.length}
        curseforgeConfigured={curseforgeConfigured}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 border-b border-slate-800/80 bg-[#0F141B] px-4 sm:px-6 flex items-center justify-between gap-6 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label={t('header.openMenu')}
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden rounded-lg p-1.5 text-slate-300 hover:bg-slate-800"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <div className="flex items-center gap-2 lg:hidden">
              <FolderSync className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
              <span className="font-display font-semibold text-slate-100 whitespace-nowrap">Kast-Pack</span>
            </div>
            <div className="hidden lg:flex items-center gap-2 text-sm text-slate-400 truncate">
              <span>{t('header.breadcrumbRoot')}</span>
              <span aria-hidden="true">/</span>
              <span className="text-slate-100 font-medium truncate">
                {env ? env.packName : t('header.chooseFolderCrumb')}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handlePickDirectoryInput}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/70 px-3.5 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              <FolderOpen className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
              {env ? t('header.changeFolder') : t('header.pickFolder')}
            </button>
          </div>
        </header>

        {mobileMenuOpen && (
          <nav
            aria-label={t('nav.mobileAria')}
            className="lg:hidden border-b border-slate-800 bg-[#0F141B] px-4 py-2 flex flex-wrap gap-1.5"
          >
            {(
              [
                { id: 'overview', label: t('nav.overviewShort') },
                { id: 'create', label: t('nav.create') },
                { id: 'mods', label: `${t('nav.mods')} (${mods.length})` },
                { id: 'resourcepacks', label: `${t('nav.resourcepacks')} (${resourcePacks.length})` },
                { id: 'serverpack', label: t('nav.serverpackShort') },
                { id: 'migration', label: t('nav.migrationShort') },
                { id: 'backups', label: `${t('nav.backupsShort')} (${backups.length})` },
                { id: 'settings', label: t('nav.settings') },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTab(item.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                  activeTab === item.id
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40'
                    : 'text-slate-300 bg-slate-800/60'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>
        )}

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1320px] w-full mx-auto space-y-6">
          {statusBanner && (
            <div
              role="status"
              className={`rounded-xl border px-4 py-3 text-sm flex items-center justify-between gap-4 ${
                statusBanner.type === 'success'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                  : 'border-red-500/30 bg-red-500/10 text-red-200'
              }`}
            >
              <span>{statusBanner.text}</span>
              <button
                type="button"
                aria-label={t('common.hideNotice')}
                onClick={() => setStatusBanner(null)}
                className="text-xs opacity-75 hover:opacity-100 shrink-0"
              >
                {t('common.close')}
              </button>
            </div>
          )}

          {activeTab === 'settings' ? (
            <SettingsPanel />
          ) : activeTab === 'create' ? (
            <CreatePackPanel
              availableMcVersions={mergedMcVersions}
              onPackCreated={handlePackCreated}
              onGoToMods={() => handleSelectTab('mods')}
              onGoToResourcePacks={() => handleSelectTab('resourcepacks')}
              onDownloadFullPackZip={handleCreateBackup}
              isPackingFullPack={isBackingUp}
            />
          ) : !env ? (
            <EmptyPackState
              selectedPresetId={selectedPresetId}
              onChangePreset={setSelectedPresetId}
              onPickDirectoryInput={handlePickDirectoryInput}
              onOpenCreatePack={() => handleSelectTab('create')}
              onLoadDemo={handleLoadDemo}
              isLoading={isLoadingPack}
              loadNotice={loadNotice}
            />
          ) : activeTab === 'overview' ? (
            <OverviewBackupPanel
              env={env}
              mods={mods}
              availableMcVersions={mergedMcVersions}
              onOverrideEnv={handleOverrideEnv}
              onCreateBackup={handleCreateBackup}
              isBackingUp={isBackingUp}
              backupProgress={backupProgress}
              backupCurrentFile={backupCurrentFile}
              onGoToModsAndCheck={() => {
                setActiveTab('mods');
                if (mods.every((m) => m.updateStatus === 'pending')) {
                  handleCheckUpdates();
                }
              }}
              onGoToResourcePacks={() => handleSelectTab('resourcepacks')}
              onGoToServerPack={() => handleSelectTab('serverpack')}
              onGoToMigration={() => setActiveTab('migration')}
              onExportCsv={handleExportCsv}
              onExportMarkdown={handleExportMarkdown}
              stagedSummary={stagedSummary}
              isPackingFullMods={isPackingFullMods}
              onDownloadFullModsFolder={handleDownloadFullModsFolder}
              onDownloadStagedOnlyBundle={handleDownloadStagedOnlyBundle}
            />
          ) : activeTab === 'mods' ? (
            <ModsTablePanel
              env={env}
              mods={mods}
              dependencyIssues={dependencyIssues}
              dateWarnings={dateWarnings}
              isChecking={isCheckingUpdates}
              isApplying={isApplyingUpdates}
              applyProgress={applyProgress}
              stagedSummary={stagedSummary}
              isPackingFullMods={isPackingFullMods}
              onDownloadFullModsFolder={handleDownloadFullModsFolder}
              onDownloadStagedOnlyBundle={handleDownloadStagedOnlyBundle}
              onCheckUpdates={handleCheckUpdates}
              onToggleSelect={handleToggleSelect}
              onSelectAllUpdates={handleSelectAllUpdates}
              onApplySelectedUpdates={handleApplySelectedUpdates}
              onDownloadSingleMod={handleDownloadSingleMod}
              onRequestDeleteMod={setPendingDeleteModId}
              onOpenInstallModal={() => setIsInstallModalOpen(true)}
              onAddLocalModFiles={handleAddLocalModFiles}
              isResolvingDeps={isResolvingDeps}
              isInstallingDeps={isInstallingDeps}
              installDepsProgress={installDepsProgress}
              onResolveDependencies={handleResolveDependencies}
              onToggleIssueSelect={handleToggleIssueSelect}
              onInstallSelectedDeps={handleInstallSelectedDependencies}
              webSearchQuery={webSearchQuery}
              onChangeWebSearchQuery={setWebSearchQuery}
              onWebSearch={handleWebSearch}
              isWebSearching={isWebSearching}
              webSearchResults={webSearchResults}
              webSearchExternalLinks={webSearchExternalLinks}
              webSearchNote={webSearchNote}
              installingWebModId={installingWebModId}
              onInstallWebMod={handleInstallWebMod}
              onExportCsv={handleExportCsv}
              onExportMarkdown={handleExportMarkdown}
              onExportJson={handleExportJson}
            />
          ) : activeTab === 'resourcepacks' ? (
            <ResourcePacksPanel
              env={env}
              packs={resourcePacks}
              stagedPacks={stagedResourcePacks}
              isChecking={isCheckingRpUpdates}
              isApplying={isApplyingRpUpdates}
              isPacking={isPackingResourcePacks}
              onCheckUpdates={handleCheckResourcePackUpdates}
              onToggleSelect={(id) =>
                setResourcePacks((prev) => prev.map((p) => (p.id === id ? { ...p, selected: !p.selected } : p)))
              }
              onSelectAllUpdates={(checked) =>
                setResourcePacks((prev) =>
                  prev.map((p) => (p.updateStatus === 'update_available' ? { ...p, selected: checked } : p))
                )
              }
              onApplySelectedUpdates={handleApplySelectedRpUpdates}
              onDownloadSingle={(rp) => {
                if (!rp.updateInfo?.downloadUrl) return;
                const url = `/api/download-resourcepack?url=${encodeURIComponent(
                  rp.updateInfo.downloadUrl
                )}&filename=${encodeURIComponent(rp.updateInfo.latestFileName)}`;
                const a = document.createElement('a');
                a.href = url;
                a.download = rp.updateInfo.latestFileName;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
              }}
              onDownloadFullArchive={handleDownloadFullResourcePacks}
              onDownloadStagedArchive={handleDownloadStagedResourcePacks}
              onRequestDelete={setPendingDeleteRpId}
              onOpenInstallModal={() => setIsRpInstallModalOpen(true)}
              onAddLocalFiles={handleAddLocalResourcePacks}
              webSearchQuery={rpWebSearchQuery}
              onChangeWebSearchQuery={setRpWebSearchQuery}
              onWebSearch={handleWebSearchResourcePacks}
              isWebSearching={isRpWebSearching}
              webSearchResults={rpWebSearchResults}
              webSearchExternalLinks={rpWebSearchExternalLinks}
              webSearchNote={rpWebSearchNote}
              installingWebId={installingWebRpId}
              onInstallWebPack={handleInstallWebResourcePack}
              onExportCsv={() =>
                triggerTextDownload(
                  exportResourcePacksToCsv(resourcePacks),
                  `${env.packName}-resourcepacks.csv`,
                  'text/csv;charset=utf-8'
                )
              }
              onExportMarkdown={() =>
                triggerTextDownload(
                  exportResourcePacksToMarkdown(resourcePacks, env),
                  `${env.packName}-resourcepacks.md`,
                  'text/markdown;charset=utf-8'
                )
              }
              onExportJson={() =>
                triggerTextDownload(
                  JSON.stringify({ environment: env, resourcePacks }, null, 2),
                  `${env.packName}-resourcepacks.json`,
                  'application/json;charset=utf-8'
                )
              }
            />
          ) : activeTab === 'serverpack' ? (
            <ServerPackPanel
              env={env}
              modsCount={mods.length}
              classifications={serverClassifications}
              isClassifying={isClassifyingServer}
              isBuildingZip={isBuildingServerZip}
              buildProgress={serverBuildProgress}
              buildCurrentFile={serverBuildCurrentFile}
              includeConfig={serverIncludeConfig}
              includeScripts={serverIncludeScripts}
              onToggleIncludeConfig={setServerIncludeConfig}
              onToggleIncludeScripts={setServerIncludeScripts}
              onClassifyMods={handleClassifyServerMods}
              onToggleModInclude={(id) =>
                setServerClassifications((prev) =>
                  prev.map((c) => (c.id === id ? { ...c, include: !c.include } : c))
                )
              }
              onSelectCategory={(mode) =>
                setServerClassifications((prev) =>
                  prev.map((c) => ({
                    ...c,
                    include: mode === 'all' ? true : mode === 'none' ? false : c.side !== 'client_only',
                  }))
                )
              }
              onBuildServerZip={handleBuildServerZip}
            />
          ) : activeTab === 'migration' ? (
            <MigrationPanel
              env={env}
              mods={mods}
              availableMcVersions={mergedMcVersions}
              targetMcVersion={targetMcVersion}
              targetLoader={targetLoader}
              onChangeTargetMcVersion={setTargetMcVersion}
              onChangeTargetLoader={setTargetLoader}
              onCheckMigration={handleCheckMigration}
              isCheckingMigration={isCheckingMigration}
              migrationSummary={migrationSummary}
              migrationResults={migrationResults}
              selectedIds={selectedMigrationIds}
              includeReadyDeps={includeReadyDeps}
              onToggleIncludeReadyDeps={setIncludeReadyDeps}
              onToggleSelect={handleToggleMigrationSelect}
              onSelectAllReady={handleSelectAllReadyMigration}
              onAddSelectedToArchive={handleAddMigrationToArchive}
              isApplyingMigration={isApplyingMigration}
              applyProgress={migrationApplyProgress}
              stagedSummary={stagedSummary}
              isPackingFullMods={isPackingFullMods}
              onDownloadFullModsFolder={handleDownloadFullModsFolder}
              onDownloadStagedOnlyBundle={handleDownloadStagedOnlyBundle}
            />
          ) : (
            <BackupsHistoryPanel
              backups={backups}
              onCreateBackupNow={handleCreateBackup}
              isBackingUp={isBackingUp}
            />
          )}
        </main>
      </div>

      <ModDeleteModal
        plan={pendingDeletePlan}
        isDeleting={isDeletingMod}
        onCancel={() => {
          if (!isDeletingMod) setPendingDeleteModId(null);
        }}
        onConfirm={handleConfirmDeleteMod}
      />

      <ResourcePackDeleteModal
        pack={resourcePacks.find((p) => p.id === pendingDeleteRpId) ?? null}
        isDeleting={isDeletingRp}
        onCancel={() => {
          if (!isDeletingRp) setPendingDeleteRpId(null);
        }}
        onConfirm={handleConfirmDeleteRp}
      />

      {env && (
        <>
          <ModInstallModal
            open={isInstallModalOpen}
            env={env}
            onClose={() => setIsInstallModalOpen(false)}
            onInspect={handleInspectModInstall}
            onConfirmInstall={handleConfirmModInstall}
          />
          <ResourcePackInstallModal
            open={isRpInstallModalOpen}
            env={env}
            onClose={() => setIsRpInstallModalOpen(false)}
            onInspect={handleInspectRpInstall}
            onConfirmInstall={async (match) => {
              await handleInstallResourcePackMatch(match);
              setStatusBanner({
                type: 'success',
                text: `Ресурспак «${match.projectTitle}» скачан и добавлен в сборку.`,
              });
            }}
          />
        </>
      )}
    </div>
  );
}
