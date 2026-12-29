import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'path';
import {
  isUpdateAvailable,
  normalizeVersionCore,
  parseJarMetadata,
  satisfiesVersionRange,
} from './src/utils/modParser.ts';
import {
  buildCurseForgeCdnUrl,
  buildExternalSearchLinks,
  compactNormalize,
  isRelevantWebHit,
  isSafePublicHttpsUrl,
  parseExternalModUrl,
  scoreCatalogMatch,
} from './src/utils/webModSources.ts';
import {
  evaluateModMigrationStatus,
  mergeMcVersionLists,
  summarizeMigrationResults,
} from './src/utils/migrationLogic.ts';
import type {
  DependencyIssueKind,
  InstallDependencyPlanItem,
  InstallInspectionResult,
  MigrationDependencyCheck,
  MigrationModResult,
  ModLoader,
  ModUpdateMatch,
  WebModSearchResult,
} from './src/types/modpack.ts';

const PORT = Number(process.env.PORT || 3000);
const MODRINTH_API = 'https://api.modrinth.com/v2';
const CURSEFORGE_API = 'https://api.curseforge.com/v1';
const CURSETOOLS_API = 'https://api.curse.tools/v1';
const CURSEFORGE_WEB_API = 'https://www.curseforge.com/api/v1';
const CFWIDGET_API = 'https://api.cfwidget.com/minecraft/mc-mods';
const USER_AGENT = 'KastPack-ModpackUpdater/1.0 (https://kast-pack.ai.studio)';
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const ALLOWED_DOWNLOAD_HOSTS = new Set([
  'cdn.modrinth.com',
  'edge.forgecdn.net',
  'mediafilez.forgecdn.net',
  'www.curseforge.com',
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
]);

interface CheckModInput {
  id: string;
  fileName: string;
  modId: string;
  name: string;
  currentVersion: string;
  sha1: string;
  sha512?: string;
}

interface ModrinthVersionFile {
  hashes?: { sha1?: string; sha512?: string };
  url: string;
  filename: string;
  primary: boolean;
  size: number;
}

interface ModrinthVersion {
  id: string;
  project_id: string;
  name: string;
  version_number: string;
  version_type: 'release' | 'beta' | 'alpha';
  date_published: string;
  changelog?: string;
  game_versions: string[];
  loaders: string[];
  files: ModrinthVersionFile[];
  dependencies?: Array<{
    version_id?: string | null;
    project_id?: string | null;
    file_name?: string | null;
    dependency_type: 'required' | 'optional' | 'incompatible' | 'embedded';
  }>;
}

interface ModrinthSearchHit {
  project_id: string;
  slug: string;
  title: string;
  description: string;
}

const MOD_ID_SLUG_ALIASES: Record<string, string> = {
  xaerominimap: 'xaeros-minimap',
  xaeroworldmap: 'xaeros-world-map',
  'cloth-config': 'cloth-config',
  cloth_config: 'cloth-config',
  appliedenergistics2: 'ae2',
  ae2: 'ae2',
  iris: 'iris',
  sodium: 'sodium',
  lithium: 'lithium',
  jei: 'jei',
  jade: 'jade',
  appleskin: 'appleskin',
  modmenu: 'modmenu',
  'fabric-api': 'fabric-api',
  fabric: 'fabric-api',
  ferritecore: 'ferrite-core',
  waystones: 'waystones',
  balm: 'balm',
  curios: 'curios',
  mezz_config: 'mezzconfig',
  mezzconfig: 'mezzconfig',
  bits_n_bobs: 'create-bits-n-bobs',
  struts: 'strut-your-stuff',
  azimuth: 'azimuth-api',
  aci: 'advanced-core-info',
  ali: 'advanced-loot-info',
  foundation: 'lets-do-foundation',
  camping: 'lets-do-camping',
  forgematica: 'forgematica',
  malilib: 'malilib',
  mafglib: 'mafglib',
  twilightforest: 'the-twilight-forest',
  alexscaves: 'alexs-caves',
  alexsmobs: 'alexs-mobs',
  citadel: 'citadel',
};

function normalizeSlugCandidate(modId: string, name: string): string[] {
  const candidates = new Set<string>();
  const lowerId = modId.toLowerCase().trim();
  if (MOD_ID_SLUG_ALIASES[lowerId]) {
    candidates.add(MOD_ID_SLUG_ALIASES[lowerId]);
  }
  if (lowerId && lowerId !== 'unknown') {
    candidates.add(lowerId);
    candidates.add(lowerId.replace(/_/g, '-'));
    candidates.add(lowerId.replace(/[_-]+/g, ''));
  }
  const cleanNameSlug = name
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  if (cleanNameSlug) {
    candidates.add(cleanNameSlug);
  }
  return Array.from(candidates);
}

function scoreSearchHit(hit: ModrinthSearchHit, modId: string, name: string, aliases: string[]): number {
  return scoreCatalogMatch(hit.slug, hit.title, modId, name, aliases);
}

function isAuxiliaryJar(filename: string): boolean {
  const lower = filename.toLowerCase();
  return (
    lower.endsWith('-sources.jar') ||
    lower.endsWith('-javadoc.jar') ||
    lower.endsWith('-dev.jar') ||
    lower.endsWith('-dev-preshadow.jar') ||
    lower.endsWith('-api.jar')
  );
}

function pickPrimaryFile(version: ModrinthVersion): ModrinthVersionFile | undefined {
  const runnable = version.files.filter(
    (f) => f.filename.toLowerCase().endsWith('.jar') && !isAuxiliaryJar(f.filename)
  );
  return (
    runnable.find((f) => f.primary) ??
    runnable[0] ??
    version.files.find((f) => f.primary) ??
    version.files[0]
  );
}

function pickBestVersion(
  versions: ModrinthVersion[],
  requiredRange?: string,
  excludeIncompatible = false
): ModrinthVersion | undefined {
  if (!versions.length) return undefined;
  let candidates = versions;

  if (requiredRange && requiredRange.trim() && requiredRange.trim() !== '*') {
    const filtered = versions.filter((v) => {
      const matchesRaw = satisfiesVersionRange(v.version_number, requiredRange);
      const matchesCore = satisfiesVersionRange(normalizeVersionCore(v.version_number), requiredRange);
      const inRange = matchesRaw || matchesCore;
      return excludeIncompatible ? !inRange : inRange;
    });
    if (filtered.length > 0) {
      candidates = filtered;
    } else if (excludeIncompatible) {
      return undefined;
    }
  }

  const sorted = [...candidates].sort(
    (a, b) => new Date(b.date_published).getTime() - new Date(a.date_published).getTime()
  );
  return sorted.find((v) => v.version_type === 'release') ?? sorted[0];
}

function extractRequiredProjectIds(version: ModrinthVersion): string[] {
  return (version.dependencies ?? [])
    .filter((d) => d.dependency_type === 'required' && typeof d.project_id === 'string' && d.project_id)
    .map((d) => d.project_id as string);
}

async function fetchModrinthJson<T>(urlPath: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${MODRINTH_API}${urlPath}`, {
    ...init,
    headers: {
      'User-Agent': USER_AGENT,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    throw new Error(`Modrinth API ${res.status}: ${res.statusText}`);
  }
  return res.json() as Promise<T>;
}

function getCurseForgeLoaderId(loader: ModLoader): number | undefined {
  switch (loader) {
    case 'forge':
      return 1;
    case 'fabric':
      return 4;
    case 'quilt':
      return 5;
    case 'neoforge':
      return 6;
    default:
      return undefined;
  }
}

interface CurseForgeModItem {
  id: number;
  slug: string;
  name: string;
  summary?: string;
  downloadCount?: number;
  links?: { websiteUrl?: string };
}

interface CurseForgeFileItem {
  id: number;
  displayName?: string;
  fileName: string;
  fileDate?: string;
  dateCreated?: string;
  fileLength: number;
  releaseType: number;
  downloadUrl?: string | null;
  gameVersions?: string[];
  hashes?: Array<{ value: string; algo: number }>;
  dependencies?: Array<{ modId: number; relationType: number }>;
}

async function fetchCurseForgeApiJson<T>(urlPath: string, apiKey?: string, init?: RequestInit): Promise<T | null> {
  if (apiKey) {
    try {
      const res = await fetch(`${CURSEFORGE_API}${urlPath}`, {
        ...init,
        headers: {
          'x-api-key': apiKey,
          Accept: 'application/json',
          'Content-Type': 'application/json',
          ...(init?.headers ?? {}),
        },
        signal: AbortSignal.timeout(5500),
      });
      if (res.ok) return (await res.json()) as T;
    } catch {
      // fall through to public CurseTools mirror
    }
  }
  try {
    const res = await fetch(`${CURSETOOLS_API}${urlPath}`, {
      ...init,
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) return (await res.json()) as T;
  } catch {
    // ignore mirror error
  }
  return null;
}

async function searchCurseForgeProjects(
  query: string,
  slugCandidates: string[],
  mcVersion: string,
  loader: ModLoader,
  apiKey?: string,
  strictVersionFilter = false
): Promise<CurseForgeModItem[]> {
  const found = new Map<number, CurseForgeModItem>();
  const loaderType = getCurseForgeLoaderId(loader);
  const cleanQuery = query.trim();

  const tasks: Array<Promise<void>> = [];

  for (const slug of slugCandidates.slice(0, 2)) {
    tasks.push(
      (async () => {
        const params = new URLSearchParams({ gameId: '432', classId: '6', slug });
        const payload = await fetchCurseForgeApiJson<{ data?: CurseForgeModItem[] }>(
          `/mods/search?${params.toString()}`,
          apiKey
        );
        for (const item of payload?.data ?? []) {
          if (item?.id && !found.has(item.id)) found.set(item.id, item);
        }
      })()
    );
  }

  if (cleanQuery) {
    tasks.push(
      (async () => {
        const params = new URLSearchParams({
          gameId: '432',
          classId: '6',
          searchFilter: cleanQuery,
          sortField: '2',
          sortOrder: 'desc',
          pageSize: '8',
        });
        if (strictVersionFilter && mcVersion) {
          params.set('gameVersion', mcVersion);
          if (loaderType) params.set('modLoaderType', String(loaderType));
        }
        const payload = await fetchCurseForgeApiJson<{ data?: CurseForgeModItem[] }>(
          `/mods/search?${params.toString()}`,
          apiKey
        );
        for (const item of payload?.data ?? []) {
          if (item?.id && !found.has(item.id)) found.set(item.id, item);
        }
      })()
    );
  }

  await Promise.all(tasks);

  // If strict version/loader filter returned 0 hits, retry unfiltered search so popular mods with adjacent versions still show up
  if (found.size === 0 && strictVersionFilter && cleanQuery) {
    const params = new URLSearchParams({
      gameId: '432',
      classId: '6',
      searchFilter: cleanQuery,
      sortField: '2',
      sortOrder: 'desc',
      pageSize: '8',
    });
    const payload = await fetchCurseForgeApiJson<{ data?: CurseForgeModItem[] }>(
      `/mods/search?${params.toString()}`,
      apiKey
    );
    for (const item of payload?.data ?? []) {
      if (item?.id && !found.has(item.id)) found.set(item.id, item);
    }
  }

  const list = Array.from(found.values());
  const targetId = slugCandidates[0] || cleanQuery;
  list.sort((a, b) => {
    const sB = scoreCatalogMatch(b.slug, b.name, targetId, cleanQuery, slugCandidates);
    const sA = scoreCatalogMatch(a.slug, a.name, targetId, cleanQuery, slugCandidates);
    if (sB !== sA) return sB - sA;
    return (b.downloadCount ?? 0) - (a.downloadCount ?? 0);
  });
  return list;
}

function cfFileMatchesTarget(
  file: CurseForgeFileItem,
  mcVersion: string,
  loader: ModLoader,
  requiredRange?: string,
  excludeIncompatible = false
): boolean {
  if (!file.fileName || isAuxiliaryJar(file.fileName)) return false;
  const gvs = (file.gameVersions ?? []).map((v) => v.toLowerCase());
  const hasMc = mcVersion ? gvs.includes(mcVersion.toLowerCase()) : true;
  if (!hasMc) return false;

  const wantedLoaders: Record<ModLoader, string[]> = {
    fabric: ['fabric'],
    neoforge: ['neoforge'],
    forge: ['forge'],
    quilt: ['quilt', 'fabric'],
    unknown: ['neoforge', 'fabric', 'forge', 'quilt'],
  };
  const allowed = wantedLoaders[loader] ?? ['neoforge', 'fabric', 'forge'];
  const knownLoadersInFile = ['fabric', 'neoforge', 'forge', 'quilt'].filter((l) => gvs.includes(l));
  const hasLoader =
    knownLoadersInFile.length === 0
      ? allowed.some((wl) => file.fileName.toLowerCase().includes(wl)) || loader === 'unknown'
      : allowed.some((wl) => knownLoadersInFile.includes(wl));

  if (!hasLoader) return false;

  if (requiredRange && requiredRange.trim() && requiredRange.trim() !== '*') {
    const label = file.displayName || file.fileName;
    const inRange =
      satisfiesVersionRange(label, requiredRange) ||
      satisfiesVersionRange(normalizeVersionCore(label), requiredRange) ||
      satisfiesVersionRange(normalizeVersionCore(file.fileName), requiredRange);
    return excludeIncompatible ? !inRange : inRange;
  }
  return true;
}

async function fetchCurseForgeProjectMatch(
  project: CurseForgeModItem,
  mcVersion: string,
  loader: ModLoader,
  apiKey?: string,
  requiredRange?: string,
  excludeIncompatible = false,
  matchedBy: ModUpdateMatch['matchedBy'] = 'name_search',
  allowDifferentVersionFallback = false
): Promise<{ match: ModUpdateMatch; note?: string } | null> {
  const loaderType = getCurseForgeLoaderId(loader);
  const strictParams = new URLSearchParams({ gameVersion: mcVersion, pageSize: '15' });
  if (loaderType) strictParams.set('modLoaderType', String(loaderType));

  let filesPayload = await fetchCurseForgeApiJson<{ data?: CurseForgeFileItem[] }>(
    `/mods/${project.id}/files?${strictParams.toString()}`,
    apiKey
  );

  let files = (filesPayload?.data ?? []).filter((f) =>
    cfFileMatchesTarget(f, mcVersion, loader, requiredRange, excludeIncompatible)
  );

  // Fallback to direct CurseForge web v1 files endpoint (returns latest files across versions)
  if (files.length === 0) {
    try {
      const webRes = await fetch(`${CURSEFORGE_WEB_API}/mods/${project.id}/files?pageIndex=0&pageSize=25`, {
        headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' },
        signal: AbortSignal.timeout(5500),
      });
      if (webRes.ok) {
        const webJson = (await webRes.json()) as { data?: CurseForgeFileItem[] };
        const allFiles = webJson.data ?? [];
        files = allFiles.filter((f) =>
          cfFileMatchesTarget(f, mcVersion, loader, requiredRange, excludeIncompatible)
        );
        if (files.length === 0 && allowDifferentVersionFallback && allFiles.length > 0) {
          const fallbackFile =
            allFiles.find((f) => !isAuxiliaryJar(f.fileName) && f.releaseType === 1) ??
            allFiles.find((f) => !isAuxiliaryJar(f.fileName));
          if (fallbackFile) {
            const downloadUrl = fallbackFile.downloadUrl || buildCurseForgeCdnUrl(fallbackFile.id, fallbackFile.fileName);
            if (downloadUrl) {
              const sha1Hash = fallbackFile.hashes?.find((h) => h.algo === 1)?.value;
              const requiredCfIds = (fallbackFile.dependencies ?? [])
                .filter((d) => d.relationType === 3 && d.modId > 0)
                .map((d) => d.modId);
              return {
                note: `Другая версия: ${(fallbackFile.gameVersions ?? []).slice(0, 3).join(', ')}`,
                match: {
                  source: 'curseforge',
                  projectId: String(project.id),
                  projectSlug: project.slug,
                  projectTitle: project.name,
                  projectUrl: project.links?.websiteUrl ?? `https://www.curseforge.com/minecraft/mc-mods/${project.slug}`,
                  latestVersionNumber: fallbackFile.displayName || fallbackFile.fileName,
                  latestVersionId: String(fallbackFile.id),
                  latestFileName: fallbackFile.fileName,
                  latestFileSize: fallbackFile.fileLength || 0,
                  latestFileSha1: sha1Hash,
                  downloadUrl,
                  datePublished: fallbackFile.fileDate || fallbackFile.dateCreated || new Date().toISOString(),
                  gameVersions: fallbackFile.gameVersions ?? [],
                  loaders: [loader],
                  matchedBy,
                  requiredCurseForgeIds: requiredCfIds.length > 0 ? requiredCfIds : undefined,
                },
              };
            }
          }
        }
      }
    } catch {
      // ignore web files error
    }
  }

  if (files.length === 0) return null;

  const sorted = [...files].sort((a, b) => {
    const tA = new Date(a.fileDate || a.dateCreated || 0).getTime();
    const tB = new Date(b.fileDate || b.dateCreated || 0).getTime();
    return tB - tA;
  });
  const bestFile = sorted.find((f) => f.releaseType === 1) ?? sorted[0];
  if (!bestFile) return null;

  const downloadUrl = bestFile.downloadUrl || buildCurseForgeCdnUrl(bestFile.id, bestFile.fileName);
  if (!downloadUrl) return null;

  const sha1Hash = bestFile.hashes?.find((h) => h.algo === 1)?.value;
  const requiredCfIds = (bestFile.dependencies ?? [])
    .filter((d) => d.relationType === 3 && d.modId > 0)
    .map((d) => d.modId);

  return {
    match: {
      source: 'curseforge',
      projectId: String(project.id),
      projectSlug: project.slug,
      projectTitle: project.name,
      projectUrl: project.links?.websiteUrl ?? `https://www.curseforge.com/minecraft/mc-mods/${project.slug}`,
      latestVersionNumber: bestFile.displayName || bestFile.fileName,
      latestVersionId: String(bestFile.id),
      latestFileName: bestFile.fileName,
      latestFileSize: bestFile.fileLength || 0,
      latestFileSha1: sha1Hash,
      downloadUrl,
      datePublished: bestFile.fileDate || bestFile.dateCreated || new Date().toISOString(),
      gameVersions: bestFile.gameVersions ?? [mcVersion],
      loaders: [loader],
      matchedBy,
      requiredCurseForgeIds: requiredCfIds.length > 0 ? requiredCfIds : undefined,
    },
  };
}

