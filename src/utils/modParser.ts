import JSZip from 'jszip';
import { parse as parseToml } from 'smol-toml';
import type {
  DependencyIssue,
  DependencyRuleType,
  EmbeddedModInfo,
  ModDependencyRule,
  ModLoader,
  ModpackEnvironment,
  ParsedMod,
  VirtualPackFile,
} from '../types/modpack';

const BUILTIN_RUNTIME_IDS = new Set([
  'minecraft',
  'neoforge',
  'forge',
  'fabricloader',
  'fabric-loader',
  'quilt_loader',
  'quilt-loader',
  'java',
  'fmlcore',
  'javafml',
  'lowcodelanguage',
  'mclanguage',
  'mixinextras',
]);

export interface JarMetadataResult {
  modId: string;
  name: string;
  version: string;
  loader: ModLoader;
  mcVersionHint?: string;
  authors: string[];
  description?: string;
  homepageUrl?: string;
  environment?: string;
  dependencies: ModDependencyRule[];
  embeddedMods: EmbeddedModInfo[];
}

function sanitizeManifestHttpUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed)) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 Б';
  const units = ['Б', 'КБ', 'МБ', 'ГБ'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, exp);
  return `${value >= 10 || exp === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[exp]}`;
}

export function parseManifestVersion(manifestText: string): string | undefined {
  const match = manifestText.match(/^Implementation-Version:\s*(.+)$/im);
  if (match?.[1]) {
    return match[1].trim();
  }
  return undefined;
}

export function extractMcVersionFromRange(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.trim();
  const match = cleaned.match(/1\.\d{1,2}(?:\.\d{1,2})?/);
  return match ? match[0] : undefined;
}

