import type {
  ModLoader,
  ModSideCategory,
  ServerModClassification,
  ServerPackSummary,
} from '../types/modpack';

export const KNOWN_CLIENT_ONLY_MOD_IDS = new Set([
  'sodium',
  'iris',
  'oculus',
  'embeddium',
  'rubidium',
  'indium',
  'entity_texture_features',
  'entity_model_features',
  'entityculling',
  'moreculling',
  'immediatelyfast',
  'modmenu',
  'mousetweaks',
  'controlling',
  'searchables',
  'sound_physics_remastered',
  'ambientsounds',
  'presencefootsteps',
  'dynamiclights',
  'lambdynlights',
  'chat_heads',
  'xaerominimap',
  'xaeroworldmap',
  'shulkerboxtooltip',
  'betterf3',
  'blur',
  'smoothboot',
  'reeses-sodium-options',
  'sodium-extra',
  'continuity',
  'zoomify',
  'ok_zoomer',
  'freecam',
  'litematica',
  'forgematica',
  'tweakeroo',
  'itemscroller',
  'minihud',
  'replaymod',
  'euphoria_patcher',
  'polytone',
  'colormatic',
  'citresewn',
  'animatica',
  'fabricskyboxes',
  'optifine',
  'optifabric',
  'capes',
  'skinlayers3d',
  'notenoughanimations',
  'firstperson',
  'waveycapes',
  'visuality',
  'fallingleaves',
  'falling_leaves',
  'particular',
  'subtle_effects',
  'make_bubbles_pop',
  'drippyloadingscreen',
  'fancymenu',
  'legendarytooltips',
  'equipmentcompare',
  'itemborders',
  'betteradvancements',
  'dynamicfps',
  'dynamic_fps',
  'bobby',
  'distanthorizons',
  'cullleaves',
  'enchdesc',
  'jei_client',
  'badoptimizations',
  'modernui',
  'appleskin_client',
  'soundphysics',
  'physicsmod',
  'essential',
  'e4mc',
  'flashback',
  'betterclouds',
  'nvidium',
  'rrls',
  'paginatedadvancements',
  'cherishedworlds',
  'defaultoptions',
  'customcredits',
]);

export const KNOWN_SERVER_ONLY_MOD_IDS = new Set([
  'chunky',
  'spark',
  'carpet',
  'lithium',
  'krypton',
  'servercore',
  'starlight',
  'alternate-current',
  'alternate_current',
  'tabtps',
  'ledger',
  'servux',
  'luckperms',
  'ftbbackups2',
]);

export function classifyModSideFromModrinth(
  clientSide?: string,
  serverSide?: string
): { side: ModSideCategory; reason: string } | null {
  const c = (clientSide || '').toLowerCase();
  const s = (serverSide || '').toLowerCase();
  if (!c && !s) return null;

  if (s === 'unsupported') {
    return {
      side: 'client_only',
      reason: 'Modrinth: только клиент (server_side: unsupported)',
    };
  }
  if (c === 'unsupported' && (s === 'required' || s === 'optional')) {
    return {
      side: 'server_only',
      reason: 'Modrinth: только сервер (client_side: unsupported)',
    };
  }
  if (s === 'required' || s === 'optional') {
    return {
      side: 'both',
      reason:
        s === 'required'
          ? 'Modrinth: нужен на клиенте и сервере'
          : 'Modrinth: поддерживает сервер (опционально)',
    };
  }
  return null;
}

export function classifyModSideFromCurseForge(
  gameVersions?: string[]
): { side: ModSideCategory; reason: string } | null {
  if (!Array.isArray(gameVersions) || gameVersions.length === 0) return null;
  const lower = gameVersions.map((v) => v.trim().toLowerCase());
  const hasClient = lower.includes('client');
  const hasServer = lower.includes('server');

  if (hasClient && !hasServer) {
    return {
      side: 'client_only',
      reason: 'CurseForge: отмечен только для клиента (Client)',
    };
  }
  if (hasServer && !hasClient) {
    return {
      side: 'server_only',
      reason: 'CurseForge: отмечен только для сервера (Server)',
    };
  }
  if (hasClient && hasServer) {
    return {
      side: 'both',
      reason: 'CurseForge: совместим с клиентом и сервером',
    };
  }
  return null;
}

export function classifyModSideFromTextHint(
  text?: string
): { side: ModSideCategory; reason: string } | null {
  if (!text) return null;
  const lower = text.toLowerCase();
  if (/\bclient[\s-]?only\b|\bonly\s+(?:for\s+)?client\b|\bтолько\s+клиент/i.test(lower)) {
    return {
      side: 'client_only',
      reason: 'GitHub/описание: указано «client-only»',
    };
  }
  if (/\bserver[\s-]?only\b|\bonly\s+(?:for\s+)?server\b|\bтолько\s+сервер/i.test(lower)) {
    return {
      side: 'server_only',
      reason: 'GitHub/описание: указано «server-only»',
    };
  }
  return null;
}

export function classifyModSideFromManifest(
  environment?: string
): { side: ModSideCategory; reason: string } | null {
  const env = (environment || '').trim().toLowerCase();
  if (env === 'client') {
    return {
      side: 'client_only',
      reason: 'Манифест мода (fabric.mod.json): environment = client',
    };
  }
  if (env === 'server') {
    return {
      side: 'server_only',
      reason: 'Манифест мода (fabric.mod.json): environment = server',
    };
  }
  if (env === '*') {
    return {
      side: 'both',
      reason: 'Манифест мода (fabric.mod.json): клиент и сервер (*)',
    };
  }
  return null;
}

