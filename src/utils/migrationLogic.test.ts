import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collectMigrationDownloadQueue,
  compareMcVersionsDesc,
  evaluateModMigrationStatus,
  mergeMcVersionLists,
  summarizeMigrationResults,
  summarizeStagedArchive,
} from './migrationLogic';
import type { MigrationModResult, ModUpdateMatch } from '../types/modpack';

function makeMatch(id: string, fileName: string): ModUpdateMatch {
  return {
    source: 'modrinth',
    projectId: id,
    projectSlug: id,
    projectTitle: id,
    projectUrl: `https://modrinth.com/mod/${id}`,
    latestVersionNumber: '2.0.0',
    latestVersionId: `${id}-v2`,
    latestFileName: fileName,
    latestFileSize: 1024,
    downloadUrl: `https://cdn.modrinth.com/data/${id}/${fileName}`,
    datePublished: '2026-01-01T00:00:00Z',
    gameVersions: ['1.21.10'],
    loaders: ['neoforge'],
    matchedBy: 'mod_id',
  };
}

test('compareMcVersionsDesc sorts 1.21.10 ahead of 1.21.4 and 1.21.1', () => {
  const merged = mergeMcVersionLists(['1.21.4', '1.21.10', '1.20.1', '1.21.10-rc1'], '1.21.1');
  assert.ok(merged.indexOf('1.21.10') < merged.indexOf('1.21.4'));
  assert.ok(merged.indexOf('1.21.4') < merged.indexOf('1.21.1'));
  assert.ok(!merged.includes('1.21.10-rc1'));
  assert.ok(compareMcVersionsDesc('1.21.10', '1.21.4') < 0);
});

test('evaluateModMigrationStatus catches mods ported without ready dependencies', () => {
  assert.equal(
    evaluateModMigrationStatus(true, [{ id: 'balm', name: 'Balm', ready: false }]),
    'missing_deps'
  );
  assert.equal(
    evaluateModMigrationStatus(true, [{ id: 'balm', name: 'Balm', ready: true }]),
    'ready'
  );
  assert.equal(evaluateModMigrationStatus(false, []), 'missing_mod');
  assert.equal(evaluateModMigrationStatus(false, [], true), 'error');
});

test('summarizeMigrationResults produces ready, partial, and blocked verdicts accurately', () => {
  const modReady: MigrationModResult = {
    id: 'sodium.jar',
    localModId: 'sodium',
    name: 'Sodium',
    currentVersion: '0.5.8',
    status: 'ready',
    targetMatch: makeMatch('sodium', 'sodium-1.21.10.jar'),
    dependencies: [],
    missingDependencies: [],
  };

  const modMissingDep: MigrationModResult = {
    id: 'waystones.jar',
    localModId: 'waystones',
    name: 'Waystones',
    currentVersion: '21.1.4',
    status: 'missing_deps',
    targetMatch: makeMatch('waystones', 'waystones-1.21.10.jar'),
    dependencies: [{ id: 'balm', name: 'Balm', ready: false }],
    missingDependencies: ['Balm'],
  };

  const fullReady = summarizeMigrationResults('1.21.10', 'neoforge', [modReady]);
  assert.equal(fullReady.verdict, 'ready');
  assert.equal(fullReady.readyCount, 1);

  const partial = summarizeMigrationResults('1.21.10', 'neoforge', [modReady, modMissingDep]);
  assert.equal(partial.verdict, 'partial');
  assert.equal(partial.missingDepsCount, 1);
  assert.deepEqual(partial.missingDependencyNames, ['Balm']);

  const blocked = summarizeMigrationResults('1.21.10', 'neoforge', [modMissingDep]);
  assert.equal(blocked.verdict, 'blocked');
});

test('collectMigrationDownloadQueue deduplicates shared dependencies and skips already-selected mods', () => {
  const balmMatch = makeMatch('balm', 'balm-1.21.4.jar');
  const results: MigrationModResult[] = [
    {
      id: 'waystones.jar',
      localModId: 'waystones',
      name: 'Waystones',
      currentVersion: '21.1.4',
      status: 'ready',
      targetMatch: makeMatch('waystones', 'waystones-1.21.4.jar'),
      dependencies: [{ id: 'balm', name: 'Balm', ready: true, match: balmMatch }],
      missingDependencies: [],
    },
    {
      id: 'craftingtweaks.jar',
      localModId: 'craftingtweaks',
      name: 'Crafting Tweaks',
      currentVersion: '21.1.1',
      status: 'ready',
      targetMatch: makeMatch('craftingtweaks', 'craftingtweaks-1.21.4.jar'),
      dependencies: [{ id: 'balm', name: 'Balm', ready: true, match: balmMatch }],
      missingDependencies: [],
    },
  ];

  const queue = collectMigrationDownloadQueue(results, new Set(['waystones.jar', 'craftingtweaks.jar']), true);
  assert.equal(queue.length, 3);
  assert.equal(queue.filter((q) => q.kind === 'migration').length, 2);
  assert.equal(queue.filter((q) => q.kind === 'dependency').length, 1);
});

test('summarizeStagedArchive counts updates, dependencies, and migrated mods cleanly', () => {
  const summary = summarizeStagedArchive(
    [
      { fileName: 'jei.jar', kind: 'update', bytes: new Uint8Array([1]) },
      { fileName: 'balm.jar', kind: 'dependency', bytes: new Uint8Array([2]) },
      { fileName: 'waystones.jar', kind: 'migration', bytes: new Uint8Array([3]) },
    ],
    14
  );
  assert.equal(summary.updatedCount, 1);
  assert.equal(summary.dependencyCount, 1);
  assert.equal(summary.migratedCount, 1);
  assert.equal(summary.totalStagedCount, 3);
  assert.equal(summary.totalModsInArchive, 14);
});
