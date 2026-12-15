import type {
  MigrationDependencyCheck,
  MigrationModResult,
  MigrationModStatus,
  MigrationSummary,
  ModLoader,
  ModUpdateMatch,
  StagedArchiveItem,
  StagedArchiveSummary,
} from '../types/modpack';

export const DEFAULT_MC_VERSIONS: string[] = [
  '1.21.11',
  '1.21.10',
  '1.21.9',
  '1.21.8',
  '1.21.7',
  '1.21.6',
  '1.21.5',
  '1.21.4',
  '1.21.3',
  '1.21.1',
  '1.21',
  '1.20.6',
  '1.20.4',
  '1.20.1',
  '1.19.2',
  '1.18.2',
  '1.16.5',
];

export function compareMcVersionsDesc(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10));
  const pb = b.split('.').map((n) => parseInt(n, 10));
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = Number.isFinite(pa[i]) ? pa[i] : 0;
    const vb = Number.isFinite(pb[i]) ? pb[i] : 0;
    if (va !== vb) return vb - va;
  }
  return b.localeCompare(a);
}

export function mergeMcVersionLists(remoteVersions: string[], currentMcVersion?: string): string[] {
  const seen = new Set<string>();
  const validPattern = /^1\.\d{1,2}(?:\.\d{1,2})?$/;

  for (const v of [...DEFAULT_MC_VERSIONS, ...remoteVersions, currentMcVersion ?? '']) {
    const clean = v.trim();
    if (clean && validPattern.test(clean)) {
      seen.add(clean);
    }
  }

  return Array.from(seen).sort(compareMcVersionsDesc);
}

export function evaluateModMigrationStatus(
  hasModBuild: boolean,
  dependencies: MigrationDependencyCheck[],
  hasError = false
): MigrationModStatus {
  if (hasError) return 'error';
  if (!hasModBuild) return 'missing_mod';
  if (dependencies.some((d) => !d.ready)) return 'missing_deps';
  return 'ready';
}

export function summarizeMigrationResults(
  targetMcVersion: string,
  targetLoader: ModLoader,
  results: MigrationModResult[]
): MigrationSummary {
  let readyCount = 0;
  let missingDepsCount = 0;
  let missingModCount = 0;
  let errorCount = 0;
  const missingDepSet = new Set<string>();

  for (const r of results) {
    if (r.status === 'ready') readyCount++;
    else if (r.status === 'missing_deps') missingDepsCount++;
    else if (r.status === 'missing_mod') missingModCount++;
    else errorCount++;

    for (const depName of r.missingDependencies) {
      if (depName) missingDepSet.add(depName);
    }
  }

  const totalMods = results.length;
  let verdict: MigrationSummary['verdict'] = 'blocked';
  if (totalMods > 0 && readyCount === totalMods) {
    verdict = 'ready';
  } else if (readyCount > 0) {
    verdict = 'partial';
  } else {
    verdict = 'blocked';
  }

  return {
    targetMcVersion,
    targetLoader,
    totalMods,
    readyCount,
    missingDepsCount,
    missingModCount,
    errorCount,
    verdict,
    missingDependencyNames: Array.from(missingDepSet),
  };
}

export interface QueuedMigrationDownload {
  localModId?: string;
  oldFileId?: string;
  match: ModUpdateMatch;
  kind: 'migration' | 'dependency';
}

export function collectMigrationDownloadQueue(
  results: MigrationModResult[],
  selectedResultIds: Set<string>,
  includeReadyDeps = true
): QueuedMigrationDownload[] {
  const queue: QueuedMigrationDownload[] = [];
  const seenFileNames = new Set<string>();
  const queuedProjectIds = new Set<string>();

  for (const item of results) {
    if (!selectedResultIds.has(item.id) || !item.targetMatch?.downloadUrl) continue;
    const fileKey = item.targetMatch.latestFileName.toLowerCase();
    if (!seenFileNames.has(fileKey)) {
      seenFileNames.add(fileKey);
      if (item.targetMatch.projectId) {
        queuedProjectIds.add(item.targetMatch.projectId);
      }
      queue.push({
        localModId: item.localModId,
        oldFileId: item.id,
        match: item.targetMatch,
        kind: 'migration',
      });
    }
  }

  if (includeReadyDeps) {
    for (const item of results) {
      if (!selectedResultIds.has(item.id)) continue;
      for (const dep of item.dependencies) {
        if (!dep.ready || !dep.match?.downloadUrl) continue;
        if (dep.match.projectId && queuedProjectIds.has(dep.match.projectId)) continue;
        const fileKey = dep.match.latestFileName.toLowerCase();
        if (seenFileNames.has(fileKey)) continue;
        seenFileNames.add(fileKey);
        if (dep.match.projectId) {
          queuedProjectIds.add(dep.match.projectId);
        }
        queue.push({
          match: dep.match,
          kind: 'dependency',
        });
      }
    }
  }

  return queue;
}

export function summarizeStagedArchive(
  stagedItems: StagedArchiveItem[],
  totalModsInArchive: number
): StagedArchiveSummary {
  let updatedCount = 0;
  let dependencyCount = 0;
  let migratedCount = 0;

  for (const item of stagedItems) {
    if (item.kind === 'update') updatedCount++;
    else if (item.kind === 'dependency') dependencyCount++;
    else if (item.kind === 'migration') migratedCount++;
  }

  return {
    updatedCount,
    dependencyCount,
    migratedCount,
    totalStagedCount: stagedItems.length,
    totalModsInArchive,
  };
}
