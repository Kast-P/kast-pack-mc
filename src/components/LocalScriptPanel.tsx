import { useMemo, useState } from 'react';
import { Check, Copy, Download, Terminal } from 'lucide-react';
import type { ModLoader, ModpackEnvironment } from '../types/modpack';
import { generateBatchLauncher, generateStandaloneNodeScript } from '../utils/localScriptGenerator';
import { triggerTextDownload } from '../utils/packOperations';

interface LocalScriptPanelProps {
  env: ModpackEnvironment | null;
}

export function LocalScriptPanel({ env }: LocalScriptPanelProps) {
  const [modpackDir, setModpackDir] = useState(
    env ? `C:\\Games\\Minecraft\\instances\\${env.packName}` : 'C:\\Users\\User\\AppData\\Roaming\\.minecraft'
  );
  const [backupDir, setBackupDir] = useState('./backups');
  const [mcVersion, setMcVersion] = useState(env?.mcVersion || '1.20.1');
  const [loader, setLoader] = useState<ModLoader>(env?.loader && env.loader !== 'unknown' ? env.loader : 'fabric');
  const [autoApplyUpdates, setAutoApplyUpdates] = useState(true);
  const [includeCurseForgeEnv, setIncludeCurseForgeEnv] = useState(true);
  const [copied, setCopied] = useState(false);

  const scriptCode = useMemo(
    () =>
      generateStandaloneNodeScript({
        modpackDir,
        backupDir,
        mcVersion,
        loader,
        autoApplyUpdates,
        includeCurseForgeEnv,
      }),
    [modpackDir, backupDir, mcVersion, loader, autoApplyUpdates, includeCurseForgeEnv]
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(scriptCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-800/80">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-100">
            Автономный локальный скрипт (.mjs)
          </h1>
          <p className="text-sm text-slate-400">
            Готовый скрипт для Node.js 18+, который запускается прямо на вашем ПК без ограничений браузера.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => triggerTextDownload(generateBatchLauncher(), 'run-updater.bat')}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/70 px-3.5 py-2 text-sm font-medium text-slate-200 hover:bg-slate-700 transition-colors whitespace-nowrap"
          >
            <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
            Скачать run-updater.bat
          </button>
          <button
            type="button"
            onClick={() => triggerTextDownload(scriptCode, 'modpack-updater.mjs', 'application/javascript;charset=utf-8')}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-emerald-400 transition-colors whitespace-nowrap"
          >
            <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
            Скачать modpack-updater.mjs
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#131920] p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-100">
            <Terminal className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <span>Настройки скрипта</span>
          </div>

          <div>
            <label htmlFor="script-pack-dir" className="block text-xs font-medium text-slate-400 mb-1">
              Путь к папке сборки
            </label>
            <input
              id="script-pack-dir"
              type="text"
              value={modpackDir}
              onChange={(e) => setModpackDir(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#0C1015] px-3 py-2 text-xs font-mono text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            />
          </div>

          <div>
            <label htmlFor="script-backup-dir" className="block text-xs font-medium text-slate-400 mb-1">
              Папка для ZIP-бэкапов (относительно сборки или абсолютный путь)
            </label>
            <input
              id="script-backup-dir"
              type="text"
              value={backupDir}
              onChange={(e) => setBackupDir(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#0C1015] px-3 py-2 text-xs font-mono text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="script-mc-version" className="block text-xs font-medium text-slate-400 mb-1">
                Версия Minecraft
              </label>
              <input
                id="script-mc-version"
                type="text"
                value={mcVersion}
                onChange={(e) => setMcVersion(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#0C1015] px-3 py-2 text-xs font-mono text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              />
            </div>

            <div>
              <label htmlFor="script-loader" className="block text-xs font-medium text-slate-400 mb-1">
                Ядро
              </label>
              <select
                id="script-loader"
                value={loader}
                onChange={(e) => setLoader(e.target.value as ModLoader)}
                className="w-full rounded-lg border border-slate-700 bg-[#0C1015] px-3 py-2 text-xs text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                <option value="fabric">Fabric</option>
                <option value="neoforge">NeoForge</option>
                <option value="forge">Forge</option>
                <option value="quilt">Quilt</option>
              </select>
            </div>
          </div>

          <div className="space-y-2.5 pt-2">
            <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={autoApplyUpdates}
                onChange={(e) => setAutoApplyUpdates(e.target.checked)}
                className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-emerald-500"
              />
              <span>Автоматически скачивать и заменять устаревшие .jar</span>
            </label>

            <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeCurseForgeEnv}
                onChange={(e) => setIncludeCurseForgeEnv(e.target.checked)}
                className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-emerald-500"
              />
              <span>Подключить CURSEFORGE_API_KEY из переменных окружения</span>
            </label>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#131920] overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-800 bg-[#0F141B]">
            <span className="font-mono text-xs text-slate-300">modpack-updater.mjs</span>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800/60 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  Скопировано
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Копировать код
                </>
              )}
            </button>
          </div>
          <pre className="p-4 text-xs font-mono text-slate-300 overflow-x-auto max-h-[420px] leading-relaxed">
            <code>{scriptCode}</code>
          </pre>
        </div>
      </div>
    </div>
  );
}
