import JSZip from 'jszip';
import type { ParsedMod, ParsedResourcePack, VirtualPackFile } from '../types/modpack';
import { parseJarMetadata } from './modParser';
import { extractPngDataUrl, mapPackFormatToMcHint, parseResourcePackArchive, stripMcFormatting } from './resourcePackParser';
import {
  buildServerReadmeTxt,
  buildServerStartBat,
  shouldIncludeFileInServerPack,
} from './serverPackLogic';
import type { ModLoader, ServerModClassification } from '../types/modpack';

export async function computeSha1Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const hashBuffer = await crypto.subtle.digest('SHA-1', copy.buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function triggerTextDownload(content: string, fileName: string, mimeType = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mimeType });
  triggerBlobDownload(blob, fileName);
}

export function shouldIgnorePackFile(relativePath: string): boolean {
  const norm = relativePath.replace(/\\/g, '/').toLowerCase();
  const base = norm.split('/').pop() || norm;
  if (
    norm.startsWith('backups/') ||
    norm.startsWith('.git/') ||
    norm.startsWith('logs/') ||
    norm.startsWith('crash-reports/') ||
    norm.startsWith('.mixin.out/') ||
    norm.startsWith('.fabric/remappedjars/') ||
    norm.startsWith('.fabric/processedmods/') ||
    norm.startsWith('.cache/')
  ) {
    return true;
  }
  if (
    base === 'session.lock' ||
    base === 'thumbs.db' ||
    base === '.ds_store' ||
    base === 'launcher_log.txt' ||
    base.endsWith('.lck') ||
    base.endsWith('.lock') ||
    base.endsWith('.tmp')
  ) {
    return true;
  }
  return false;
}

async function readPackFileBytesSafely(vf: VirtualPackFile): Promise<Uint8Array> {
  if (vf.cachedBytes) {
    return vf.cachedBytes;
  }
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const bytes = await vf.getBytes();
      // Cache .jar files and moderately sized files (<= 16 MB) so subsequent archive builds never hit stale File handles
      if (vf.relativePath.toLowerCase().endsWith('.jar') || bytes.byteLength <= 16 * 1024 * 1024) {
        vf.cachedBytes = bytes;
      }
      return bytes;
    } catch (err) {
      lastErr = err;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 40));
      }
    }
  }
  throw lastErr;
}

export function readFilesFromFileList(fileList: FileList): {
  packName: string;
  files: VirtualPackFile[];
} {
  const arr = Array.from(fileList);
  const firstRel = (arr[0] as File & { webkitRelativePath?: string })?.webkitRelativePath || '';
  const rootPrefix = firstRel.includes('/') ? firstRel.split('/')[0] : '';
  const packName = rootPrefix || 'Выбранная сборка';

  const files: VirtualPackFile[] = [];
  for (const file of arr) {
    const rawRel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    const relativePath =
      rootPrefix && rawRel.startsWith(`${rootPrefix}/`)
        ? rawRel.slice(rootPrefix.length + 1)
        : rawRel;

    if (shouldIgnorePackFile(relativePath)) continue;

    const vf: VirtualPackFile = {
      relativePath,
      size: file.size,
      getBytes: async () => {
        if (vf.cachedBytes) return vf.cachedBytes;
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (relativePath.toLowerCase().endsWith('.jar') || bytes.byteLength <= 16 * 1024 * 1024) {
          vf.cachedBytes = bytes;
        }
        return bytes;
      },
    };
    files.push(vf);
  }

  return { packName, files };
}

interface DirectoryHandleLike {
  name: string;
  entries(): AsyncIterable<[string, FileSystemHandleLike]>;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<DirectoryHandleLike>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileHandleLike>;
  removeEntry(name: string): Promise<void>;
}

interface FileHandleLike {
  kind: 'file' | 'directory';
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<{ write(data: Blob | Uint8Array): Promise<void>; close(): Promise<void> }>;
}

type FileSystemHandleLike =
  | (FileHandleLike & { kind: 'file' })
  | (DirectoryHandleLike & { kind: 'directory' });

