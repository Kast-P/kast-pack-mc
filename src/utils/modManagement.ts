import type { DateCompatibilityWarning, DeletionPlan, ParsedMod } from '../types/modpack';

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

export function formatReleaseDateRu(isoDate?: string): string {
  if (!isoDate) return '—';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return '—';
  const dd = String(parsed.getUTCDate()).padStart(2, '0');
  const mm = String(parsed.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = parsed.getUTCFullYear();
  return `${dd}.${mm}.${yyyy}`;
}

export function getModPageUrl(
  mod: Pick<ParsedMod, 'modId' | 'name' | 'homepageUrl' | 'updateInfo'>,
  mcVersion?: string,
  loader?: string
): { url: string; label: string; isDirect: boolean } {
  if (mod.updateInfo?.projectUrl) {
    return {
      url: mod.updateInfo.projectUrl,
      label: mod.updateInfo.source === 'curseforge' ? 'CurseForge' : 'Modrinth',
      isDirect: true,
    };
  }
  if (mod.homepageUrl) {
    return {
      url: mod.homepageUrl,
      label: 'Страница',
      isDirect: true,
    };
  }
  const q = (mod.name && mod.name !== 'unknown' ? mod.name : mod.modId).trim();
  const params = new URLSearchParams({ q });
  if (mcVersion) params.set('g', mcVersion);
  if (loader && loader !== 'unknown') params.set('l', loader);
  return {
    url: `https://modrinth.com/mods?${params.toString()}`,
    label: 'Найти',
    isDirect: false,
  };
}

function resolveModIdAliases(modId: string): string[] {
  const lower = modId.toLowerCase();
  if (lower === 'fabric') return ['fabric', 'fabric-api'];
  if (lower === 'fabric-api') return ['fabric-api', 'fabric'];
  return [lower];
}

export function computeDeletionPlan(targetId: string, mods: ParsedMod[]): DeletionPlan | null {
  const targetMod = mods.find((m) => m.id === targetId);
  if (!targetMod) return null;

  const modsById = new Map<string, ParsedMod>();
  for (const m of mods) {
    modsById.set(m.modId.toLowerCase(), m);
    if (m.modId.toLowerCase() === 'fabric-api' && !modsById.has('fabric')) {
      modsById.set('fabric', m);
    }
  }

  // BFS across targetMod's required dependency tree to gather candidate dependencies
  const candidateDeps = new Map<string, ParsedMod>();
  const queue: ParsedMod[] = [targetMod];
  const visitedModIds = new Set<string>([targetMod.modId.toLowerCase()]);

  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const rule of curr.dependencies ?? []) {
      if (rule.type !== 'required') continue;
      const depKey = rule.modId.toLowerCase();
      if (BUILTIN_RUNTIME_IDS.has(depKey)) continue;
      const depMod = modsById.get(depKey);
      if (!depMod || depMod.id === targetMod.id) continue;

      if (!candidateDeps.has(depMod.id)) {
        candidateDeps.set(depMod.id, depMod);
      }
      if (!visitedModIds.has(depMod.modId.toLowerCase())) {
        visitedModIds.add(depMod.modId.toLowerCase());
        queue.push(depMod);
      }
    }
  }

  // Iteratively prune any candidate dependency that is still required by any mod outside (target + removable)
  const removableIds = new Set(candidateDeps.keys());
  let changed = true;
  while (changed) {
    changed = false;
    for (const depId of Array.from(removableIds)) {
      const depMod = candidateDeps.get(depId)!;
      const aliases = new Set(resolveModIdAliases(depMod.modId));

      const neededByOther = mods.some((other) => {
        if (other.id === targetMod.id || removableIds.has(other.id)) return false;
        return (other.dependencies ?? []).some(
          (r) => r.type === 'required' && aliases.has(r.modId.toLowerCase())
        );
      });

      if (neededByOther) {
        removableIds.delete(depId);
        changed = true;
      }
    }
  }

  const removableDependencies: ParsedMod[] = [];
  const keptDependencies: DeletionPlan['keptDependencies'] = [];

  for (const depMod of candidateDeps.values()) {
    if (removableIds.has(depMod.id)) {
      removableDependencies.push(depMod);
    } else {
      const aliases = new Set(resolveModIdAliases(depMod.modId));
      const requiredByNames = mods
        .filter(
          (other) =>
            other.id !== targetMod.id &&
            !removableIds.has(other.id) &&
            (other.dependencies ?? []).some(
              (r) => r.type === 'required' && aliases.has(r.modId.toLowerCase())
            )
        )
        .map((m) => m.name);
      keptDependencies.push({ mod: depMod, requiredByNames });
    }
  }

  removableDependencies.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  keptDependencies.sort((a, b) => a.mod.name.localeCompare(b.mod.name, 'ru'));

  return {
    targetMod,
    removableDependencies,
    keptDependencies,
  };
}

