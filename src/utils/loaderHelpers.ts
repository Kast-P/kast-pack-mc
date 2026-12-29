import type { LoaderVersionOption, ModLoader } from '../types/modpack';

export function sanitizePackName(raw: string): string {
  const cleaned = raw.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').replace(/\s+/g, ' ');
  return cleaned || 'Kast-Pack-Custom';
}

function compareDescTuple(aNums: number[], bNums: number[]): number {
  const maxLen = Math.max(aNums.length, bNums.length);
  for (let i = 0; i < maxLen; i++) {
    const av = aNums[i] ?? 0;
    const bv = bNums[i] ?? 0;
    if (av !== bv) return bv - av;
  }
  return 0;
}

export function getNeoForgePrefixForMc(mcVersion: string): string | null {
  const m = mcVersion.trim().match(/^1\.(\d+)(?:\.(\d+))?/);
  if (!m) return null;
  const minor = Number(m[1]);
  const patch = m[2] !== undefined ? Number(m[2]) : 0;
  // NeoForge adopted <mcMinor>.<mcPatch>.<build> starting from MC 1.20.2
  if (minor < 20 || (minor === 20 && patch < 2)) {
    return null;
  }
  return `${minor}.${patch}.`;
}

export function filterNeoForgeVersionsForMc(
  allVersions: string[],
  mcVersion: string,
  limit = 35
): LoaderVersionOption[] {
  const prefix = getNeoForgePrefixForMc(mcVersion);
  if (!prefix) return [];

  const matched = allVersions.filter((v) => v.startsWith(prefix) && !v.includes('craftmine'));
  const sorted = [...matched].sort((a, b) => {
    const aIsBeta = /-beta|-alpha/i.test(a);
    const bIsBeta = /-beta|-alpha/i.test(b);
    const aNums = a.split(/[^0-9]+/).filter(Boolean).map(Number);
    const bNums = b.split(/[^0-9]+/).filter(Boolean).map(Number);
    const cmp = compareDescTuple(aNums, bNums);
    if (cmp !== 0) return cmp;
    if (aIsBeta !== bIsBeta) return aIsBeta ? 1 : -1;
    return b.localeCompare(a);
  });

  const firstStableIdx = sorted.findIndex((v) => !/-beta|-alpha/i.test(v));

  return sorted.slice(0, limit).map((ver, idx) => {
    const isStable = !/-beta|-alpha/i.test(ver);
    const isRecommended = idx === firstStableIdx || (firstStableIdx === -1 && idx === 0);
    return {
      version: ver,
      mcVersion,
      loader: 'neoforge',
      stable: isStable,
      tag: isRecommended ? 'recommended' : idx === 0 ? 'latest' : isStable ? 'stable' : 'beta',
      installerUrl: `https://maven.neoforged.net/releases/net/neoforged/neoforge/${encodeURIComponent(
        ver
      )}/neoforge-${encodeURIComponent(ver)}-installer.jar`,
      installerFileName: `neoforge-${ver}-installer.jar`,
      sourceLabel: 'maven.neoforged.net',
    };
  });
}

export function filterForgeVersionsForMc(
  allMavenVersions: string[],
  promos: Record<string, string>,
  mcVersion: string,
  limit = 35
): LoaderVersionOption[] {
  const prefix = `${mcVersion.trim()}-`;
  const recVer = promos[`${mcVersion}-recommended`];
  const latestVer = promos[`${mcVersion}-latest`];

  const matched = new Set<string>();
  for (const full of allMavenVersions) {
    if (full.startsWith(prefix)) {
      matched.add(full.slice(prefix.length));
    }
  }
  if (recVer) matched.add(recVer);
  if (latestVer) matched.add(latestVer);

  const sorted = Array.from(matched).sort((a, b) => {
    if (a === recVer) return -1;
    if (b === recVer) return 1;
    if (a === latestVer) return -1;
    if (b === latestVer) return 1;
    const aNums = a.split(/[^0-9]+/).filter(Boolean).map(Number);
    const bNums = b.split(/[^0-9]+/).filter(Boolean).map(Number);
    return compareDescTuple(aNums, bNums);
  });

  return sorted.slice(0, limit).map((ver) => {
    const isRec = ver === recVer;
    const isLat = ver === latestVer;
    const fullId = `${mcVersion}-${ver}`;
    return {
      version: ver,
      mcVersion,
      loader: 'forge',
      stable: isRec || !isLat,
      tag: isRec ? 'recommended' : isLat ? 'latest' : 'stable',
      installerUrl: `https://maven.minecraftforge.net/net/minecraftforge/forge/${encodeURIComponent(
        fullId
      )}/forge-${encodeURIComponent(fullId)}-installer.jar`,
      installerFileName: `forge-${fullId}-installer.jar`,
      sourceLabel: 'maven.minecraftforge.net',
    };
  });
}

export function buildMmcPackJson(
  mcVersion: string,
  loader: Exclude<ModLoader, 'unknown'>,
  loaderVersion: string
): string {
  const loaderUidMap: Record<Exclude<ModLoader, 'unknown'>, { uid: string; name: string }> = {
    neoforge: { uid: 'net.neoforged', name: 'NeoForge' },
    forge: { uid: 'net.minecraftforge', name: 'Forge' },
    fabric: { uid: 'net.fabricmc.fabric-loader', name: 'Fabric Loader' },
    quilt: { uid: 'org.quiltmc.quilt-loader', name: 'Quilt Loader' },
  };
  const info = loaderUidMap[loader];
  return JSON.stringify(
    {
      formatVersion: 1,
      components: [
        {
          cachedName: 'Minecraft',
          cachedVersion: mcVersion,
          important: true,
          uid: 'net.minecraft',
          version: mcVersion,
        },
        {
          cachedName: info.name,
          cachedVersion: loaderVersion,
          uid: info.uid,
          version: loaderVersion,
        },
      ],
    },
    null,
    2
  );
}

export function buildInstanceCfg(packName: string): string {
  return `InstanceType=OneSix\nname=${sanitizePackName(packName)}\nManagedBy=Kast-Pack\n`;
}

export function buildLoaderInstallBat(installerFileName: string): string {
  return `@echo off\r\nchcp 65001 >nul\r\necho Запуск официального установщика ядра (${installerFileName})...\r\njava -jar "${installerFileName}"\r\npause\r\n`;
}

export function buildLoaderInstallSh(installerFileName: string): string {
  return `#!/usr/bin/env bash\nset -euo pipefail\ncd "$(dirname "$0")"\necho "Запуск установщика ядра (${installerFileName})..."\njava -jar "${installerFileName}"\n`;
}