async function fetchCurseForgeProjectsByIds(modIds: number[], apiKey?: string): Promise<CurseForgeModItem[]> {
  if (!modIds.length) return [];
  const res = await fetchCurseForgeApiJson<{ data?: CurseForgeModItem[] }>('/mods', apiKey, {
    method: 'POST',
    body: JSON.stringify({ modIds }),
  });
  return res?.data ?? [];
}

async function lookupCurseForgeMulti(
  modId: string,
  name: string,
  slugCandidates: string[],
  mcVersion: string,
  loader: ModLoader,
  apiKey?: string,
  requiredRange?: string,
  excludeIncompatible = false,
  minScore = 60
): Promise<ModUpdateMatch | null> {
  const queryText = name && name !== 'unknown' ? name : modId;
  const projects = await searchCurseForgeProjects(queryText, slugCandidates, mcVersion, loader, apiKey);

  for (const proj of projects.slice(0, 3)) {
    const score = scoreCatalogMatch(proj.slug, proj.name, modId, queryText, slugCandidates);
    if (score < minScore) continue;
    const resolved = await fetchCurseForgeProjectMatch(
      proj,
      mcVersion,
      loader,
      apiKey,
      requiredRange,
      excludeIncompatible,
      score >= 90 ? 'mod_id' : 'name_search',
      false
    );
    if (resolved?.match) {
      return resolved.match;
    }
  }

  return lookupCurseForgeWidget(slugCandidates, mcVersion, loader, requiredRange, excludeIncompatible);
}

interface CfWidgetFile {
  id: number;
  url: string;
  display: string;
  name: string;
  type: string;
  version: string;
  filesize: number;
  versions: string[];
  uploaded_at: string;
}

interface CfWidgetProject {
  id: number;
  title: string;
  summary?: string;
  urls?: { curseforge?: string };
  files?: CfWidgetFile[];
}

async function lookupCurseForgeWidget(
  slugCandidates: string[],
  mcVersion: string,
  loader: ModLoader,
  requiredRange?: string,
  excludeIncompatible = false
): Promise<ModUpdateMatch | null> {
  const loaderLabelMap: Record<ModLoader, string[]> = {
    fabric: ['fabric'],
    neoforge: ['neoforge'],
    forge: ['forge'],
    quilt: ['quilt', 'fabric'],
    unknown: ['neoforge', 'fabric', 'forge'],
  };
  const wantedLoaders = loaderLabelMap[loader] ?? ['neoforge', 'fabric', 'forge'];

  for (const slug of slugCandidates.slice(0, 3)) {
    try {
      const res = await fetch(`${CFWIDGET_API}/${encodeURIComponent(slug)}`, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) continue;
      const proj = (await res.json()) as CfWidgetProject;
      if (!proj?.id) continue;

      // If CFWidget returned project ID, also try live CurseForge files API first when widget files miss latest builds
      if (proj.files?.length) {
        const matching = proj.files.filter((f) => {
          const versLower = (f.versions ?? []).map((v) => v.toLowerCase());
          const hasMc = f.version === mcVersion || versLower.includes(mcVersion.toLowerCase());
          const hasLoader =
            wantedLoaders.some((wl) => versLower.includes(wl)) ||
            wantedLoaders.some((wl) => f.name.toLowerCase().includes(wl));
          if (!hasMc || !hasLoader) return false;
          if (requiredRange && requiredRange.trim() && requiredRange.trim() !== '*') {
            const inRange =
              satisfiesVersionRange(f.display, requiredRange) ||
              satisfiesVersionRange(normalizeVersionCore(f.display), requiredRange) ||
              satisfiesVersionRange(normalizeVersionCore(f.name), requiredRange);
            return excludeIncompatible ? !inRange : inRange;
          }
          return true;
        });

        const best = matching.find((f) => f.type === 'release') ?? matching[0];
        if (best) {
          const cdnUrl = buildCurseForgeCdnUrl(best.id, best.name);
          if (cdnUrl) {
            return {
              source: 'curseforge',
              projectId: String(proj.id),
              projectSlug: slug,
              projectTitle: proj.title || slug,
              projectUrl: proj.urls?.curseforge ?? `https://www.curseforge.com/minecraft/mc-mods/${slug}`,
              latestVersionNumber: best.display || best.name,
              latestVersionId: String(best.id),
              latestFileName: best.name,
              latestFileSize: best.filesize || 0,
              downloadUrl: cdnUrl,
              datePublished: best.uploaded_at || new Date().toISOString(),
              gameVersions: [mcVersion],
              loaders: [loader],
              matchedBy: 'mod_id',
            };
          }
        }
      }

      const liveMatch = await fetchCurseForgeProjectMatch(
        {
          id: proj.id,
          slug,
          name: proj.title || slug,
          links: { curseforge: proj.urls?.curseforge } as never,
        },
        mcVersion,
        loader,
        undefined,
        requiredRange,
        excludeIncompatible,
        'mod_id',
        false
      );
      if (liveMatch?.match) return liveMatch.match;
    } catch {
      // Try next slug
    }
  }
  return null;
}

async function searchGitHubModReleases(
  query: string,
  mcVersion: string,
  loader: ModLoader,
  directOwnerRepo?: string
): Promise<WebModSearchResult[]> {
  const results: WebModSearchResult[] = [];
  const headers = {
    'User-Agent': USER_AGENT,
    Accept: 'application/vnd.github+json',
  };

  try {
    let repos: Array<{ full_name: string; name: string; description: string | null; html_url: string }> = [];
    if (directOwnerRepo) {
      const r = await fetch(`https://api.github.com/repos/${directOwnerRepo}`, {
        headers,
        signal: AbortSignal.timeout(4500),
      });
      if (r.ok) {
        repos = [await r.json()];
      }
    } else {
      const q = `${query.trim()} minecraft mod`;
      const r = await fetch(
        `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&per_page=3`,
        { headers, signal: AbortSignal.timeout(4500) }
      );
      if (r.ok) {
        const json = (await r.json()) as { items?: typeof repos };
        repos = json.items ?? [];
      }
    }

    for (const repo of repos.slice(0, 3)) {
      try {
        const relRes = await fetch(`https://api.github.com/repos/${repo.full_name}/releases?per_page=4`, {
          headers,
          signal: AbortSignal.timeout(4500),
        });
        if (!relRes.ok) continue;
        const releases = (await relRes.json()) as Array<{
          tag_name: string;
          name: string;
          html_url: string;
          assets?: Array<{
            id: number;
            name: string;
            size: number;
            browser_download_url: string;
          }>;
        }>;

        for (const rel of releases) {
          const jarAssets = (rel.assets ?? []).filter((a) => {
            const lower = a.name.toLowerCase();
            return (
              lower.endsWith('.jar') &&
              !lower.includes('-sources') &&
              !lower.includes('-javadoc') &&
              !lower.includes('-dev.') &&
              !lower.includes('-api.')
            );
          });
          if (!jarAssets.length) continue;

          const bestAsset =
            jarAssets.find((a) => {
              const l = a.name.toLowerCase();
              return l.includes(mcVersion.toLowerCase()) && l.includes(loader.toLowerCase());
            }) ??
            jarAssets.find((a) => a.name.toLowerCase().includes(mcVersion.toLowerCase())) ??
            jarAssets[0];

          results.push({
            id: `gh-${repo.full_name}-${bestAsset.id}`,
            source: 'github',
            title: repo.name,
            description: repo.description ?? undefined,
            projectUrl: rel.html_url || repo.html_url,
            versionNumber: rel.tag_name || rel.name,
            fileName: bestAsset.name,
            fileSize: bestAsset.size,
            downloadUrl: bestAsset.browser_download_url,
            note: 'Релиз GitHub',
          });
          break;
        }
      } catch {
        // skip repo on timeout/error
      }
    }
  } catch {
    // ignore GitHub search errors
  }

  return results;
}