export function parseModFilenameHeuristic(fileName: string): {
  name: string;
  modId: string;
  version: string;
  loader: ModLoader;
  mcVersionHint?: string;
} {
  const base = fileName.replace(/\.jar$/i, '');
  const lower = base.toLowerCase();

  let loader: ModLoader = 'unknown';
  if (lower.includes('neoforge')) loader = 'neoforge';
  else if (lower.includes('fabric')) loader = 'fabric';
  else if (lower.includes('quilt')) loader = 'quilt';
  else if (lower.includes('forge')) loader = 'forge';

  const mcMatch = base.match(/(?:mc|[-_+])(1\.\d{1,2}(?:\.\d{1,2})?)(?=[-_+]|$)/i);
  const mcVersionHint = mcMatch?.[1];

  const versionMatch = base.match(/[-_+]v?(\d+\.\d+(?:\.\d+)*(?:[+][a-zA-Z0-9.]+)?)$/);
  const version = versionMatch?.[1] ?? 'unknown';

  let rawName = versionMatch ? base.slice(0, base.length - versionMatch[0].length) : base;
  rawName = rawName.replace(/[-_+](?:fabric|neoforge|forge|quilt|mc?1\.\d{1,2}(?:\.\d{1,2})?)+/gi, '');
  const cleanName = rawName.replace(/[-_]+/g, ' ').trim() || base;
  const modId = rawName.toLowerCase().replace(/[^a-z0-9_-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'unknown';

  return {
    name: cleanName,
    modId,
    version,
    loader,
    mcVersionHint,
  };
}

async function extractEmbeddedModsFromZip(
  zip: JSZip,
  hostModId: string,
  hostModName: string,
  hostFileName: string,
  depth: number
): Promise<EmbeddedModInfo[]> {
  if (depth > 0) return [];
  const embedded: EmbeddedModInfo[] = [];
  const seen = new Set<string>();

  const jarjarFile = zip.file('META-INF/jarjar/metadata.json');
  if (jarjarFile) {
    try {
      const parsed = JSON.parse(await jarjarFile.async('string')) as {
        jars?: Array<{
          path?: string;
          identifier?: { group?: string; artifact?: string };
          version?: { artifactVersion?: string };
        }>;
      };
      for (const entry of parsed.jars ?? []) {
        let embModId = entry.identifier?.artifact || '';
        let embVersion = entry.version?.artifactVersion || 'unknown';
        if (entry.path) {
          const innerFile = zip.file(entry.path);
          if (innerFile) {
            try {
              const innerBytes = await innerFile.async('uint8array');
              const innerMeta = await parseJarMetadataInternal(
                entry.path.split('/').pop() || 'embedded.jar',
                innerBytes,
                depth + 1
              );
              if (innerMeta.modId && innerMeta.modId !== 'unknown') embModId = innerMeta.modId;
              if (innerMeta.version && innerMeta.version !== 'unknown') embVersion = innerMeta.version;
            } catch {
              // keep jarjar metadata fallback
            }
          }
        }
        const key = embModId.toLowerCase();
        if (key && !BUILTIN_RUNTIME_IDS.has(key) && !seen.has(key)) {
          seen.add(key);
          embedded.push({
            modId: embModId,
            version: embVersion,
            hostModId,
            hostModName,
            hostFileName,
          });
        }
      }
    } catch {
      // ignore invalid jarjar metadata
    }
  }

  return embedded;
}

export async function parseJarMetadata(
  fileName: string,
  data: ArrayBuffer | Uint8Array
): Promise<JarMetadataResult> {
  return parseJarMetadataInternal(fileName, data, 0);
}

async function parseJarMetadataInternal(
  fileName: string,
  data: ArrayBuffer | Uint8Array,
  depth: number
): Promise<JarMetadataResult> {
  const heuristic = parseModFilenameHeuristic(fileName);

  try {
    const zip = await JSZip.loadAsync(data);

    const manifestFile = zip.file('META-INF/MANIFEST.MF');
    const manifestVersion = manifestFile
      ? parseManifestVersion(await manifestFile.async('string'))
      : undefined;

    // 1. Fabric (fabric.mod.json)
    const fabricFile = zip.file('fabric.mod.json');
    if (fabricFile) {
      const raw = await fabricFile.async('string');
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const authorsRaw = Array.isArray(parsed.authors) ? parsed.authors : [];
      const authors = authorsRaw
        .map((a) => (typeof a === 'string' ? a : (a as { name?: string })?.name ?? ''))
        .filter(Boolean);
      const depends = (parsed.depends ?? {}) as Record<string, unknown>;
      const breaks = ((parsed.breaks ?? parsed.conflicts) ?? {}) as Record<string, unknown>;
      const mcHint = extractMcVersionFromRange(
        Array.isArray(depends.minecraft) ? depends.minecraft[0] : depends.minecraft
      );

      const modId = typeof parsed.id === 'string' ? parsed.id : heuristic.modId;
      const name =
        typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : heuristic.name;

      const dependencies: ModDependencyRule[] = [];
      for (const [depId, rangeVal] of Object.entries(depends)) {
        const lower = depId.toLowerCase();
        if (BUILTIN_RUNTIME_IDS.has(lower)) continue;
        const range = Array.isArray(rangeVal) ? String(rangeVal[0] ?? '*') : String(rangeVal ?? '*');
        dependencies.push({ modId: depId, type: 'required', versionRange: range });
      }
      for (const [depId, rangeVal] of Object.entries(breaks)) {
        const lower = depId.toLowerCase();
        if (BUILTIN_RUNTIME_IDS.has(lower)) continue;
        const range = Array.isArray(rangeVal) ? String(rangeVal[0] ?? '*') : String(rangeVal ?? '*');
        dependencies.push({ modId: depId, type: 'incompatible', versionRange: range });
      }

      const embeddedMods: EmbeddedModInfo[] = [];
      if (depth === 0 && Array.isArray(parsed.jars)) {
        for (const jarEntry of parsed.jars as Array<{ file?: string }>) {
          if (!jarEntry?.file) continue;
          const inner = zip.file(jarEntry.file);
          if (!inner) continue;
          try {
            const innerMeta = await parseJarMetadataInternal(
              jarEntry.file.split('/').pop() || 'embedded.jar',
              await inner.async('uint8array'),
              depth + 1
            );
            if (innerMeta.modId && !BUILTIN_RUNTIME_IDS.has(innerMeta.modId.toLowerCase())) {
              embeddedMods.push({
                modId: innerMeta.modId,
                version: innerMeta.version,
                hostModId: modId,
                hostModName: name,
                hostFileName: fileName,
              });
            }
          } catch {
            // ignore unreadable inner jar
          }
        }
      }

      const contactObj =
        parsed.contact && typeof parsed.contact === 'object'
          ? (parsed.contact as Record<string, unknown>)
          : {};
      const homepageUrl =
        sanitizeManifestHttpUrl(contactObj.homepage) ??
        sanitizeManifestHttpUrl(contactObj.sources) ??
        sanitizeManifestHttpUrl(contactObj.issues);

      return {
        modId,
        name,
        version: typeof parsed.version === 'string' ? parsed.version : heuristic.version,
        loader: 'fabric',
        mcVersionHint: mcHint ?? heuristic.mcVersionHint,
        authors,
        description: typeof parsed.description === 'string' ? parsed.description : undefined,
        homepageUrl,
        environment: typeof parsed.environment === 'string' ? parsed.environment.trim() : undefined,
        dependencies,
        embeddedMods,
      };
    }

    // 2. Quilt (quilt.mod.json)
    const quiltFile = zip.file('quilt.mod.json');
    if (quiltFile) {
      const raw = await quiltFile.async('string');
      const parsed = JSON.parse(raw) as {
        quilt_loader?: {
          id?: string;
          version?: string;
          metadata?: { name?: string; description?: string; contributors?: Record<string, string> };
          depends?: Array<string | { id?: string; versions?: string; optional?: boolean }>;
          breaks?: Array<string | { id?: string; versions?: string }>;
        };
      };
      const ql = parsed.quilt_loader;
      if (ql) {
        const dependencies: ModDependencyRule[] = [];
        for (const d of ql.depends ?? []) {
          const depId = typeof d === 'string' ? d : d.id ?? '';
          if (!depId || BUILTIN_RUNTIME_IDS.has(depId.toLowerCase())) continue;
          const optional = typeof d === 'object' && Boolean(d.optional);
          dependencies.push({
            modId: depId,
            type: optional ? 'optional' : 'required',
            versionRange: typeof d === 'object' ? d.versions : undefined,
          });
        }
        for (const b of ql.breaks ?? []) {
          const depId = typeof b === 'string' ? b : b.id ?? '';
          if (!depId || BUILTIN_RUNTIME_IDS.has(depId.toLowerCase())) continue;
          dependencies.push({
            modId: depId,
            type: 'incompatible',
            versionRange: typeof b === 'object' ? b.versions : undefined,
          });
        }

        const qlMeta = ql.metadata as {
          name?: string;
          description?: string;
          contributors?: Record<string, string>;
          contact?: { homepage?: string; sources?: string; issues?: string };
        } | undefined;
        return {
          modId: ql.id || heuristic.modId,
          name: qlMeta?.name || heuristic.name,
          version: ql.version || heuristic.version,
          loader: 'quilt',
          mcVersionHint: heuristic.mcVersionHint,
          authors: qlMeta?.contributors ? Object.keys(qlMeta.contributors) : [],
          description: qlMeta?.description,
          homepageUrl:
            sanitizeManifestHttpUrl(qlMeta?.contact?.homepage) ??
            sanitizeManifestHttpUrl(qlMeta?.contact?.sources),
          dependencies,
          embeddedMods: [],
        };
      }
    }

    // 3. NeoForge (META-INF/neoforge.mods.toml) or Forge/NeoForge (META-INF/mods.toml)
    const neoforgeTomlFile = zip.file('META-INF/neoforge.mods.toml');
    const forgeTomlFile = zip.file('META-INF/mods.toml');
    const tomlFile = neoforgeTomlFile ?? forgeTomlFile;

    if (tomlFile) {
      const rawToml = await tomlFile.async('string');
      const parsed = parseToml(rawToml) as Record<string, unknown>;
      const modsList = Array.isArray(parsed.mods) ? (parsed.mods as Array<Record<string, unknown>>) : [];
      const firstMod = modsList[0] ?? {};

      let detectedLoader: ModLoader = neoforgeTomlFile ? 'neoforge' : 'forge';
      const depsObj = parsed.dependencies as Record<string, Array<Record<string, unknown>>> | undefined;
      let mcHint = heuristic.mcVersionHint;
      const dependencies: ModDependencyRule[] = [];

      if (depsObj) {
        const allDeps = Object.values(depsObj).flat();
        for (const dep of allDeps) {
          const rawDepId = String(dep.modId ?? '').trim();
          const depId = rawDepId.toLowerCase();
          if (depId === 'neoforge') {
            detectedLoader = 'neoforge';
          } else if (depId === 'minecraft' && !mcHint) {
            mcHint = extractMcVersionFromRange(dep.versionRange);
          }

          if (!rawDepId || BUILTIN_RUNTIME_IDS.has(depId)) continue;

          let ruleType: DependencyRuleType = 'required';
          if (typeof dep.type === 'string') {
            const t = dep.type.toLowerCase();
            if (t === 'incompatible') ruleType = 'incompatible';
            else if (t === 'discouraged') ruleType = 'discouraged';
            else if (t === 'optional') ruleType = 'optional';
            else ruleType = 'required';
          } else if (typeof dep.mandatory === 'boolean') {
            ruleType = dep.mandatory ? 'required' : 'optional';
          }

          dependencies.push({
            modId: rawDepId,
            type: ruleType,
            versionRange: typeof dep.versionRange === 'string' ? dep.versionRange : undefined,
            reason: typeof dep.reason === 'string' ? dep.reason : undefined,
          });
        }
      }

      let version = typeof firstMod.version === 'string' ? firstMod.version : heuristic.version;
      if (version.includes('${file.jarVersion}') && manifestVersion) {
        version = manifestVersion;
      }

      const authorsRaw = typeof firstMod.authors === 'string' ? firstMod.authors : '';
      const authors = authorsRaw
        ? authorsRaw.split(',').map((s) => s.trim()).filter(Boolean)
        : [];

      const modId = typeof firstMod.modId === 'string' ? firstMod.modId : heuristic.modId;
      const name =
        typeof firstMod.displayName === 'string' && firstMod.displayName.trim()
          ? firstMod.displayName.trim()
          : heuristic.name;

      const embeddedMods = await extractEmbeddedModsFromZip(zip, modId, name, fileName, depth);

      const homepageUrl =
        sanitizeManifestHttpUrl(firstMod.displayURL) ??
        sanitizeManifestHttpUrl(parsed.displayURL) ??
        sanitizeManifestHttpUrl(parsed.issueTrackerURL);

      return {
        modId,
        name,
        version,
        loader: detectedLoader,
        mcVersionHint: mcHint,
        authors,
        description: typeof firstMod.description === 'string' ? firstMod.description.trim() : undefined,
        homepageUrl,
        dependencies,
        embeddedMods,
      };
    }

    // 4. Legacy Forge (mcmod.info)
    const mcmodFile = zip.file('mcmod.info');
    if (mcmodFile) {
      const raw = await mcmodFile.async('string');
      const parsed = JSON.parse(raw);
      const entry = Array.isArray(parsed) ? parsed[0] : parsed?.modList?.[0];
      if (entry) {
        return {
          modId: entry.modid || heuristic.modId,
          name: entry.name || heuristic.name,
          version: entry.version || heuristic.version,
          loader: 'forge',
          mcVersionHint: entry.mcversion || heuristic.mcVersionHint,
          authors: Array.isArray(entry.authorList) ? entry.authorList : [],
          description: entry.description,
          homepageUrl: sanitizeManifestHttpUrl(entry.url),
          dependencies: [],
          embeddedMods: [],
        };
      }
    }
  } catch {
    // Fallback to filename heuristic if jar is unreadable or malformed
  }

  return {
    ...heuristic,
    authors: [],
    dependencies: [],
    embeddedMods: [],
  };
}

export function normalizeVersionCore(version: string): string {
  let cleaned = version
    .trim()
    .replace(/^v(?=\d)/i, '');

  // Strip loader tags at boundaries
  cleaned = cleaned.replace(/(?:^|[-_+])(?:fabric|neoforge|forge|quilt|release|beta|alpha)(?=$|[-_+])/gi, '');
  // Strip genuine Minecraft 1.12..1.29 version tags only when bounded (not inside 11.1.136 or mod versions like 1.7.0)
  cleaned = cleaned.replace(/(?:^|[-_+])(?:mc)?1\.(?:1[2-9]|2\d)(?:\.\d{1,2})?(?=$|[-_+])/gi, '');
  // Clean leading/trailing separators left over
  cleaned = cleaned.replace(/^[-_+]+|[-_+]+$/g, '');

  return cleaned.trim();
}

export function compareVersionsSemantically(currentVer: string, latestVer: string): number {
  const aParts = normalizeVersionCore(currentVer).split(/[^0-9a-zA-Z]+/).filter(Boolean);
  const bParts = normalizeVersionCore(latestVer).split(/[^0-9a-zA-Z]+/).filter(Boolean);
  const len = Math.max(aParts.length, bParts.length);

  for (let i = 0; i < len; i++) {
    const aSeg = aParts[i] ?? '0';
    const bSeg = bParts[i] ?? '0';
    const aNum = /^\d+$/.test(aSeg) ? Number(aSeg) : NaN;
    const bNum = /^\d+$/.test(bSeg) ? Number(bSeg) : NaN;

    if (!Number.isNaN(aNum) && !Number.isNaN(bNum)) {
      if (aNum < bNum) return -1;
      if (aNum > bNum) return 1;
    } else {
      const cmp = aSeg.localeCompare(bSeg, undefined, { numeric: true, sensitivity: 'base' });
      if (cmp !== 0) return cmp < 0 ? -1 : 1;
    }
  }
  return 0;
}

export function isUpdateAvailable(params: {
  currentVersion: string;
  latestVersion: string;
  currentSha1?: string;
  latestSha1?: string;
  currentFileName?: string;
  latestFileName?: string;
}): boolean {
  if (params.currentSha1 && params.latestSha1 && params.currentSha1.toLowerCase() === params.latestSha1.toLowerCase()) {
    return false;
  }
  if (params.currentFileName && params.latestFileName && params.currentFileName === params.latestFileName) {
    return false;
  }
  const cmp = compareVersionsSemantically(params.currentVersion, params.latestVersion);
  if (cmp < 0) return true;
  if (cmp > 0) return false;
  // Same semantic core, but different build/hash -> treat as up_to_date unless exact version strings differ meaningfully
  return false;
}

export async function detectModpackEnvironment(
  packName: string,
  files: VirtualPackFile[],
  parsedMods: ParsedMod[],
  accessMode: ModpackEnvironment['accessMode']
): Promise<ModpackEnvironment> {
  let mcVersion = '';
  let loader: ModLoader = 'unknown';
  let loaderVersion: string | undefined;
  let detectedFrom = 'Анализ модов';

  const byPath = new Map<string, VirtualPackFile>();
  const savesFolders = new Set<string>();
  let hasSaves = false;
  let hasConfig = false;
  let hasResourcePacks = false;
  let hasShaderPacks = false;
  let totalSizeBytes = 0;

  for (const file of files) {
    totalSizeBytes += file.size;
    const norm = file.relativePath.replace(/\\/g, '/');
    byPath.set(norm.toLowerCase(), file);

    if (norm.startsWith('saves/')) {
      hasSaves = true;
      const parts = norm.split('/');
      if (parts[1]) savesFolders.add(parts[1]);
    } else if (norm.startsWith('config/')) {
      hasConfig = true;
    } else if (norm.startsWith('resourcepacks/')) {
      hasResourcePacks = true;
    } else if (norm.startsWith('shaderpacks/')) {
      hasShaderPacks = true;
    }
  }

  // 1. PrismLauncher / MultiMC: mmc-pack.json
  const mmcPack = byPath.get('mmc-pack.json');
  if (mmcPack) {
    try {
      const json = JSON.parse(new TextDecoder().decode(await mmcPack.getBytes())) as {
        components?: Array<{ uid?: string; version?: string }>;
      };
      for (const comp of json.components ?? []) {
        if (comp.uid === 'net.minecraft' && comp.version) {
          mcVersion = comp.version;
          detectedFrom = 'mmc-pack.json';
        } else if (comp.uid === 'net.fabricmc.fabric-loader' && comp.version) {
          loader = 'fabric';
          loaderVersion = comp.version;
        } else if (comp.uid === 'net.neoforged' && comp.version) {
          loader = 'neoforge';
          loaderVersion = comp.version;
        } else if (comp.uid === 'net.minecraftforge' && comp.version) {
          loader = 'forge';
          loaderVersion = comp.version;
        } else if (comp.uid === 'org.quiltmc.quilt-loader' && comp.version) {
          loader = 'quilt';
          loaderVersion = comp.version;
        }
      }
    } catch {
      // ignore invalid mmc-pack.json
    }
  }

  // 2. CurseForge: minecraftinstance.json
  if (!mcVersion || loader === 'unknown') {
    const cfInstance = byPath.get('minecraftinstance.json');
    if (cfInstance) {
      try {
        const json = JSON.parse(new TextDecoder().decode(await cfInstance.getBytes())) as {
          gameVersion?: string;
          baseModLoader?: { name?: string; version?: string };
        };
        if (json.gameVersion) {
          mcVersion = json.gameVersion;
          detectedFrom = 'minecraftinstance.json';
        }
        const bmlName = json.baseModLoader?.name?.toLowerCase() ?? '';
        if (bmlName.includes('neoforge')) loader = 'neoforge';
        else if (bmlName.includes('fabric')) loader = 'fabric';
        else if (bmlName.includes('quilt')) loader = 'quilt';
        else if (bmlName.includes('forge')) loader = 'forge';
        if (json.baseModLoader?.version) loaderVersion = json.baseModLoader.version;
      } catch {
        // ignore invalid minecraftinstance.json
      }
    }
  }

  // 3. Modrinth App: profile.json
  if (!mcVersion || loader === 'unknown') {
    const mrProfile = byPath.get('profile.json');
    if (mrProfile) {
      try {
        const json = JSON.parse(new TextDecoder().decode(await mrProfile.getBytes())) as {
          metadata?: { game_version?: string; loader?: string; loader_version?: { id?: string } };
        };
        if (json.metadata?.game_version) {
          mcVersion = json.metadata.game_version;
          detectedFrom = 'profile.json';
        }
        const l = json.metadata?.loader?.toLowerCase();
        if (l === 'fabric' || l === 'neoforge' || l === 'forge' || l === 'quilt') {
          loader = l;
        }
        if (json.metadata?.loader_version?.id) loaderVersion = json.metadata.loader_version.id;
      } catch {
        // ignore
      }
    }
  }

  // 4. Fallback: consensus from parsed .jar mods
  if (loader === 'unknown' && parsedMods.length > 0) {
    const counts = new Map<ModLoader, number>();
    for (const m of parsedMods) {
      if (m.loader !== 'unknown') {
        counts.set(m.loader, (counts.get(m.loader) ?? 0) + 1);
      }
    }
    let bestLoader: ModLoader = 'unknown';
    let bestCount = 0;
    for (const [k, v] of counts.entries()) {
      if (v > bestCount) {
        bestLoader = k;
        bestCount = v;
      }
    }
    loader = bestLoader;
  }

  if (!mcVersion && parsedMods.length > 0) {
    const mcCounts = new Map<string, number>();
    for (const m of parsedMods) {
      if (m.mcVersionHint) {
        mcCounts.set(m.mcVersionHint, (mcCounts.get(m.mcVersionHint) ?? 0) + 1);
      }
    }
    let bestMc = '';
    let bestMcCount = 0;
    for (const [ver, cnt] of mcCounts.entries()) {
      if (cnt > bestMcCount) {
        bestMc = ver;
        bestMcCount = cnt;
      }
    }
    mcVersion = bestMc || '1.20.1';
  }

  return {
    packName: packName || 'Моя сборка Minecraft',
    mcVersion: mcVersion || '1.20.1',
    loader,
    loaderVersion,
    totalFiles: files.length,
    totalSizeBytes,
    modsCount: parsedMods.length,
    hasSaves,
    savesCount: savesFolders.size,
    hasConfig,
    hasResourcePacks,
    hasShaderPacks,
    detectedFrom,
    accessMode,
  };
}

export function exportModsToCsv(mods: ParsedMod[]): string {
  const header = [
    'Mod Name',
    'Mod ID',
    'File Name',
    'Current Version',
    'Loader',
    'Size (Bytes)',
    'Update Status',
    'Latest Version',
    'Source',
    'Project URL',
    'SHA-1',
  ];

  const escapeCell = (val: string | number | undefined): string => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = mods.map((m) =>
    [
      m.name,
      m.modId,
      m.fileName,
      m.currentVersion,
      m.loader,
      m.fileSize,
      m.updateStatus,
      m.updateInfo?.latestVersionNumber ?? '',
      m.updateInfo?.source ?? '',
      m.updateInfo?.projectUrl ?? '',
      m.sha1,
    ]
      .map(escapeCell)
      .join(',')
  );

  return [header.join(','), ...rows].join('\n');
}

export function exportModsToMarkdown(mods: ParsedMod[], env: ModpackEnvironment): string {
  const lines = [
    `# Инвентаризация сборки: ${env.packName}`,
    '',
    `- **Версия Minecraft:** ${env.mcVersion}`,
    `- **Ядро (Mod Loader):** ${env.loader}${env.loaderVersion ? ` (${env.loaderVersion})` : ''}`,
    `- **Всего модов:** ${mods.length}`,
    `- **Дата отчёта:** ${new Date().toISOString().slice(0, 10)}`,
    '',
    '| Название мода | Mod ID | Текущая версия | Ядро | Статус | Новая версия | Файл |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...mods.map(
      (m) =>
        `| ${m.name} | \`${m.modId}\` | \`${m.currentVersion}\` | ${m.loader} | ${m.updateStatus} | ${
          m.updateInfo?.latestVersionNumber ? `\`${m.updateInfo.latestVersionNumber}\`` : '—'
        } | \`${m.fileName}\` |`
    ),
  ];
  return lines.join('\n');
}

