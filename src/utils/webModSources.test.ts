import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCurseForgeCdnUrl,
  compactNormalize,
  isSafePublicHttpsUrl,
  parseExternalModUrl,
} from './webModSources';

test('parseExternalModUrl extracts slug from minecraft-inside.ru URL', () => {
  const parsed = parseExternalModUrl('https://minecraft-inside.ru/mods/166686-forgematica.html');
  assert.equal(parsed.kind, 'minecraft-inside');
  assert.equal(parsed.slug, 'forgematica');
  assert.equal(parsed.query, 'forgematica');
  assert.equal(parsed.url, 'https://minecraft-inside.ru/mods/166686-forgematica.html');
});

test('parseExternalModUrl recognizes modrinth, curseforge, github, and plain search queries', () => {
  assert.deepEqual(parseExternalModUrl('https://modrinth.com/mod/mezzconfig'), {
    kind: 'modrinth',
    slug: 'mezzconfig',
    query: 'mezzconfig',
    url: 'https://modrinth.com/mod/mezzconfig',
  });
  assert.deepEqual(parseExternalModUrl('https://www.curseforge.com/minecraft/mc-mods/forgematica'), {
    kind: 'curseforge',
    slug: 'forgematica',
    query: 'forgematica',
    url: 'https://www.curseforge.com/minecraft/mc-mods/forgematica',
  });
  assert.deepEqual(parseExternalModUrl('https://github.com/sakura-ryoko/forgematica'), {
    kind: 'github',
    slug: 'forgematica',
    query: 'forgematica',
    ownerRepo: 'sakura-ryoko/forgematica',
    url: 'https://github.com/sakura-ryoko/forgematica',
  });
  assert.deepEqual(parseExternalModUrl('mezz_config'), {
    kind: 'query',
    query: 'mezz_config',
  });
});

test('buildCurseForgeCdnUrl formats 7-digit and 6-digit file IDs accurately', () => {
  assert.equal(
    buildCurseForgeCdnUrl(9154476, 'forgematica-0.4.3+mc1.21.1.jar'),
    'https://edge.forgecdn.net/files/9154/476/forgematica-0.4.3%2Bmc1.21.1.jar'
  );
  assert.equal(
    buildCurseForgeCdnUrl(5040042, 'example-mod.jar'),
    'https://edge.forgecdn.net/files/5040/42/example-mod.jar'
  );
  assert.equal(
    buildCurseForgeCdnUrl(10175198, 'twilightforest-26.3.0-4.11.4066-universal.jar'),
    'https://edge.forgecdn.net/files/10175/198/twilightforest-26.3.0-4.11.4066-universal.jar'
  );
});

test('parseExternalModUrl handles scheme-less minecraft-inside and curseforge URLs', () => {
  const mi = parseExternalModUrl('minecraft-inside.ru/mods/165055-create.html');
  assert.equal(mi.kind, 'minecraft-inside');
  assert.equal(mi.slug, 'create');
  assert.equal(mi.url, 'https://minecraft-inside.ru/mods/165055-create.html');

  const cf = parseExternalModUrl('www.curseforge.com/minecraft/mc-mods/the-twilight-forest');
  assert.equal(cf.kind, 'curseforge');
  assert.equal(cf.slug, 'the-twilight-forest');
});

test('scoreCatalogMatch ranks exact and "The ..." titles accurately', async () => {
  const { scoreCatalogMatch, isRelevantWebHit } = await import('./webModSources');
  assert.ok(scoreCatalogMatch('the-twilight-forest', 'The Twilight Forest', 'Twilight Forest', 'Twilight Forest') >= 90);
  assert.ok(scoreCatalogMatch('twilight-dungeons', 'Twilight Forest - Dungeons & Villages', 'Twilight Forest', 'Twilight Forest') < 80);
  assert.equal(isRelevantWebHit('alexs caves', 'Royal Mail Group Ltd', 'https://www.royalmail.com/'), false);
  assert.equal(isRelevantWebHit('alexs caves', "Alex's Caves - Minecraft Mods - CurseForge", 'https://www.curseforge.com/minecraft/mc-mods/alexs-caves'), true);
});

test('isSafePublicHttpsUrl blocks non-https, loopback, private IPs, and metadata endpoints', () => {
  assert.equal(isSafePublicHttpsUrl('https://cdn.modrinth.com/data/abc.jar'), true);
  assert.equal(isSafePublicHttpsUrl('http://cdn.modrinth.com/data/abc.jar'), false);
  assert.equal(isSafePublicHttpsUrl('https://localhost:3000/test.jar'), false);
  assert.equal(isSafePublicHttpsUrl('https://127.0.0.1/test.jar'), false);
  assert.equal(isSafePublicHttpsUrl('https://169.254.169.254/latest/meta-data/'), false);
  assert.equal(isSafePublicHttpsUrl('https://192.168.1.5/mod.jar'), false);
  assert.equal(isSafePublicHttpsUrl('https://10.0.0.2/mod.jar'), false);
  assert.equal(isSafePublicHttpsUrl('https://[::1]/mod.jar'), false);
});

test('compactNormalize matches underscore and no-space mod IDs cleanly', () => {
  assert.equal(compactNormalize('mezz_config'), compactNormalize('MezzConfig'));
  assert.equal(compactNormalize('bits_n_bobs'), 'bitsnbobs');
});

test('parseExternalModUrl recognizes resourcepack and texture-packs URLs and direct .zip links', () => {
  const mrRp = parseExternalModUrl('https://modrinth.com/resourcepack/faithful-32x');
  assert.equal(mrRp.kind, 'modrinth');
  assert.equal(mrRp.slug, 'faithful-32x');

  const cfRp = parseExternalModUrl('https://www.curseforge.com/minecraft/texture-packs/fresh-animations');
  assert.equal(cfRp.kind, 'curseforge');
  assert.equal(cfRp.slug, 'fresh-animations');

  const miRp = parseExternalModUrl('https://minecraft-inside.ru/resource-packs/170001-faithful.html');
  assert.equal(miRp.kind, 'minecraft-inside');
  assert.equal(miRp.slug, 'faithful');

  const directZip = parseExternalModUrl('https://example.com/packs/my-pack-1.21.1.zip');
  assert.equal(directZip.kind, 'direct_zip');
  assert.equal(directZip.query, 'my-pack-1.21.1.zip');
});