export function classifyModSideFromKnownList(
  modId: string,
  fileName: string
): { side: ModSideCategory; reason: string } | null {
  const normId = modId.toLowerCase().trim();
  const baseName = fileName.toLowerCase();
  if (KNOWN_CLIENT_ONLY_MOD_IDS.has(normId)) {
    return {
      side: 'client_only',
      reason: 'Известный клиентский мод (визуал/интерфейс)',
    };
  }
  if (KNOWN_SERVER_ONLY_MOD_IDS.has(normId)) {
    return {
      side: 'server_only',
      reason: 'Известный серверный мод (оптимизация/администрирование)',
    };
  }
  if (/(^|[-_])client([-_.]|\.jar)/i.test(baseName) && !/server/i.test(baseName)) {
    return {
      side: 'client_only',
      reason: 'Имя файла указывает на клиентскую версию (-client)',
    };
  }
  return null;
}

export function summarizeServerClassification(
  items: ServerModClassification[]
): ServerPackSummary {
  let serverReady = 0;
  let serverOnly = 0;
  let clientOnly = 0;
  let unknown = 0;
  let selectedForServer = 0;
  let selectedBytes = 0;

  for (const item of items) {
    if (item.side === 'both') serverReady++;
    else if (item.side === 'server_only') serverOnly++;
    else if (item.side === 'client_only') clientOnly++;
    else unknown++;

    if (item.include) {
      selectedForServer++;
      selectedBytes += item.fileSize || 0;
    }
  }

  return {
    total: items.length,
    serverReady,
    serverOnly,
    clientOnly,
    unknown,
    selectedForServer,
    selectedBytes,
  };
}

export interface ServerArchiveFilterOptions {
  includedModFileNames: Set<string>;
  includeConfig: boolean;
  includeScripts: boolean;
}

const EXCLUDED_CLIENT_TOP_DIRS = new Set([
  'saves',
  'resourcepacks',
  'shaderpacks',
  'screenshots',
  'logs',
  'crash-reports',
  'backups',
  'xaero',
  'journeymap',
  'replay_recordings',
  '.fabric',
  '.cache',
  'cache',
  'installer',
  'versions',
]);

const EXCLUDED_CLIENT_ROOT_FILES = new Set([
  'options.txt',
  'optionsof.txt',
  'optionsshaders.txt',
  'usercache.json',
  'usernamecache.json',
  'servers.dat',
  'servers.dat_old',
  'realms_persistence.json',
  'hotbar.nbt',
  'mmc-pack.json',
  'instance.cfg',
]);

export function shouldIncludeFileInServerPack(
  relativePath: string,
  options: ServerArchiveFilterOptions
): boolean {
  const norm = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = norm.split('/').filter(Boolean);
  if (parts.length === 0) return false;
  const top = parts[0].toLowerCase();

  if (parts.length === 1 && EXCLUDED_CLIENT_ROOT_FILES.has(top)) {
    return false;
  }
  if (EXCLUDED_CLIENT_TOP_DIRS.has(top)) {
    return false;
  }
  if (top === 'mods' && parts.length === 2) {
    return options.includedModFileNames.has(parts[1].toLowerCase());
  }
  if (top === 'config' || top === 'defaultconfigs') {
    return options.includeConfig;
  }
  if (top === 'kubejs' || top === 'scripts' || top === 'datapacks') {
    return options.includeScripts;
  }
  return false;
}

export function buildServerReadmeTxt(params: {
  packName: string;
  mcVersion: string;
  loader: ModLoader;
  loaderVersion?: string;
  includedMods: ServerModClassification[];
  excludedMods: ServerModClassification[];
}): string {
  const lines: string[] = [
    `Серверная сборка: ${params.packName}`,
    `Minecraft: ${params.mcVersion}`,
    `Ядро: ${params.loader}${params.loaderVersion ? ` ${params.loaderVersion}` : ''}`,
    `Создано в Kast-Pack: ${new Date().toLocaleString('ru-RU')}`,
    '',
    'КАК ЗАПУСТИТЬ СЕРВЕР:',
    '1. Установите серверное ядро (например, Fabric / NeoForge / Forge Installer --installServer).',
    '2. Распакуйте содержимое этого архива (папки mods, config и т.д.) в корневую папку сервера.',
    '3. При первом запуске примите EULA в файле eula.txt (eula=true).',
    '4. Запустите сервер.',
    '',
    `ВКЛЮЧЕНО МОДОВ (${params.includedMods.length}):`,
    ...params.includedMods.map((m) => `  + ${m.name} (${m.fileName}) — ${m.reason}`),
    '',
    `ИСКЛЮЧЕНО МОДОВ (${params.excludedMods.length}):`,
    ...params.excludedMods.map((m) => `  - ${m.name} (${m.fileName}) — ${m.reason}`),
    '',
  ];
  return lines.join('\r\n');
}

export function buildServerStartBat(mcVersion: string, loader: ModLoader): string {
  return [
    '@echo off',
    'chcp 65001 >nul',
    `echo Серверная сборка Kast-Pack (Minecraft ${mcVersion} / ${loader})`,
    'echo Положите server.jar в эту папку или используйте run.bat от установщика NeoForge/Forge.',
    'if exist run.bat (',
    '  call run.bat',
    ') else if exist server.jar (',
    '  java -Xms2G -Xmx4G -jar server.jar nogui',
    ') else (',
    '  echo Файл server.jar / run.bat не найден. Сначала установите серверное ядро.',
    ')',
    'pause',
    '',
  ].join('\r\n');
}
