import { useEffect, useState } from 'react';
import { ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { type PendingAction, type Policy } from './model';

const groups = [
  { name: 'Warnings and investigation', description: 'Group related requests before considering escalation.', fields: [
    ['incidentGroupingSeconds', 'Incident grouping (seconds)', 'Related detections share one incident during this period.'],
    ['warningPeriodDays', 'Warning window (days)', 'Warnings expire after a period without further verified incidents.'],
    ['warningLimit', 'Verified incident threshold', 'Escalation also requires acknowledged warnings and reviewed evidence.'],
    ['temporaryRestrictionSeconds', 'Temporary restriction (seconds)', 'Limit protected data activity after a repeated verified incident.'],
  ] },
  { name: 'Detection sensitivity', description: 'These signals contribute evidence. Request or record volume alone does not authorize blocking.', fields: [
    ['detectionWindowSeconds', 'Observation window (seconds)', 'Evaluate related behavior within this time window.'],
    ['lookupRequestsPerMinute', 'Lookup rate indicator / minute', 'A supporting signal for repeated individual record lookups.'],
    ['sequentialLookupThreshold', 'Sequential lookup indicator', 'Minimum sequential identifiers before considering enumeration.'],
    ['uniqueLookupThreshold', 'Unique lookup indicator', 'Distinct individual lookups needed to support extraction analysis.'],
    ['denialThreshold', 'Repeated denial indicator', 'Repeated server denials required before investigating a pattern.'],
    ['bulkPageAllowance', 'Maximum observed page depth', 'Pagination above the configured allowance is examined when the server rejects it.'],
    ['alertMinimumSeverity', 'Live alert severity (0–3)', '0: low, 1: medium, 2: high, 3: critical. All incidents remain available for review.'],
  ] },
  { name: 'Risk classifications', description: 'Scores stay between 0 and 100. Thresholds must be in ascending order.', fields: [
    ['riskObserveThreshold', 'Unusual', 'Observe supporting evidence.'], ['riskInvestigateThreshold', 'Suspicious', 'Prioritize an investigation.'],
    ['riskHighThreshold', 'High risk', 'Review for proportionate protection.'], ['riskCriticalThreshold', 'Critical', 'Escalate strong evidence for review.'],
  ] },
  { name: 'API capacity', description: 'Operational limits protect availability without treating ordinary catalogue loads as scraping.', fields: [
    ['accountRequestsPerMinute', 'Account requests / minute', 'Capacity budget across an authenticated account.'],
    ['sessionRequestsPerMinute', 'Session requests / minute', 'Capacity budget for an authenticated session.'],
    ['catalogueRequestsPerMinute', 'Catalogue requests / minute', 'Capacity budget for product and pricing activity.'],
    ['ipRequestsPerMinute', 'Network requests / minute', 'Shared-network capacity; it never automatically bans accounts.'],
    ['uploadRequestsPerHour', 'Uploads / hour', 'Separate capacity for file uploads.'],
    ['companyCatalogueMultiplier', 'Company catalogue allowance', 'Bounded capacity multiplier for verified company permissions.'],
    ['concurrentRequests', 'Concurrent requests', 'Maximum simultaneous work for an account.'],
    ['requestTimeoutSeconds', 'Request timeout (seconds)', 'Bound the time spent on one API request.'],
    ['maximumResponseBytes', 'Maximum response (bytes)', 'Bound an individual response size.'],
  ] },
];

export function validPolicyDraft(draft: Record<string, number>, policy: Policy) {
  if (!Object.keys(draft).length) return false;
  if (!Object.entries(draft).every(([key, value]) => Number.isInteger(value) && policy.bounds[key] && value >= policy.bounds[key][0] && value <= policy.bounds[key][1])) return false;
  const merged = { ...policy.values, ...draft };
  const thresholds = ['riskObserveThreshold', 'riskInvestigateThreshold', 'riskHighThreshold', 'riskCriticalThreshold'].map(key => Number(merged[key]));
  return thresholds.every((value, i) => Number.isFinite(value) && (i === 0 || value > thresholds[i - 1]));
}

export default function SecuritySettings({ policy, canAct, reason, confirm }: { policy: Policy; canAct: boolean; reason: string; confirm: (action: PendingAction) => void }) {
  const [draft, setDraft] = useState<Record<string, number>>({});
  useEffect(() => { setDraft({}); }, [policy]);
  const mode = draft.enforcementMode ?? Number(policy.values.enforcementMode);
  function update(key: string, value: number) {
    setDraft(previous => { const next = { ...previous }; if (value === policy.values[key]) delete next[key]; else next[key] = value; return next; });
  }
  function apply(values: Record<string, number>, heading: string) {
    confirm({ title: heading, description: `${Object.keys(values).length} policy values will change.\n${reason.trim()}`, path: 'policy', method: 'patch', body: { values, reason: reason.trim() } });
  }
  return <form className="space-y-5" onSubmit={event => { event.preventDefault(); if (validPolicyDraft(draft, policy)) apply(draft, 'Apply protection policy changes?'); }}>
    <section className="rounded-xl border p-5"><h2 className="font-semibold flex items-center gap-2"><ShieldCheck className="h-5 w-5" />Enforcement mode</h2><p className="text-sm text-muted-foreground mt-2">Start with observation. Enable warnings after reviewing real customer workflows. Existing blocks and authentication controls remain effective in every mode.</p><div className="grid md:grid-cols-3 gap-3 mt-4">{[
      [0, 'Monitor only', 'Record and investigate detections. No automated warnings or account restrictions.'],
      [1, 'Warnings', 'Issue warnings for verified incidents while administrators review behavior.'],
      [2, 'Progressive enforcement', 'Apply temporary limits and escalate reviewed repeat abuse after acknowledged warnings.'],
    ].map(([value, label, description]) => <label key={String(value)} className={`rounded-lg border p-4 cursor-pointer ${mode === value ? 'border-sky-500 bg-sky-50/60 dark:bg-sky-950/30' : ''}`}><span className="flex items-center gap-2 text-sm font-medium"><input type="radio" name="enforcement-mode" value={Number(value)} checked={mode === value} onChange={() => update('enforcementMode', Number(value))} />{label}</span><span className="block text-xs text-muted-foreground leading-relaxed mt-2">{description}</span></label>)}</div><Button type="button" variant="outline" className="mt-4" disabled={!canAct || policy.values.enforcementMode === 0} onClick={() => apply({ enforcementMode: 0 }, 'Disable automated enforcement?')}>Switch to monitor only now</Button></section>
    {groups.map(group => <section key={group.name} className="rounded-xl border p-5"><h2 className="font-semibold flex items-center gap-2"><SlidersHorizontal className="h-4 w-4" />{group.name}</h2><p className="mt-1 text-sm text-muted-foreground">{group.description}</p><div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4 mt-4">{group.fields.filter(([key]) => policy.bounds[key] && typeof policy.values[key] === 'number').map(([key, label, help]) => <label key={key} className="text-sm">{label}<Input type="number" className="mt-1" min={policy.bounds[key][0]} max={policy.bounds[key][1]} step={1} value={Number.isNaN(draft[key]) ? '' : draft[key] ?? Number(policy.values[key])} onChange={event => update(key, event.target.value === '' ? Number.NaN : Number(event.target.value))} /><span className="block text-xs text-muted-foreground leading-relaxed mt-1">{help} Allowed: {policy.bounds[key][0]}–{policy.bounds[key][1]}.</span></label>)}</div></section>)}
    <section className="rounded-xl border p-5"><h2 className="font-semibold">Retention and notifications</h2><p className="text-sm text-muted-foreground mt-2">Detailed event telemetry is deleted after <strong>10 days</strong>. Active blocks, current warnings, minimal investigation summaries and administrator audit records have a separate lifecycle.</p><p className="text-sm text-muted-foreground mt-2">Important incidents update this Security Center through the authenticated administrator channel and polling. Internal services retain their normal server permissions; client headers never grant an exemption.</p></section>
    {Object.keys(draft).length > 0 && !validPolicyDraft(draft, policy) && <p role="alert" className="text-sm text-destructive">Use whole numbers within the allowed limits and keep risk thresholds in ascending order.</p>}
    <div className="flex flex-wrap items-center gap-3"><Button type="submit" disabled={!canAct || !validPolicyDraft(draft, policy)}>Review policy changes</Button><Button type="button" variant="outline" disabled={!Object.keys(draft).length} onClick={() => setDraft({})}>Discard changes</Button><p className="text-xs text-muted-foreground">{Object.keys(draft).length} pending changes. Unlock controls and enter a reason before saving.</p></div>
  </form>;
}