async function collectDirectoryFiles(
  dirHandle: DirectoryHandleLike,
  prefix: string,
  out: VirtualPackFile[]
): Promise<void> {
  for await (const [name, handle] of dirHandle.entries()) {
    const rel = prefix ? `${prefix}/${name}` : name;
    if (shouldIgnorePackFile(handle.kind === 'directory' ? `${rel}/` : rel)) {
      continue;
    }
    if (handle.kind === 'directory') {
      await collectDirectoryFiles(handle as DirectoryHandleLike, rel, out);
    } else {
      const fileHandle = handle as FileHandleLike;
      try {
        const file = await fileHandle.getFile();
        const vf: VirtualPackFile = {
          relativePath: rel,
          size: file.size,
          getBytes: async () => {
            const freshFile = await fileHandle.getFile();
            const bytes = new Uint8Array(await freshFile.arrayBuffer());
            if (rel.toLowerCase().endsWith('.jar') || bytes.byteLength <= 16 * 1024 * 1024) {
              vf.cachedBytes = bytes;
            }
            return bytes;
          },
        };
        out.push(vf);
      } catch {
        // Skip locked/inaccessible files inside the directory
      }
    }
  }
}

export async function readFilesFromDirectoryPicker(): Promise<{
  packName: string;
  files: VirtualPackFile[];
  dirHandle: unknown;
}> {
  const picker = (window as unknown as {
    showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<DirectoryHandleLike>;
  }).showDirectoryPicker;

  if (!picker) {
    throw new Error('Браузер не поддерживает прямой доступ к папкам (File System Access API).');
  }

  const dirHandle = await picker({ mode: 'readwrite' });
  const files: VirtualPackFile[] = [];
  await collectDirectoryFiles(dirHandle, '', files);
  return {
    packName: dirHandle.name || 'Сборка Minecraft',
    files,
    dirHandle,
  };
}

export async function parseAllModsFromFiles(
  files: VirtualPackFile[],
  onProgress?: (done: number, total: number) => void,
  skippedOut?: string[]
): Promise<ParsedMod[]> {
  const jarFiles = files.filter((f) => {
    const norm = f.relativePath.replace(/\\/g, '/').toLowerCase();
    return norm.startsWith('mods/') && norm.endsWith('.jar') && !norm.slice(5).includes('/');
  });

  const parsed: ParsedMod[] = [];
  const total = jarFiles.length;

  for (let i = 0; i < jarFiles.length; i++) {
    const vf = jarFiles[i];
    const fileName = vf.relativePath.split('/').pop() || vf.relativePath;
    try {
      const bytes = await readPackFileBytesSafely(vf);
      const [meta, sha1] = await Promise.all([
        parseJarMetadata(fileName, bytes),
        computeSha1Hex(bytes),
      ]);

      parsed.push({
        id: fileName,
        fileName,
        relativePath: vf.relativePath,
        modId: meta.modId,
        name: meta.name,
        currentVersion: meta.version,
        loader: meta.loader,
        mcVersionHint: meta.mcVersionHint,
        authors: meta.authors,
        description: meta.description,
        homepageUrl: meta.homepageUrl,
        environment: meta.environment,
        fileSize: vf.size,
        sha1,
        dependencies: meta.dependencies,
        embeddedMods: meta.embeddedMods,
        selected: false,
        updateStatus: 'pending',
      });
    } catch {
      skippedOut?.push(vf.relativePath);
    }

    onProgress?.(i + 1, total);
  }

  return parsed.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
}

export async function buildModpackZipArchive(
  files: VirtualPackFile[],
  onProgress?: (percent: number, currentFile: string) => void
): Promise<{
  blob: Blob;
  originalSizeBytes: number;
  compressedSizeBytes: number;
  fileCount: number;
  skippedFiles: string[];
}> {
  const zip = new JSZip();
  let originalSizeBytes = 0;
  let packedCount = 0;
  const skippedFiles: string[] = [];
  const packFiles = files.filter((f) => !shouldIgnorePackFile(f.relativePath));

  for (let i = 0; i < packFiles.length; i++) {
    const f = packFiles[i];
    try {
      const bytes = await readPackFileBytesSafely(f);
      originalSizeBytes += bytes.byteLength;
      zip.file(f.relativePath, bytes);
      packedCount++;
    } catch {
      skippedFiles.push(f.relativePath);
    }
    const readPct = Math.round(((i + 1) / Math.max(packFiles.length, 1)) * 55);
    onProgress?.(readPct, f.relativePath);
  }

  const blob = await zip.generateAsync(
    {
      type: 'blob',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    },
    (meta) => {
      const zipPct = 55 + Math.round(meta.percent * 0.45);
      onProgress?.(zipPct, meta.currentFile || 'Сжатие архива...');
    }
  );

  return {
    blob,
    originalSizeBytes,
    compressedSizeBytes: blob.size,
    fileCount: packedCount,
    skippedFiles,
  };
}

