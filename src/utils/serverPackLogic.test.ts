import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildServerReadmeTxt,
  classifyModSideFromCurseForge,
  classifyModSideFromKnownList,
  classifyModSideFromManifest,
  classifyModSideFromModrinth,
  classifyModSideFromTextHint,
  shouldIncludeFileInServerPack,
  summarizeServerClassification,
} from './serverPackLogic';
import type { ServerModClassification } from '../types/modpack';

test('classifyModSideFromModrinth detects client-only, server-only, and universal mods', () => {
  assert.equal(classifyModSideFromModrinth('required', 'unsupported')?.side, 'client_only');
  assert.equal(classifyModSideFromModrinth('unsupported', 'required')?.side, 'server_only');
  assert.equal(classifyModSideFromModrinth('required', 'required')?.side, 'both');
  assert.equal(classifyModSideFromModrinth('optional', 'optional')?.side, 'both');
});

test('classifyModSideFromCurseForge uses Client and Server tags accurately', () => {
  assert.equal(classifyModSideFromCurseForge(['1.21.1', 'NeoForge', 'Client'])?.side, 'client_only');
  assert.equal(classifyModSideFromCurseForge(['1.21.1', 'Fabric', 'Server'])?.side, 'server_only');
  assert.equal(classifyModSideFromCurseForge(['1.21.1', 'Fabric', 'Client', 'Server'])?.side, 'both');
  assert.equal(classifyModSideFromCurseForge(['1.21.1', 'Fabric']), null);
});

test('classifyModSideFromTextHint, manifest, and known list catch client mods', () => {
  assert.equal(classifyModSideFromTextHint('A lightweight client-only minimap')?.side, 'client_only');
  assert.equal(classifyModSideFromTextHint('Server-only chunk generator')?.side, 'server_only');
  assert.equal(classifyModSideFromManifest('client')?.side, 'client_only');
  assert.equal(classifyModSideFromManifest('*')?.side, 'both');
  assert.equal(classifyModSideFromKnownList('sodium', 'sodium-fabric-0.6.jar')?.side, 'client_only');
  assert.equal(classifyModSideFromKnownList('chunky', 'Chunky-1.4.jar')?.side, 'server_only');
});

test('shouldIncludeFileInServerPack strips client-only dirs and keeps chosen mods/configs', () => {
  const included = new Set(['create-1.21.1.jar']);
  const opts = { includedModFileNames: included, includeConfig: true, includeScripts: true };

  assert.equal(shouldIncludeFileInServerPack('mods/create-1.21.1.jar', opts), true);
  assert.equal(shouldIncludeFileInServerPack('mods/sodium.jar', opts), false);
  assert.equal(shouldIncludeFileInServerPack('config/create-common.toml', opts), true);
  assert.equal(shouldIncludeFileInServerPack('kubejs/server_scripts/main.js', opts), true);
  assert.equal(shouldIncludeFileInServerPack('resourcepacks/Faithful.zip', opts), false);
  assert.equal(shouldIncludeFileInServerPack('shaderpacks/BSL.zip', opts), false);
  assert.equal(shouldIncludeFileInServerPack('saves/MyWorld/level.dat', opts), false);
  assert.equal(shouldIncludeFileInServerPack('options.txt', opts), false);

  const optsNoCfg = { ...opts, includeConfig: false };
  assert.equal(shouldIncludeFileInServerPack('config/create-common.toml', optsNoCfg), false);
});

test('summarizeServerClassification and buildServerReadmeTxt compute counts cleanly', () => {
  const items: ServerModClassification[] = [
    {
      id: '1',
      fileName: 'create.jar',
      modId: 'create',
      name: 'Create',
      currentVersion: '1.0',
      fileSize: 1000,
      side: 'both',
      include: true,
      source: 'modrinth',
      reason: 'Modrinth: нужен на клиенте и сервере',
    },
    {
      id: '2',
      fileName: 'sodium.jar',
      modId: 'sodium',
      name: 'Sodium',
      currentVersion: '0.6',
      fileSize: 500,
      side: 'client_only',
      include: false,
      source: 'modrinth',
      reason: 'Modrinth: только клиент',
    },
  ];
  const summary = summarizeServerClassification(items);
  assert.equal(summary.total, 2);
  assert.equal(summary.serverReady, 1);
  assert.equal(summary.clientOnly, 1);
  assert.equal(summary.selectedForServer, 1);
  assert.equal(summary.selectedBytes, 1000);

  const readme = buildServerReadmeTxt({
    packName: 'Demo',
    mcVersion: '1.21.1',
    loader: 'neoforge',
    includedMods: [items[0]],
    excludedMods: [items[1]],
  });
  assert.ok(readme.includes('create.jar'));
  assert.ok(readme.includes('sodium.jar'));
});
