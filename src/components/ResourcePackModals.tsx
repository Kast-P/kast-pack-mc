import { useEffect, useState } from 'react';
import {
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  PackagePlus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ModpackEnvironment,
  ParsedResourcePack,
  ResourcePackInstallInspection,
  ResourcePackUpdateMatch,
} from '../types/modpack';
import { formatReleaseDateRu } from '../utils/modManagement';
import { formatBytes } from '../utils/modParser';

export function ResourcePackIcon({
  localDataUrl,
  remoteUrl,
  alt,
  sizeClass = 'h-10 w-10',
}: {
  localDataUrl?: string;
  remoteUrl?: string;
  alt: string;
  sizeClass?: string;
}) {
  const [broken, setBroken] = useState(false);

  const src =
    localDataUrl ||
    (remoteUrl ? `/api/image-proxy?url=${encodeURIComponent(remoteUrl)}` : undefined);

  useEffect(() => {
    setBroken(false);
  }, [src]);

  if (!src || broken) {
    return (
      <div
        className={`${sizeClass} rounded-lg border border-slate-800 bg-[#0C1015] flex items-center justify-center shrink-0`}
        aria-hidden="true"
      >
        <ImageIcon className="h-4 w-4 text-slate-600" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setBroken(true)}
      className={`${sizeClass} rounded-lg border border-slate-700/80 object-cover bg-[#0C1015] shrink-0`}
    />
  );
}