export function satisfiesVersionRange(version: string, range?: string): boolean {
  if (!range || !range.trim() || range.trim() === '*' || range.trim() === '[0,)') return true;
  if (!version || version === 'unknown' || version.includes('${')) return true;

  const trimmed = range.trim();

  // Maven range syntax: [1.0,2.0), (,4.5.3), [1.0.0,), [1.0.0]
  if ((trimmed.startsWith('[') || trimmed.startsWith('(')) && (trimmed.endsWith(']') || trimmed.endsWith(')'))) {
    const leftInclusive = trimmed.startsWith('[');
    const rightInclusive = trimmed.endsWith(']');
    const inner = trimmed.slice(1, -1).trim();

    if (!inner.includes(',')) {
      if (!inner) return true;
      return compareVersionsSemantically(version, inner) === 0;
    }

    const [minRaw, maxRaw] = inner.split(',').map((s) => s.trim());
    if (minRaw) {
      const cmpMin = compareVersionsSemantically(version, minRaw);
      if (leftInclusive ? cmpMin < 0 : cmpMin <= 0) return false;
    }
    if (maxRaw) {
      const cmpMax = compareVersionsSemantically(version, maxRaw);
      if (rightInclusive ? cmpMax > 0 : cmpMax >= 0) return false;
    }
    return true;
  }

  // SemVer / Fabric range clauses (e.g. ">=0.6.10 <1.0.0", "~1.20.1", "^2.0.0")
  const clauses = trimmed.split(/\s+/).filter(Boolean);
  for (const clause of clauses) {
    if (clause === '*') continue;
    if (clause.startsWith('>=')) {
      if (compareVersionsSemantically(version, clause.slice(2)) < 0) return false;
    } else if (clause.startsWith('<=')) {
      if (compareVersionsSemantically(version, clause.slice(2)) > 0) return false;
    } else if (clause.startsWith('>')) {
      if (compareVersionsSemantically(version, clause.slice(1)) <= 0) return false;
    } else if (clause.startsWith('<')) {
      if (compareVersionsSemantically(version, clause.slice(1)) >= 0) return false;
    } else if (clause.startsWith('=')) {
      if (compareVersionsSemantically(version, clause.slice(1)) !== 0) return false;
    } else if (clause.startsWith('~')) {
      const target = clause.slice(1);
      if (compareVersionsSemantically(version, target) < 0) return false;
      const parts = normalizeVersionCore(target).split('.').map(Number);
      if (parts.length >= 2 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
        const upper = `${parts[0]}.${parts[1] + 1}.0`;
        if (compareVersionsSemantically(version, upper) >= 0) return false;
      }
    } else if (clause.startsWith('^')) {
      const target = clause.slice(1);
      if (compareVersionsSemantically(version, target) < 0) return false;
      const parts = normalizeVersionCore(target).split('.').map(Number);
      if (parts.length >= 1 && !Number.isNaN(parts[0])) {
        const upper = `${parts[0] + 1}.0.0`;
        if (compareVersionsSemantically(version, upper) >= 0) return false;
      }
    } else {
      // Bare Forge/NeoForge version string acts as >= version
      if (compareVersionsSemantically(version, clause) < 0) return false;
    }
  }

  return true;
}

