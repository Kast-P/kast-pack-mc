import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  PackagePlus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DeletionPlan,
  InstallInspectionResult,
  ModpackEnvironment,
  ModUpdateMatch,
} from '../types/modpack';
import { formatReleaseDateRu } from '../utils/modManagement';
import { formatBytes } from '../utils/modParser';

interface ModDeleteModalProps {
  plan: DeletionPlan | null;
  isDeleting: boolean;
  onCancel: () => void;
  onConfirm: (deleteOrphanDependencies: boolean) => void;
}

export function ModDeleteModal({ plan, isDeleting, onCancel, onConfirm }: ModDeleteModalProps) {
  const [mode, setMode] = useState<'only_mod' | 'with_deps'>('only_mod');

  useEffect(() => {
    if (plan) {
      setMode(plan.removableDependencies.length > 0 ? 'with_deps' : 'only_mod');
    }
  }, [plan]);

  if (!plan) return null;

  const hasRemovableDeps = plan.removableDependencies.length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-mod-modal-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-700 bg-[#131920] shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <Trash2 className="h-5 w-5 text-red-400 shrink-0" aria-hidden="true" />
            <h2 id="delete-mod-modal-title" className="font-display text-lg font-semibold text-slate-100">
              Удаление мода из сборки
            </h2>
          </div>
          <button
            type="button"
            aria-label="Закрыть окно удаления"
            onClick={onCancel}
            disabled={isDeleting}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="rounded-lg border border-slate-800 bg-[#0C1015] px-3.5 py-2.5 space-y-0.5">
            <div className="text-sm font-medium text-slate-100">{plan.targetMod.name}</div>
            <div className="font-mono text-xs text-slate-400 tabular-nums">
              {plan.targetMod.modId} · {plan.targetMod.fileName} · {formatBytes(plan.targetMod.fileSize)}
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-medium text-slate-300">Выберите способ удаления:</div>

            <label
              className={`flex items-start gap-3 rounded-lg border p-3 cursor-pointer transition-colors ${
                mode === 'only_mod'
                  ? 'border-red-500/60 bg-red-500/10'
                  : 'border-slate-800 bg-[#0C1015] hover:border-slate-700'
              }`}
            >
              <input
                type="radio"
                name="delete-mod-mode"
                checked={mode === 'only_mod'}
                onChange={() => setMode('only_mod')}
                className="mt-0.5 h-4 w-4 text-red-500 bg-slate-900 border-slate-600"
              />
              <div className="space-y-0.5 text-xs">
                <div className="font-medium text-slate-100">Удалить только этот мод</div>
                <div className="text-slate-400">
                  Уберёт только <code className="text-slate-300">{plan.targetMod.fileName}</code>. Все остальные файлы останутся в сборке.
                </div>
              </div>
            </label>

            <label
              className={`flex items-start gap-3 rounded-lg border p-3 transition-colors ${
                hasRemovableDeps ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'
              } ${
                mode === 'with_deps' && hasRemovableDeps
                  ? 'border-red-500/60 bg-red-500/10'
                  : 'border-slate-800 bg-[#0C1015]'
              }`}
            >
              <input
                type="radio"
                name="delete-mod-mode"
                disabled={!hasRemovableDeps}
                checked={mode === 'with_deps' && hasRemovableDeps}
                onChange={() => setMode('with_deps')}
                className="mt-0.5 h-4 w-4 text-red-500 bg-slate-900 border-slate-600 disabled:opacity-40"
              />
              <div className="space-y-1.5 text-xs min-w-0 flex-1">
                <div className="font-medium text-slate-100">
                  Удалить мод и его неиспользуемые зависимости ({plan.removableDependencies.length})
                </div>
                {hasRemovableDeps ? (
                  <div className="space-y-1 text-slate-400">
                    <div>Будут также удалены зависимости, не нужные другим модам:</div>
                    <ul className="space-y-0.5 font-mono text-[11px] text-red-200">
                      {plan.removableDependencies.map((dep) => (
                        <li key={dep.id} className="truncate">
                          · {dep.name} ({dep.fileName})
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <div className="text-slate-500">
                    У этого мода нет уникальных зависимостей, которые можно удалить безопасно.
                  </div>
                )}
              </div>
            </label>
          </div>

          {plan.keptDependencies.length > 0 && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 space-y-1 text-xs text-amber-100">
              <div className="font-medium text-amber-300">
                Не будут удалены (используются другими модами):
              </div>
              <ul className="space-y-0.5 text-amber-100/90">
                {plan.keptDependencies.map((entry) => (
                  <li key={entry.mod.id}>
                    · <span className="font-medium">{entry.mod.name}</span> — нужен для:{' '}
                    {entry.requiredByNames.slice(0, 3).join(', ')}
                    {entry.requiredByNames.length > 3 ? ` и ещё ${entry.requiredByNames.length - 3}` : ''}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="text-xs text-slate-400">
            Удалённые моды не попадут в будущий ZIP-архив при скачивании папки <code className="text-slate-300">mods</code>.
          </p>
        </div>

        <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-slate-800 bg-[#0F141B]">
          <button
            type="button"
            disabled={isDeleting}
            onClick={onCancel}
            className="rounded-lg border border-slate-700 bg-slate-800/70 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors whitespace-nowrap"
          >
            Отмена
          </button>
          <button
            type="button"
            disabled={isDeleting}
            onClick={() => onConfirm(mode === 'with_deps' && hasRemovableDeps)}
            data-testid="confirm-delete-mod-btn"
            className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-500 transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            {isDeleting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
            ) : (
              <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            Удалить из сборки
          </button>
        </div>
      </div>
    </div>
  );
}

interface ModInstallModalProps {
  open: boolean;
  env: ModpackEnvironment;
  onClose: () => void;
  onInspect: (query: string, url: string) => Promise<InstallInspectionResult>;
  onConfirmInstall: (items: Array<{ match: ModUpdateMatch; isMain: boolean }>) => Promise<void>;
}

export function ModInstallModal({
  open,
  env,
  onClose,
  onInspect,
  onConfirmInstall,
}: ModInstallModalProps) {
  const [nameInput, setNameInput] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [isInspecting, setIsInspecting] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [inspection, setInspection] = useState<InstallInspectionResult | null>(null);
  const [includeMain, setIncludeMain] = useState(true);
  const [selectedDepIds, setSelectedDepIds] = useState<Set<string>>(new Set());
  const [isDownloading, setIsDownloading] = useState(false);

  useEffect(() => {
    if (!open) {
      setNameInput('');
      setUrlInput('');
      setInspectError(null);
      setInspection(null);
      setIncludeMain(true);
      setSelectedDepIds(new Set());
      setIsInspecting(false);
      setIsDownloading(false);
    }
  }, [open]);

  if (!open) return null;

  const handleRunInspect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameInput.trim() && !urlInput.trim()) return;
    setIsInspecting(true);
    setInspectError(null);
    setInspection(null);
    try {
      const res = await onInspect(nameInput.trim(), urlInput.trim());
      setInspection(res);
      setIncludeMain(Boolean(res.modMatch?.downloadUrl));
      setSelectedDepIds(
        new Set(
          res.dependencies
            .filter((d) => d.status === 'ready_to_install' && d.match?.downloadUrl)
            .map((d) => d.id)
        )
      );
    } catch (err) {
      setInspectError(err instanceof Error ? err.message : 'Не удалось проверить мод.');
    } finally {
      setIsInspecting(false);
    }
  };

  const toggleDep = (depId: string) => {
    setSelectedDepIds((prev) => {
      const next = new Set(prev);
      if (next.has(depId)) next.delete(depId);
      else next.add(depId);
      return next;
    });
  };

  const itemsToInstall: Array<{ match: ModUpdateMatch; isMain: boolean }> = [];
  if (inspection?.modMatch?.downloadUrl && includeMain) {
    itemsToInstall.push({ match: inspection.modMatch, isMain: true });
  }
  if (inspection) {
    for (const dep of inspection.dependencies) {
      if (dep.status === 'ready_to_install' && dep.match?.downloadUrl && selectedDepIds.has(dep.id)) {
        itemsToInstall.push({ match: dep.match, isMain: false });
      }
    }
  }

  const handleInstallConfirmed = async () => {
    if (itemsToInstall.length === 0) return;
    setIsDownloading(true);
    try {
      await onConfirmInstall(itemsToInstall);
      onClose();
    } catch (err) {
      setInspectError(err instanceof Error ? err.message : 'Ошибка скачивания выбранных файлов.');
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-mod-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-xl border border-slate-700 bg-[#131920] shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-800 shrink-0">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <PackagePlus className="h-5 w-5 text-emerald-400 shrink-0" aria-hidden="true" />
              <h2 id="install-mod-modal-title" className="font-display text-lg font-semibold text-slate-100">
                Установка нового мода и проверка зависимостей
              </h2>
            </div>
            <p className="text-xs text-slate-400 font-mono tabular-nums">
              Подбор под Minecraft {env.mcVersion} · {env.loader} — скачивание начнётся только после вашего подтверждения
            </p>
          </div>
          <button
            type="button"
            aria-label="Закрыть окно установки"
            onClick={onClose}
            disabled={isDownloading}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto flex-1">
          <form onSubmit={handleRunInspect} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="install-mod-name" className="block text-xs font-medium text-slate-300 mb-1">
                  Название мода
                </label>
                <input
                  id="install-mod-name"
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="Например: Create, Waystones, Iris"
                  className="w-full rounded-lg border border-slate-700 bg-[#0C1015] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="install-mod-url" className="block text-xs font-medium text-slate-300 mb-1">
                  Ссылка на мод (необязательно)
                </label>
                <input
                  id="install-mod-url"
                  type="text"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://modrinth.com/mod/... или curseforge / github"
                  className="w-full rounded-lg border border-slate-700 bg-[#0C1015] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-xs text-slate-400">
                Можно указать только название, только ссылку или оба поля сразу.
              </span>
              <button
                type="submit"
                disabled={isInspecting || isDownloading || (!nameInput.trim() && !urlInput.trim())}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-4 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25 transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                {isInspecting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
                ) : (
                  <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                {isInspecting ? 'Проверка мода и зависимостей...' : 'Проверить мод и зависимости'}
              </button>
            </div>
          </form>

          {inspectError && (
            <div className="rounded-lg border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
              {inspectError}
            </div>
          )}

          {inspection && (
            <div className="space-y-4 pt-2 border-t border-slate-800">
              {inspection.note && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                  {inspection.note}
                </div>
              )}

              {inspection.found && inspection.modMatch ? (
                <div className="rounded-lg border border-emerald-500/35 bg-[#0C1015] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <label className="flex items-start gap-3 cursor-pointer min-w-0">
                    <input
                      type="checkbox"
                      checked={includeMain}
                      onChange={(e) => setIncludeMain(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-600 bg-slate-900 text-emerald-500"
                    />
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-sm font-medium text-slate-100">
                        {inspection.modMatch.projectTitle}
                        <span className="ml-2 font-mono text-xs text-emerald-300 tabular-nums">
                          {inspection.modMatch.latestVersionNumber}
                        </span>
                        <span className="ml-2 font-mono text-xs text-amber-300">
                          ·{' '}
                          {inspection.modMatch.source === 'curseforge'
                            ? 'CurseForge'
                            : inspection.modMatch.source === 'modrinth'
                              ? 'Modrinth'
                              : 'Внешний источник'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-xs text-slate-400">
                        <span className="truncate max-w-[260px]" title={inspection.modMatch.latestFileName}>
                          {inspection.modMatch.latestFileName}
                        </span>
                        {inspection.modMatch.latestFileSize > 0 && (
                          <span className="shrink-0 tabular-nums">
                            · {formatBytes(inspection.modMatch.latestFileSize)}
                          </span>
                        )}
                        {inspection.modMatch.datePublished && (
                          <span className="shrink-0 tabular-nums">
                            · Выход: {formatReleaseDateRu(inspection.modMatch.datePublished)}
                          </span>
                        )}
                      </div>
                    </div>
                  </label>
                  <a
                    href={inspection.modMatch.projectUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/70 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap shrink-0"
                  >
                    <span>Страница мода</span>
                    <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                  </a>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="text-xs text-slate-300">Поиск вручную на сайтах:</div>
                  <div className="flex flex-wrap gap-2">
                    {inspection.externalSearchLinks.map((link) => (
                      <a
                        key={link.label}
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-[#0C1015] px-2.5 py-1 text-xs text-slate-200 hover:border-slate-500"
                      >
                        <span>{link.label}</span>
                        <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {inspection.found && (
                <div className="space-y-2">
                  <div className="text-xs font-medium text-slate-300">
                    Проверка зависимостей ({inspection.dependencies.length}):
                  </div>

                  {inspection.dependencies.length === 0 ? (
                    <div className="rounded-lg border border-slate-800 bg-[#0C1015] px-3.5 py-2.5 text-xs text-slate-400 flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
                      <span>Дополнительных обязательных зависимостей не требуется.</span>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-slate-800 bg-[#0C1015] divide-y divide-slate-800/80">
                      {inspection.dependencies.map((dep) => (
                        <div
                          key={dep.id}
                          className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                        >
                          {dep.status === 'already_installed' ? (
                            <>
                              <div className="flex items-center gap-2 text-slate-200">
                                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
                                <span className="font-medium">{dep.name}</span>
                                <span className="font-mono text-slate-500">({dep.modId})</span>
                              </div>
                              <span className="text-emerald-400 shrink-0">Уже установлен в сборке</span>
                            </>
                          ) : dep.status === 'ready_to_install' && dep.match ? (
                            <>
                              <label className="flex items-start gap-2.5 cursor-pointer min-w-0">
                                <input
                                  type="checkbox"
                                  checked={selectedDepIds.has(dep.id)}
                                  onChange={() => toggleDep(dep.id)}
                                  className="mt-0.5 h-4 w-4 rounded border-slate-600 bg-slate-900 text-emerald-500"
                                />
                                <div className="space-y-0.5 min-w-0">
                                  <div className="text-slate-100 font-medium">
                                    {dep.name}
                                    <span className="ml-2 font-mono text-emerald-300 tabular-nums">
                                      {dep.match.latestVersionNumber}
                                    </span>
                                  </div>
                                  <div className="font-mono text-[11px] text-slate-400 truncate">
                                    {dep.match.latestFileName} · {formatBytes(dep.match.latestFileSize)}
                                    {dep.match.datePublished
                                      ? ` · ${formatReleaseDateRu(dep.match.datePublished)}`
                                      : ''}
                                  </div>
                                </div>
                              </label>
                              <a
                                href={dep.match.projectUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-slate-400 hover:text-slate-200 shrink-0"
                              >
                                <span>{dep.match.source}</span>
                                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                              </a>
                            </>
                          ) : (
                            <>
                              <div className="flex items-center gap-2 text-amber-200">
                                <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" aria-hidden="true" />
                                <span className="font-medium">{dep.name}</span>
                                <span className="text-amber-300/80">— не найдена автоматически</span>
                              </div>
                              {dep.searchLinks && dep.searchLinks.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                  {dep.searchLinks.slice(0, 3).map((sl) => (
                                    <a
                                      key={sl.label}
                                      href={sl.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="rounded border border-slate-700 px-2 py-0.5 text-[11px] text-slate-300 hover:text-white"
                                    >
                                      {sl.label}
                                    </a>
                                  ))}
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-slate-800 bg-[#0F141B] shrink-0">
          <button
            type="button"
            disabled={isDownloading}
            onClick={onClose}
            className="rounded-lg border border-slate-700 bg-slate-800/70 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors whitespace-nowrap"
          >
            Отмена
          </button>
          <button
            type="button"
            disabled={isDownloading || isInspecting || itemsToInstall.length === 0}
            onClick={handleInstallConfirmed}
            data-testid="confirm-install-mod-btn"
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-medium text-slate-950 hover:bg-emerald-400 transition-colors disabled:opacity-40 whitespace-nowrap"
          >
            {isDownloading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
            ) : (
              <PackagePlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            {isDownloading
              ? 'Скачивание и добавление...'
              : `Скачать и добавить в сборку (${itemsToInstall.length})`}
          </button>
        </div>
      </div>
    </div>
  );
}
