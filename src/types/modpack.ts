export type ModLoader = 'fabric' | 'neoforge' | 'forge' | 'quilt' | 'unknown';

export type ModSource = 'modrinth' | 'curseforge' | 'unknown';

export type ModUpdateStatus =
  | 'pending'
  | 'checking'
  | 'update_available'
  | 'up_to_date'
  | 'not_found'
  | 'updated'
  | 'error';

export type DependencyRuleType = 'required' | 'optional' | 'incompatible' | 'discouraged';

export interface ModDependencyRule {
  modId: string;
  type: DependencyRuleType;
  versionRange?: string;
  reason?: string;
}

export interface EmbeddedModInfo {
  modId: string;
  version: string;
  hostModId: string;
  hostModName: string;
  hostFileName: string;
}

export type DependencyIssueKind = 'missing_required' | 'version_mismatch' | 'incompatible';

export interface DependencyIssue {
  id: string;
  kind: DependencyIssueKind;
  targetModId: string;
  requiredRange?: string;
  installedVersion?: string;
  embeddedInHost?: string;
  embeddedHostModId?: string;
  embeddedHostModName?: string;
  embeddedHostFileName?: string;
  sourceModId: string;
  sourceModName: string;
  reason?: string;
  resolveStatus: 'pending' | 'searching' | 'found' | 'not_found' | 'installed' | 'error';
  selected: boolean;
  suggestedAction?: 'update_target' | 'update_host' | 'downgrade_source';
  replaceModId?: string;
  match?: ModUpdateMatch;
  searchHintUrl?: string;
  error?: string;
}

export interface ModUpdateMatch {
  source: ModSource;
  projectId: string;
  projectSlug?: string;
  projectTitle: string;
  projectUrl: string;
  latestVersionNumber: string;
  latestVersionId: string;
  latestFileName: string;
  latestFileSize: number;
  latestFileSha1?: string;
  downloadUrl: string;
  datePublished: string;
  changelog?: string;
  gameVersions: string[];
  loaders: string[];
  matchedBy: 'hash' | 'mod_id' | 'name_search';
  requiredProjectIds?: string[];
  requiredCurseForgeIds?: number[];
}

export interface ParsedMod {
  id: string;
  fileName: string;
  relativePath: string;
  modId: string;
  name: string;
  currentVersion: string;
  loader: ModLoader;
  mcVersionHint?: string;
  authors: string[];
  description?: string;
  homepageUrl?: string;
  environment?: string;
  installedDatePublished?: string;
  fileSize: number;
  sha1: string;
  sha512?: string;
  dependencies: ModDependencyRule[];
  embeddedMods: EmbeddedModInfo[];
  selected: boolean;
  updateStatus: ModUpdateStatus;
  updateError?: string;
  updateInfo?: ModUpdateMatch;
}

export interface ModpackEnvironment {
  packName: string;
  mcVersion: string;
  loader: ModLoader;
  loaderVersion?: string;
  totalFiles: number;
  totalSizeBytes: number;
  modsCount: number;
  resourcePacksCount?: number;
  hasSaves: boolean;
  savesCount: number;
  hasConfig: boolean;
  hasResourcePacks: boolean;
  hasShaderPacks: boolean;
  detectedFrom: string;
  accessMode: 'fs_access' | 'directory_input' | 'created' | 'demo';
}

export interface BackupRecord {
  id: string;
  fileName: string;
  createdAt: string;
  fileCount: number;
  originalSizeBytes: number;
  compressedSizeBytes: number;
  destinationLabel: string;
  blobUrl?: string;
}

export interface VirtualPackFile {
  relativePath: string;
  size: number;
  getBytes: () => Promise<Uint8Array>;
  cachedBytes?: Uint8Array;
}

export interface WebModSearchResult {
  id: string;
  source: 'modrinth' | 'curseforge' | 'github' | 'minecraft-inside' | 'web';
  title: string;
  description?: string;
  projectUrl: string;
  versionNumber?: string;
  fileName?: string;
  fileSize?: number;
  downloadUrl?: string;
  datePublished?: string;
  gameVersions?: string[];
  loaders?: string[];
  note?: string;
}

export type MigrationModStatus = 'ready' | 'missing_deps' | 'missing_mod' | 'error';

export type MigrationPackVerdict = 'ready' | 'partial' | 'blocked';

export interface MigrationDependencyCheck {
  id: string;
  name: string;
  slug?: string;
  ready: boolean;
  match?: ModUpdateMatch;
}

export interface MigrationModResult {
  id: string;
  localModId: string;
  name: string;
  currentVersion: string;
  status: MigrationModStatus;
  targetMatch?: ModUpdateMatch;
  dependencies: MigrationDependencyCheck[];
  missingDependencies: string[];
  addedToArchive?: boolean;
  error?: string;
}

export interface MigrationSummary {
  targetMcVersion: string;
  targetLoader: ModLoader;
  totalMods: number;
  readyCount: number;
  missingDepsCount: number;
  missingModCount: number;
  errorCount: number;
  verdict: MigrationPackVerdict;
  missingDependencyNames: string[];
}

