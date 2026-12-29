export interface ParsedExternalModQuery {
  kind: 'minecraft-inside' | 'modrinth' | 'curseforge' | 'github' | 'direct_jar' | 'direct_zip' | 'webpage' | 'query';
  query: string;
  slug?: string;
  url?: string;
  ownerRepo?: string;
}

export function compactNormalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function parseExternalModUrl(rawInput: string): ParsedExternalModQuery {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { kind: 'query', query: '' };
  }

  let parsed: URL | null = null;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      parsed = new URL(trimmed);
    } catch {
      parsed = null;
    }
  } else if (
    /^(?:www\.)?(?:minecraft-inside\.ru|curseforge\.com|modrinth\.com|github\.com)\/\S+$/i.test(trimmed) ||
    /^[a-z0-9.-]+\.[a-z]{2,}\/\S+\.(?:jar|zip)(?:\?\S*)?$/i.test(trimmed)
  ) {
    try {
      parsed = new URL(`https://${trimmed}`);
    } catch {
      parsed = null;
    }
  }

  if (!parsed) {
    return { kind: 'query', query: trimmed };
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const pathname = parsed.pathname;

  if (host === 'minecraft-inside.ru' || host.endsWith('.minecraft-inside.ru')) {
    // e.g. /mods/166686-forgematica.html or /resource-packs/12345-faithful.html
    const match = pathname.match(/\/(?:mods|resource-packs|textures|resourcepacks)\/\d+-([a-z0-9_-]+?)(?:\.html)?\/?$/i);
    const slug = match?.[1]
      ? match[1].toLowerCase()
      : pathname.split('/').filter(Boolean).pop()?.replace(/^\d+-/, '').replace(/\.html$/i, '') || '';
    const cleanQuery = slug.replace(/[-_]+/g, ' ').trim();
    return {
      kind: 'minecraft-inside',
      query: cleanQuery || trimmed,
      slug,
      url: parsed.toString(),
    };
  }

  if (host === 'modrinth.com') {
    const match = pathname.match(/\/(?:mod|resourcepack|shader|plugin|datapack|project)\/([^/]+)/i);
    const slug = match?.[1]?.toLowerCase() || '';
    return {
      kind: 'modrinth',
      query: slug.replace(/[-_]+/g, ' ') || trimmed,
      slug,
      url: parsed.toString(),
    };
  }

  if (host === 'curseforge.com') {
    const match = pathname.match(/\/minecraft\/(?:mc-mods|texture-packs|shaders)\/([^/]+)/i);
    const slug = match?.[1]?.toLowerCase() || '';
    return {
      kind: 'curseforge',
      query: slug.replace(/[-_]+/g, ' ') || trimmed,
      slug,
      url: parsed.toString(),
    };
  }

  if (host === 'github.com') {
    const match = pathname.match(/^\/([^/]+)\/([^/]+)/);
    if (match) {
      const ownerRepo = `${match[1]}/${match[2].replace(/\.git$/i, '')}`;
      return {
        kind: 'github',
        query: match[2],
        slug: match[2].toLowerCase(),
        ownerRepo,
        url: parsed.toString(),
      };
    }
  }

  if (/\.jar(?:$|\?)/i.test(pathname)) {
    const fileName = pathname.split('/').pop() || 'mod.jar';
    return {
      kind: 'direct_jar',
      query: fileName,
      slug: fileName.replace(/\.jar$/i, '').toLowerCase(),
      url: parsed.toString(),
    };
  }

  if (/\.zip(?:$|\?)/i.test(pathname)) {
    const fileName = pathname.split('/').pop() || 'resourcepack.zip';
    return {
      kind: 'direct_zip',
      query: fileName,
      slug: fileName.replace(/\.zip$/i, '').toLowerCase(),
      url: parsed.toString(),
    };
  }

  const lastSeg = pathname.split('/').filter(Boolean).pop()?.replace(/\.html?$/i, '') || host;
  return {
    kind: 'webpage',
    query: lastSeg.replace(/[-_]+/g, ' '),
    url: parsed.toString(),
  };
}

export function buildCurseForgeCdnUrl(fileId: number | string, fileName: string): string {
  const raw = String(fileId).trim();
  if (!/^\d{5,}$/.test(raw)) return '';
  // CurseForge CDN splits off the last 3 digits for the subfolder (e.g. 5040042 -> 5040/42, 10175198 -> 10175/198)
  const part1 = raw.slice(0, -3);
  const part2 = String(Number(raw.slice(-3)));
  return `https://edge.forgecdn.net/files/${part1}/${part2}/${encodeURIComponent(fileName)}`;
}

