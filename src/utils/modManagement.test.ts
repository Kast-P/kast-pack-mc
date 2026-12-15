import assert from 'node:assert/strict';
import test from 'node:test';
import type { ParsedMod } from '../types/modpack';
import {
  analyzeDateCompatibility,
  computeDeletionPlan,
  formatReleaseDateRu,
  getModPageUrl,
} from './modManagement';

function makeMod(overrides: Partial<ParsedMod> & { modId: string; name: string }): ParsedMod {
  return {
    id: overrides.fileName ?? `${overrides.modId}.jar`,
    fileName: `${overrides.modId}.jar`,
    relativePath: `mods/${overrides.modId}.jar`,
    currentVersion: '1.0.0',
    loader: 'neoforge',
    authors: [],
    fileSize: 1024,
    sha1: 'a'.repeat(40),
    dependencies: [],
    embeddedMods: [],
    selected: false,
    updateStatus: 'pending',
    ...overrides,
  };
}

test('formatReleaseDateRu formats ISO timestamps as DD.MM.YYYY', () => {
  assert.equal(formatReleaseDateRu('2025-04-18T14:32:00Z'), '18.04.2025');
  assert.equal(formatReleaseDateRu(undefined), '—');
  assert.equal(formatReleaseDateRu('invalid'), '—');
});

test('getModPageUrl prioritizes online projectUrl, then manifest homepageUrl, then Modrinth search', () => {
  const withUpdate = makeMod({
    modId: 'sodium',
    name: 'Sodium',
    homepageUrl: 'https://example.com/sodium',
    updateInfo: {
      source: 'modrinth',
      projectId: 'AANobbMI',
      projectTitle: 'Sodium',
      projectUrl: 'https://modrinth.com/mod/sodium',
      latestVersionNumber: '0.6.0',
      latestVersionId: 'v1',
      latestFileName: 'sodium.jar',
      latestFileSize: 100,
      downloadUrl: 'https://cdn.modrinth.com/data/sodium.jar',
      datePublished: '2025-01-01T00:00:00Z',
      gameVersions: ['1.21.1'],
      loaders: ['neoforge'],
      matchedBy: 'hash',
    },
  });
  assert.deepEqual(getModPageUrl(withUpdate, '1.21.1', 'neoforge'), {
    url: 'https://modrinth.com/mod/sodium',
    label: 'Modrinth',
    isDirect: true,
  });

  const withManifest = makeMod({
    modId: 'create',
    name: 'Create',
    homepageUrl: 'https://simibubi.github.io/Create/',
  });
  assert.deepEqual(getModPageUrl(withManifest, '1.21.1', 'neoforge'), {
    url: 'https://simibubi.github.io/Create/',
    label: 'Страница',
    isDirect: true,
  });

  const fallback = makeMod({ modId: 'bits_n_bobs', name: "Bits 'n' Bobs" });
  const fbRes = getModPageUrl(fallback, '1.21.1', 'neoforge');
  assert.equal(fbRes.isDirect, false);
  assert.match(fbRes.url, /^https:\/\/modrinth\.com\/mods\?q=/);
});

test('computeDeletionPlan identifies orphan dependencies vs shared dependencies needed by other mods', () => {
  const struts = makeMod({ modId: 'struts', name: 'Struts' });
  const sharedLib = makeMod({ modId: 'architectury', name: 'Architectury API' });
  const transitiveOrphan = makeMod({ modId: 'azimuth', name: 'Azimuth' });
  const bits = makeMod({
    modId: 'bits_n_bobs',
    name: "Bits 'n' Bobs",
    dependencies: [
      { modId: 'struts', type: 'required' },
      { modId: 'architectury', type: 'required' },
      { modId: 'minecraft', type: 'required' },
    ],
  });
  // Struts requires transitiveOrphan, which no other mod needs
  struts.dependencies = [{ modId: 'azimuth', type: 'required' }];

  // Another mod in pack still needs architectury
  const ftbQuests = makeMod({
    modId: 'ftbquests',
    name: 'FTB Quests',
    dependencies: [{ modId: 'architectury', type: 'required' }],
  });

  const plan = computeDeletionPlan(bits.id, [bits, struts, transitiveOrphan, sharedLib, ftbQuests]);
  assert.ok(plan);
  assert.equal(plan.targetMod.modId, 'bits_n_bobs');
  assert.deepEqual(
    plan.removableDependencies.map((m) => m.modId),
    ['azimuth', 'struts']
  );
  assert.equal(plan.keptDependencies.length, 1);
  assert.equal(plan.keptDependencies[0].mod.modId, 'architectury');
  assert.deepEqual(plan.keptDependencies[0].requiredByNames, ['FTB Quests']);
});

test('analyzeDateCompatibility detects large publication gaps between addon and base mod', () => {
  const createMod = makeMod({
    modId: 'create',
    name: 'Create',
    installedDatePublished: '2024-03-01T12:00:00Z',
  });
  const addonNew = makeMod({
    modId: 'create_bits',
    name: "Create Bits 'n' Bobs",
    installedDatePublished: '2026-02-15T12:00:00Z',
    dependencies: [{ modId: 'create', type: 'required' }],
  });
  const addonMatching = makeMod({
    modId: 'create_crafts',
    name: 'Create Crafts',
    installedDatePublished: '2024-03-20T12:00:00Z',
    dependencies: [{ modId: 'create', type: 'required' }],
  });

  const warnings = analyzeDateCompatibility([createMod, addonNew, addonMatching]);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].modId, 'create_bits');
  assert.equal(warnings[0].dependencyModId, 'create');
  assert.equal(warnings[0].direction, 'mod_newer');
  assert.equal(warnings[0].severity, 'high');
  assert.ok(warnings[0].diffDays > 700);
  assert.match(warnings[0].message, /15\.02\.2026/);
  assert.match(warnings[0].message, /01\.03\.2024/);
});
