import JSZip from 'jszip';
import type { ModLoader, VirtualPackFile } from '../types/modpack';

interface DemoModSpec {
  modId: string;
  name: string;
  oldVersion: string;
  fileName: string;
  authors: string[];
  description: string;
  homepageUrl?: string;
}

export interface DemoPackPreset {
  id: string;
  label: string;
  packName: string;
  mcVersion: string;
  loader: ModLoader;
  loaderVersion: string;
  mods: DemoModSpec[];
}

export const DEMO_PACK_PRESETS: DemoPackPreset[] = [
  {
    id: 'fabric-1-20-1',
    label: 'Fabric 1.20.1 · Сборка (майская ревизия)',
    packName: 'Survival-Fabric-1.20.1',
    mcVersion: '1.20.1',
    loader: 'fabric',
    loaderVersion: '0.15.11',
    mods: [
      {
        modId: 'sodium',
        name: 'Sodium',
        oldVersion: '0.5.8+mc1.20.1',
        fileName: 'sodium-fabric-0.5.8+mc1.20.1.jar',
        authors: ['jellysquid3', 'IMS'],
        description: 'Modern rendering engine and client-side optimization mod for Minecraft',
        homepageUrl: 'https://modrinth.com/mod/sodium',
      },
      {
        modId: 'lithium',
        name: 'Lithium',
        oldVersion: '0.11.2',
        fileName: 'lithium-fabric-mc1.20.1-0.11.2.jar',
        authors: ['jellysquid3', '2No2Name'],
        description: 'General-purpose optimization mod for game physics and server tick performance',
        homepageUrl: 'https://modrinth.com/mod/lithium',
      },
      {
        modId: 'iris',
        name: 'Iris Shaders',
        oldVersion: '1.7.0+mc1.20.1',
        fileName: 'iris-mc1.20.1-1.7.0.jar',
        authors: ['coderbot', 'IMS'],
        description: 'Modern shaders mod for Minecraft intended to be compatible with OptiFine packs',
        homepageUrl: 'https://irisshaders.dev/',
      },
      {
        modId: 'fabric-api',
        name: 'Fabric API',
        oldVersion: '0.92.1+1.20.1',
        fileName: 'fabric-api-0.92.1+1.20.1.jar',
        authors: ['modmuss50'],
        description: 'Core API module providing hooks and compatibility for Fabric mods',
        homepageUrl: 'https://modrinth.com/mod/fabric-api',
      },
      {
        modId: 'modmenu',
        name: 'Mod Menu',
        oldVersion: '7.2.2',
        fileName: 'modmenu-7.2.2.jar',
        authors: ['Prospector'],
        description: 'Adds a mod menu to view the list of mods you have installed',
      },
      {
        modId: 'jade',
        name: 'Jade',
        oldVersion: '11.8.0+fabric',
        fileName: 'Jade-1.20-fabric-11.8.0.jar',
        authors: ['Snownee'],
        description: 'Shows information about what you are looking at',
      },
      {
        modId: 'appleskin',
        name: 'AppleSkin',
        oldVersion: '2.5.1+mc1.20',
        fileName: 'appleskin-fabric-mc1.20.1-2.5.1.jar',
        authors: ['squeek502'],
        description: 'Food/hunger-related HUD improvements',
      },
      {
        modId: 'xaerominimap',
        name: "Xaero's Minimap",
        oldVersion: '24.1.1',
        fileName: 'Xaeros_Minimap_24.1.1_Fabric_1.20.jar',
        authors: ['xaero96'],
        description: 'Adds a clean, customizable minimap to the HUD',
      },
      {
        modId: 'cloth-config',
        name: 'Cloth Config API',
        oldVersion: '11.1.118',
        fileName: 'cloth-config-11.1.118-fabric.jar',
        authors: ['shedaniel'],
        description: 'Client-sided configuration screen API',
      },
      {
        modId: 'ferritecore',
        name: 'FerriteCore',
        oldVersion: '6.0.1',
        fileName: 'ferritecore-6.0.1-fabric.jar',
        authors: ['malte0811'],
        description: 'Memory usage optimizations',
      },
    ],
  },
  {
    id: 'neoforge-1-21-1',
    label: 'NeoForge 1.21.1 · Техно-сборка',
    packName: 'Tech-NeoForge-1.21.1',
    mcVersion: '1.21.1',
    loader: 'neoforge',
    loaderVersion: '21.1.65',
    mods: [
      {
        modId: 'jei',
        name: 'Just Enough Items',
        oldVersion: '19.16.0.150',
        fileName: 'jei-1.21.1-neoforge-19.16.0.150.jar',
        authors: ['mezz'],
        description: 'View Items and Recipes',
      },
      {
        modId: 'jade',
        name: 'Jade',
        oldVersion: '15.1.5+neoforge',
        fileName: 'Jade-1.21.1-NeoForge-15.1.5.jar',
        authors: ['Snownee'],
        description: 'HUD info tooltip for blocks and entities',
      },
      {
        modId: 'waystones',
        name: 'Waystones',
        oldVersion: '21.1.4',
        fileName: 'waystones-neoforge-1.21.1-21.1.4.jar',
        authors: ['BlayTheNinth'],
        description: 'Teleport back to activated waystones',
      },
      {
        modId: 'ae2',
        name: 'Applied Energistics 2',
        oldVersion: '19.0.18-beta',
        fileName: 'appliedenergistics2-19.0.18-beta.jar',
        authors: ['Technici4n'],
        description: 'Matter-energy storage and automation networks',
      },
      {
        modId: 'curios',
        name: 'Curios API',
        oldVersion: '9.0.6+1.21.1',
        fileName: 'curios-neoforge-9.0.6+1.21.1.jar',
        authors: ['TheIllusiveC4'],
        description: 'Flexible and expandable accessory/equipment API',
      },
    ],
  },
];

