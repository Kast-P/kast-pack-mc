import test from 'node:test';
import assert from 'node:assert/strict';
import { generateBatchLauncher, generateStandaloneNodeScript } from './localScriptGenerator';

test('generateStandaloneNodeScript embeds configured paths, MC version, and loader safely', () => {
  const code = generateStandaloneNodeScript({
    modpackDir: 'C:\\Games\\MC\\MyPack',
    backupDir: 'D:\\Backups',
    mcVersion: '1.21.1',
    loader: 'neoforge',
    autoApplyUpdates: true,
    includeCurseForgeEnv: true,
  });

  assert.ok(code.includes("mcVersion: '1.21.1'"));
  assert.ok(code.includes("loader: 'neoforge'"));
  assert.ok(code.includes('autoApplyUpdates: true'));
  assert.ok(code.includes('C:\\\\Games\\\\MC\\\\MyPack'));
  assert.ok(code.includes('CURSEFORGE_API_KEY'));
});

test('generateBatchLauncher outputs Windows UTF-8 launcher', () => {
  const bat = generateBatchLauncher();
  assert.ok(bat.includes('node modpack-updater.mjs'));
});
