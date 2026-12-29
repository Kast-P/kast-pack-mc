import {
  Archive,
  ArrowRightLeft,
  FolderPlus,
  FolderSync,
  HardDrive,
  Image as ImageIcon,
  Layers,
  Server,
  Settings,
} from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import type { ModpackEnvironment } from '../types/modpack';

export type ActiveTab =
  | 'overview'
  | 'create'
  | 'mods'
  | 'resourcepacks'
  | 'serverpack'
  | 'migration'
  | 'backups'
  | 'settings';

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  env: ModpackEnvironment | null;
  modsCount: number;
  resourcePacksCount: number;
  resourcePackUpdatesCount: number;
  updatesCount: number;
  issuesCount: number;
  migrationReadyCount: number;
  stagedCount: number;
  backupsCount: number;
  curseforgeConfigured: boolean;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  env,
  modsCount,
  resourcePacksCount,
  resourcePackUpdatesCount,
  updatesCount,
  issuesCount,
  migrationReadyCount,
  stagedCount,
  backupsCount,
  curseforgeConfigured,
}: SidebarProps) {
  const { t } = useI18n();

  const modsBadgeCount =
    updatesCount > 0 ? updatesCount : issuesCount > 0 ? issuesCount : modsCount > 0 ? modsCount : undefined;
  const modsBadgeTone: 'emerald' | 'amber' = updatesCount === 0 && issuesCount > 0 ? 'amber' : 'emerald';
  const rpBadgeCount =
    resourcePackUpdatesCount > 0
      ? resourcePackUpdatesCount
      : resourcePacksCount > 0
        ? resourcePacksCount
        : undefined;

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: typeof Layers;
    count?: number;
    tone?: 'emerald' | 'amber';
  }> = [
    { id: 'overview', label: t('nav.overview'), icon: HardDrive },
    { id: 'create', label: t('nav.create'), icon: FolderPlus },
    {
      id: 'mods',
      label: t('nav.mods'),
      icon: Layers,
      count: modsBadgeCount,
      tone: modsBadgeTone,
    },
    {
      id: 'resourcepacks',
      label: t('nav.resourcepacks'),
      icon: ImageIcon,
      count: rpBadgeCount,
      tone: resourcePackUpdatesCount > 0 ? 'amber' : 'emerald',
    },
    { id: 'serverpack', label: t('nav.serverpack'), icon: Server },
    {
      id: 'migration',
      label: t('nav.migration'),
      icon: ArrowRightLeft,
      count: migrationReadyCount > 0 ? migrationReadyCount : undefined,
      tone: 'emerald',
    },
    {
      id: 'backups',
      label: t('nav.backups'),
      icon: Archive,
      count: backupsCount > 0 ? backupsCount : undefined,
      tone: 'emerald',
    },
    { id: 'settings', label: t('nav.settings'), icon: Settings },
  ];

  const sourcesLabel = curseforgeConfigured ? 'Modrinth · CurseForge' : 'Modrinth · Web';

  return (
    <aside className="hidden lg:flex lg:w-[252px] lg:shrink-0 lg:flex-col border-r border-slate-800/80 bg-[#0F141B]">
      <div className="flex h-14 items-center gap-2.5 px-5 border-b border-slate-800/80">
        <FolderSync className="h-5 w-5 text-emerald-400 shrink-0" aria-hidden="true" />
        <span className="font-display text-lg font-semibold tracking-tight text-slate-100 whitespace-nowrap">
          Kast-Pack
        </span>
      </div>

      <nav aria-label={t('nav.aria')} className="flex-1 px-3 py-4 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                isActive
                  ? 'bg-slate-800/90 text-slate-100'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`h-4 w-4 shrink-0 ${isActive ? 'text-emerald-400' : 'text-slate-500'}`}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </span>
              {item.count !== undefined && (
                <span
                  className={`font-mono text-xs tabular-nums shrink-0 ${
                    item.tone === 'amber' ? 'text-amber-400' : 'text-emerald-400'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="px-4 py-4 border-t border-slate-800/80 space-y-2 text-xs text-slate-400">
        {env ? (
          <div className="space-y-1">
            <div className="font-medium text-slate-200 truncate">{env.packName}</div>
            <div className="font-mono text-[12px] text-slate-400 tabular-nums">
              MC {env.mcVersion} · {env.loader}
            </div>
            {stagedCount > 0 && (
              <div className="font-mono text-[12px] text-emerald-400 tabular-nums pt-0.5">
                {t('nav.stagedAdded', { count: stagedCount })}
              </div>
            )}
          </div>
        ) : (
          <div className="text-slate-500">{t('nav.noPackSelected')}</div>
        )}
        <div className="pt-2 border-t border-slate-800/60 text-[12px] text-slate-500">
          {t('nav.sources', { sources: sourcesLabel })}
        </div>
      </div>
    </aside>
  );
}