async function buildMockJarBytes(spec: DemoModSpec, mcVersion: string, loader: ModLoader): Promise<Uint8Array> {
  const zip = new JSZip();
  if (loader === 'fabric') {
    const depends: Record<string, string> = {
      minecraft: `~${mcVersion}`,
      fabricloader: '>=0.15.0',
    };
    if (spec.modId === 'iris') {
      depends.sodium = '>=0.5.8';
    } else if (spec.modId === 'modmenu' || spec.modId === 'appleskin') {
      depends['fabric-api'] = '*';
    }
    zip.file(
      'fabric.mod.json',
      JSON.stringify(
        {
          schemaVersion: 1,
          id: spec.modId,
          version: spec.oldVersion,
          name: spec.name,
          description: spec.description,
          authors: spec.authors,
          contact: spec.homepageUrl ? { homepage: spec.homepageUrl } : undefined,
          depends,
        },
        null,
        2
      )
    );
  } else {
    zip.file('META-INF/MANIFEST.MF', `Manifest-Version: 1.0\nImplementation-Version: ${spec.oldVersion}\n`);
    const tomlPath = loader === 'neoforge' ? 'META-INF/neoforge.mods.toml' : 'META-INF/mods.toml';
    const extraDep =
      spec.modId === 'waystones'
        ? `\n[[dependencies.waystones]]\nmodId="balm"\ntype="required"\nversionRange="[21.0,)"\n`
        : '';
    zip.file(
      tomlPath,
      `modLoader="javafml"
loaderVersion="[4,)"
[[mods]]
modId="${spec.modId}"
version="\${file.jarVersion}"
displayName="${spec.name.replace(/"/g, '\\"')}"
authors="${spec.authors.join(', ')}"
description="${spec.description.replace(/"/g, '\\"')}"
${spec.homepageUrl ? `displayURL="${spec.homepageUrl}"` : ''}

[[dependencies.${spec.modId}]]
modId="minecraft"
versionRange="[${mcVersion},)"

[[dependencies.${spec.modId}]]
modId="${loader}"
versionRange="[1,)"
${extraDep}`
    );
  }
  zip.file(`assets/${spec.modId}/readme.txt`, `${spec.name} ${spec.oldVersion}`);
  return zip.generateAsync({ type: 'uint8array' });
}

