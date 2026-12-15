import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  analyzeLocalDependencies,
  compareVersionsSemantically,
  detectModpackEnvironment,
  exportModsToCsv,
  isUpdateAvailable,
  parseJarMetadata,
  parseModFilenameHeuristic,
  satisfiesVersionRange,
} from './modParser';
import type { ParsedMod, VirtualPackFile } from '../types/modpack';

test('parseJarMetadata extracts Fabric mod metadata from fabric.mod.json', async () => {
  const zip = new JSZip();
  zip.file(
    'fabric.mod.json',
    JSON.stringify({
      schemaVersion: 1,
      id: 'sodium',
      version: '0.5.8+mc1.20.1',
      name: 'Sodium',
      description: 'Modern rendering engine',
      authors: ['jellysquid3', { name: 'IMS' }],
      depends: {
        minecraft: '~1.20.1',
        fabricloader: '>=0.15.0',
      },
    })
  );
  const buffer = await zip.generateAsync({ type: 'uint8array' });
  const parsed = await parseJarMetadata('sodium-fabric-mc1.20.1-0.5.8.jar', buffer);

  assert.equal(parsed.modId, 'sodium');
  assert.equal(parsed.name, 'Sodium');
  assert.equal(parsed.version, '0.5.8+mc1.20.1');
  assert.equal(parsed.loader, 'fabric');
  assert.equal(parsed.mcVersionHint, '1.20.1');
  assert.deepEqual(parsed.authors, ['jellysquid3', 'IMS']);
});

test('parseJarMetadata extracts NeoForge TOML metadata and resolves ${file.jarVersion} from MANIFEST.MF', async () => {
  const zip = new JSZip();
  zip.file(
    'META-INF/MANIFEST.MF',
    'Manifest-Version: 1.0\nImplementation-Version: 21.1.42\n'
  );
  zip.file(
    'META-INF/neoforge.mods.toml',
    `
modLoader="javafml"
loaderVersion="[4,)"
[[mods]]
modId="jei"
version="\${file.jarVersion}"
displayName="Just Enough Items"
authors="mezz"
[[dependencies.jei]]
modId="neoforge"
versionRange="[21.1,)"
[[dependencies.jei]]
modId="minecraft"
versionRange="[1.21.1,1.22)"
`
  );
  const buffer = await zip.generateAsync({ type: 'uint8array' });
  const parsed = await parseJarMetadata('jei-1.21.1-neoforge-21.1.42.jar', buffer);

  assert.equal(parsed.modId, 'jei');
  assert.equal(parsed.name, 'Just Enough Items');
  assert.equal(parsed.version, '21.1.42');
  assert.equal(parsed.loader, 'neoforge');
  assert.equal(parsed.mcVersionHint, '1.21.1');
  assert.deepEqual(parsed.authors, ['mezz']);
});

test('parseModFilenameHeuristic extracts fallback info cleanly', () => {
  const parsed = parseModFilenameHeuristic('waystones-neoforge-1.21.1-21.1.4.jar');
  assert.equal(parsed.loader, 'neoforge');
  assert.equal(parsed.mcVersionHint, '1.21.1');
  assert.equal(parsed.version, '21.1.4');
});

test('compareVersionsSemantically & isUpdateAvailable detect newer mod releases accurately', () => {
  assert.equal(compareVersionsSemantically('0.5.8+mc1.20.1', '0.5.13+mc1.20.1'), -1);
  assert.equal(compareVersionsSemantically('0.5.13+mc1.20.1', '0.5.8+mc1.20.1'), 1);
  assert.equal(compareVersionsSemantically('1.2.0', '1.2.0'), 0);
  assert.equal(compareVersionsSemantically('11.1.118', '11.1.136+fabric'), -1);
  assert.equal(compareVersionsSemantically('1.7.0+mc1.20.1', '1.7.6+1.20.1'), -1);
  assert.equal(compareVersionsSemantically('11.8.0+fabric', '11.13.3+fabric'), -1);
  assert.equal(compareVersionsSemantically('0.11.2', 'mc1.20.1-0.11.4-fabric'), -1);

  assert.equal(
    isUpdateAvailable({
      currentVersion: '0.5.8+mc1.20.1',
      latestVersion: '0.5.13+mc1.20.1',
      currentSha1: 'aaaa',
      latestSha1: 'bbbb',
    }),
    true
  );

  assert.equal(
    isUpdateAvailable({
      currentVersion: '1.7.0+mc1.20.1',
      latestVersion: '1.7.6+1.20.1',
      currentSha1: 'aaaa',
      latestSha1: 'bbbb',
    }),
    true
  );

  assert.equal(
    isUpdateAvailable({
      currentVersion: '0.5.13+mc1.20.1',
      latestVersion: '0.5.13+mc1.20.1',
      currentSha1: 'aaaa',
      latestSha1: 'aaaa',
    }),
    false
  );
});

