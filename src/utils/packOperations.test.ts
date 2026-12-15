import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  buildModpackZipArchive,
  buildModsZipArchive,
  mergeUpdatedPackFiles,
  shouldIgnorePackFile,
} from './packOperations';
import type { VirtualPackFile } from '../types/modpack';

function makeFile(relativePath: string, content: string): VirtualPackFile {
  const bytes = new TextEncoder().encode(content);
  return {
    relativePath,
    size: bytes.byteLength,
    getBytes: async () => bytes,
  };
}

test('mergeUpdatedPackFiles replaces old jars and preserves untouched mods and other pack files', async () => {
  const initialFiles: VirtualPackFile[] = [
    makeFile('saves/World/level.dat', 'world'),
    makeFile('mods/sodium-0.5.8.jar', 'old-sodium'),
    makeFile('mods/lithium-0.11.2.jar', 'old-lithium'),
    makeFile('mods/ferritecore-6.0.1.jar', 'keep-ferrite'),
    makeFile('mods/modmenu-7.2.2.jar', 'keep-modmenu'),
  ];

  const merged = mergeUpdatedPackFiles(initialFiles, [
    {
      oldRelativePath: 'mods/sodium-0.5.8.jar',
      newFileName: 'sodium-0.5.13.jar',
      newBytes: new TextEncoder().encode('new-sodium'),
    },
    {
      oldRelativePath: 'mods/lithium-0.11.2.jar',
      newFileName: 'lithium-0.11.4.jar',
      newBytes: new TextEncoder().encode('new-lithium'),
    },
  ]);

  const relPaths = merged.map((f) => f.relativePath).sort();
  assert.deepEqual(relPaths, [
    'mods/ferritecore-6.0.1.jar',
    'mods/lithium-0.11.4.jar',
    'mods/modmenu-7.2.2.jar',
    'mods/sodium-0.5.13.jar',
    'saves/World/level.dat',
  ]);

  const { blob, fileCount } = await buildModsZipArchive(merged);
  assert.equal(fileCount, 4);

  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const zipEntries = Object.keys(zip.files).filter((k) => !zip.files[k].dir).sort();
  assert.deepEqual(zipEntries, [
    'mods/ferritecore-6.0.1.jar',
    'mods/lithium-0.11.4.jar',
    'mods/modmenu-7.2.2.jar',
    'mods/sodium-0.5.13.jar',
  ]);
  assert.equal(await zip.file('mods/sodium-0.5.13.jar')?.async('string'), 'new-sodium');
  assert.equal(await zip.file('mods/ferritecore-6.0.1.jar')?.async('string'), 'keep-ferrite');
});

test('shouldIgnorePackFile excludes transient logs, locks, and backups while keeping mods and worlds', () => {
  assert.equal(shouldIgnorePackFile('logs/latest.log'), true);
  assert.equal(shouldIgnorePackFile('saves/Survival/session.lock'), true);
  assert.equal(shouldIgnorePackFile('crash-reports/crash-1.txt'), true);
  assert.equal(shouldIgnorePackFile('backups/old.zip'), true);
  assert.equal(shouldIgnorePackFile('saves/Survival/level.dat'), false);
  assert.equal(shouldIgnorePackFile('mods/forgematica-0.4.3.jar'), false);
});

test('buildModpackZipArchive skips unreadable locked files cleanly without crashing backup', async () => {
  const lockedFile: VirtualPackFile = {
    relativePath: 'config/locked.toml',
    size: 100,
    getBytes: async () => {
      throw new Error(
        'The requested file could not be read, typically due to permission problems that have occurred after a reference to a file was acquired.'
      );
    },
  };

  const result = await buildModpackZipArchive([
    makeFile('saves/World/level.dat', 'world-ok'),
    makeFile('logs/latest.log', 'ignored-log'),
    lockedFile,
  ]);

  assert.equal(result.fileCount, 1);
  assert.deepEqual(result.skippedFiles, ['config/locked.toml']);
});