export async function saveBackupToDirectoryHandle(
  rootHandleUnknown: unknown,
  subFolderName: string,
  fileName: string,
  blob: Blob
): Promise<string> {
  const rootHandle = rootHandleUnknown as DirectoryHandleLike;
  const targetDir = subFolderName.trim()
    ? await rootHandle.getDirectoryHandle(subFolderName.trim(), { create: true })
    : rootHandle;
  const fileHandle = await targetDir.getFileHandle(fileName, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(blob);
  await writable.close();
  return subFolderName.trim() ? `${subFolderName.trim()}/${fileName}` : fileName;
}

export async function saveBackupToPickedFolder(fileName: string, blob: Blob): Promise<string> {
  const picker = (window as unknown as {
    showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<DirectoryHandleLike>;
  }).showDirectoryPicker;
  if (!picker) {
    throw new Error('Выбор целевой папки не поддерживается этим браузером.');
  }
  const dirHandle = await picker({ mode: 'readwrite' });
  const fileHandle = await dirHandle.getFileHandle(fileName, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(blob);
  await writable.close();
  return `${dirHandle.name}/${fileName}`;
}

export interface UpdatedModEntry {
  oldRelativePath: string;
  newFileName: string;
  newBytes: Uint8Array;
}

export function mergeUpdatedPackFiles(
  currentFiles: VirtualPackFile[],
  updates: UpdatedModEntry[]
): VirtualPackFile[] {
  if (updates.length === 0) return currentFiles;
  const oldPaths = new Set(updates.map((u) => u.oldRelativePath.replace(/\\/g, '/')));
  const newPaths = new Set(updates.map((u) => `mods/${u.newFileName}`));

  const kept = currentFiles.filter((f) => {
    const norm = f.relativePath.replace(/\\/g, '/');
    return !oldPaths.has(norm) && !newPaths.has(norm);
  });

  const added: VirtualPackFile[] = updates.map((u) => ({
    relativePath: `mods/${u.newFileName}`,
    size: u.newBytes.byteLength,
    cachedBytes: u.newBytes,
    getBytes: async () => u.newBytes,
  }));

  return [...kept, ...added];
}

export function removeModsFromPackFiles(
  currentFiles: VirtualPackFile[],
  fileNamesToRemove: string[]
): VirtualPackFile[] {
  if (fileNamesToRemove.length === 0) return currentFiles;
  const targets = new Set(fileNamesToRemove.map((n) => `mods/${n.toLowerCase()}`));
  return currentFiles.filter((f) => {
    const norm = f.relativePath.replace(/\\/g, '/').toLowerCase();
    return !targets.has(norm);
  });
}

export async function buildModsZipArchive(
  files: VirtualPackFile[],
  onProgress?: (percent: number, currentFile: string) => void
): Promise<{ blob: Blob; fileCount: number; skippedFiles: string[] }> {
  const zip = new JSZip();
  const modFiles = files.filter((f) => {
    const norm = f.relativePath.replace(/\\/g, '/').toLowerCase();
    return norm.startsWith('mods/');
  });

  let packedCount = 0;
  const skippedFiles: string[] = [];

  for (let i = 0; i < modFiles.length; i++) {
    const f = modFiles[i];
    try {
      const bytes = await readPackFileBytesSafely(f);
      zip.file(f.relativePath, bytes);
      packedCount++;
    } catch {
      skippedFiles.push(f.relativePath);
    }
    const pct = Math.round(((i + 1) / Math.max(modFiles.length, 1)) * 70);
    onProgress?.(pct, f.relativePath);
  }

  // .jar files are already zip-compressed, so STORE makes packing 140+ mods nearly instant
  const blob = await zip.generateAsync(
    {
      type: 'blob',
      compression: 'STORE',
    },
    (meta) => {
      onProgress?.(70 + Math.round(meta.percent * 0.3), meta.currentFile || 'Сборка архива mods...');
    }
  );

  return {
    blob,
    fileCount: packedCount,
    skippedFiles,
  };
}

export async function buildCustomZipArchive(
  files: VirtualPackFile[],
  onProgress?: (percent: number, currentFile: string) => void
): Promise<{ blob: Blob; fileCount: number; skippedFiles: string[] }> {
  const zip = new JSZip();
  let packedCount = 0;
  const skippedFiles: string[] = [];

  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    try {
      const bytes = await readPackFileBytesSafely(f);
      const lower = f.relativePath.toLowerCase();
      const alreadyCompressed =
        lower.endsWith('.jar') ||
        lower.endsWith('.zip') ||
        lower.endsWith('.png') ||
        lower.endsWith('.ogg') ||
        lower.endsWith('.mca');
      zip.file(f.relativePath, bytes, {
        compression: alreadyCompressed ? 'STORE' : 'DEFLATE',
        compressionOptions: alreadyCompressed ? undefined : { level: 6 },
      });
      packedCount++;
    } catch {
      skippedFiles.push(f.relativePath);
    }
    const pct = Math.round(((i + 1) / Math.max(files.length, 1)) * 65);
    onProgress?.(pct, f.relativePath);
  }

  const blob = await zip.generateAsync(
    { type: 'blob' },
    (meta) => {
      onProgress?.(65 + Math.round(meta.percent * 0.35), meta.currentFile || 'Сборка архива...');
    }
  );

  return {
    blob,
    fileCount: packedCount,
    skippedFiles,
  };
}

export async function replaceModInDirectoryHandle(
  rootHandleUnknown: unknown,
  oldFileName: string,
  newFileName: string,
  newBytes: Uint8Array
): Promise<void> {
  const rootHandle = rootHandleUnknown as DirectoryHandleLike;
  const modsDir = await rootHandle.getDirectoryHandle('mods', { create: true });
  const newHandle = await modsDir.getFileHandle(newFileName, { create: true });
  const writable = await newHandle.createWritable();
  await writable.write(newBytes);
  await writable.close();

  if (oldFileName && oldFileName !== newFileName) {
    try {
      await modsDir.removeEntry(oldFileName);
    } catch {
      // Old file might already be gone
    }
  }
}

export async function removeModFromDirectoryHandle(
  rootHandleUnknown: unknown,
  fileName: string
): Promise<void> {
  if (!fileName) return;
  const rootHandle = rootHandleUnknown as DirectoryHandleLike;
  const modsDir = await rootHandle.getDirectoryHandle('mods', { create: false });
  try {
    await modsDir.removeEntry(fileName);
  } catch {
    // Already removed
  }
}

export async function parseAllResourcePacksFromFiles(
  files: VirtualPackFile[],
  onProgress?: (done: number, total: number) => void,
  skippedOut?: string[]
): Promise<ParsedResourcePack[]> {
  const zipPacks = files.filter((f) => {
    const norm = f.relativePath.replace(/\\/g, '/').toLowerCase();
    return norm.startsWith('resourcepacks/') && norm.endsWith('.zip') && !norm.slice(14).includes('/');
  });

  // Also detect unpacked folder resource packs: resourcepacks/<folderName>/pack.mcmeta
  const unpackedMap = new Map<
    string,
    { folderName: string; mcmeta: VirtualPackFile; png?: VirtualPackFile; files: VirtualPackFile[] }
  >();

  for (const f of files) {
    const norm = f.relativePath.replace(/\\/g, '/');
    const lower = norm.toLowerCase();
    if (!lower.startsWith('resourcepacks/')) continue;
    const rest = norm.slice(14);
    const slashIdx = rest.indexOf('/');
    if (slashIdx <= 0) continue;
    const folderName = rest.slice(0, slashIdx);
    const subLower = rest.slice(slashIdx + 1).toLowerCase();
    let entry = unpackedMap.get(folderName);
    if (!entry) {
      entry = { folderName, mcmeta: f, files: [] };
      unpackedMap.set(folderName, entry);
    }
    entry.files.push(f);
    if (subLower === 'pack.mcmeta') {
      entry.mcmeta = f;
    } else if (subLower === 'pack.png') {
      entry.png = f;
    }
  }

  const unpackedFolders = Array.from(unpackedMap.values()).filter((u) =>
    u.mcmeta.relativePath.toLowerCase().endsWith('/pack.mcmeta')
  );

  const parsed: ParsedResourcePack[] = [];
  const total = zipPacks.length + unpackedFolders.length;
  let done = 0;

  for (const vf of zipPacks) {
    const fileName = vf.relativePath.split('/').pop() || vf.relativePath;
    try {
      const bytes = await readPackFileBytesSafely(vf);
      const [meta, sha1] = await Promise.all([
        parseResourcePackArchive(fileName, bytes),
        computeSha1Hex(bytes),
      ]);
      parsed.push({
        id: fileName,
        fileName,
        relativePath: vf.relativePath,
        name: meta.name,
        description: meta.description,
        packFormat: meta.packFormat,
        mcVersionHint: meta.mcVersionHint,
        iconDataUrl: meta.iconDataUrl,
        fileSize: vf.size,
        sha1,
        selected: false,
        updateStatus: 'pending',
      });
    } catch {
      skippedOut?.push(vf.relativePath);
    }
    done++;
    onProgress?.(done, total);
  }

  for (const folder of unpackedFolders) {
    try {
      const rawText = new TextDecoder().decode(await readPackFileBytesSafely(folder.mcmeta));
      const mcmetaJson = JSON.parse(rawText) as {
        pack?: { pack_format?: number; description?: unknown };
      };
      const packFormat = typeof mcmetaJson?.pack?.pack_format === 'number' ? mcmetaJson.pack.pack_format : 0;
      const description = stripMcFormatting(mcmetaJson?.pack?.description) || undefined;
      let iconDataUrl: string | undefined;
      if (folder.png) {
        iconDataUrl = extractPngDataUrl(await readPackFileBytesSafely(folder.png));
      }
      const totalSize = folder.files.reduce((s, f) => s + f.size, 0);
      parsed.push({
        id: `dir:${folder.folderName}`,
        fileName: folder.folderName,
        relativePath: `resourcepacks/${folder.folderName}`,
        name: folder.folderName.replace(/[_-]+/g, ' '),
        description,
        packFormat,
        mcVersionHint: mapPackFormatToMcHint(packFormat),
        iconDataUrl,
        fileSize: totalSize,
        sha1: '',
        isDirectory: true,
        selected: false,
        updateStatus: 'pending',
      });
    } catch {
      skippedOut?.push(`resourcepacks/${folder.folderName}`);
    }
    done++;
    onProgress?.(done, total);
  }

  return parsed.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
}

export function mergeUpdatedResourcePackFiles(
  currentFiles: VirtualPackFile[],
  updates: Array<{ oldRelativePath: string; newFileName: string; newBytes: Uint8Array }>
): VirtualPackFile[] {
  if (updates.length === 0) return currentFiles;
  const oldPaths = new Set(updates.map((u) => u.oldRelativePath.replace(/\\/g, '/')));
  const newPaths = new Set(updates.map((u) => `resourcepacks/${u.newFileName}`));

  const kept = currentFiles.filter((f) => {
    const norm = f.relativePath.replace(/\\/g, '/');
    return !oldPaths.has(norm) && !newPaths.has(norm);
  });

  const added: VirtualPackFile[] = updates.map((u) => ({
    relativePath: `resourcepacks/${u.newFileName}`,
    size: u.newBytes.byteLength,
    cachedBytes: u.newBytes,
    getBytes: async () => u.newBytes,
  }));

  return [...kept, ...added];
}

export function removeResourcePacksFromPackFiles(
  currentFiles: VirtualPackFile[],
  relativePathsToRemove: string[]
): VirtualPackFile[] {
  if (relativePathsToRemove.length === 0) return currentFiles;
  const targetsLower = relativePathsToRemove.map((p) => p.replace(/\\/g, '/').toLowerCase());
  return currentFiles.filter((f) => {
    const norm = f.relativePath.replace(/\\/g, '/').toLowerCase();
    return !targetsLower.some((t) => norm === t || norm.startsWith(`${t}/`));
  });
}

export async function buildResourcePacksZipArchive(
  files: VirtualPackFile[],
  onProgress?: (percent: number, currentFile: string) => void
): Promise<{ blob: Blob; fileCount: number; skippedFiles: string[] }> {
  const zip = new JSZip();
  const rpFiles = files.filter((f) => {
    const norm = f.relativePath.replace(/\\/g, '/').toLowerCase();
    return norm.startsWith('resourcepacks/');
  });

  let packedCount = 0;
  const skippedFiles: string[] = [];

  for (let i = 0; i < rpFiles.length; i++) {
    const f = rpFiles[i];
    try {
      const bytes = await readPackFileBytesSafely(f);
      zip.file(f.relativePath, bytes);
      packedCount++;
    } catch {
      skippedFiles.push(f.relativePath);
    }
    onProgress?.(Math.round(((i + 1) / Math.max(rpFiles.length, 1)) * 70), f.relativePath);
  }

  const blob = await zip.generateAsync(
    { type: 'blob', compression: 'STORE' },
    (meta) => onProgress?.(70 + Math.round(meta.percent * 0.3), meta.currentFile || 'Сборка архива ресурспаков...')
  );

  return { blob, fileCount: packedCount, skippedFiles };
}

export async function replaceResourcePackInDirectoryHandle(
  rootHandleUnknown: unknown,
  oldFileName: string,
  newFileName: string,
  newBytes: Uint8Array
): Promise<void> {
  const rootHandle = rootHandleUnknown as DirectoryHandleLike;
  const rpDir = await rootHandle.getDirectoryHandle('resourcepacks', { create: true });
  const newHandle = await rpDir.getFileHandle(newFileName, { create: true });
  const writable = await newHandle.createWritable();
  await writable.write(newBytes);
  await writable.close();

  if (oldFileName && oldFileName !== newFileName) {
    try {
      await rpDir.removeEntry(oldFileName);
    } catch {
      // ignore if missing
    }
  }
}

export async function removeResourcePackFromDirectoryHandle(
  rootHandleUnknown: unknown,
  fileName: string
): Promise<void> {
  if (!fileName) return;
  const rootHandle = rootHandleUnknown as DirectoryHandleLike;
  const rpDir = await rootHandle.getDirectoryHandle('resourcepacks', { create: false });
  try {
    await rpDir.removeEntry(fileName);
  } catch {
    // ignore
  }
}

export async function writePackFilesToDirectoryHandle(
  rootHandleUnknown: unknown,
  files: VirtualPackFile[],
  ensureFolders: string[] = ['mods', 'resourcepacks', 'config', 'shaderpacks']
): Promise<void> {
  const rootHandle = rootHandleUnknown as DirectoryHandleLike;
  for (const folder of ensureFolders) {
    await rootHandle.getDirectoryHandle(folder, { create: true });
  }
  for (const vf of files) {
    const parts = vf.relativePath.replace(/\\/g, '/').split('/').filter(Boolean);
    if (parts.length === 0) continue;
    let currentDir = rootHandle;
    for (let i = 0; i < parts.length - 1; i++) {
      currentDir = await currentDir.getDirectoryHandle(parts[i], { create: true });
    }
    const fileHandle = await currentDir.getFileHandle(parts[parts.length - 1], { create: true });
    const bytes = await readPackFileBytesSafely(vf);
    const writable = await fileHandle.createWritable();
    await writable.write(bytes);
    await writable.close();
  }
}

export async function buildServerPackZipArchive(params: {
  packName: string;
  mcVersion: string;
  loader: ModLoader;
  loaderVersion?: string;
  files: VirtualPackFile[];
  classifications: ServerModClassification[];
  includeConfig: boolean;
  includeScripts: boolean;
  onProgress?: (percent: number, currentFile: string) => void;
}): Promise<{ blob: Blob; fileCount: number; skippedFiles: string[] }> {
  const zip = new JSZip();
  const includedMods = params.classifications.filter((c) => c.include);
  const excludedMods = params.classifications.filter((c) => !c.include);
  const includedSet = new Set(includedMods.map((m) => m.fileName.toLowerCase()));

  const selectedFiles = params.files.filter((f) =>
    shouldIncludeFileInServerPack(f.relativePath, {
      includedModFileNames: includedSet,
      includeConfig: params.includeConfig,
      includeScripts: params.includeScripts,
    })
  );

  let packedCount = 0;
  const skippedFiles: string[] = [];

  for (let i = 0; i < selectedFiles.length; i++) {
    const f = selectedFiles[i];
    try {
      const bytes = await readPackFileBytesSafely(f);
      zip.file(f.relativePath.replace(/\\/g, '/'), bytes);
      packedCount++;
    } catch {
      skippedFiles.push(f.relativePath);
    }
    params.onProgress?.(Math.round(((i + 1) / Math.max(selectedFiles.length, 1)) * 75), f.relativePath);
  }

  zip.file(
    'SERVER_README.txt',
    buildServerReadmeTxt({
      packName: params.packName,
      mcVersion: params.mcVersion,
      loader: params.loader,
      loaderVersion: params.loaderVersion,
      includedMods,
      excludedMods,
    })
  );
  zip.file('start-server.bat', buildServerStartBat(params.mcVersion, params.loader));
  zip.file('eula.txt', '# Поменяйте false на true после ознакомления с Minecraft EULA (https://aka.ms/MinecraftEULA)\r\neula=false\r\n');

  const blob = await zip.generateAsync(
    { type: 'blob', compression: 'STORE' },
    (meta) => params.onProgress?.(75 + Math.round(meta.percent * 0.25), meta.currentFile || 'Сборка серверного ZIP...')
  );

  return { blob, fileCount: packedCount, skippedFiles };
}