test('detectModpackEnvironment detects MC version and loader from mmc-pack.json', async () => {
  const mmcBytes = new TextEncoder().encode(
    JSON.stringify({
      components: [
        { uid: 'net.minecraft', version: '1.20.1' },
        { uid: 'net.fabricmc.fabric-loader', version: '0.15.11' },
      ],
    })
  );

  const files: VirtualPackFile[] = [
    { relativePath: 'mmc-pack.json', size: mmcBytes.length, getBytes: async () => mmcBytes },
    { relativePath: 'saves/SurvivalWorld/level.dat', size: 1024, getBytes: async () => new Uint8Array(10) },
    { relativePath: 'config/sodium-options.json', size: 128, getBytes: async () => new Uint8Array(4) },
  ];

  const env = await detectModpackEnvironment('My Pack', files, [], 'demo');
  assert.equal(env.mcVersion, '1.20.1');
  assert.equal(env.loader, 'fabric');
  assert.equal(env.loaderVersion, '0.15.11');
  assert.equal(env.hasSaves, true);
  assert.equal(env.savesCount, 1);
  assert.equal(env.hasConfig, true);
  assert.equal(env.detectedFrom, 'mmc-pack.json');
});

test('exportModsToCsv escapes fields and formats all columns', () => {
  const mods: ParsedMod[] = [
    {
      id: 'sodium.jar',
      fileName: 'sodium-0.5.8.jar',
      relativePath: 'mods/sodium-0.5.8.jar',
      modId: 'sodium',
      name: 'Sodium, Optimized',
      currentVersion: '0.5.8',
      loader: 'fabric',
      authors: ['jellysquid3'],
      fileSize: 950000,
      sha1: 'abc123',
      dependencies: [],
      embeddedMods: [],
      selected: false,
      updateStatus: 'update_available',
    },
  ];
  const csv = exportModsToCsv(mods);
  assert.ok(csv.includes('"Sodium, Optimized"'));
  assert.ok(csv.includes('sodium-0.5.8.jar'));
});

test('satisfiesVersionRange evaluates Maven and Fabric version bounds accurately', () => {
  assert.equal(satisfiesVersionRange('1.0.0', '[1.0.0,)'), true);
  assert.equal(satisfiesVersionRange('0.9.9', '[1.0.0,)'), false);
  assert.equal(satisfiesVersionRange('0.6.12', '[0.6.10,1.0.0)'), true);
  assert.equal(satisfiesVersionRange('1.0.0', '[0.6.10,1.0.0)'), false);
  assert.equal(satisfiesVersionRange('4.3.2', '(,4.5.3)'), true);
  assert.equal(satisfiesVersionRange('4.5.3', '(,4.5.3)'), false);
  assert.equal(satisfiesVersionRange('1.6.2', '1.6'), true);
  assert.equal(satisfiesVersionRange('1.5.9', '1.6'), false);
  assert.equal(satisfiesVersionRange('0.15.11', '>=0.15.0'), true);
});