async function createAppServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  let cachedMcVersions: { list: string[]; expiresAt: number } | null = null;

  app.get('/api/capabilities', (_req, res) => {
    res.json({
      modrinthAvailable: true,
      curseforgeConfigured: true,
    });
  });

  app.get('/api/mc-versions', async (_req, res) => {
    const now = Date.now();
    if (cachedMcVersions && cachedMcVersions.expiresAt > now) {
      res.json({ versions: cachedMcVersions.list });
      return;
    }
    try {
      const gameVers = await fetchModrinthJson<Array<{ version: string; version_type: string }>>(
        '/tag/game_version'
      );
      const releases = gameVers
        .filter((v) => v.version_type === 'release')
        .map((v) => v.version);
      const merged = mergeMcVersionLists(releases);
      cachedMcVersions = { list: merged, expiresAt: now + 30 * 60 * 1000 };
      res.json({ versions: merged });
    } catch {
      res.json({ versions: mergeMcVersionLists([]) });
    }
  });

  app.post('/api/mods/check-updates', async (req, res) => {
    try {
      const body = req.body as {
        mcVersion?: string;
        loader?: ModLoader;
        mods?: CheckModInput[];
      };

      const mcVersion = typeof body.mcVersion === 'string' && body.mcVersion.trim() ? body.mcVersion.trim() : '1.20.1';
      const loader: ModLoader =
        body.loader && ['fabric', 'neoforge', 'forge', 'quilt'].includes(body.loader)
          ? body.loader
          : 'fabric';
      const mods = Array.isArray(body.mods) ? body.mods.slice(0, 250) : [];

      if (mods.length === 0) {
        res.json({ results: {} });
        return;
      }

      const results: Record<
        string,
        {
          status: 'update_available' | 'up_to_date' | 'not_found' | 'error';
          match?: ModUpdateMatch;
          installedDatePublished?: string;
          installedProjectUrl?: string;
          error?: string;
        }
      > = {};

      // Step 1: Parallel Batch SHA-1 lookup on Modrinth (/v2/version_files/update AND /v2/version_files for exact installed release date)
      const validHashes = mods.map((m) => m.sha1).filter((h) => /^[a-f0-9]{40}$/i.test(h));
      let hashMap: Record<string, ModrinthVersion> = {};
      let exactInstalledMap: Record<string, ModrinthVersion> = {};

      if (validHashes.length > 0) {
        const [updateRes, exactRes] = await Promise.all([
          fetchModrinthJson<Record<string, ModrinthVersion>>('/version_files/update', {
            method: 'POST',
            body: JSON.stringify({
              hashes: validHashes,
              algorithm: 'sha1',
              loaders: [loader],
              game_versions: [mcVersion],
            }),
          }).catch(() => ({} as Record<string, ModrinthVersion>)),
          fetchModrinthJson<Record<string, ModrinthVersion>>('/version_files', {
            method: 'POST',
            body: JSON.stringify({
              hashes: validHashes,
              algorithm: 'sha1',
            }),
          }).catch(() => ({} as Record<string, ModrinthVersion>)),
        ]);
        hashMap = updateRes;
        exactInstalledMap = exactRes;
      }

      // Fetch project titles for hash-matched projects in a single batch
      const matchedProjectIds = Array.from(
        new Set(
          [...Object.values(hashMap), ...Object.values(exactInstalledMap)]
            .map((v) => v.project_id)
            .filter(Boolean)
        )
      );
      const projectMetaMap = new Map<string, { title: string; slug: string }>();

      if (matchedProjectIds.length > 0) {
        try {
          const projects = await fetchModrinthJson<Array<{ id: string; slug: string; title: string }>>(
            `/projects?ids=${encodeURIComponent(JSON.stringify(matchedProjectIds))}`
          );
          for (const p of projects) {
            projectMetaMap.set(p.id, { title: p.title, slug: p.slug });
          }
        } catch {
          // continue without enriched titles
        }
      }

      const unmatchedMods: CheckModInput[] = [];

      for (const mod of mods) {
        const versionByHash = hashMap[mod.sha1];
        const exactInstalled = exactInstalledMap[mod.sha1];
        if (versionByHash) {
          const file = pickPrimaryFile(versionByHash);
          if (file) {
            const pMeta = projectMetaMap.get(versionByHash.project_id);
            const slug = pMeta?.slug ?? versionByHash.project_id;
            const match: ModUpdateMatch = {
              source: 'modrinth',
              projectId: versionByHash.project_id,
              projectSlug: slug,
              projectTitle: pMeta?.title ?? mod.name,
              projectUrl: `https://modrinth.com/mod/${slug}`,
              latestVersionNumber: versionByHash.version_number,
              latestVersionId: versionByHash.id,
              latestFileName: file.filename,
              latestFileSize: file.size,
              latestFileSha1: file.hashes?.sha1,
              downloadUrl: file.url,
              datePublished: versionByHash.date_published,
              changelog: versionByHash.changelog,
              gameVersions: versionByHash.game_versions,
              loaders: versionByHash.loaders,
              matchedBy: 'hash',
              requiredProjectIds: extractRequiredProjectIds(versionByHash),
            };
            const hasUpdate = isUpdateAvailable({
              currentVersion: mod.currentVersion,
              latestVersion: match.latestVersionNumber,
              currentSha1: mod.sha1,
              latestSha1: match.latestFileSha1,
              currentFileName: mod.fileName,
              latestFileName: match.latestFileName,
            });
            results[mod.id] = {
              status: hasUpdate ? 'update_available' : 'up_to_date',
              match,
              installedDatePublished: exactInstalled?.date_published ?? (!hasUpdate ? versionByHash.date_published : undefined),
              installedProjectUrl: match.projectUrl,
            };
            continue;
          }
        }
        unmatchedMods.push(mod);
      }

      // Step 2: Slug / Search fallback for mods without hash match (concurrency-limited)
      const cfKey = process.env.CURSEFORGE_API_KEY?.trim();
      const CONCURRENCY = 5;

      for (let i = 0; i < unmatchedMods.length; i += CONCURRENCY) {
        const batch = unmatchedMods.slice(i, i + CONCURRENCY);
        await Promise.all(
          batch.map(async (mod) => {
            try {
              const aliases = normalizeSlugCandidate(mod.modId, mod.name);
              let resolvedProject: { id: string; slug: string; title: string } | null = null;
              let matchedBy: ModUpdateMatch['matchedBy'] = 'mod_id';

              let mrCandidateScore = 100;
              // Direct slug check for primary alias
              for (const candidate of aliases.slice(0, 2)) {
                try {
                  const proj = await fetchModrinthJson<{ id: string; slug: string; title: string; project_type: string }>(
                    `/project/${encodeURIComponent(candidate)}`
                  );
                  if (proj && proj.project_type === 'mod') {
                    resolvedProject = { id: proj.id, slug: proj.slug, title: proj.title };
                    mrCandidateScore = scoreSearchHit(
                      { project_id: proj.id, slug: proj.slug, title: proj.title, description: '' },
                      mod.modId,
                      mod.name,
                      aliases
                    );
                    break;
                  }
                } catch {
                  // try next candidate
                }
              }

              // Fallback to faceted Modrinth search
              if (!resolvedProject) {
                const facets = JSON.stringify([
                  ['project_type:mod'],
                  [`versions:${mcVersion}`],
                  [`categories:${loader}`],
                ]);
                const queryStr = mod.name && mod.name !== 'unknown' ? mod.name : mod.modId;
                const search = await fetchModrinthJson<{ hits: ModrinthSearchHit[] }>(
                  `/search?query=${encodeURIComponent(queryStr)}&facets=${encodeURIComponent(facets)}&limit=5`
                );
                if (search.hits?.length) {
                  const ranked = [...search.hits].sort(
                    (a, b) =>
                      scoreSearchHit(b, mod.modId, mod.name, aliases) -
                      scoreSearchHit(a, mod.modId, mod.name, aliases)
                  );
                  const best = ranked[0];
                  const bestScore = scoreSearchHit(best, mod.modId, mod.name, aliases);
                  if (bestScore >= 60) {
                    resolvedProject = { id: best.project_id, slug: best.slug, title: best.title };
                    matchedBy = 'name_search';
                    mrCandidateScore = bestScore;
                  }
                }
              }

              // If Modrinth only gave a weak/partial match (or nothing), also check CurseForge to avoid picking addons over real CurseForge mods
              let mrMatchResult: { match: ModUpdateMatch; installedDatePublished?: string } | null = null;
              if (resolvedProject) {
                const versions = await fetchModrinthJson<ModrinthVersion[]>(
                  `/project/${encodeURIComponent(resolvedProject.id)}/version?loaders=${encodeURIComponent(
                    JSON.stringify([loader])
                  )}&game_versions=${encodeURIComponent(JSON.stringify([mcVersion]))}`
                );
                const bestVersion = pickBestVersion(versions);
                const file = bestVersion ? pickPrimaryFile(bestVersion) : undefined;
                if (bestVersion && file) {
                  const match: ModUpdateMatch = {
                    source: 'modrinth',
                    projectId: resolvedProject.id,
                    projectSlug: resolvedProject.slug,
                    projectTitle: resolvedProject.title,
                    projectUrl: `https://modrinth.com/mod/${resolvedProject.slug}`,
                    latestVersionNumber: bestVersion.version_number,
                    latestVersionId: bestVersion.id,
                    latestFileName: file.filename,
                    latestFileSize: file.size,
                    latestFileSha1: file.hashes?.sha1,
                    downloadUrl: file.url,
                    datePublished: bestVersion.date_published,
                    changelog: bestVersion.changelog,
                    gameVersions: bestVersion.game_versions,
                    loaders: bestVersion.loaders,
                    matchedBy,
                    requiredProjectIds: extractRequiredProjectIds(bestVersion),
                  };
                  const exactInstalled = exactInstalledMap[mod.sha1];
                  const curCore = normalizeVersionCore(mod.currentVersion).toLowerCase();
                  const curRaw = mod.currentVersion.trim().toLowerCase();
                  const matchedInstalledVer =
                    exactInstalled ??
                    versions.find((v) => {
                      const vn = v.version_number.trim().toLowerCase();
                      const vc = normalizeVersionCore(v.version_number).toLowerCase();
                      return (
                        vn === curRaw ||
                        (curCore.length >= 2 && vc === curCore) ||
                        v.files.some((f) => f.filename.toLowerCase() === mod.fileName.toLowerCase())
                      );
                    });

                  mrMatchResult = {
                    match,
                    installedDatePublished: matchedInstalledVer?.date_published,
                  };
                }
              }

              if (mrMatchResult && mrCandidateScore >= 85) {
                const hasUpdate = isUpdateAvailable({
                  currentVersion: mod.currentVersion,
                  latestVersion: mrMatchResult.match.latestVersionNumber,
                  currentSha1: mod.sha1,
                  latestSha1: mrMatchResult.match.latestFileSha1,
                  currentFileName: mod.fileName,
                  latestFileName: mrMatchResult.match.latestFileName,
                });
                results[mod.id] = {
                  status: hasUpdate ? 'update_available' : 'up_to_date',
                  match: mrMatchResult.match,
                  installedDatePublished:
                    mrMatchResult.installedDatePublished ??
                    (!hasUpdate ? mrMatchResult.match.datePublished : undefined),
                  installedProjectUrl: mrMatchResult.match.projectUrl,
                };
                return;
              }

              // Step 3: CurseForge multi-source fallback (official API if configured, plus CurseTools + CFWidget + CurseForge files)
              const cfMatch = await lookupCurseForgeMulti(
                mod.modId,
                mod.name,
                aliases,
                mcVersion,
                loader,
                cfKey
              );
              const cfScore = cfMatch
                ? scoreCatalogMatch(cfMatch.projectSlug || '', cfMatch.projectTitle, mod.modId, mod.name, aliases)
                : 0;

              if (cfMatch && (!mrMatchResult || cfScore > mrCandidateScore)) {
                const hasUpdate = isUpdateAvailable({
                  currentVersion: mod.currentVersion,
                  latestVersion: cfMatch.latestVersionNumber,
                  currentSha1: mod.sha1,
                  latestSha1: cfMatch.latestFileSha1,
                  currentFileName: mod.fileName,
                  latestFileName: cfMatch.latestFileName,
                });
                results[mod.id] = {
                  status: hasUpdate ? 'update_available' : 'up_to_date',
                  match: cfMatch,
                  installedDatePublished: !hasUpdate ? cfMatch.datePublished : undefined,
                  installedProjectUrl: cfMatch.projectUrl,
                };
                return;
              }

              if (mrMatchResult) {
                const hasUpdate = isUpdateAvailable({
                  currentVersion: mod.currentVersion,
                  latestVersion: mrMatchResult.match.latestVersionNumber,
                  currentSha1: mod.sha1,
                  latestSha1: mrMatchResult.match.latestFileSha1,
                  currentFileName: mod.fileName,
                  latestFileName: mrMatchResult.match.latestFileName,
                });
                results[mod.id] = {
                  status: hasUpdate ? 'update_available' : 'up_to_date',
                  match: mrMatchResult.match,
                  installedDatePublished:
                    mrMatchResult.installedDatePublished ??
                    (!hasUpdate ? mrMatchResult.match.datePublished : undefined),
                  installedProjectUrl: mrMatchResult.match.projectUrl,
                };
                return;
              }

              const exactInstalled = exactInstalledMap[mod.sha1];
              results[mod.id] = {
                status: 'not_found',
                installedDatePublished: exactInstalled?.date_published,
              };
            } catch (err) {
              results[mod.id] = {
                status: 'error',
                error: err instanceof Error ? err.message : 'Ошибка запроса к API',
              };
            }
          })
        );
      }

      res.json({ results });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Внутренняя ошибка проверки обновлений',
      });
    }
  });

  app.post('/api/mods/resolve-dependencies', async (req, res) => {
    try {
      const body = req.body as {
        mcVersion?: string;
        loader?: ModLoader;
        issues?: Array<{
          id: string;
          kind: DependencyIssueKind;
          targetModId: string;
          requiredRange?: string;
          installedVersion?: string;
          embeddedHostModId?: string;
          embeddedHostModName?: string;
          sourceModId: string;
          sourceCurrentVersion?: string;
          sourceProjectId?: string;
          sourceSha1?: string;
        }>;
      };

      const mcVersion =
        typeof body.mcVersion === 'string' && body.mcVersion.trim() ? body.mcVersion.trim() : '1.20.1';
      const loader: ModLoader =
        body.loader && ['fabric', 'neoforge', 'forge', 'quilt'].includes(body.loader)
          ? body.loader
          : 'fabric';
      const issues = Array.isArray(body.issues) ? body.issues.slice(0, 100) : [];
      const cfKey = process.env.CURSEFORGE_API_KEY?.trim();

      // Batch resolve sourceProjectId via SHA-1 for mods that weren't checked for updates yet
      const missingSrcHashes = Array.from(
        new Set(
          issues
            .filter((i) => !i.sourceProjectId && i.sourceSha1 && /^[a-f0-9]{40}$/i.test(i.sourceSha1))
            .map((i) => i.sourceSha1 as string)
        )
      );
      const srcHashProjectMap = new Map<string, string>();
      if (missingSrcHashes.length > 0) {
        try {
          const hashVersions = await fetchModrinthJson<Record<string, ModrinthVersion>>('/version_files', {
            method: 'POST',
            body: JSON.stringify({ hashes: missingSrcHashes, algorithm: 'sha1' }),
          });
          for (const [sha, ver] of Object.entries(hashVersions)) {
            if (ver?.project_id) {
              srcHashProjectMap.set(sha, ver.project_id);
            }
          }
        } catch {
          // continue without SHA-1 source enrichment
        }
      }

      const results: Record<
        string,
        {
          status: 'found' | 'not_found' | 'error';
          match?: ModUpdateMatch;
          suggestedAction?: 'update_target' | 'update_host' | 'downgrade_source';
          replaceModId?: string;
          searchHintUrl: string;
          error?: string;
        }
      > = {};

      const CONCURRENCY = 4;
      for (let i = 0; i < issues.length; i += CONCURRENCY) {
        const batch = issues.slice(i, i + CONCURRENCY);
        await Promise.all(
          batch.map(async (issue) => {
            const searchHintUrl = `https://modrinth.com/mods?q=${encodeURIComponent(
              issue.targetModId
            )}&g=${encodeURIComponent(mcVersion)}&l=${encodeURIComponent(loader)}`;

            try {
              const aliases = normalizeSlugCandidate(
                issue.targetModId,
                issue.targetModId.replace(/_/g, ' ')
              );
              let resolvedProject: { id: string; slug: string; title: string } | null = null;
              let matchedBy: ModUpdateMatch['matchedBy'] = 'mod_id';

              // 1. Check direct Modrinth slug candidates
              for (const candidate of aliases) {
                try {
                  const proj = await fetchModrinthJson<{
                    id: string;
                    slug: string;
                    title: string;
                    project_type: string;
                  }>(`/project/${encodeURIComponent(candidate)}`);
                  if (proj && proj.project_type === 'mod') {
                    resolvedProject = { id: proj.id, slug: proj.slug, title: proj.title };
                    break;
                  }
                } catch {
                  // try next candidate
                }
              }

              // 2. Check source mod's Modrinth required dependencies (via existing or SHA-1 resolved projectId)
              const effectiveSourceProjectId =
                issue.sourceProjectId || (issue.sourceSha1 ? srcHashProjectMap.get(issue.sourceSha1) : undefined);

              if (!resolvedProject && effectiveSourceProjectId) {
                try {
                  const srcVersions = await fetchModrinthJson<ModrinthVersion[]>(
                    `/project/${encodeURIComponent(
                      effectiveSourceProjectId
                    )}/version?loaders=${encodeURIComponent(
                      JSON.stringify([loader])
                    )}&game_versions=${encodeURIComponent(JSON.stringify([mcVersion]))}`
                  );
                  const latestSrc = pickBestVersion(srcVersions);
                  const depIds = latestSrc ? extractRequiredProjectIds(latestSrc) : [];
                  if (depIds.length > 0) {
                    const depProjects = await fetchModrinthJson<
                      Array<{ id: string; slug: string; title: string }>
                    >(`/projects?ids=${encodeURIComponent(JSON.stringify(depIds))}`);
                    const hit = depProjects.find((p) => {
                      const s = p.slug.toLowerCase();
                      const t = p.title.toLowerCase();
                      const target = issue.targetModId.toLowerCase();
                      const targetCompact = compactNormalize(target);
                      const targetDash = target.replace(/_/g, '-');
                      return (
                        s === target ||
                        s === targetDash ||
                        compactNormalize(s).includes(targetCompact) ||
                        compactNormalize(t).includes(targetCompact)
                      );
                    });
                    if (hit) {
                      resolvedProject = hit;
                      matchedBy = 'mod_id';
                    }
                  }
                } catch {
                  // continue to search fallback
                }
              }

              // 3. Modrinth faceted search by modId / readable name
              if (!resolvedProject) {
                const facets = JSON.stringify([
                  ['project_type:mod'],
                  [`versions:${mcVersion}`],
                  [`categories:${loader}`],
                ]);
                const queryVariants = Array.from(
                  new Set([
                    issue.targetModId,
                    issue.targetModId.replace(/_/g, ' '),
                    compactNormalize(issue.targetModId),
                  ])
                );

                for (const q of queryVariants) {
                  if (!q) continue;
                  const search = await fetchModrinthJson<{ hits: ModrinthSearchHit[] }>(
                    `/search?query=${encodeURIComponent(q)}&facets=${encodeURIComponent(facets)}&limit=6`
                  );
                  if (search.hits?.length) {
                    const ranked = [...search.hits].sort(
                      (a, b) =>
                        scoreSearchHit(b, issue.targetModId, issue.targetModId.replace(/_/g, ' '), aliases) -
                        scoreSearchHit(a, issue.targetModId, issue.targetModId.replace(/_/g, ' '), aliases)
                    );
                    const best = ranked[0];
                    const score = scoreSearchHit(
                      best,
                      issue.targetModId,
                      issue.targetModId.replace(/_/g, ' '),
                      aliases
                    );
                    if (score >= 60) {
                      resolvedProject = { id: best.project_id, slug: best.slug, title: best.title };
                      matchedBy = 'name_search';
                      break;
                    }
                  }
                }
              }

              if (issue.kind === 'incompatible') {
                // Step A: If target is embedded in a host mod (e.g. Veil inside Sable), check host mod updates first
                if (issue.embeddedHostModId) {
                  const hostAliases = normalizeSlugCandidate(
                    issue.embeddedHostModId,
                    issue.embeddedHostModName || issue.embeddedHostModId
                  );
                  for (const candidate of hostAliases) {
                    try {
                      const hostProj = await fetchModrinthJson<{
                        id: string;
                        slug: string;
                        title: string;
                        project_type: string;
                      }>(`/project/${encodeURIComponent(candidate)}`);
                      if (!hostProj || hostProj.project_type !== 'mod') continue;
                      const hostVersions = await fetchModrinthJson<ModrinthVersion[]>(
                        `/project/${encodeURIComponent(hostProj.id)}/version?loaders=${encodeURIComponent(
                          JSON.stringify([loader])
                        )}&game_versions=${encodeURIComponent(JSON.stringify([mcVersion]))}`
                      );
                      const bestHost = pickBestVersion(hostVersions);
                      const hostFile = bestHost ? pickPrimaryFile(bestHost) : undefined;
                      if (bestHost && hostFile && hostFile.size <= 18 * 1024 * 1024) {
                        const jarRes = await fetch(hostFile.url, {
                          headers: { 'User-Agent': USER_AGENT },
                          signal: AbortSignal.timeout(8000),
                        });
                        if (jarRes.ok) {
                          const jarBuf = new Uint8Array(await jarRes.arrayBuffer());
                          const hostMeta = await parseJarMetadata(hostFile.filename, jarBuf);
                          const embTarget = hostMeta.embeddedMods.find(
                            (e) => e.modId.toLowerCase() === issue.targetModId.toLowerCase()
                          );
                          const stillIncompatible =
                            embTarget &&
                            (issue.requiredRange
                              ? satisfiesVersionRange(embTarget.version, issue.requiredRange)
                              : true);
                          if (!stillIncompatible) {
                            results[issue.id] = {
                              status: 'found',
                              suggestedAction: 'update_host',
                              replaceModId: issue.embeddedHostModId,
                              searchHintUrl: `https://modrinth.com/mod/${hostProj.slug}`,
                              match: {
                                source: 'modrinth',
                                projectId: hostProj.id,
                                projectSlug: hostProj.slug,
                                projectTitle: hostProj.title,
                                projectUrl: `https://modrinth.com/mod/${hostProj.slug}`,
                                latestVersionNumber: bestHost.version_number,
                                latestVersionId: bestHost.id,
                                latestFileName: hostFile.filename,
                                latestFileSize: hostFile.size,
                                latestFileSha1: hostFile.hashes?.sha1,
                                downloadUrl: hostFile.url,
                                datePublished: bestHost.date_published,
                                changelog: bestHost.changelog,
                                gameVersions: bestHost.game_versions,
                                loaders: bestHost.loaders,
                                matchedBy: 'mod_id',
                                requiredProjectIds: extractRequiredProjectIds(bestHost),
                              },
                            };
                            return;
                          }
                        }
                      }
                      break;
                    } catch {
                      // try next host alias
                    }
                  }
                }

                // Step B: If target mod is standalone and has a newer compatible version outside requiredRange, return that
                if (!issue.embeddedHostModId && resolvedProject) {
                  const versions = await fetchModrinthJson<ModrinthVersion[]>(
                    `/project/${encodeURIComponent(resolvedProject.id)}/version?loaders=${encodeURIComponent(
                      JSON.stringify([loader])
                    )}&game_versions=${encodeURIComponent(JSON.stringify([mcVersion]))}`
                  );
                  const compatibleTarget = pickBestVersion(versions, issue.requiredRange, true);
                  const targetFile = compatibleTarget ? pickPrimaryFile(compatibleTarget) : undefined;
                  if (compatibleTarget && targetFile) {
                    results[issue.id] = {
                      status: 'found',
                      suggestedAction: 'update_target',
                      replaceModId: issue.targetModId,
                      searchHintUrl: `https://modrinth.com/mod/${resolvedProject.slug}`,
                      match: {
                        source: 'modrinth',
                        projectId: resolvedProject.id,
                        projectSlug: resolvedProject.slug,
                        projectTitle: resolvedProject.title,
                        projectUrl: `https://modrinth.com/mod/${resolvedProject.slug}`,
                        latestVersionNumber: compatibleTarget.version_number,
                        latestVersionId: compatibleTarget.id,
                        latestFileName: targetFile.filename,
                        latestFileSize: targetFile.size,
                        latestFileSha1: targetFile.hashes?.sha1,
                        downloadUrl: targetFile.url,
                        datePublished: compatibleTarget.date_published,
                        changelog: compatibleTarget.changelog,
                        gameVersions: compatibleTarget.game_versions,
                        loaders: compatibleTarget.loaders,
                        matchedBy,
                        requiredProjectIds: extractRequiredProjectIds(compatibleTarget),
                      },
                    };
                    return;
                  }
                }

                // Step C: Fallback — check prior stable releases of sourceModId (e.g. Sodium 0.8.13) that do not conflict with installedVersion
                const srcProjId =
                  issue.sourceProjectId ||
                  (issue.sourceSha1 ? srcHashProjectMap.get(issue.sourceSha1) : undefined);
                let resolvedSourceProj: { id: string; slug: string; title: string } | null = null;
                if (srcProjId) {
                  try {
                    const proj = await fetchModrinthJson<{ id: string; slug: string; title: string }>(
                      `/project/${encodeURIComponent(srcProjId)}`
                    );
                    if (proj) resolvedSourceProj = proj;
                  } catch {
                    // ignore
                  }
                }
                if (!resolvedSourceProj) {
                  for (const srcAlias of normalizeSlugCandidate(issue.sourceModId, issue.sourceModId)) {
                    try {
                      const proj = await fetchModrinthJson<{
                        id: string;
                        slug: string;
                        title: string;
                        project_type: string;
                      }>(`/project/${encodeURIComponent(srcAlias)}`);
                      if (proj && proj.project_type === 'mod') {
                        resolvedSourceProj = { id: proj.id, slug: proj.slug, title: proj.title };
                        break;
                      }
                    } catch {
                      // next alias
                    }
                  }
                }

                if (resolvedSourceProj) {
                  try {
                    const srcVersions = await fetchModrinthJson<ModrinthVersion[]>(
                      `/project/${encodeURIComponent(
                        resolvedSourceProj.id
                      )}/version?loaders=${encodeURIComponent(
                        JSON.stringify([loader])
                      )}&game_versions=${encodeURIComponent(JSON.stringify([mcVersion]))}`
                    );
                    const sortedReleases = [...srcVersions]
                      .filter((v) => v.version_type === 'release')
                      .sort(
                        (a, b) =>
                          new Date(b.date_published).getTime() - new Date(a.date_published).getTime()
                      );

                    const currentNorm = issue.sourceCurrentVersion
                      ? normalizeVersionCore(issue.sourceCurrentVersion)
                      : '';
                    let checked = 0;
                    for (const ver of sortedReleases) {
                      if (checked >= 5) break;
                      if (currentNorm && normalizeVersionCore(ver.version_number) === currentNorm) {
                        continue;
                      }
                      const file = pickPrimaryFile(ver);
                      if (!file || file.size > 15 * 1024 * 1024) continue;
                      checked++;
                      try {
                        const jarRes = await fetch(file.url, {
                          headers: { 'User-Agent': USER_AGENT },
                          signal: AbortSignal.timeout(8000),
                        });
                        if (!jarRes.ok) continue;
                        const jarBuf = new Uint8Array(await jarRes.arrayBuffer());
                        const meta = await parseJarMetadata(file.filename, jarBuf);
                        const conflictRule = meta.dependencies.find(
                          (d) =>
                            d.type === 'incompatible' &&
                            d.modId.toLowerCase() === issue.targetModId.toLowerCase()
                        );
                        const stillConflicts = conflictRule
                          ? conflictRule.versionRange && issue.installedVersion
                            ? satisfiesVersionRange(issue.installedVersion, conflictRule.versionRange)
                            : true
                          : false;
                        if (!stillConflicts) {
                          results[issue.id] = {
                            status: 'found',
                            suggestedAction: 'downgrade_source',
                            replaceModId: issue.sourceModId,
                            searchHintUrl: `https://modrinth.com/mod/${resolvedSourceProj.slug}`,
                            match: {
                              source: 'modrinth',
                              projectId: resolvedSourceProj.id,
                              projectSlug: resolvedSourceProj.slug,
                              projectTitle: resolvedSourceProj.title,
                              projectUrl: `https://modrinth.com/mod/${resolvedSourceProj.slug}`,
                              latestVersionNumber: ver.version_number,
                              latestVersionId: ver.id,
                              latestFileName: file.filename,
                              latestFileSize: file.size,
                              latestFileSha1: file.hashes?.sha1,
                              downloadUrl: file.url,
                              datePublished: ver.date_published,
                              changelog: ver.changelog,
                              gameVersions: ver.game_versions,
                              loaders: ver.loaders,
                              matchedBy: 'mod_id',
                              requiredProjectIds: extractRequiredProjectIds(ver),
                            },
                          };
                          return;
                        }
                      } catch {
                        // check next older release
                      }
                    }
                  } catch {
                    // fall through to not_found
                  }
                }

                results[issue.id] = { status: 'not_found', searchHintUrl };
                return;
              }

              if (resolvedProject) {
                const versions = await fetchModrinthJson<ModrinthVersion[]>(
                  `/project/${encodeURIComponent(resolvedProject.id)}/version?loaders=${encodeURIComponent(
                    JSON.stringify([loader])
                  )}&game_versions=${encodeURIComponent(JSON.stringify([mcVersion]))}`
                );
                const bestVersion = pickBestVersion(
                  versions,
                  issue.requiredRange,
                  false
                );
                const file = bestVersion ? pickPrimaryFile(bestVersion) : undefined;
                if (bestVersion && file) {
                  results[issue.id] = {
                    status: 'found',
                    searchHintUrl,
                    match: {
                      source: 'modrinth',
                      projectId: resolvedProject.id,
                      projectSlug: resolvedProject.slug,
                      projectTitle: resolvedProject.title,
                      projectUrl: `https://modrinth.com/mod/${resolvedProject.slug}`,
                      latestVersionNumber: bestVersion.version_number,
                      latestVersionId: bestVersion.id,
                      latestFileName: file.filename,
                      latestFileSize: file.size,
                      latestFileSha1: file.hashes?.sha1,
                      downloadUrl: file.url,
                      datePublished: bestVersion.date_published,
                      changelog: bestVersion.changelog,
                      gameVersions: bestVersion.game_versions,
                      loaders: bestVersion.loaders,
                      matchedBy,
                      requiredProjectIds: extractRequiredProjectIds(bestVersion),
                    },
                  };
                  return;
                }
              }

              // 4. CurseForge multi-source lookup (CurseTools search + CurseForge files + CFWidget + optional official key)
              const cfMatch = await lookupCurseForgeMulti(
                issue.targetModId,
                issue.targetModId.replace(/_/g, ' '),
                aliases,
                mcVersion,
                loader,
                cfKey,
                issue.requiredRange,
                false
              );
              if (cfMatch) {
                results[issue.id] = {
                  status: 'found',
                  searchHintUrl: cfMatch.projectUrl,
                  match: cfMatch,
                };
                return;
              }

              results[issue.id] = { status: 'not_found', searchHintUrl };
            } catch (err) {
              results[issue.id] = {
                status: 'error',
                searchHintUrl,
                error: err instanceof Error ? err.message : 'Ошибка поиска зависимости',
              };
            }
          })
        );
      }

      res.json({ results });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Ошибка анализа зависимостей',
      });
    }
  });

  app.post('/api/mods/web-search', async (req, res) => {
    try {
      const body = req.body as {
        query?: string;
        mcVersion?: string;
        loader?: ModLoader;
      };

      const rawQuery = typeof body.query === 'string' ? body.query.trim() : '';
      if (!rawQuery) {
        res.status(400).json({ error: 'Введите название мода, зависимости или ссылку на сайт.' });
        return;
      }

      const mcVersion =
        typeof body.mcVersion === 'string' && body.mcVersion.trim() ? body.mcVersion.trim() : '1.21.1';
      const loader: ModLoader =
        body.loader && ['fabric', 'neoforge', 'forge', 'quilt'].includes(body.loader)
          ? body.loader
          : 'neoforge';

      const parsed = parseExternalModUrl(rawQuery);
      const searchTerms = parsed.query || rawQuery;
      const slugCandidates = normalizeSlugCandidate(parsed.slug || searchTerms, searchTerms);
      const results: WebModSearchResult[] = [];
      let parsedSiteNote: string | undefined;

      // Handle direct .jar link pasted by user
      if (parsed.kind === 'direct_jar' && parsed.url && isSafePublicHttpsUrl(parsed.url)) {
        results.push({
          id: `direct-jar-${Date.now()}`,
          source: 'web',
          title: parsed.query,
          projectUrl: parsed.url,
          fileName: parsed.query,
          downloadUrl: parsed.url,
          note: 'Прямая ссылка на .jar',
        });
      }

      // Inspect external page (minecraft-inside.ru or any public https site)
      if ((parsed.kind === 'minecraft-inside' || parsed.kind === 'webpage') && parsed.url) {
        if (isSafePublicHttpsUrl(parsed.url)) {
          try {
            const pageRes = await fetch(parsed.url, {
              headers: {
                'User-Agent':
                  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
                Accept: 'text/html,application/xhtml+xml',
              },
              signal: AbortSignal.timeout(5000),
            });
            if (pageRes.ok) {
              const html = (await pageRes.text()).slice(0, 1500000);
              const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
              const pageTitle = titleMatch?.[1]?.replace(/\s+/g, ' ').trim() || parsed.query;
              const jarMatches = Array.from(
                new Set(
                  [...html.matchAll(/href=["']([^"']+\.jar(?:\?[^"']*)?)["']/gi)].map((m) => {
                    try {
                      return new URL(m[1], parsed.url).toString();
                    } catch {
                      return '';
                    }
                  })
                )
              ).filter((u) => isSafePublicHttpsUrl(u));

              for (const jarUrl of jarMatches.slice(0, 5)) {
                const fn = new URL(jarUrl).pathname.split('/').pop() || 'mod.jar';
                results.push({
                  id: `web-jar-${fn}`,
                  source: parsed.kind === 'minecraft-inside' ? 'minecraft-inside' : 'web',
                  title: pageTitle,
                  projectUrl: parsed.url,
                  fileName: fn,
                  downloadUrl: jarUrl,
                  note: 'Найдено на указанной странице',
                });
              }

              if (jarMatches.length === 0) {
                parsedSiteNote = `Страница открыта (${pageTitle}), прямые .jar не обнаружены — ниже показаны сборки с Modrinth, CurseForge и GitHub.`;
              }
            } else {
              parsedSiteNote =
                parsed.kind === 'minecraft-inside'
                  ? `Сайт minecraft-inside.ru ограничил прямой доступ (HTTP ${pageRes.status}), поэтому мод «${parsed.slug || searchTerms}» найден на Modrinth / CurseForge / GitHub.`
                  : `Сайт вернул код HTTP ${pageRes.status} — ниже показаны доступные зеркала.`;
            }
          } catch {
            parsedSiteNote = `Не удалось загрузить страницу напрямую — показаны результаты по названию «${searchTerms}».`;
          }
        }
      }

      // Parallel search across Modrinth, CurseForge (CurseTools + CFWidget + CurseForge v1 files), GitHub Releases, and DuckDuckGo web search
      const cfKey = process.env.CURSEFORGE_API_KEY?.trim();

      const [mrDirect, mrStrict, mrBroad, cfProjects, cfWidgetExact, ghRes, ddgResults] = await Promise.all([
        (async () => {
          const directHits: ModrinthSearchHit[] = [];
          for (const candidate of slugCandidates.slice(0, 2)) {
            try {
              const proj = await fetchModrinthJson<{
                id: string;
                slug: string;
                title: string;
                description?: string;
                project_type: string;
              }>(`/project/${encodeURIComponent(candidate)}`);
              if (proj && proj.project_type === 'mod') {
                directHits.push({
                  project_id: proj.id,
                  slug: proj.slug,
                  title: proj.title,
                  description: proj.description ?? '',
                });
                break;
              }
            } catch {
              // ignore non-existent slug
            }
          }
          return directHits;
        })(),
        (async () => {
          try {
            const facets = JSON.stringify([
              ['project_type:mod'],
              [`versions:${mcVersion}`],
              [`categories:${loader}`],
            ]);
            const s = await fetchModrinthJson<{ hits: ModrinthSearchHit[] }>(
              `/search?query=${encodeURIComponent(searchTerms)}&facets=${encodeURIComponent(facets)}&limit=5`
            );
            return s.hits ?? [];
          } catch {
            return [] as ModrinthSearchHit[];
          }
        })(),
        (async () => {
          try {
            const s = await fetchModrinthJson<{ hits: ModrinthSearchHit[] }>(
              `/search?query=${encodeURIComponent(searchTerms)}&facets=${encodeURIComponent(
                JSON.stringify([['project_type:mod']])
              )}&limit=4`
            );
            return s.hits ?? [];
          } catch {
            return [] as ModrinthSearchHit[];
          }
        })(),
        searchCurseForgeProjects(searchTerms, slugCandidates, mcVersion, loader, cfKey, false),
        lookupCurseForgeWidget(slugCandidates, mcVersion, loader),
        searchGitHubModReleases(searchTerms, mcVersion, loader, parsed.ownerRepo),
        (async (): Promise<WebModSearchResult[]> => {
          try {
            const ddgQuery = `${searchTerms} minecraft ${mcVersion} ${loader} mod`;
            const ddgRes = await fetch(
              `https://html.duckduckgo.com/html/?q=${encodeURIComponent(ddgQuery)}`,
              {
                headers: {
                  'User-Agent': BROWSER_UA,
                  Accept: 'text/html',
                },
                signal: AbortSignal.timeout(4500),
              }
            );
            if (!ddgRes.ok || ddgRes.status === 202) return [];
            const html = (await ddgRes.text()).slice(0, 600000);
            const out: WebModSearchResult[] = [];
            const anchorRegex = /<a[^>]*class=["'][^"']*result__a[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
            let m: RegExpExecArray | null;
            while ((m = anchorRegex.exec(html)) !== null && out.length < 6) {
              let href = m[1].replace(/&amp;/g, '&');
              if (href.startsWith('//')) href = `https:${href}`;
              try {
                const u = new URL(href, 'https://html.duckduckgo.com');
                const uddg = u.searchParams.get('uddg');
                if (uddg) href = uddg;
              } catch {
                continue;
              }
              if (!isSafePublicHttpsUrl(href)) continue;
              const titleText = m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
              if (!titleText) continue;
              if (!isRelevantWebHit(searchTerms, titleText, href)) continue;
              const host = new URL(href).hostname.replace(/^www\./, '').toLowerCase();
              const source: WebModSearchResult['source'] = host.includes('modrinth')
                ? 'modrinth'
                : host.includes('curseforge')
                  ? 'curseforge'
                  : host.includes('github.com')
                    ? 'github'
                    : host.includes('minecraft-inside')
                      ? 'minecraft-inside'
                      : 'web';
              out.push({
                id: `ddg-${out.length}-${compactNormalize(href).slice(0, 16)}`,
                source,
                title: titleText,
                projectUrl: href,
                note: `Веб-поиск (${host})`,
              });
            }
            return out;
          } catch {
            return [];
          }
        })(),
      ]);

      // Resolve top 4 Modrinth hits (balanced so Modrinth doesn't crowd out CurseForge / GitHub)
      const mergedHits: ModrinthSearchHit[] = [];
      for (const h of [...mrDirect, ...mrStrict, ...mrBroad]) {
        if (!mergedHits.some((x) => x.project_id === h.project_id)) {
          mergedHits.push(h);
        }
      }
      const targetKey = parsed.slug || searchTerms;
      mergedHits.sort(
        (a, b) =>
          scoreSearchHit(b, targetKey, searchTerms, slugCandidates) -
          scoreSearchHit(a, targetKey, searchTerms, slugCandidates)
      );

      const modrinthCap = parsed.kind === 'modrinth' ? 6 : 4;
      const cfCap = parsed.kind === 'curseforge' ? 6 : 4;

      await Promise.all([
        Promise.all(
          mergedHits.slice(0, modrinthCap).map(async (hit) => {
            try {
              const strictVers = await fetchModrinthJson<ModrinthVersion[]>(
                `/project/${encodeURIComponent(hit.project_id)}/version?loaders=${encodeURIComponent(
                  JSON.stringify([loader])
                )}&game_versions=${encodeURIComponent(JSON.stringify([mcVersion]))}`
              );
              let bestVer = pickBestVersion(strictVers);
              let note = `${mcVersion} · ${loader}`;

              if (!bestVer) {
                const anyVers = await fetchModrinthJson<ModrinthVersion[]>(
                  `/project/${encodeURIComponent(hit.project_id)}/version`
                );
                bestVer = pickBestVersion(anyVers);
                if (bestVer) {
                  note = `Другая версия: ${bestVer.game_versions.slice(0, 2).join(', ')} (${bestVer.loaders.join(', ')})`;
                }
              }

              const file = bestVer ? pickPrimaryFile(bestVer) : undefined;
              results.push({
                id: `mr-${hit.project_id}`,
                source: 'modrinth',
                title: hit.title,
                description: hit.description,
                projectUrl: `https://modrinth.com/mod/${hit.slug}`,
                versionNumber: bestVer?.version_number,
                fileName: file?.filename,
                fileSize: file?.size,
                downloadUrl: file?.url,
                datePublished: bestVer?.date_published,
                gameVersions: bestVer?.game_versions,
                loaders: bestVer?.loaders,
                note,
              });
            } catch {
              results.push({
                id: `mr-${hit.project_id}`,
                source: 'modrinth',
                title: hit.title,
                description: hit.description,
                projectUrl: `https://modrinth.com/mod/${hit.slug}`,
                note: 'Открыть на Modrinth',
              });
            }
          })
        ),
        Promise.all(
          cfProjects.slice(0, cfCap).map(async (cfProj) => {
            const resolved = await fetchCurseForgeProjectMatch(
              cfProj,
              mcVersion,
              loader,
              cfKey,
              undefined,
              false,
              'name_search',
              true
            );
            const projectUrl =
              cfProj.links?.websiteUrl ?? `https://www.curseforge.com/minecraft/mc-mods/${cfProj.slug}`;
            if (resolved?.match) {
              results.push({
                id: `cf-${cfProj.id}`,
                source: 'curseforge',
                title: cfProj.name,
                description: cfProj.summary,
                projectUrl: resolved.match.projectUrl,
                versionNumber: resolved.match.latestVersionNumber,
                fileName: resolved.match.latestFileName,
                fileSize: resolved.match.latestFileSize,
                downloadUrl: resolved.match.downloadUrl,
                datePublished: resolved.match.datePublished,
                gameVersions: resolved.match.gameVersions,
                loaders: resolved.match.loaders,
                note: resolved.note ? `CurseForge · ${resolved.note}` : `${mcVersion} · ${loader} · CurseForge`,
              });
            } else {
              results.push({
                id: `cf-${cfProj.id}`,
                source: 'curseforge',
                title: cfProj.name,
                description: cfProj.summary,
                projectUrl,
                note: `CurseForge (нет автоподбора под ${mcVersion} ${loader} — откройте страницу)`,
              });
            }
          })
        ),
      ]);

      if (cfWidgetExact && !results.some((r) => r.id === `cf-${cfWidgetExact.projectId}` || r.fileName === cfWidgetExact.latestFileName)) {
        results.push({
          id: `cf-${cfWidgetExact.projectId}`,
          source: 'curseforge',
          title: cfWidgetExact.projectTitle,
          projectUrl: cfWidgetExact.projectUrl,
          versionNumber: cfWidgetExact.latestVersionNumber,
          fileName: cfWidgetExact.latestFileName,
          fileSize: cfWidgetExact.latestFileSize,
          downloadUrl: cfWidgetExact.downloadUrl,
          datePublished: cfWidgetExact.datePublished,
          gameVersions: cfWidgetExact.gameVersions,
          loaders: cfWidgetExact.loaders,
          note: `${mcVersion} · ${loader} · CurseForge CDN`,
        });
      }

      for (const gh of ghRes) {
        if (!results.some((r) => r.downloadUrl && r.downloadUrl === gh.downloadUrl)) {
          results.push(gh);
        }
      }

      for (const webItem of ddgResults) {
        if (!results.some((r) => r.projectUrl === webItem.projectUrl)) {
          results.push(webItem);
        }
      }

      if (parsed.kind === 'minecraft-inside' && parsed.url && !results.some((r) => r.projectUrl === parsed.url)) {
        results.push({
          id: 'mi-page-ref',
          source: 'minecraft-inside',
          title: `Minecraft-Inside: ${parsed.slug || searchTerms}`,
          projectUrl: parsed.url,
          note: 'Исходная ссылка (скачивание вручную при наличии капчи Cloudflare)',
        });
      }

      const rankSearchResult = (item: WebModSearchResult): number => {
        const slugFromUrl = item.projectUrl.split('/').filter(Boolean).pop() ?? '';
        const textScore = scoreCatalogMatch(slugFromUrl, item.title, targetKey, searchTerms, slugCandidates);
        let score = textScore;
        if (item.downloadUrl) score += 25;
        if (!item.note?.startsWith('Другая версия')) score += 8;
        if (parsed.kind === item.source) score += 40;
        return score;
      };
      results.sort((a, b) => rankSearchResult(b) - rankSearchResult(a));

      res.json({
        results,
        parsedSiteNote,
        externalSearchLinks: buildExternalSearchLinks(searchTerms, mcVersion, loader),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Ошибка поиска по сайтам',
      });
    }
  });

  // Pre-flight inspection for installing a new mod by name and/or link BEFORE downloading .jar files
  app.post('/api/mods/inspect-install', async (req, res) => {
    try {
      const body = req.body as {
        query?: string;
        url?: string;
        mcVersion?: string;
        loader?: ModLoader;
        installedModIds?: string[];
      };

      const rawName = typeof body.query === 'string' ? body.query.trim() : '';
      const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
      if (!rawName && !rawUrl) {
        res.status(400).json({ error: 'Укажите название мода или вставьте ссылку на него.' });
        return;
      }

      const mcVersion =
        typeof body.mcVersion === 'string' && body.mcVersion.trim() ? body.mcVersion.trim() : '1.21.1';
      const loader: ModLoader =
        body.loader && ['fabric', 'neoforge', 'forge', 'quilt'].includes(body.loader)
          ? body.loader
          : 'neoforge';

      const installedSet = new Set(
        (Array.isArray(body.installedModIds) ? body.installedModIds : [])
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean)
      );
      if (installedSet.has('fabric-api')) installedSet.add('fabric');

      const parsedUrl = rawUrl ? parseExternalModUrl(rawUrl) : null;
      const searchTerms = rawName || parsedUrl?.query || rawUrl;
      const slugCandidates = normalizeSlugCandidate(
        parsedUrl?.slug || searchTerms,
        rawName || parsedUrl?.query || searchTerms
      );
      const externalSearchLinks = buildExternalSearchLinks(searchTerms, mcVersion, loader);

      let modMatch: ModUpdateMatch | undefined;
      let homepageUrl: string | undefined = parsedUrl?.url;
      let note: string | undefined;
      const cfKey = process.env.CURSEFORGE_API_KEY?.trim();

      const resolveModrinthCandidate = async (): Promise<{
        match?: ModUpdateMatch;
        score: number;
        fallbackHomepage?: string;
        fallbackNote?: string;
      }> => {
        let resolvedProject: { id: string; slug: string; title: string } | null = null;
        let matchedBy: ModUpdateMatch['matchedBy'] = 'mod_id';
        let bestScore = 0;

        for (const candidate of slugCandidates.slice(0, 3)) {
          try {
            const proj = await fetchModrinthJson<{
              id: string;
              slug: string;
              title: string;
              project_type: string;
            }>(`/project/${encodeURIComponent(candidate)}`);
            if (proj && proj.project_type === 'mod') {
              resolvedProject = { id: proj.id, slug: proj.slug, title: proj.title };
              bestScore = scoreCatalogMatch(proj.slug, proj.title, parsedUrl?.slug || searchTerms, searchTerms, slugCandidates);
              break;
            }
          } catch {
            // continue
          }
        }

        if (!resolvedProject) {
          try {
            const facets = JSON.stringify([
              ['project_type:mod'],
              [`versions:${mcVersion}`],
              [`categories:${loader}`],
            ]);
            const s = await fetchModrinthJson<{ hits: ModrinthSearchHit[] }>(
              `/search?query=${encodeURIComponent(searchTerms)}&facets=${encodeURIComponent(facets)}&limit=6`
            );
            if (s.hits?.length) {
              const ranked = [...s.hits].sort(
                (a, b) =>
                  scoreSearchHit(b, parsedUrl?.slug || searchTerms, searchTerms, slugCandidates) -
                  scoreSearchHit(a, parsedUrl?.slug || searchTerms, searchTerms, slugCandidates)
              );
              const best = ranked[0];
              const hitScore = scoreSearchHit(best, parsedUrl?.slug || searchTerms, searchTerms, slugCandidates);
              if (hitScore >= 60) {
                resolvedProject = { id: best.project_id, slug: best.slug, title: best.title };
                matchedBy = 'name_search';
                bestScore = hitScore;
              }
            }
          } catch {
            // ignore
          }
        }

        if (!resolvedProject) return { score: 0 };

        try {
          const versions = await fetchModrinthJson<ModrinthVersion[]>(
            `/project/${encodeURIComponent(resolvedProject.id)}/version?loaders=${encodeURIComponent(
              JSON.stringify([loader])
            )}&game_versions=${encodeURIComponent(JSON.stringify([mcVersion]))}`
          );
          const bestVer = pickBestVersion(versions);
          const file = bestVer ? pickPrimaryFile(bestVer) : undefined;
          if (bestVer && file) {
            return {
              score: bestScore,
              match: {
                source: 'modrinth',
                projectId: resolvedProject.id,
                projectSlug: resolvedProject.slug,
                projectTitle: resolvedProject.title,
                projectUrl: `https://modrinth.com/mod/${resolvedProject.slug}`,
                latestVersionNumber: bestVer.version_number,
                latestVersionId: bestVer.id,
                latestFileName: file.filename,
                latestFileSize: file.size,
                latestFileSha1: file.hashes?.sha1,
                downloadUrl: file.url,
                datePublished: bestVer.date_published,
                changelog: bestVer.changelog,
                gameVersions: bestVer.game_versions,
                loaders: bestVer.loaders,
                matchedBy,
                requiredProjectIds: extractRequiredProjectIds(bestVer),
              },
            };
          }
          return {
            score: 0,
            fallbackHomepage: `https://modrinth.com/mod/${resolvedProject.slug}`,
            fallbackNote: `Проект «${resolvedProject.title}» найден на Modrinth, но у него нет файла под ${mcVersion} (${loader}).`,
          };
        } catch {
          return { score: 0 };
        }
      };

      const resolveCurseForgeCandidate = async (): Promise<{ match?: ModUpdateMatch; score: number }> => {
        const cfMatch = await lookupCurseForgeMulti(
          parsedUrl?.slug || searchTerms,
          searchTerms,
          slugCandidates,
          mcVersion,
          loader,
          cfKey,
          undefined,
          false,
          parsedUrl?.kind === 'curseforge' ? 10 : 60
        );
        if (!cfMatch) return { score: 0 };
        const sc = scoreCatalogMatch(
          cfMatch.projectSlug || '',
          cfMatch.projectTitle,
          parsedUrl?.slug || searchTerms,
          searchTerms,
          slugCandidates
        );
        return { match: cfMatch, score: sc };
      };

      // 1. Direct .jar URL pasted by user
      if (parsedUrl?.kind === 'direct_jar' && parsedUrl.url && isSafePublicHttpsUrl(parsedUrl.url)) {
        const fn = parsedUrl.query || 'mod.jar';
        modMatch = {
          source: 'unknown',
          projectId: fn,
          projectSlug: parsedUrl.slug,
          projectTitle: rawName || fn.replace(/\.jar$/i, ''),
          projectUrl: parsedUrl.url,
          latestVersionNumber: 'из ссылки',
          latestVersionId: fn,
          latestFileName: fn,
          latestFileSize: 0,
          downloadUrl: parsedUrl.url,
          datePublished: new Date().toISOString(),
          gameVersions: [mcVersion],
          loaders: [loader],
          matchedBy: 'name_search',
        };
        note = 'Прямая ссылка на .jar — зависимости из манифеста проверятся после скачивания.';
      }

      // 2. Explicit CurseForge link -> check CurseForge FIRST
      if (!modMatch && parsedUrl?.kind === 'curseforge') {
        const cfRes = await resolveCurseForgeCandidate();
        if (cfRes.match) {
          modMatch = cfRes.match;
          homepageUrl = cfRes.match.projectUrl;
        }
      }

      // 3. Explicit GitHub link -> check GitHub Releases FIRST
      if (!modMatch && parsedUrl?.kind === 'github' && parsedUrl.ownerRepo) {
        const ghList = await searchGitHubModReleases(searchTerms, mcVersion, loader, parsedUrl.ownerRepo);
        const first = ghList.find((g) => g.downloadUrl);
        if (first && first.downloadUrl) {
          modMatch = {
            source: 'unknown',
            projectId: first.id,
            projectSlug: parsedUrl.slug,
            projectTitle: rawName || first.title,
            projectUrl: first.projectUrl,
            latestVersionNumber: first.versionNumber || 'release',
            latestVersionId: first.id,
            latestFileName: first.fileName || `${parsedUrl.slug || 'mod'}.jar`,
            latestFileSize: first.fileSize || 0,
            downloadUrl: first.downloadUrl,
            datePublished: first.datePublished || new Date().toISOString(),
            gameVersions: [mcVersion],
            loaders: [loader],
            matchedBy: 'name_search',
          };
          homepageUrl = first.projectUrl;
        }
      }

      // 4. Explicit Modrinth link -> check Modrinth FIRST, then CurseForge fallback
      if (!modMatch && parsedUrl?.kind === 'modrinth') {
        const mrRes = await resolveModrinthCandidate();
        if (mrRes.match) {
          modMatch = mrRes.match;
          homepageUrl = mrRes.match.projectUrl;
        } else {
          if (mrRes.fallbackNote) note = mrRes.fallbackNote;
          if (mrRes.fallbackHomepage) homepageUrl = mrRes.fallbackHomepage;
        }
      }

      // 5. General name query or fallback -> race Modrinth & CurseForge in parallel and pick the better relevance match!
      if (!modMatch) {
        const [mrRes, cfRes] = await Promise.all([
          parsedUrl?.kind === 'modrinth' ? Promise.resolve({ score: 0 } as { match?: ModUpdateMatch; score: number; fallbackHomepage?: string; fallbackNote?: string }) : resolveModrinthCandidate(),
          parsedUrl?.kind === 'curseforge' ? Promise.resolve({ score: 0 } as { match?: ModUpdateMatch; score: number }) : resolveCurseForgeCandidate(),
        ]);

        if (mrRes.match && cfRes.match) {
          modMatch = cfRes.score > mrRes.score ? cfRes.match : mrRes.match;
          homepageUrl = modMatch.projectUrl;
        } else if (mrRes.match) {
          modMatch = mrRes.match;
          homepageUrl = mrRes.match.projectUrl;
        } else if (cfRes.match) {
          modMatch = cfRes.match;
          homepageUrl = cfRes.match.projectUrl;
        } else {
          if (mrRes.fallbackNote) note = mrRes.fallbackNote;
          if (mrRes.fallbackHomepage) homepageUrl = mrRes.fallbackHomepage;
          // Last-resort GitHub releases check by name
          const ghFallback = await searchGitHubModReleases(searchTerms, mcVersion, loader);
          const firstGh = ghFallback.find((g) => g.downloadUrl);
          if (firstGh && firstGh.downloadUrl) {
            modMatch = {
              source: 'unknown',
              projectId: firstGh.id,
              projectSlug: parsedUrl?.slug || compactNormalize(searchTerms),
              projectTitle: firstGh.title,
              projectUrl: firstGh.projectUrl,
              latestVersionNumber: firstGh.versionNumber || 'release',
              latestVersionId: firstGh.id,
              latestFileName: firstGh.fileName || `${searchTerms}.jar`,
              latestFileSize: firstGh.fileSize || 0,
              downloadUrl: firstGh.downloadUrl,
              datePublished: firstGh.datePublished || new Date().toISOString(),
              gameVersions: [mcVersion],
              loaders: [loader],
              matchedBy: 'name_search',
            };
            homepageUrl = firstGh.projectUrl;
          }
        }
      }

      // 6. Ahead-of-time recursive required dependency resolution (both Modrinth & CurseForge!)
      const dependencies: InstallDependencyPlanItem[] = [];
      if (modMatch?.requiredProjectIds?.length) {
        const visitedProjects = new Set<string>([modMatch.projectId]);
        const queue: string[] = [...modMatch.requiredProjectIds];

        while (queue.length > 0 && dependencies.length < 12) {
          const depProjectId = queue.shift()!;
          if (visitedProjects.has(depProjectId)) continue;
          visitedProjects.add(depProjectId);

          let depTitle = depProjectId;
          let depSlug = depProjectId;
          try {
            const p = await fetchModrinthJson<{ id: string; slug: string; title: string }>(
              `/project/${encodeURIComponent(depProjectId)}`
            );
            depTitle = p.title;
            depSlug = p.slug;
          } catch {
            // keep ID fallback
          }

          const depNormAliases = normalizeSlugCandidate(depSlug, depTitle);
          const alreadyInstalled =
            installedSet.has(depSlug.toLowerCase()) ||
            depNormAliases.some((a) => installedSet.has(a.toLowerCase()));

          if (alreadyInstalled) {
            dependencies.push({
              id: depProjectId,
              modId: depSlug,
              name: depTitle,
              status: 'already_installed',
              selected: false,
              installedModName: depTitle,
            });
            continue;
          }

          let depMatch: ModUpdateMatch | undefined;
          try {
            const depVers = await fetchModrinthJson<ModrinthVersion[]>(
              `/project/${encodeURIComponent(depProjectId)}/version?loaders=${encodeURIComponent(
                JSON.stringify([loader])
              )}&game_versions=${encodeURIComponent(JSON.stringify([mcVersion]))}`
            );
            const bestDep = pickBestVersion(depVers);
            const depFile = bestDep ? pickPrimaryFile(bestDep) : undefined;
            if (bestDep && depFile) {
              const nestedReq = extractRequiredProjectIds(bestDep);
              for (const nextId of nestedReq) {
                if (!visitedProjects.has(nextId)) queue.push(nextId);
              }
              depMatch = {
                source: 'modrinth',
                projectId: depProjectId,
                projectSlug: depSlug,
                projectTitle: depTitle,
                projectUrl: `https://modrinth.com/mod/${depSlug}`,
                latestVersionNumber: bestDep.version_number,
                latestVersionId: bestDep.id,
                latestFileName: depFile.filename,
                latestFileSize: depFile.size,
                latestFileSha1: depFile.hashes?.sha1,
                downloadUrl: depFile.url,
                datePublished: bestDep.date_published,
                gameVersions: bestDep.game_versions,
                loaders: bestDep.loaders,
                matchedBy: 'mod_id',
                requiredProjectIds: nestedReq,
              };
            }
          } catch {
            // fallback to CurseForge
          }

          if (!depMatch) {
            const cfDep = await lookupCurseForgeMulti(depSlug, depTitle, depNormAliases, mcVersion, loader, cfKey);
            if (cfDep) depMatch = cfDep;
          }

          if (depMatch) {
            dependencies.push({
              id: depProjectId,
              modId: depSlug,
              name: depMatch.projectTitle || depTitle,
              status: 'ready_to_install',
              selected: true,
              match: depMatch,
            });
          } else {
            dependencies.push({
              id: depProjectId,
              modId: depSlug,
              name: depTitle,
              status: 'not_found',
              selected: false,
              searchLinks: buildExternalSearchLinks(depTitle, mcVersion, loader),
            });
          }
        }
      }

      if (modMatch?.requiredCurseForgeIds?.length) {
        const cfDepProjects = await fetchCurseForgeProjectsByIds(modMatch.requiredCurseForgeIds, cfKey);
        for (const depProj of cfDepProjects) {
          if (dependencies.length >= 12) break;
          const depNormAliases = normalizeSlugCandidate(depProj.slug, depProj.name);
          const alreadyInstalled =
            installedSet.has(depProj.slug.toLowerCase()) ||
            depNormAliases.some((a) => installedSet.has(a.toLowerCase()));

          if (alreadyInstalled) {
            dependencies.push({
              id: `cf-${depProj.id}`,
              modId: depProj.slug,
              name: depProj.name,
              status: 'already_installed',
              selected: false,
              installedModName: depProj.name,
            });
            continue;
          }

          const cfResolved = await fetchCurseForgeProjectMatch(depProj, mcVersion, loader, cfKey);
          if (cfResolved?.match) {
            dependencies.push({
              id: `cf-${depProj.id}`,
              modId: depProj.slug,
              name: depProj.name,
              status: 'ready_to_install',
              selected: true,
              match: cfResolved.match,
            });
          } else {
            dependencies.push({
              id: `cf-${depProj.id}`,
              modId: depProj.slug,
              name: depProj.name,
              status: 'not_found',
              selected: false,
              searchLinks: buildExternalSearchLinks(depProj.name, mcVersion, loader),
            });
          }
        }
      }

      const payload: InstallInspectionResult = {
        found: Boolean(modMatch),
        queryUsed: searchTerms,
        modMatch,
        homepageUrl,
        note:
          note ??
          (!modMatch
            ? `Совместимый файл для ${mcVersion} (${loader}) не найден автоматически — проверьте поиск в интернете ниже.`
            : undefined),
        dependencies,
        externalSearchLinks,
      };

      res.json(payload);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Ошибка проверки мода перед установкой',
      });
    }
  });

  app.post('/api/mods/check-migration', async (req, res) => {
    try {
      const body = req.body as {
        targetMcVersion?: string;
        targetLoader?: ModLoader;
        sourceLoader?: ModLoader;
        mods?: Array<CheckModInput & { requiredDepIds?: string[] }>;
      };

      const targetMcVersion =
        typeof body.targetMcVersion === 'string' && body.targetMcVersion.trim()
          ? body.targetMcVersion.trim()
          : '1.21.4';
      const targetLoader: ModLoader =
        body.targetLoader && ['fabric', 'neoforge', 'forge', 'quilt'].includes(body.targetLoader)
          ? body.targetLoader
          : 'neoforge';
      const sourceLoader: ModLoader =
        body.sourceLoader && ['fabric', 'neoforge', 'forge', 'quilt'].includes(body.sourceLoader)
          ? body.sourceLoader
          : targetLoader;

      const mods = Array.isArray(body.mods) ? body.mods.slice(0, 250) : [];
      if (mods.length === 0) {
        res.json({
          summary: summarizeMigrationResults(targetMcVersion, targetLoader, []),
          results: [],
        });
        return;
      }

      // Step 1: Resolve Modrinth project IDs from installed .jar SHA-1 hashes across ANY MC version/loader
      const validHashes = mods.map((m) => m.sha1).filter((h) => /^[a-f0-9]{40}$/i.test(h));
      let hashVersionMap: Record<string, ModrinthVersion> = {};
      if (validHashes.length > 0) {
        try {
          hashVersionMap = await fetchModrinthJson<Record<string, ModrinthVersion>>('/version_files', {
            method: 'POST',
            body: JSON.stringify({ hashes: validHashes, algorithm: 'sha1' }),
          });
        } catch {
          hashVersionMap = {};
        }
      }

      const hashProjectIds = Array.from(
        new Set(Object.values(hashVersionMap).map((v) => v.project_id).filter(Boolean))
      );
      const projectMetaCache = new Map<string, { id: string; slug: string; title: string }>();

      if (hashProjectIds.length > 0) {
        try {
          const projects = await fetchModrinthJson<Array<{ id: string; slug: string; title: string }>>(
            `/projects?ids=${encodeURIComponent(JSON.stringify(hashProjectIds))}`
          );
          for (const p of projects) {
            projectMetaCache.set(p.id, { id: p.id, slug: p.slug, title: p.title });
          }
        } catch {
          // continue without pre-fetched titles
        }
      }

      const depCheckCache = new Map<string, MigrationDependencyCheck>();
      const cfKey = process.env.CURSEFORGE_API_KEY?.trim();

      const checkModrinthDepTarget = async (
        projectId: string,
        fallbackName?: string
      ): Promise<MigrationDependencyCheck> => {
        const cached = depCheckCache.get(projectId);
        if (cached) return cached;

        let depTitle = fallbackName || projectId;
        let depSlug = projectId;
        const metaCached = projectMetaCache.get(projectId);
        if (metaCached) {
          depTitle = metaCached.title;
          depSlug = metaCached.slug;
        } else {
          try {
            const p = await fetchModrinthJson<{ id: string; slug: string; title: string }>(
              `/project/${encodeURIComponent(projectId)}`
            );
            projectMetaCache.set(p.id, { id: p.id, slug: p.slug, title: p.title });
            depTitle = p.title;
            depSlug = p.slug;
          } catch {
            // keep fallback
          }
        }

        try {
          const depVersions = await fetchModrinthJson<ModrinthVersion[]>(
            `/project/${encodeURIComponent(projectId)}/version?loaders=${encodeURIComponent(
              JSON.stringify([targetLoader])
            )}&game_versions=${encodeURIComponent(JSON.stringify([targetMcVersion]))}`
          );
          const bestDep = pickBestVersion(depVersions);
          const depFile = bestDep ? pickPrimaryFile(bestDep) : undefined;

          if (bestDep && depFile) {
            const check: MigrationDependencyCheck = {
              id: projectId,
              name: depTitle,
              slug: depSlug,
              ready: true,
              match: {
                source: 'modrinth',
                projectId,
                projectSlug: depSlug,
                projectTitle: depTitle,
                projectUrl: `https://modrinth.com/mod/${depSlug}`,
                latestVersionNumber: bestDep.version_number,
                latestVersionId: bestDep.id,
                latestFileName: depFile.filename,
                latestFileSize: depFile.size,
                latestFileSha1: depFile.hashes?.sha1,
                downloadUrl: depFile.url,
                datePublished: bestDep.date_published,
                gameVersions: bestDep.game_versions,
                loaders: bestDep.loaders,
                matchedBy: 'mod_id',
                requiredProjectIds: extractRequiredProjectIds(bestDep),
              },
            };
            depCheckCache.set(projectId, check);
            return check;
          }
        } catch {
          // check CFWidget fallback below
        }

        const cfDep = await lookupCurseForgeWidget([depSlug, depTitle.toLowerCase()], targetMcVersion, targetLoader);
        if (cfDep) {
          const check: MigrationDependencyCheck = {
            id: projectId,
            name: cfDep.projectTitle || depTitle,
            slug: depSlug,
            ready: true,
            match: cfDep,
          };
          depCheckCache.set(projectId, check);
          return check;
        }

        const missingCheck: MigrationDependencyCheck = {
          id: projectId,
          name: depTitle,
          slug: depSlug,
          ready: false,
        };
        depCheckCache.set(projectId, missingCheck);
        return missingCheck;
      };

      const checkLocalSlugDepTarget = async (rawModId: string): Promise<MigrationDependencyCheck> => {
        const cacheKey = `slug:${rawModId.toLowerCase()}`;
        const cached = depCheckCache.get(cacheKey);
        if (cached) return cached;

        const aliases = normalizeSlugCandidate(rawModId, rawModId.replace(/_/g, ' '));
        for (const candidate of aliases.slice(0, 3)) {
          try {
            const proj = await fetchModrinthJson<{ id: string; slug: string; title: string; project_type: string }>(
              `/project/${encodeURIComponent(candidate)}`
            );
            if (proj && proj.project_type === 'mod') {
              projectMetaCache.set(proj.id, { id: proj.id, slug: proj.slug, title: proj.title });
              const resCheck = await checkModrinthDepTarget(proj.id, proj.title);
              depCheckCache.set(cacheKey, resCheck);
              return resCheck;
            }
          } catch {
            // continue
          }
        }

        const cfDep = await lookupCurseForgeWidget(aliases, targetMcVersion, targetLoader);
        if (cfDep) {
          const check: MigrationDependencyCheck = {
            id: rawModId,
            name: cfDep.projectTitle || rawModId,
            slug: cfDep.projectSlug,
            ready: true,
            match: cfDep,
          };
          depCheckCache.set(cacheKey, check);
          return check;
        }

        const missing: MigrationDependencyCheck = {
          id: rawModId,
          name: rawModId,
          ready: false,
        };
        depCheckCache.set(cacheKey, missing);
        return missing;
      };

      const results: MigrationModResult[] = new Array(mods.length);
      const CONCURRENCY = 5;

      for (let i = 0; i < mods.length; i += CONCURRENCY) {
        const slice = mods.slice(i, i + CONCURRENCY);
        await Promise.all(
          slice.map(async (mod, offset) => {
            const idx = i + offset;
            try {
              const aliases = normalizeSlugCandidate(mod.modId, mod.name);
              let resolvedProject: { id: string; slug: string; title: string } | null = null;
              let matchedBy: ModUpdateMatch['matchedBy'] = 'mod_id';

              // A. Hash match project lookup
              const byHash = hashVersionMap[mod.sha1];
              if (byHash?.project_id) {
                const meta = projectMetaCache.get(byHash.project_id);
                resolvedProject = meta ?? {
                  id: byHash.project_id,
                  slug: byHash.project_id,
                  title: mod.name,
                };
                matchedBy = 'hash';
              }

              // B. Direct slug alias lookup
              if (!resolvedProject) {
                for (const candidate of aliases.slice(0, 2)) {
                  try {
                    const proj = await fetchModrinthJson<{
                      id: string;
                      slug: string;
                      title: string;
                      project_type: string;
                    }>(`/project/${encodeURIComponent(candidate)}`);
                    if (proj && proj.project_type === 'mod') {
                      resolvedProject = { id: proj.id, slug: proj.slug, title: proj.title };
                      projectMetaCache.set(proj.id, resolvedProject);
                      break;
                    }
                  } catch {
                    // try next slug
                  }
                }
              }

              // C. Modrinth search (first filtered on target, then broad by mod name)
              if (!resolvedProject) {
                const queryStr = mod.name && mod.name !== 'unknown' ? mod.name : mod.modId;
                const facets = JSON.stringify([['project_type:mod']]);
                const search = await fetchModrinthJson<{ hits: ModrinthSearchHit[] }>(
                  `/search?query=${encodeURIComponent(queryStr)}&facets=${encodeURIComponent(facets)}&limit=6`
                );
                if (search.hits?.length) {
                  const ranked = [...search.hits].sort(
                    (a, b) =>
                      scoreSearchHit(b, mod.modId, mod.name, aliases) -
                      scoreSearchHit(a, mod.modId, mod.name, aliases)
                  );
                  const best = ranked[0];
                  if (scoreSearchHit(best, mod.modId, mod.name, aliases) >= 60) {
                    resolvedProject = { id: best.project_id, slug: best.slug, title: best.title };
                    matchedBy = 'name_search';
                  }
                }
              }

              let targetMatch: ModUpdateMatch | undefined;
              let depChecks: MigrationDependencyCheck[] = [];

              if (resolvedProject) {
                const versions = await fetchModrinthJson<ModrinthVersion[]>(
                  `/project/${encodeURIComponent(resolvedProject.id)}/version?loaders=${encodeURIComponent(
                    JSON.stringify([targetLoader])
                  )}&game_versions=${encodeURIComponent(JSON.stringify([targetMcVersion]))}`
                );
                const bestVersion = pickBestVersion(versions);
                const file = bestVersion ? pickPrimaryFile(bestVersion) : undefined;

                if (bestVersion && file) {
                  const reqProjectIds = extractRequiredProjectIds(bestVersion);
                  targetMatch = {
                    source: 'modrinth',
                    projectId: resolvedProject.id,
                    projectSlug: resolvedProject.slug,
                    projectTitle: resolvedProject.title,
                    projectUrl: `https://modrinth.com/mod/${resolvedProject.slug}`,
                    latestVersionNumber: bestVersion.version_number,
                    latestVersionId: bestVersion.id,
                    latestFileName: file.filename,
                    latestFileSize: file.size,
                    latestFileSha1: file.hashes?.sha1,
                    downloadUrl: file.url,
                    datePublished: bestVersion.date_published,
                    changelog: bestVersion.changelog,
                    gameVersions: bestVersion.game_versions,
                    loaders: bestVersion.loaders,
                    matchedBy,
                    requiredProjectIds: reqProjectIds,
                  };

                  // Preload project metadata for all required dependencies in one batch call
                  const missingMetaIds = reqProjectIds.filter((id) => !projectMetaCache.has(id));
                  if (missingMetaIds.length > 0) {
                    try {
                      const depProjects = await fetchModrinthJson<Array<{ id: string; slug: string; title: string }>>(
                        `/projects?ids=${encodeURIComponent(JSON.stringify(missingMetaIds))}`
                      );
                      for (const dp of depProjects) {
                        projectMetaCache.set(dp.id, { id: dp.id, slug: dp.slug, title: dp.title });
                      }
                    } catch {
                      // ignore batch metadata failure
                    }
                  }

                  if (reqProjectIds.length > 0) {
                    depChecks = await Promise.all(
                      reqProjectIds.map((depId) => checkModrinthDepTarget(depId))
                    );
                  }
                }
              }

              // D. CurseForge multi-source fallback when Modrinth didn't have a target build
              if (!targetMatch) {
                const cfMatch = await lookupCurseForgeMulti(
                  mod.modId,
                  mod.name,
                  aliases,
                  targetMcVersion,
                  targetLoader,
                  cfKey
                );
                if (cfMatch) {
                  targetMatch = cfMatch;
                  if (sourceLoader === targetLoader && Array.isArray(mod.requiredDepIds) && mod.requiredDepIds.length > 0) {
                    depChecks = await Promise.all(
                      mod.requiredDepIds.slice(0, 8).map((depId) => checkLocalSlugDepTarget(depId))
                    );
                  }
                }
              }

              // If Modrinth build existed with empty dependency list on same loader, double check critical local deps
              if (
                targetMatch &&
                targetMatch.source === 'modrinth' &&
                depChecks.length === 0 &&
                sourceLoader === targetLoader &&
                Array.isArray(mod.requiredDepIds) &&
                mod.requiredDepIds.length > 0
              ) {
                depChecks = await Promise.all(
                  mod.requiredDepIds.slice(0, 6).map((depId) => checkLocalSlugDepTarget(depId))
                );
              }

              const missingDependencies = depChecks.filter((d) => !d.ready).map((d) => d.name);
              const status = evaluateModMigrationStatus(Boolean(targetMatch), depChecks, false);

              results[idx] = {
                id: mod.id,
                localModId: mod.modId,
                name: targetMatch?.projectTitle || mod.name,
                currentVersion: mod.currentVersion,
                status,
                targetMatch,
                dependencies: depChecks,
                missingDependencies,
              };
            } catch (err) {
              results[idx] = {
                id: mod.id,
                localModId: mod.modId,
                name: mod.name,
                currentVersion: mod.currentVersion,
                status: 'error',
                dependencies: [],
                missingDependencies: [],
                error: err instanceof Error ? err.message : 'Ошибка проверки переноса',
              };
            }
          })
        );
      }

      const summary = summarizeMigrationResults(targetMcVersion, targetLoader, results);
      res.json({ summary, results });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Ошибка проверки переноса сборки',
      });
    }
  });

  app.get('/api/download-mod', async (req, res) => {
    try {
      const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
      const fileName = typeof req.query.filename === 'string' ? req.query.filename : 'mod.jar';
      if (!rawUrl) {
        res.status(400).json({ error: 'Missing url parameter' });
        return;
      }

      let parsedUrl: URL;
      try {
        parsedUrl = new URL(rawUrl);
      } catch {
        res.status(400).json({ error: 'Invalid URL' });
        return;
      }

      if (!isSafePublicHttpsUrl(parsedUrl.toString())) {
        res.status(403).json({ error: 'Unsafe URL blocked' });
        return;
      }

      const isKnownCdn = ALLOWED_DOWNLOAD_HOSTS.has(parsedUrl.hostname);
      const isDirectJar = /\.jar(?:$|\?)/i.test(parsedUrl.pathname);

      if (!isKnownCdn && !isDirectJar) {
        res.status(403).json({ error: 'Host not in allowlist' });
        return;
      }

      let currentUrl = parsedUrl.toString();
      let upstream: Response | null = null;
      for (let hop = 0; hop < 4; hop++) {
        if (!isSafePublicHttpsUrl(currentUrl)) {
          res.status(403).json({ error: 'Unsafe redirect blocked' });
          return;
        }
        const resp = await fetch(currentUrl, {
          headers: { 'User-Agent': USER_AGENT },
          redirect: 'manual',
          signal: AbortSignal.timeout(25000),
        });
        if (resp.status >= 300 && resp.status < 400) {
          const loc = resp.headers.get('location');
          if (!loc) break;
          currentUrl = new URL(loc, currentUrl).toString();
          continue;
        }
        upstream = resp;
        break;
      }

      if (!upstream) {
        res.status(502).json({ error: 'Too many redirects' });
        return;
      }
      if (!upstream.ok) {
        res.status(upstream.status).json({ error: `Upstream download failed: ${upstream.status}` });
        return;
      }

      const arrayBuf = await upstream.arrayBuffer();
      const buf = Buffer.from(arrayBuf);
      // Verify ZIP/JAR magic bytes (PK\x03\x04 or PK\x05\x06) when downloading from arbitrary .jar links
      if (!isKnownCdn && (buf.length < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b)) {
        res.status(415).json({ error: 'Скачанный файл не является корректным .jar архивом' });
        return;
      }

      const safeFileName = path.basename(fileName).replace(/[^a-zA-Z0-9._+-]/g, '_');
      res.setHeader('Content-Type', 'application/java-archive');
      res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}"`);
      res.send(buf);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Ошибка скачивания файла',
      });
    }
  });

  app.get('/downloads/:fileName', (req, res) => {
    const rawName = String(req.params.fileName || '');
    const safeName = path.basename(rawName);
    if (!/^Kast-Pack-[a-zA-Z0-9._-]+\.zip$/.test(safeName)) {
      res.status(404).json({ error: 'Release archive not found' });
      return;
    }
    const releasesDir = path.resolve(process.cwd(), 'releases');
    const filePath = path.resolve(releasesDir, safeName);
    if (!filePath.startsWith(releasesDir + path.sep) || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Release archive not built yet' });
      return;
    }
    res.download(filePath, safeName);
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kast-Pack server listening on http://0.0.0.0:${PORT}`);
  });
}

createAppServer();