interface ResourcePackDeleteModalProps {
  pack: ParsedResourcePack | null;
  isDeleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ResourcePackDeleteModal({
  pack,
  isDeleting,
  onCancel,
  onConfirm,
}: ResourcePackDeleteModalProps) {
  if (!pack) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-rp-modal-title"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-700 bg-[#131920] shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <Trash2 className="h-5 w-5 text-red-400 shrink-0" aria-hidden="true" />
            <h2 id="delete-rp-modal-title" className="font-display text-lg font-semibold text-slate-100">
              Удаление ресурспака
            </h2>
          </div>
          <button
            type="button"
            aria-label="Закрыть окно удаления ресурспака"
            onClick={onCancel}
            disabled={isDeleting}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="rounded-lg border border-slate-800 bg-[#0C1015] p-3 flex items-center gap-3">
            <ResourcePackIcon
              localDataUrl={pack.iconDataUrl}
              remoteUrl={pack.updateInfo?.iconUrl}
              alt={pack.name}
              sizeClass="h-12 w-12"
            />
            <div className="min-w-0">
              <div className="text-sm font-medium text-slate-100 truncate">{pack.name}</div>
              <div className="font-mono text-xs text-slate-400 truncate tabular-nums">
                {pack.fileName} · {formatBytes(pack.fileSize)}
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-400 leading-relaxed">
            Вы действительно хотите удалить этот ресурспак из сборки? Он не попадёт в будущие ZIP-архивы.
          </p>
        </div>

        <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-slate-800 bg-[#0F141B]">
          <button
            type="button"
            disabled={isDeleting}
            onClick={onCancel}
            className="rounded-lg border border-slate-700 bg-slate-800/70 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap"
          >
            Отмена
          </button>
          <button
            type="button"
            disabled={isDeleting}
            onClick={onConfirm}
            className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-500 disabled:opacity-50 whitespace-nowrap"
          >
            {isDeleting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
            ) : (
              <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            Удалить
          </button>
        </div>
      </div>
    </div>
  );
}

interface ResourcePackInstallModalProps {
  open: boolean;
  env: ModpackEnvironment;
  onClose: () => void;
  onInspect: (query: string, url: string) => Promise<ResourcePackInstallInspection>;
  onConfirmInstall: (match: ResourcePackUpdateMatch) => Promise<void>;
}

export function ResourcePackInstallModal({
  open,
  env,
  onClose,
  onInspect,
  onConfirmInstall,
}: ResourcePackInstallModalProps) {
  const [nameInput, setNameInput] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [isInspecting, setIsInspecting] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [inspection, setInspection] = useState<ResourcePackInstallInspection | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);

  useEffect(() => {
    if (!open) {
      setNameInput('');
      setUrlInput('');
      setInspectError(null);
      setInspection(null);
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
    } catch (err) {
      setInspectError(err instanceof Error ? err.message : 'Не удалось найти ресурспак.');
    } finally {
      setIsInspecting(false);
    }
  };

  const handleInstall = async () => {
    if (!inspection?.packMatch) return;
    setIsDownloading(true);
    setInspectError(null);
    try {
      await onConfirmInstall(inspection.packMatch);
      onClose();
    } catch (err) {
      setInspectError(err instanceof Error ? err.message : 'Ошибка скачивания ресурспака.');
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-rp-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-xl border border-slate-700 bg-[#131920] shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-800 shrink-0">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <PackagePlus className="h-5 w-5 text-emerald-400 shrink-0" aria-hidden="true" />
              <h2 id="install-rp-modal-title" className="font-display text-lg font-semibold text-slate-100">
                Установка ресурспака
              </h2>
            </div>
            <p className="text-xs text-slate-400 font-mono tabular-nums">
              Подбор под Minecraft {env.mcVersion} — сначала предпросмотр с иконкой и версией
            </p>
          </div>
          <button
            type="button"
            aria-label="Закрыть окно установки ресурспака"
            onClick={onClose}
            disabled={isDownloading}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          <form onSubmit={handleRunInspect} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="install-rp-name" className="block text-xs font-medium text-slate-300 mb-1">
                  Название ресурспака
                </label>
                <input
                  id="install-rp-name"
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="Например: Faithful 32x, Fresh Animations"
                  className="w-full rounded-lg border border-slate-700 bg-[#0C1015] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="install-rp-url" className="block text-xs font-medium text-slate-300 mb-1">
                  Ссылка (необязательно)
                </label>
                <input
                  id="install-rp-url"
                  type="text"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="modrinth.com/resourcepack/... или curseforge / .zip"
                  className="w-full rounded-lg border border-slate-700 bg-[#0C1015] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-slate-400">
                Можно указать название, ссылку или оба поля.
              </span>
              <button
                type="submit"
                disabled={isInspecting || isDownloading || (!nameInput.trim() && !urlInput.trim())}
                className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-4 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-40 whitespace-nowrap"
              >
                {isInspecting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
                ) : (
                  <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                {isInspecting ? 'Поиск...' : 'Найти и проверить'}
              </button>
            </div>
          </form>

          {inspectError && (
            <div className="rounded-lg border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
              {inspectError}
            </div>
          )}

          {inspection && (
            <div className="space-y-3 pt-2 border-t border-slate-800">
              {inspection.note && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                  {inspection.note}
                </div>
              )}

              {inspection.found && inspection.packMatch ? (
                <div className="rounded-lg border border-emerald-500/35 bg-[#0C1015] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <ResourcePackIcon
                      remoteUrl={inspection.packMatch.iconUrl}
                      alt={inspection.packMatch.projectTitle}
                      sizeClass="h-12 w-12"
                    />
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-sm font-medium text-slate-100 truncate">
                        {inspection.packMatch.projectTitle}
                        <span className="ml-2 font-mono text-xs text-emerald-300 tabular-nums">
                          {inspection.packMatch.latestVersionNumber}
                        </span>
                      </div>
                      <div className="font-mono text-xs text-slate-400 truncate tabular-nums">
                        {inspection.packMatch.latestFileName}
                        {inspection.packMatch.latestFileSize > 0
                          ? ` · ${formatBytes(inspection.packMatch.latestFileSize)}`
                          : ''}
                        {inspection.packMatch.datePublished
                          ? ` · ${formatReleaseDateRu(inspection.packMatch.datePublished)}`
                          : ''}
                      </div>
                    </div>
                  </div>

                  <a
                    href={inspection.packMatch.projectUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/70 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap shrink-0"
                  >
                    <span>Страница</span>
                    <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                  </a>
                </div>
              ) : (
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
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-slate-800 bg-[#0F141B] shrink-0">
          <button
            type="button"
            disabled={isDownloading}
            onClick={onClose}
            className="rounded-lg border border-slate-700 bg-slate-800/70 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap"
          >
            Отмена
          </button>
          <button
            type="button"
            disabled={isDownloading || isInspecting || !inspection?.packMatch?.downloadUrl}
            onClick={handleInstall}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-medium text-slate-950 hover:bg-emerald-400 disabled:opacity-40 whitespace-nowrap"
          >
            {isDownloading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
            ) : (
              <PackagePlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            {isDownloading ? 'Скачивание...' : 'Скачать и добавить'}
          </button>
        </div>
      </div>
    </div>
  );
}