export async function createDemoModpackFiles(presetId: string): Promise<{
  packName: string;
  files: VirtualPackFile[];
}> {
  const preset = DEMO_PACK_PRESETS.find((p) => p.id === presetId) ?? DEMO_PACK_PRESETS[0];
  const files: VirtualPackFile[] = [];

  const loaderUid =
    preset.loader === 'fabric'
      ? 'net.fabricmc.fabric-loader'
      : preset.loader === 'neoforge'
        ? 'net.neoforged'
        : 'net.minecraftforge';

  const mmcBytes = new TextEncoder().encode(
    JSON.stringify(
      {
        formatVersion: 1,
        components: [
          { uid: 'net.minecraft', version: preset.mcVersion },
          { uid: loaderUid, version: preset.loaderVersion },
        ],
      },
      null,
      2
    )
  );
  files.push({
    relativePath: 'mmc-pack.json',
    size: mmcBytes.length,
    getBytes: async () => mmcBytes,
  });

  const optionsBytes = new TextEncoder().encode('fov:1.0\nrenderDistance:14\nlang:ru_ru\n');
  files.push({
    relativePath: 'options.txt',
    size: optionsBytes.length,
    getBytes: async () => optionsBytes,
  });

  const saveDat = new Uint8Array(2048).fill(42);
  files.push({
    relativePath: 'saves/SurvivalBase/level.dat',
    size: saveDat.length,
    getBytes: async () => saveDat,
  });
  const regionMca = new Uint8Array(8192).fill(7);
  files.push({
    relativePath: 'saves/SurvivalBase/region/r.0.0.mca',
    size: regionMca.length,
    getBytes: async () => regionMca,
  });

  const configBytes = new TextEncoder().encode('{"enableVSync":true,"graphicsQuality":"FANCY"}\n');
  files.push({
    relativePath: 'config/sodium-options.json',
    size: configBytes.length,
    getBytes: async () => configBytes,
  });

  for (const spec of preset.mods) {
    const jarBytes = await buildMockJarBytes(spec, preset.mcVersion, preset.loader);
    files.push({
      relativePath: `mods/${spec.fileName}`,
      size: jarBytes.length,
      getBytes: async () => jarBytes,
    });
  }

  // Minimal valid 1x1 emerald PNG icon for demo resource packs
  const samplePngBase64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEklEQVR42mNk+M9QzwAEjDAGACc0AwU45h0VAAAAAElFTkSuQmCC';
  const samplePngBytes = Uint8Array.from(atob(samplePngBase64), (c) => c.charCodeAt(0));
  const demoFormat = preset.mcVersion.startsWith('1.21') ? 34 : 15;

  const rpSpecs = [
    {
      fileName: 'Faithful_32x_Demo.zip',
      description: '§aFaithful 32x §7— классические детализированные текстуры',
    },
    {
      fileName: 'FreshAnimations_Demo.zip',
      description: '§eFresh Animations §7— плавные анимации мобов Minecraft',
    },
  ];

  for (const rp of rpSpecs) {
    const rpZip = new JSZip();
    rpZip.file(
      'pack.mcmeta',
      JSON.stringify({ pack: { pack_format: demoFormat, description: rp.description } }, null, 2)
    );
    rpZip.file('pack.png', samplePngBytes);
    const rpBytes = await rpZip.generateAsync({ type: 'uint8array' });
    files.push({
      relativePath: `resourcepacks/${rp.fileName}`,
      size: rpBytes.length,
      getBytes: async () => rpBytes,
    });
  }

  return { packName: preset.packName, files };
}

