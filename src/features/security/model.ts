export type Signal = { code?: string; name?: string; label?: string; weight?: number; contribution?: number; evidence?: unknown; description?: string };
export type Incident = {
  id: string; subjectKey?: string; username?: string; userType?: string; accountRole?: string;
  category: string; rule: string; reason: string; riskScore: number; severity: string; status: string;
  firstSeenAt: string; lastSeenAt: string; requestCount: number; uniqueRecords: number; responseBytes: number;
  signals: Signal[]; endpoints: string[]; evidence: Record<string, unknown>; verified: boolean;
  warningIssuedAt?: string; closedAt?: string; confirmedBy?: number; telemetryExpired?: boolean;
  warningCount?: number; blocked?: boolean;
  decisions?: { action: string; at: string; automatic: boolean; warningCount?: number }[];
};
export type AccountState = {
  subjectKey: string; username?: string; accountRole?: string; blockedAt?: string; blockReason?: string;
  blockIncidentId?: string; blockEvidence?: unknown; warningCount: number; warningExpiresAt?: string;
  lastWarningAt?: string; acknowledgedAt?: string; restrictedUntil?: string; warningRule?: string;
  warningIncidentIds?: string[]; lastWarningIncidentId?: string;
};
export type Audit = { sequence?: number; id?: string; createdAt: string; action: string; reason?: string; adminId?: number; details?: unknown };
export type IncidentDetail = { incident: Incident; related: Incident[]; account: AccountState | null; history: Audit[]; events: { id: string; networkLabel?: string; method?: string; endpoint?: string }[] };
export type IncidentPage = { incidents: Incident[]; total: number; page: number; pageSize: number };
export type Policy = { values: Record<string, number | boolean | string>; bounds: Record<string, [number, number]> };
export type Overview = {
  totalActiveUsers?: number; normalActivity?: number; suspiciousIncidents?: number; activeInvestigations?: number;
  confirmedScraping?: number; blockedAccounts?: number; warningsIssued?: number; falsePositives?: number;
  authenticationAttempts?: number; automatedEnforcement?: number; recentIncidents?: Incident[];
  trends?: { day: string; incidents: number }[];
  worker?: { running?: boolean; pendingCandidates?: number; retryBufferCandidates?: number; overflowCandidates?: number; expiredCandidates?: number; observationEvictions?: number; failures?: number; lastSuccessAt?: string; lastFailureAt?: string; retention?: { lastSuccessAt?: string; lastFailureAt?: string; failures?: number } };
  [key: string]: unknown;
};
export type Reauth = { token: string; expiresAt: string };
export type PendingAction = { title: string; description: string; path: string; method?: 'post' | 'patch'; body: Record<string, unknown>; reveal?: boolean };
export const emptySecurityFilters = { q: '', category: '', severity: '', subjectKey: '', from: '', to: '', status: '' };
export const title = (value?: string) => String(value || 'Unknown').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[._-]/g, ' ').toLowerCase().replace(/^./, s => s.toUpperCase());
export const date = (value?: string) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString() : 'Not recorded';
export const boundedRisk = (score: unknown) => typeof score === 'number' && Number.isFinite(score) ? Math.max(0, Math.min(100, Math.round(score))) : 0;
export const quantity = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString() : '—';
export const bytes = (value: unknown) => typeof value !== 'number' || !Number.isFinite(value) ? '—' : value >= 1048576 ? `${(value / 1048576).toFixed(1)} MB` : value >= 1024 ? `${(value / 1024).toFixed(1)} KB` : `${value} B`;
export const errorMessage = (error: unknown) => (error as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Unable to complete this request. Please retry.';

// Defence in depth for retained legacy telemetry. Raw addresses are never
// displayed by a list component, even when an older backend returns one.
export function networkSummary(value?: string | null): string {
  if (!value || /unknown|internal/i.test(value)) return 'Unknown / Internal';
  const ip = value.replace(/^::ffff:/i, '');
  if (/^(?:127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(ip) || /^172\.(?:1[6-9]|2\d|3[01])\./.test(ip) || /^(?:::1$|::$|f[cd]|fe[89ab])/i.test(ip)) return 'Unknown / Internal';
  const ipv4 = ip.match(/^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
  if (ipv4) return `${ipv4[1]}.${ipv4[2]}.*.*`;
  if (ip.includes(':')) return `${ip.split(':').slice(0, 2).join(':')}:…`;
  return 'Unknown / Internal';
}
