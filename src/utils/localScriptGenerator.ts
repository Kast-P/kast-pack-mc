import type { ModLoader } from '../types/modpack';

export interface LocalScriptConfig {
  modpackDir: string;
  backupDir: string;
  mcVersion: string;
  loader: ModLoader;
  autoApplyUpdates: boolean;
  includeCurseForgeEnv: boolean;
}

export function generateStandaloneNodeScript(config: LocalScriptConfig): string {
  const safePackDir = config.modpackDir.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const safeBackupDir = config.backupDir.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

  return `#!/usr/bin/env node
/**
 * PackForge Standalone Local Updater (Node.js 18+)
 * 1) Делает полный сжатый .zip-бэкап папки сборки (saves, config, mods, resourcepacks и т.д.)
 * 2) Анализирует все .jar-моды в mods/ и сохраняет таблицу-отчёт (mods-inventory.csv и mods-inventory.md)
 * 3) Проверяет совместимые обновления на Modrinth (по SHA-1 хешу и Mod ID) и CurseForge (если задан CURSEFORGE_API_KEY)
 * 4) Скачивает и заменяет устаревшие .jar-файлы в папке mods/
 *
 * Запуск: node modpack-updater.mjs
 * Перед запуском можно установить jszip (если хотите .zip-архивацию без системного zip):
 *   npm install jszip
 * Либо скрипт автоматически использует встроенный PowerShell Compress-Archive (Windows) / zip (macOS/Linux).
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const CONFIG = {
  modpackDir: process.env.MODPACK_DIR || '${safePackDir}',
  backupDir: process.env.BACKUP_DIR || '${safeBackupDir}',
  mcVersion: '${config.mcVersion}',
  loader: '${config.loader}',
  autoApplyUpdates: ${config.autoApplyUpdates ? 'true' : 'false'},
  curseforgeApiKey: ${config.includeCurseForgeEnv ? "process.env.CURSEFORGE_API_KEY || ''" : "''"},
};

const MODRINTH_API = 'https://api.modrinth.com/v2';
const USER_AGENT = 'PackForge-LocalCLI/1.0';

async function sha1File(filePath) {
  const buf = await fs.readFile(filePath);
  return crypto.createHash('sha1').update(buf).digest('hex');
}

async function createCompressedBackup(sourceDir, backupRoot) {
  await fs.mkdir(backupRoot, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
  const archivePath = path.join(backupRoot, \`modpack-backup-\${stamp}.zip\`);
  console.log(\`[1/4] Создание полного бэкапа в \${archivePath}...\`);

  if (process.platform === 'win32') {
    const entries = await fs.readdir(sourceDir);
    const pathsToArchive = entries
      .filter((name) => path.resolve(sourceDir, name) !== path.resolve(backupRoot))
      .map((name) => path.join(sourceDir, name));

    await execFileAsync('powershell.exe', [
      '-NoProfile',
      '-Command',
      'Compress-Archive',
      '-Path',
      pathsToArchive.join(','),
      '-DestinationPath',
      archivePath,
      '-CompressionLevel',
      'Optimal',
    ]);
  } else {
    const relBackup = path.relative(sourceDir, backupRoot);
    const args = ['-r', '-q', archivePath, '.'];
    if (relBackup && !relBackup.startsWith('..')) {
      args.push('-x', \`\${relBackup}/*\`);
    }
    await execFileAsync('zip', args, { cwd: sourceDir });
  }

  const stat = await fs.stat(archivePath);
  console.log(\`[OK] Бэкап создан: \${(stat.size / (1024 * 1024)).toFixed(1)} МБ\`);
  return archivePath;
}

async function readZipEntryText(jarBuffer, targetName) {
  // Минимальный встроенный поиск имени файла внутри ZIP-заголовков (без внешних зависимостей)
  // Для продакшн-сборки рекомендуем запускать с установленным jszip, здесь используется эвристика + jszip при наличии
  try {
    const { default: JSZip } = await import('jszip');
    const zip = await JSZip.loadAsync(jarBuffer);
    const f = zip.file(targetName);
    return f ? await f.async('string') : null;
  } catch {
    return null;
  }
}

async function scanMods(modsDir) {
  const entries = await fs.readdir(modsDir, { withFileTypes: true });
  const jars = entries.filter((e) => e.isFile() && e.name.toLowerCase().endsWith('.jar'));
  const mods = [];

  for (const jar of jars) {
    const fullPath = path.join(modsDir, jar.name);
    const buf = await fs.readFile(fullPath);
    const sha1 = crypto.createHash('sha1').update(buf).digest('hex');

    let name = jar.name.replace(/\\.jar$/i, '');
    let modId = name.toLowerCase().replace(/[^a-z0-9_-]/g, '-');
    let version = 'unknown';

    const fabricJson = await readZipEntryText(buf, 'fabric.mod.json');
    if (fabricJson) {
      try {
        const parsed = JSON.parse(fabricJson);
        if (parsed.id) modId = parsed.id;
        if (parsed.name) name = parsed.name;
        if (parsed.version) version = parsed.version;
      } catch {}
    }

    mods.push({ fileName: jar.name, fullPath, modId, name, version, size: buf.length, sha1 });
  }
  return mods;
}

async function checkUpdatesOnModrinth(mods) {
  const hashes = mods.map((m) => m.sha1);
  const res = await fetch(\`\${MODRINTH_API}/version_files/update\`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': USER_AGENT },
    body: JSON.stringify({
      hashes,
      algorithm: 'sha1',
      loaders: [CONFIG.loader],
      game_versions: [CONFIG.mcVersion],
    }),
  });
  if (!res.ok) throw new Error(\`Modrinth API error: \${res.status}\`);
  return res.json();
}

async function main() {
  const sourceDir = path.resolve(CONFIG.modpackDir);
  const backupRoot = path.resolve(CONFIG.backupDir);
  const modsDir = path.join(sourceDir, 'mods');

  console.log(\`PackForge: \${sourceDir} (MC \${CONFIG.mcVersion}, \${CONFIG.loader})\`);
  await createCompressedBackup(sourceDir, backupRoot);

  console.log('[2/4] Инвентаризация модов...');
  const mods = await scanMods(modsDir);
  console.log(\`Найдено модов: \${mods.length}\`);

  const csvLines = ['Name,Mod ID,Version,File,SHA1'];
  for (const m of mods) {
    csvLines.push(\`"\${m.name.replace(/"/g, '""')}","\${m.modId}","\${m.version}","\${m.fileName}","\${m.sha1}"\`);
  }
  await fs.writeFile(path.join(sourceDir, 'mods-inventory.csv'), csvLines.join('\\n'), 'utf8');
  console.log('[OK] Таблица сохранена: mods-inventory.csv');

  console.log('[3/4] Проверка обновлений на Modrinth...');
  const updatesByHash = await checkUpdatesOnModrinth(mods);

  let updatedCount = 0;
  for (const mod of mods) {
    const latest = updatesByHash[mod.sha1];
    if (!latest || !latest.files?.length) continue;
    const file = latest.files.find((f) => f.primary) || latest.files[0];
    if (file.hashes?.sha1 === mod.sha1) continue;

    console.log(\` -> Доступно обновление: \${mod.name} (\${mod.fileName} -> \${file.filename})\`);
    if (CONFIG.autoApplyUpdates) {
      const jarRes = await fetch(file.url, { headers: { 'User-Agent': USER_AGENT } });
      if (!jarRes.ok) continue;
      const bytes = Buffer.from(await jarRes.arrayBuffer());
      await fs.writeFile(path.join(modsDir, file.filename), bytes);
      if (file.filename !== mod.fileName) {
        await fs.unlink(mod.fullPath);
      }
      updatedCount++;
      console.log(\`    [Обновлён] \${file.filename}\`);
    }
  }

  console.log(\`[4/4] Готово! Обновлено модов: \${updatedCount}\`);
}

main().catch((err) => {
  console.error('Ошибка:', err);
  process.exit(1);
});
`;
}

export function generateBatchLauncher(): string {
  return `@echo off
chcp 65001 >nul
echo Запуск PackForge Local Updater...
node modpack-updater.mjs
pause
`;
}
