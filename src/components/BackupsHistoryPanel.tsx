import { Archive, Download, Plus } from 'lucide-react';
import type { BackupRecord } from '../types/modpack';
import { formatBytes } from '../utils/modParser';

interface BackupsHistoryPanelProps {
  backups: BackupRecord[];
  onCreateBackupNow: () => void;
  isBackingUp: boolean;
}

export function BackupsHistoryPanel({
  backups,
  onCreateBackupNow,
  isBackingUp,
}: BackupsHistoryPanelProps) {
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-800/80">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-100">
            Архивы резервных копий
          </h1>
          <p className="text-sm text-slate-400">
            История сжатых ZIP-архивов текущей сессии со статистикой сжатия.
          </p>
        </div>
        <button
          type="button"
          disabled={isBackingUp}
          onClick={onCreateBackupNow}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-emerald-400 transition-colors disabled:opacity-50 whitespace-nowrap"
        >
          <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
          {isBackingUp ? 'Создание...' : 'Создать новый бэкап'}
        </button>
      </div>

      {backups.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-[#131920] py-14 px-6 text-center space-y-3">
          <Archive className="h-8 w-8 text-slate-500 mx-auto" aria-hidden="true" />
          <div className="text-base font-medium text-slate-200">Резервных копий пока нет</div>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            Создайте первый полный ZIP-бэкап сборки перед обновлением модов, чтобы сохранить все миры,
            конфиги и текущие версии файлов.
          </p>
          <div className="pt-2">
            <button
              type="button"
              disabled={isBackingUp}
              onClick={onCreateBackupNow}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-emerald-400 transition-colors"
            >
              <Archive className="h-4 w-4 shrink-0" aria-hidden="true" />
              Создать первый бэкап
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-800 bg-[#131920] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-[#0F141B] text-xs font-medium text-slate-400">
                  <th className="py-3 px-4">Файл архива</th>
                  <th className="py-3 px-3">Создан</th>
                  <th className="py-3 px-3 text-right">Файлов</th>
                  <th className="py-3 px-3 text-right">Исходный размер</th>
                  <th className="py-3 px-3 text-right">После сжатия</th>
                  <th className="py-3 px-3">Назначение</th>
                  <th className="py-3 px-4 text-right">Скачать</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-sm">
                {backups.map((b) => {
                  const savedPct =
                    b.originalSizeBytes > 0
                      ? Math.max(0, Math.round((1 - b.compressedSizeBytes / b.originalSizeBytes) * 100))
                      : 0;
                  return (
                    <tr key={b.id} className="hover:bg-slate-800/30">
                      <td className="py-3 px-4 font-mono text-xs text-slate-100">{b.fileName}</td>
                      <td className="py-3 px-3 font-mono text-xs text-slate-400 tabular-nums">{b.createdAt}</td>
                      <td className="py-3 px-3 text-right font-mono text-xs text-slate-300 tabular-nums">
                        {b.fileCount}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs text-slate-400 tabular-nums">
                        {formatBytes(b.originalSizeBytes)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs text-emerald-300 tabular-nums">
                        {formatBytes(b.compressedSizeBytes)} ({savedPct > 0 ? `-${savedPct}%` : '0%'})
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-300">{b.destinationLabel}</td>
                      <td className="py-3 px-4 text-right">
                        {b.blobUrl ? (
                          <a
                            href={b.blobUrl}
                            download={b.fileName}
                            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800/60 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors whitespace-nowrap"
                          >
                            <Download className="h-3 w-3 shrink-0" aria-hidden="true" />
                            .zip
                          </a>
                        ) : (
                          <span className="text-xs text-slate-500">Сохранено</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