test('parseJarMetadata extracts Jar-in-Jar embedded mods and NeoForge incompatible rules', async () => {
  const innerZip = new JSZip();
  innerZip.file(
    'META-INF/neoforge.mods.toml',
    `[[mods]]
modId="veil"
version="4.3.2"
displayName="Veil"
`
  );
  const innerBytes = await innerZip.generateAsync({ type: 'uint8array' });

  const hostZip = new JSZip();
  hostZip.file(
    'META-INF/neoforge.mods.toml',
    `[[mods]]
modId="sable"
version="1.2.0"
displayName="Sable"
`
  );
  hostZip.file(
    'META-INF/jarjar/metadata.json',
    JSON.stringify({
      jars: [
        {
          path: 'META-INF/jarjar/veil-4.3.2.jar',
          identifier: { group: 'foundry.veil', artifact: 'veil' },
          version: { artifactVersion: '4.3.2' },
        },
      ],
    })
  );
  hostZip.file('META-INF/jarjar/veil-4.3.2.jar', innerBytes);
  const hostBytes = await hostZip.generateAsync({ type: 'uint8array' });
  const parsedHost = await parseJarMetadata('sable-1.2.0.jar', hostBytes);

  assert.equal(parsedHost.embeddedMods.length, 1);
  assert.equal(parsedHost.embeddedMods[0].modId, 'veil');
  assert.equal(parsedHost.embeddedMods[0].version, '4.3.2');

  const sodiumZip = new JSZip();
  sodiumZip.file(
    'META-INF/neoforge.mods.toml',
    `[[mods]]
modId="sodium"
version="0.6.5"
displayName="Sodium"
[[dependencies.sodium]]
modId="veil"
type="incompatible"
versionRange="(,4.5.3)"
reason="This version of Veil is incompatible with this version of Sodium."
`
  );
  const sodiumBytes = await sodiumZip.generateAsync({ type: 'uint8array' });
  const parsedSodium = await parseJarMetadata('sodium-neoforge-0.6.5.jar', sodiumBytes);
  assert.equal(parsedSodium.dependencies.length, 1);
  assert.equal(parsedSodium.dependencies[0].type, 'incompatible');

  const jeiZip = new JSZip();
  jeiZip.file(
    'META-INF/neoforge.mods.toml',
    `[[mods]]
modId="jei"
version="19.21.0"
displayName="JEI"
[[dependencies.jei]]
modId="mezz_config"
type="required"
versionRange="[0.6.10,1.0.0)"
`
  );
  const parsedJei = await parseJarMetadata('jei.jar', await jeiZip.generateAsync({ type: 'uint8array' }));

  const issues = analyzeLocalDependencies([
    {
      id: 'sable.jar',
      fileName: 'sable-1.2.0.jar',
      relativePath: 'mods/sable-1.2.0.jar',
      modId: parsedHost.modId,
      name: parsedHost.name,
      currentVersion: parsedHost.version,
      loader: 'neoforge',
      authors: [],
      fileSize: 100,
      sha1: 'a',
      dependencies: parsedHost.dependencies,
      embeddedMods: parsedHost.embeddedMods,
      selected: false,
      updateStatus: 'up_to_date',
    },
    {
      id: 'sodium.jar',
      fileName: 'sodium-neoforge-0.6.5.jar',
      relativePath: 'mods/sodium-neoforge-0.6.5.jar',
      modId: parsedSodium.modId,
      name: parsedSodium.name,
      currentVersion: parsedSodium.version,
      loader: 'neoforge',
      authors: [],
      fileSize: 100,
      sha1: 'b',
      dependencies: parsedSodium.dependencies,
      embeddedMods: parsedSodium.embeddedMods,
      selected: false,
      updateStatus: 'up_to_date',
    },
    {
      id: 'jei.jar',
      fileName: 'jei.jar',
      relativePath: 'mods/jei.jar',
      modId: parsedJei.modId,
      name: parsedJei.name,
      currentVersion: parsedJei.version,
      loader: 'neoforge',
      authors: [],
      fileSize: 100,
      sha1: 'c',
      dependencies: parsedJei.dependencies,
      embeddedMods: parsedJei.embeddedMods,
      selected: false,
      updateStatus: 'up_to_date',
    },
  ]);

  assert.equal(issues.length, 2);
  const incompatibleIssue = issues.find((i) => i.kind === 'incompatible');
  assert.ok(incompatibleIssue);
  assert.equal(incompatibleIssue.targetModId, 'veil');
  assert.equal(incompatibleIssue.installedVersion, '4.3.2');
  assert.ok(incompatibleIssue.embeddedInHost?.includes('Sable'));
  assert.equal(incompatibleIssue.embeddedHostModId, 'sable');
  assert.equal(incompatibleIssue.embeddedHostModName, 'Sable');

  const missingIssue = issues.find((i) => i.kind === 'missing_required');
  assert.ok(missingIssue);
  assert.equal(missingIssue.targetModId, 'mezz_config');
  assert.equal(missingIssue.requiredRange, '[0.6.10,1.0.0)');
});