export function analyzeDateCompatibility(
  mods: ParsedMod[],
  thresholdDays = 120
): DateCompatibilityWarning[] {
  const modsById = new Map<string, ParsedMod>();
  for (const m of mods) {
    modsById.set(m.modId.toLowerCase(), m);
    if (m.modId.toLowerCase() === 'fabric-api' && !modsById.has('fabric')) {
      modsById.set('fabric', m);
    }
  }

  const warnings: DateCompatibilityWarning[] = [];
  const seen = new Set<string>();
  const MS_PER_DAY = 24 * 60 * 60 * 1000;

  for (const mod of mods) {
    if (!mod.installedDatePublished) continue;
    const modTime = new Date(mod.installedDatePublished).getTime();
    if (Number.isNaN(modTime)) continue;

    for (const rule of mod.dependencies ?? []) {
      if (rule.type !== 'required') continue;
      const depKey = rule.modId.toLowerCase();
      if (BUILTIN_RUNTIME_IDS.has(depKey)) continue;
      const depMod = modsById.get(depKey);
      if (!depMod || depMod.id === mod.id || !depMod.installedDatePublished) continue;

      const depTime = new Date(depMod.installedDatePublished).getTime();
      if (Number.isNaN(depTime)) continue;

      const diffMs = Math.abs(modTime - depTime);
      const diffDays = Math.round(diffMs / MS_PER_DAY);
      if (diffDays < thresholdDays) continue;

      const dedup = `${mod.id}::${depMod.id}`;
      if (seen.has(dedup)) continue;
      seen.add(dedup);

      const direction: DateCompatibilityWarning['direction'] =
        modTime > depTime ? 'mod_newer' : 'dependency_newer';
      const modDateRu = formatReleaseDateRu(mod.installedDatePublished);
      const depDateRu = formatReleaseDateRu(depMod.installedDatePublished);
      const severity: DateCompatibilityWarning['severity'] = diffDays >= 240 ? 'high' : 'warning';

      const message =
        direction === 'mod_newer'
          ? `Установленный «${mod.name}» (${modDateRu}) новее требуемого «${depMod.name}» (${depDateRu}) на ${diffDays} дн. — проверьте совместимость версий или обновите «${depMod.name}».`
          : `Требуемая библиотека «${depMod.name}» (${depDateRu}) новее мода «${mod.name}» (${modDateRu}) на ${diffDays} дн. — старый аддон может не поддерживать обновлённый API.`;

      warnings.push({
        id: dedup,
        modId: mod.modId,
        modName: mod.name,
        modDate: mod.installedDatePublished,
        dependencyModId: depMod.modId,
        dependencyName: depMod.name,
        dependencyDate: depMod.installedDatePublished,
        diffDays,
        direction,
        severity,
        message,
      });
    }
  }

  return warnings.sort((a, b) => b.diffDays - a.diffDays);
}