export function analyzeLocalDependencies(mods: ParsedMod[]): DependencyIssue[] {
  const installedById = new Map<
    string,
    {
      modId: string;
      version: string;
      name: string;
      fileName: string;
      embeddedInHost?: string;
      hostModId?: string;
      hostModName?: string;
      hostFileName?: string;
    }
  >();

  for (const mod of mods) {
    const key = mod.modId.toLowerCase();
    installedById.set(key, {
      modId: mod.modId,
      version: mod.currentVersion,
      name: mod.name,
      fileName: mod.fileName,
    });
    // Fabric legacy alias: fabric-api provides "fabric"
    if (key === 'fabric-api' && !installedById.has('fabric')) {
      installedById.set('fabric', {
        modId: 'fabric',
        version: mod.currentVersion,
        name: mod.name,
        fileName: mod.fileName,
      });
    }

    for (const emb of mod.embeddedMods ?? []) {
      const embKey = emb.modId.toLowerCase();
      if (!installedById.has(embKey)) {
        installedById.set(embKey, {
          modId: emb.modId,
          version: emb.version,
          name: emb.modId,
          fileName: emb.hostFileName,
          embeddedInHost: `${emb.hostModName} (${emb.hostFileName})`,
          hostModId: emb.hostModId,
          hostModName: emb.hostModName,
          hostFileName: emb.hostFileName,
        });
      }
    }
  }

  const issues: DependencyIssue[] = [];
  const seenKeys = new Set<string>();

  for (const mod of mods) {
    for (const rule of mod.dependencies ?? []) {
      const targetKey = rule.modId.toLowerCase();
      if (BUILTIN_RUNTIME_IDS.has(targetKey)) continue;

      const installed = installedById.get(targetKey);

      if (rule.type === 'required') {
        if (!installed) {
          const dedupKey = `missing:${mod.modId}:${targetKey}:${rule.versionRange ?? ''}`;
          if (seenKeys.has(dedupKey)) continue;
          seenKeys.add(dedupKey);
          issues.push({
            id: dedupKey,
            kind: 'missing_required',
            targetModId: rule.modId,
            requiredRange: rule.versionRange,
            sourceModId: mod.modId,
            sourceModName: mod.name,
            reason: rule.reason,
            resolveStatus: 'pending',
            selected: true,
          });
        } else if (rule.versionRange && !satisfiesVersionRange(installed.version, rule.versionRange)) {
          const dedupKey = `mismatch:${mod.modId}:${targetKey}:${rule.versionRange}`;
          if (seenKeys.has(dedupKey)) continue;
          seenKeys.add(dedupKey);
          issues.push({
            id: dedupKey,
            kind: 'version_mismatch',
            targetModId: rule.modId,
            requiredRange: rule.versionRange,
            installedVersion: installed.version,
            embeddedInHost: installed.embeddedInHost,
            embeddedHostModId: installed.hostModId,
            embeddedHostModName: installed.hostModName,
            embeddedHostFileName: installed.hostFileName,
            sourceModId: mod.modId,
            sourceModName: mod.name,
            reason: rule.reason,
            resolveStatus: 'pending',
            selected: !installed.embeddedInHost,
          });
        }
      } else if (rule.type === 'incompatible' && installed) {
        const isInBadRange = rule.versionRange
          ? satisfiesVersionRange(installed.version, rule.versionRange)
          : true;
        if (isInBadRange) {
          const dedupKey = `incompatible:${mod.modId}:${targetKey}:${rule.versionRange ?? ''}`;
          if (seenKeys.has(dedupKey)) continue;
          seenKeys.add(dedupKey);
          issues.push({
            id: dedupKey,
            kind: 'incompatible',
            targetModId: rule.modId,
            requiredRange: rule.versionRange,
            installedVersion: installed.version,
            embeddedInHost: installed.embeddedInHost,
            embeddedHostModId: installed.hostModId,
            embeddedHostModName: installed.hostModName,
            embeddedHostFileName: installed.hostFileName,
            sourceModId: mod.modId,
            sourceModName: mod.name,
            reason: rule.reason,
            resolveStatus: 'pending',
            selected: false,
          });
        }
      }
    }
  }

  return issues;
}
