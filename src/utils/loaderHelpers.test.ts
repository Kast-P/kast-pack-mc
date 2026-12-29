import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInstanceCfg,
  buildLoaderInstallBat,
  buildMmcPackJson,
  filterForgeVersionsForMc,
  filterNeoForgeVersionsForMc,
  getNeoForgePrefixForMc,
  sanitizePackName,
} from './loaderHelpers';

test('getNeoForgePrefixForMc maps MC versions to NeoForge prefix accurately', () => {
  assert.equal(getNeoForgePrefixForMc('1.21.1'), '21.1.');
  assert.equal(getNeoForgePrefixForMc('1.21'), '21.0.');
  assert.equal(getNeoForgePrefixForMc('1.20.4'), '20.4.');
  assert.equal(getNeoForgePrefixForMc('1.20.1'), null);
});

test('filterNeoForgeVersionsForMc sorts latest stable first and builds Maven installer URLs', () => {
  const all = [
    '21.1.10',
    '21.1.90',
    '21.1.91-beta',
    '21.4.2',
    '20.4.230',
  ];
  const opts = filterNeoForgeVersionsForMc(all, '1.21.1');
  assert.equal(opts.length, 3);
  assert.equal(opts[0].version, '21.1.91-beta');
  assert.equal(opts[0].stable, false);
  assert.equal(opts[1].version, '21.1.90');
  assert.equal(opts[1].tag, 'recommended');
  assert.equal(
    opts[1].installerUrl,
    'https://maven.neoforged.net/releases/net/neoforged/neoforge/21.1.90/neoforge-21.1.90-installer.jar'
  );
});

test('filterForgeVersionsForMc prioritizes recommended then latest for MC version', () => {
  const maven = ['1.21.1-52.0.50', '1.21.1-52.1.0', '1.21.1-52.1.2', '1.20.1-47.3.0'];
  const promos = {
    '1.21.1-recommended': '52.1.0',
    '1.21.1-latest': '52.1.2',
  };
  const opts = filterForgeVersionsForMc(maven, promos, '1.21.1');
  assert.equal(opts.length, 3);
  assert.equal(opts[0].version, '52.1.0');
  assert.equal(opts[0].tag, 'recommended');
  assert.equal(opts[1].version, '52.1.2');
  assert.equal(opts[1].tag, 'latest');
});

test('buildMmcPackJson and buildInstanceCfg generate launcher-ready metadata', () => {
  const mmc = JSON.parse(buildMmcPackJson('1.21.1', 'neoforge', '21.1.90'));
  assert.equal(mmc.components[0].uid, 'net.minecraft');
  assert.equal(mmc.components[0].version, '1.21.1');
  assert.equal(mmc.components[1].uid, 'net.neoforged');
  assert.equal(mmc.components[1].version, '21.1.90');

  const cfg = buildInstanceCfg('My <Test> Pack');
  assert.ok(cfg.includes('name=My -Test- Pack'));
  assert.equal(sanitizePackName('   '), 'Kast-Pack-Custom');

  const bat = buildLoaderInstallBat('neoforge-21.1.90-installer.jar');
  assert.ok(bat.includes('java -jar "neoforge-21.1.90-installer.jar"'));
});
