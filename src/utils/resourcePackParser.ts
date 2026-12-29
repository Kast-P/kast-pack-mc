import JSZip from 'jszip';
import type { ModpackEnvironment, ParsedResourcePack } from '../types/modpack';

const PACK_FORMAT_TABLE: Array<{ format: number; label: string }> = [
  { format: 64, label: '1.21.9–1.21.10' },
  { format: 55, label: '1.21.5' },
  { format: 46, label: '1.21.4' },
  { format: 42, label: '1.21.2–1.21.3' },
  { format: 34, label: '1.21–1.21.1' },
  { format: 32, label: '1.20.5–1.20.6' },
  { format: 22, label: '1.20.3–1.20.4' },
  { format: 18, label: '1.20.2' },
  { format: 15, label: '1.20–1.20.1' },
  { format: 13, label: '1.19.4' },
  { format: 12, label: '1.19.3' },
  { format: 9, label: '1.19–1.19.2' },
  { format: 8, label: '1.18–1.18.2' },
  { format: 7, label: '1.17–1.17.1' },
  { format: 6, label: '1.16.2–1.16.5' },
  { format: 5, label: '1.15–1.16.1' },
  { format: 4, label: '1.13–1.14.4' },
  { format: 3, label: '1.11–1.12.2' },
  { format: 2, label: '1.9–1.10.2' },
  { format: 1, label: '1.6.1–1.8.9' },
];

export function mapPackFormatToMcHint(packFormat: number): string | undefined {
  if (!Number.isFinite(packFormat) || packFormat <= 0) return undefined;
  const exact = PACK_FORMAT_TABLE.find((entry) => entry.format === packFormat);
  if (exact) return exact.label;
  if (packFormat > 64) return '1.21.10+';
  return undefined;
}

function stripFormattingRaw(desc: unknown): string {
  if (!desc) return '';
  if (typeof desc === 'string') {
    return desc.replace(/§[0-9a-fk-or]/gi, '');
  }
  if (Array.isArray(desc)) {
    return desc.map((part) => stripFormattingRaw(part)).join('');
  }
  if (typeof desc === 'object') {
    const obj = desc as { text?: unknown; extra?: unknown[] };
    const head = stripFormattingRaw(obj.text);
    const tail = Array.isArray(obj.extra) ? obj.extra.map((e) => stripFormattingRaw(e)).join('') : '';
    return `${head}${tail}`;
  }
  return '';
}

export function stripMcFormatting(desc: unknown): string {
  return stripFormattingRaw(desc).replace(/\s+/g, ' ').trim();
}

export function extractPngDataUrl(bytes: Uint8Array): string | undefined {
  if (bytes.byteLength < 8 || bytes.byteLength > 1536 * 1024) return undefined;
  // PNG signature: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47 ||
    bytes[4] !== 0x0d ||
    bytes[5] !== 0x0a
  ) {
    return undefined;
  }

  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return `data:image/png;base64,${btoa(binary)}`;
}

export function parseResourcePackFilenameHeuristic(fileName: string): {
  name: string;
  mcVersionHint?: string;
} {
  const base = fileName.replace(/\.zip$/i, '').trim();
  const mcMatch = base.match(/(1\.\d+(?:\.\d+)?)/);
  const mcVersionHint = mcMatch?.[1];
  const cleaned = base
    .replace(/[-_](?:mc)?1\.\d+(?:\.\d+)?/gi, ' ')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return {
    name: cleaned || base || fileName,
    mcVersionHint,
  };
}

export async function parseResourcePackArchive(
  fileName: string,
  bytes: Uint8Array
): Promise<{
  name: string;
  description?: string;
  packFormat: number;
  mcVersionHint?: string;
  iconDataUrl?: string;
}> {
  const heuristic = parseResourcePackFilenameHeuristic(fileName);
  let packFormat = 0;
  let description: string | undefined;
  let iconDataUrl: string | undefined;

  try {
    const zip = await JSZip.loadAsync(bytes);
    const mcmetaFile =
      zip.file('pack.mcmeta') ??
      Object.values(zip.files).find((f) => !f.dir && f.name.toLowerCase().endsWith('/pack.mcmeta'));

    if (mcmetaFile) {
      const rawText = await mcmetaFile.async('string');
      const parsed = JSON.parse(rawText) as {
        pack?: { pack_format?: number; description?: unknown };
      };
      if (typeof parsed?.pack?.pack_format === 'number') {
        packFormat = parsed.pack.pack_format;
      }
      const cleanDesc = stripMcFormatting(parsed?.pack?.description);
      if (cleanDesc) description = cleanDesc;
    }

    const pngFile =
      zip.file('pack.png') ??
      Object.values(zip.files).find((f) => !f.dir && f.name.toLowerCase().endsWith('/pack.png'));

    if (pngFile) {
      const pngBytes = await pngFile.async('uint8array');
      iconDataUrl = extractPngDataUrl(pngBytes);
    }
  } catch {
    // fallback to heuristic
  }

  return {
    name: heuristic.name,
    description,
    packFormat,
    mcVersionHint: mapPackFormatToMcHint(packFormat) ?? heuristic.mcVersionHint,
    iconDataUrl,
  };
}

export function exportResourcePacksToCsv(packs: ParsedResourcePack[]): string {
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const headers = [
    'Название',
    'Файл',
    'pack_format',
    'Версия MC',
    'Статус',
    'Новая версия',
    'Источник',
    'Размер (байт)',
    'SHA-1',
  ];
  const rows = packs.map((p) =>
    [
      esc(p.name),
      esc(p.fileName),
      String(p.packFormat || ''),
      esc(p.mcVersionHint || ''),
      esc(p.updateStatus),
      esc(p.updateInfo?.latestVersionNumber || ''),
      esc(p.updateInfo?.source || ''),
      String(p.fileSize),
      esc(p.sha1),
    ].join(',')
  );
  return [headers.join(','), ...rows].join('\n');
}

export function exportResourcePacksToMarkdown(
  packs: ParsedResourcePack[],
  env: ModpackEnvironment
): string {
  const lines: string[] = [
    `# Ресурспаки сборки: ${env.packName}`,
    '',
    `- **Minecraft:** ${env.mcVersion}`,
    `- **Количество ресурспаков:** ${packs.length}`,
    '',
    '| Ресурспак | Файл | Формат | Версия MC | Статус |',
    '|---|---|---|---|---|',
  ];
  for (const p of packs) {
    lines.push(
      `| ${p.name.replace(/\|/g, '\\|')} | \`${p.fileName}\` | ${p.packFormat || '—'} | ${p.mcVersionHint || '—'} | ${p.updateStatus} |`
    );
  }
  return lines.join('\n');
}