export function scoreCatalogMatch(
  candidateSlug: string,
  candidateTitle: string,
  modId: string,
  queryName: string,
  aliases: string[] = []
): number {
  const hitSlug = candidateSlug.toLowerCase();
  const hitTitle = candidateTitle.toLowerCase();
  const lowerId = modId.toLowerCase().trim();
  const lowerName = queryName.toLowerCase().trim();
  const compactId = compactNormalize(modId);
  const compactName = compactNormalize(queryName);
  const compactSlug = compactNormalize(candidateSlug);
  const compactTitle = compactNormalize(candidateTitle);

  if (aliases.includes(hitSlug)) return 100;
  if (compactId && (compactSlug === compactId || compactTitle === compactId)) return 96;
  if (compactName && (compactSlug === compactName || compactTitle === compactName)) return 95;
  if (lowerId && hitSlug === lowerId) return 94;
  if (lowerName && hitTitle === lowerName) return 90;
  if (lowerId.length >= 2 && hitTitle.includes(`(${lowerId})`)) return 88;
  // Strip leading "The " for comparison ("Twilight Forest" vs "The Twilight Forest")
  const strippedTitle = compactTitle.replace(/^the/, '');
  const strippedName = compactName.replace(/^the/, '');
  if (strippedName.length >= 4 && strippedTitle === strippedName) return 92;
  if (lowerId.length >= 3 && hitSlug.includes(lowerId) && hitSlug.length <= lowerId.length + 6) return 75;
  if (lowerName.length >= 3 && hitTitle.includes(lowerName) && hitTitle.length <= lowerName.length + 8) return 74;
  if (compactId.length >= 4 && (compactSlug === compactId || compactTitle === compactId)) return 90;
  if (compactId.length >= 4 && (compactSlug.includes(compactId) || compactTitle.includes(compactId))) {
    return compactTitle.length <= compactId.length + 6 ? 68 : 45;
  }
  if (compactName.length >= 4 && (compactSlug.includes(compactName) || compactTitle.includes(compactName))) {
    return compactTitle.length <= compactName.length + 6 ? 66 : 45;
  }
  return 10;
}

export function isRelevantWebHit(query: string, title: string, url: string): boolean {
  const tokens = query
    .toLowerCase()
    .split(/[^a-z0-9а-яё]+/i)
    .filter((t) => t.length >= 3);
  if (tokens.length === 0) return true;
  const hay = `${title} ${url}`.toLowerCase();
  const compactHay = compactNormalize(`${title} ${url}`);
  const matched = tokens.filter((t) => hay.includes(t) || compactHay.includes(compactNormalize(t)));
  return matched.length >= Math.min(tokens.length, tokens.length >= 2 ? 1 : 1) && (
    hay.includes('minecraft') ||
    hay.includes('mod') ||
    hay.includes('curseforge') ||
    hay.includes('modrinth') ||
    hay.includes('github') ||
    matched.length >= tokens.length
  );
}

export function isSafePublicHttpsUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    return false;
  }

  // Block IPv4 loopback, private, link-local, and CGNAT ranges
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    ) {
      return false;
    }
  }

  // Block IPv6 loopback / private / link-local
  if (host.includes(':')) {
    if (host === '::1' || host === '::' || host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd')) {
      return false;
    }
  }

  return true;
}

export interface ExternalSearchLink {
  label: string;
  url: string;
}

export function buildExternalSearchLinks(
  query: string,
  mcVersion: string,
  loader: string
): ExternalSearchLink[] {
  const clean = query.trim();
  if (!clean) return [];
  const fullQuery = `${clean} minecraft ${mcVersion} ${loader !== 'unknown' ? loader : ''} mod`.replace(/\s+/g, ' ').trim();
  return [
    {
      label: 'Google',
      url: `https://www.google.com/search?q=${encodeURIComponent(fullQuery)}`,
    },
    {
      label: 'Яндекс',
      url: `https://yandex.ru/search/?text=${encodeURIComponent(fullQuery)}`,
    },
    {
      label: 'Minecraft-Inside',
      url: `https://www.google.com/search?q=${encodeURIComponent(`site:minecraft-inside.ru ${clean} ${mcVersion}`)}`,
    },
    {
      label: 'Modrinth',
      url: `https://modrinth.com/mods?q=${encodeURIComponent(clean)}&g=${encodeURIComponent(mcVersion)}${
        loader !== 'unknown' ? `&l=${encodeURIComponent(loader)}` : ''
      }`,
    },
    {
      label: 'CurseForge',
      url: `https://www.curseforge.com/minecraft/search?search=${encodeURIComponent(clean)}&class=mc-mods`,
    },
  ];
}

export function buildResourcePackSearchLinks(
  query: string,
  mcVersion: string
): ExternalSearchLink[] {
  const clean = query.trim();
  if (!clean) return [];
  const fullQuery = `${clean} minecraft ${mcVersion} resource pack`.replace(/\s+/g, ' ').trim();
  return [
    {
      label: 'Modrinth',
      url: `https://modrinth.com/resourcepacks?q=${encodeURIComponent(clean)}&g=${encodeURIComponent(mcVersion)}`,
    },
    {
      label: 'CurseForge',
      url: `https://www.curseforge.com/minecraft/search?search=${encodeURIComponent(clean)}&class=texture-packs`,
    },
    {
      label: 'Minecraft-Inside',
      url: `https://www.google.com/search?q=${encodeURIComponent(`site:minecraft-inside.ru/resource-packs ${clean} ${mcVersion}`)}`,
    },
    {
      label: 'Google',
      url: `https://www.google.com/search?q=${encodeURIComponent(fullQuery)}`,
    },
    {
      label: 'Яндекс',
      url: `https://yandex.ru/search/?text=${encodeURIComponent(fullQuery)}`,
    },
  ];
}