export type StagedArchiveKind = 'update' | 'dependency' | 'migration';

export interface StagedArchiveItem {
  fileName: string;
  kind: StagedArchiveKind;
  bytes: Uint8Array;
  replacedMod?: ParsedMod;
  replacedPackFile?: VirtualPackFile;
  originalMigrationId?: string;
}

export interface StagedArchiveSummary {
  updatedCount: number;
  dependencyCount: number;
  migratedCount: number;
  totalStagedCount: number;
  totalModsInArchive: number;
}

export interface DeletionPlan {
  targetMod: ParsedMod;
  removableDependencies: ParsedMod[];
  keptDependencies: Array<{
    mod: ParsedMod;
    requiredByNames: string[];
  }>;
}

export interface DateCompatibilityWarning {
  id: string;
  modId: string;
  modName: string;
  modDate: string;
  dependencyModId: string;
  dependencyName: string;
  dependencyDate: string;
  diffDays: number;
  direction: 'mod_newer' | 'dependency_newer';
  severity: 'warning' | 'high';
  message: string;
}

export interface InstallDependencyPlanItem {
  id: string;
  modId: string;
  name: string;
  status: 'already_installed' | 'ready_to_install' | 'not_found';
  selected: boolean;
  installedModName?: string;
  match?: ModUpdateMatch;
  searchLinks?: Array<{ label: string; url: string }>;
}

export interface InstallInspectionResult {
  found: boolean;
  queryUsed: string;
  modMatch?: ModUpdateMatch;
  homepageUrl?: string;
  note?: string;
  dependencies: InstallDependencyPlanItem[];
  externalSearchLinks: Array<{ label: string; url: string }>;
}

export interface LoaderVersionOption {
  version: string;
  mcVersion: string;
  loader: Exclude<ModLoader, 'unknown'>;
  stable: boolean;
  tag?: 'recommended' | 'latest' | 'stable' | 'beta';
  installerUrl: string;
  installerFileName: string;
  profileJsonUrl?: string;
  sourceLabel: string;
}

export interface PreparedLoaderFile {
  relativePath: string;
  size: number;
  base64: string;
}

export interface PreparedLoaderBundle {
  packName: string;
  mcVersion: string;
  loader: Exclude<ModLoader, 'unknown'>;
  loaderVersion: string;
  profileId: string;
  sourceUrl: string;
  unpackedFiles: string[];
  files: PreparedLoaderFile[];
}

export interface ResourcePackUpdateMatch {
  source: ModSource;
  projectId: string;
  projectSlug?: string;
  projectTitle: string;
  projectUrl: string;
  iconUrl?: string;
  latestVersionNumber: string;
  latestVersionId: string;
  latestFileName: string;
  latestFileSize: number;
  latestFileSha1?: string;
  downloadUrl: string;
  datePublished: string;
  gameVersions: string[];
  matchedBy: 'hash' | 'slug' | 'name_search';
}

export interface ParsedResourcePack {
  id: string;
  fileName: string;
  relativePath: string;
  name: string;
  description?: string;
  packFormat: number;
  mcVersionHint?: string;
  iconDataUrl?: string;
  installedDatePublished?: string;
  homepageUrl?: string;
  fileSize: number;
  sha1: string;
  isDirectory?: boolean;
  selected: boolean;
  updateStatus: ModUpdateStatus;
  updateError?: string;
  updateInfo?: ResourcePackUpdateMatch;
}

export interface WebResourcePackSearchResult {
  id: string;
  source: 'modrinth' | 'curseforge' | 'github' | 'minecraft-inside' | 'web';
  title: string;
  description?: string;
  iconUrl?: string;
  projectUrl: string;
  versionNumber?: string;
  fileName?: string;
  fileSize?: number;
  downloadUrl?: string;
  datePublished?: string;
  gameVersions?: string[];
  note?: string;
}

export interface ResourcePackInstallInspection {
  found: boolean;
  queryUsed: string;
  packMatch?: ResourcePackUpdateMatch;
  note?: string;
  externalSearchLinks: Array<{ label: string; url: string }>;
}

export interface StagedResourcePackItem {
  fileName: string;
  kind: 'update' | 'install';
  bytes: Uint8Array;
}

export type ModSideCategory = 'both' | 'server_only' | 'client_only' | 'unknown';

export interface ServerModClassification {
  id: string;
  fileName: string;
  modId: string;
  name: string;
  currentVersion: string;
  fileSize: number;
  side: ModSideCategory;
  include: boolean;
  source: 'modrinth' | 'curseforge' | 'github' | 'manifest' | 'known_list' | 'unknown';
  reason: string;
  projectUrl?: string;
  clientSideRaw?: string;
  serverSideRaw?: string;
}

export interface ServerPackSummary {
  total: number;
  serverReady: number;
  serverOnly: number;
  clientOnly: number;
  unknown: number;
  selectedForServer: number;
  selectedBytes: number;
}

