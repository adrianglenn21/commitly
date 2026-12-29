export interface GitAccount {
  id: number; account_name: string; hostname: string; port: number; ssh_username: string;
  authentication_type: string; provider_type: string; api_base_url: string | null;
  has_private_key: boolean; public_key: string | null; key_fingerprint: string | null; key_algorithm: string | null;
  host_key_fingerprint: string | null; host_key_verified: boolean; has_api_token: boolean;
  connection_status: string; last_connected_at: string | null; repository_count: number; created_at: string | null;
}

export interface Repository {
  id: number; git_account_id: number | null; name: string; namespace: string | null;
  remote_url: string; local_path: string | null; default_branch: string | null; description: string | null;
  visibility: string | null; is_monitored: boolean; sync_status: string; sync_interval: number | null;
  last_synced_at: string | null; last_error: string | null; total_commits: number | null;
  git_account_name: string | null; insertions?: number; deletions?: number; files_changed?: number;
  last_commit_at?: string | null; first_commit_at?: string | null;
  branches?: { branch_name: string; last_commit_hash: string | null; last_synced_at: string | null }[];
  authors?: { author: string; commits: number }[];
}

export interface ChangedFile { file_path: string | null; file_extension: string | null; change_type: string; insertions: number; deletions: number }

export interface CommitItem {
  id: number; repository_id: number; repository_name: string | null; commit_hash: string; short_hash: string;
  parent_hashes: string[]; author_name: string | null; author_email: string | null;
  committer_name: string | null; committer_email: string | null; commit_message: string | null;
  subject: string | null; branch_name: string | null; committed_at: string | null;
  files_changed: number; insertions: number; deletions: number;
  category: string | null; category_id: number | null; feature_name: string | null; area: string | null;
  classification_method: string | null; confidence_score: number | null; manually_verified: boolean;
  classification_id: number | null; changed_files?: ChangedFile[];
}

export interface CommitPage { items: CommitItem[]; total: number; page: number; page_size: number; total_pages: number }

export interface Overview {
  total_commits: number; total_repositories: number; active_repositories: number;
  lines_added: number; lines_deleted: number; files_modified: number; active_days: number;
  average_commits_per_day: number; most_active_repository: string | null;
  commits_change_pct_vs_prev_period: number | null; lines_change_pct_vs_prev_period: number | null;
}

export interface DailyPoint { date: string; commits: number; insertions: number; deletions: number; files_changed: number }
export interface Activity { series: DailyPoint[]; by_repository: RepoStat[]; active_days: number; longest_streak: number; current_streak: number }
export interface RepoStat { repository_id: number; name: string; commits: number; insertions: number; deletions: number; files_changed: number }
export interface CategoryStat { id: number | null; name: string; color: string; commits: number; percentage: number }
export interface FeatureStat { feature: string | null; area: string | null; category: string | null; commits: number; files_changed: number }
export interface LanguageStat { language: string; files: number; insertions: number }
export interface Distribution { by_weekday: number[]; by_hour: number[]; total: number }

export interface Category { id: number; name: string; description: string | null; color: string; is_active: boolean; keywords: string[]; commit_count?: number }
export interface Rule { id: number; keyword: string; category_name: string; applies_to: string; priority: number }

export interface Report {
  kind: string; period_start: string; period_end: string; total_commits: number; previous_period_commits: number;
  change_pct: number | null; lines_added: number; lines_deleted: number; files_modified: number;
  repositories_worked_on: string[]; most_active_repository: string | null;
  top_categories: CategoryStat[]; category_distribution: CategoryStat[]; top_features: FeatureStat[];
  daily_activity: DailyPoint[];
  timeline: { time: string | null; subject: string | null; repository_name: string | null; category: string | null; feature: string | null; files_changed: number; insertions: number; deletions: number }[];
  accomplishments: string[];
}

export interface SyncLog { id: number; repository_id: number | null; repository_name: string | null; started_at: string | null; completed_at: string | null; status: string; commits_processed: number; error_message: string | null }
export interface SyncStatus { total_repositories: number; monitored: number; success: number; errors: number; last_successful_sync: string | null; default_interval_minutes: number }

export interface DiscoveredRepo { name: string; namespace: string | null; ssh_url: string | null; default_branch: string | null; description: string | null; visibility: string | null; already_added?: boolean }
export interface DiscoveryResult { ok: boolean; error: string | null; repositories: DiscoveredRepo[]; added?: number }

export interface HostScan { ok: boolean; error: string | null; lines: string[]; fingerprints: { key_type: string; fingerprint: string; public_key: string }[] }
export interface TestResult { status: string; detail: string }

export interface Filters {
  repository_id?: number; account_id?: number; branch?: string; author?: string;
  date_from?: string; date_to?: string;
}
