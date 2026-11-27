import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Eye, FileSearch, LockKeyhole } from 'lucide-react';
import api from '@/utils/axiosInstance';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { IncidentRows, Risk, Status } from './components';
import { bytes, date, quantity, title, type IncidentDetail, type PendingAction } from './model';

type Props = {
  selected: string | null; select: (id: string) => void; close: () => void;
  canAct: boolean; verified: boolean; confirm: (action: PendingAction) => void; revealedIp: string | null;
};
const actions = [
  ['investigate', 'Start investigation'], ['legitimate', 'Mark as legitimate'], ['false_positive', 'Mark false positive'],
  ['confirm', 'Confirm suspicious behavior'], ['warn', 'Issue warning'], ['block', 'Block protected access'],
  ['resolve', 'Resolve incident'], ['note', 'Save note'],
] as const;

export default function Investigation({ selected, select, close, canAct, verified, confirm, revealedIp }: Props) {
  const [note, setNote] = useState('');
  const [resetWarnings, setResetWarnings] = useState(true);
  useEffect(() => { setNote(''); }, [selected]);
  const detail = useQuery<IncidentDetail>({
    queryKey: ['security', 'incident', selected],
    queryFn: async () => (await api.get(`/admin/security/incidents/${encodeURIComponent(selected!)}`)).data,
    enabled: !!selected,
    refetchInterval: 15000,
  });
  const incident = detail.data?.incident;
  const account = detail.data?.account;
  const validNote = note.trim().length >= 5 && note.trim().length <= 1000;
  const target = incident?.subjectKey;
  const accountTarget = !!target && /^(CUSTOMER|EMPLOYEE):[1-9]\d*$/.test(target);
  const closed = !!incident && ['LEGITIMATE', 'FALSE_POSITIVE', 'RESOLVED'].includes(incident.status);
  function act(action: string, label: string) {
    confirm({ title: `${label}?`, description: `${target || 'Anonymous activity'} · ${incident?.id}\n${note.trim()}`, path: `incidents/${encodeURIComponent(selected!)}/actions`, body: { action, note: note.trim() } });
  }
  return <Dialog open={!!selected} onOpenChange={open => { if (!open) close(); }}>
    <DialogContent className="max-w-5xl max-h-[92vh] overflow-y-auto">
      <DialogTitle className="flex items-center gap-2"><FileSearch className="h-5 w-5" />Incident investigation</DialogTitle>
      <DialogDescription>Review the server evidence, account history and decisions before changing access.</DialogDescription>
      {detail.isPending && <p className="py-8 text-sm text-muted-foreground">Loading investigation…</p>}
      {detail.isError && <p role="alert">The investigation is unavailable or its retention period has ended. <Button variant="link" onClick={() => detail.refetch()}>Retry</Button></p>}
      {incident && detail.data && <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl border p-4">
          <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold">{title(incident.rule)}</h2><Status value={incident.status} /></div><p className="mt-2 text-sm break-words">{incident.reason}</p><p className="mt-2 text-xs text-muted-foreground break-all">{incident.id}</p></div>
          <Risk score={incident.riskScore} severity={incident.severity} />
        </div>
        <dl className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
          {Object.entries({ Account: incident.username || target || 'Anonymous visitor', 'Account ID': target || 'Not signed in', 'Verified role': incident.accountRole,
            'First detected': date(incident.firstSeenAt), 'Last observed': date(incident.lastSeenAt), Classification: `${title(incident.category)} · ${title(incident.severity)}`,
            Verification: incident.confirmedBy ? `Confirmed by administrator ${incident.confirmedBy}` : incident.verified ? 'Multiple supporting signals' : 'Awaiting review',
          }).map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 font-medium break-words">{value}</dd></div>)}
        </dl>
        {incident.telemetryExpired ? <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">Detailed telemetry expired after 10 days. This active investigation retains its decision summary; account restrictions remain effective.</p> : <>
          <section className="rounded-xl border overflow-hidden"><h3 className="font-semibold p-4 border-b">Why this incident was detected</h3>{incident.signals?.length ? <div className="divide-y">{incident.signals.map((signal, index) => <div key={signal.code || index} className="p-4 flex gap-4 justify-between text-sm"><div className="min-w-0"><p className="font-medium">{signal.label || signal.name || title(signal.code)}</p>{signal.description && <p className="mt-1 text-muted-foreground">{signal.description}</p>}{signal.evidence != null && <pre className="mt-2 text-xs whitespace-pre-wrap break-words text-muted-foreground">{typeof signal.evidence === 'string' ? signal.evidence : JSON.stringify(signal.evidence, null, 2)}</pre>}</div><span className="shrink-0 font-semibold tabular-nums">+{quantity(signal.contribution ?? signal.weight)}</span></div>)}</div> : <p className="p-4 text-sm text-muted-foreground">No weighted signals were retained. Review the recorded explanation before confirming this incident.</p>}</section>
          <section><h3 className="font-semibold">Observed activity</h3><dl className="grid grid-cols-3 gap-3 my-3">{[['Related requests', quantity(incident.requestCount)], ['Unique records', quantity(incident.uniqueRecords)], ['Estimated transfer', bytes(incident.responseBytes)]].map(([label, value]) => <div key={label} className="rounded-lg border p-3"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 font-semibold tabular-nums">{value}</dd></div>)}</dl><div className="rounded-lg bg-muted p-3 text-xs space-y-1">{incident.endpoints?.length ? incident.endpoints.map(endpoint => <p key={endpoint} className="break-all font-mono">{endpoint}</p>) : <p>No endpoint telemetry retained.</p>}</div><details className="mt-3 text-sm"><summary className="cursor-pointer text-muted-foreground">Authentication outcomes and extraction evidence</summary><pre className="mt-2 rounded-lg bg-muted p-3 text-xs whitespace-pre-wrap break-all">{JSON.stringify(incident.evidence || {}, null, 2)}</pre></details></section>
          <section className="flex flex-wrap justify-between items-center gap-3 rounded-lg border p-3"><div><p className="text-xs text-muted-foreground">Client network</p><p className="font-medium text-sm mt-1">{revealedIp || detail.data.events[0]?.networkLabel || 'Unknown / Internal'}</p></div><Button variant="outline" size="sm" disabled={!canAct || !validNote || !detail.data.events.length} onClick={() => confirm({ title: 'Reveal the client address?', description: `Access is logged with your investigation reason.\n${note.trim()}`, path: `incidents/${encodeURIComponent(incident.id)}/reveal-ip`, body: { reason: note.trim() }, reveal: true })}><Eye className="h-4 w-4 mr-2" />Reveal for investigation</Button></section>
        </>}
        <section className="rounded-xl border p-4 space-y-3"><h3 className="font-semibold flex items-center gap-2">{account?.blockedAt ? <LockKeyhole className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}Account enforcement</h3>{account ? <><p className="text-sm">{account.blockedAt ? `Blocked since ${date(account.blockedAt)}. ${account.blockReason}` : account.restrictedUntil && Date.parse(account.restrictedUntil) > Date.now() ? `Protected data access is temporarily restricted until ${date(account.restrictedUntil)}.` : 'No active protected data restriction.'}</p><p className="text-xs text-muted-foreground">{quantity(account.warningCount)} warnings · Last issued {date(account.lastWarningAt)} · {account.acknowledgedAt ? `Acknowledged ${date(account.acknowledgedAt)}` : 'No acknowledgment recorded'}</p>{account.warningIncidentIds?.length > 0 && <div className="flex flex-wrap gap-2">{account.warningIncidentIds.map(id => <Button key={id} variant="link" size="sm" onClick={() => select(id)}>Warning {id.slice(-8)}</Button>)}</div>}<div className="flex flex-wrap items-center gap-3">{account.blockedAt && <><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={resetWarnings} onChange={event => setResetWarnings(event.target.checked)} />Reset warnings when unblocking</label><Button size="sm" disabled={!canAct || !validNote} onClick={() => confirm({ title: 'Restore protected data access?', description: `${target}. ${resetWarnings ? 'Current warnings will also be reset.' : 'Warnings will be retained.'}\n${note.trim()}`, path: `accounts/${encodeURIComponent(target!)}/unblock`, body: { reason: note.trim(), resetWarnings } })}>Unblock account</Button></>}<Button size="sm" variant="outline" disabled={!canAct || !validNote || !account.warningCount} onClick={() => confirm({ title: 'Reset current warnings?', description: `${target}. This does not lift an active block.\n${note.trim()}`, path: `accounts/${encodeURIComponent(target!)}/reset-warnings`, body: { reason: note.trim() } })}>Reset warnings</Button></div></> : <p className="text-sm text-muted-foreground">No account enforcement record.</p>}</section>
        <section className="space-y-3"><h3 className="font-semibold">Review decision</h3>{!verified && <p className="text-sm text-muted-foreground">Close this investigation and unlock controls to make changes.</p>}<label className="block text-sm">Investigation note / reason<textarea className="mt-1 w-full min-h-24 rounded-lg border bg-background px-3 py-2" value={note} maxLength={1000} onChange={event => setNote(event.target.value)} placeholder="Explain your decision in at least 5 characters. Do not include passwords or tokens." /></label><div className="flex flex-wrap gap-2">{actions.map(([action, label]) => <Button key={action} size="sm" variant={action === 'block' ? 'destructive' : 'outline'} disabled={!canAct || !validNote || (['warn', 'block'].includes(action) && !accountTarget) || (['warn', 'block', 'confirm'].includes(action) && closed) || (action === 'warn' && (!incident.verified || !!incident.warningIssuedAt)) || (action === 'block' && (!incident.confirmedBy || !!account?.blockedAt))} onClick={() => act(action, label)}>{label}</Button>)}</div><p className="text-xs text-muted-foreground">Warnings require verified evidence. Blocking requires administrator confirmation. Closed incidents must be reopened for investigation before enforcement.</p></section>
        <section><h3 className="font-semibold mb-3">Enforcement decisions</h3>{incident.decisions?.length ? <ol className="space-y-2">{incident.decisions.map((entry, i) => <li key={i} className="text-sm border-l-2 pl-4">{title(entry.action)} · {date(entry.at)} · {entry.automatic ? 'Automatic policy decision' : 'Administrator decision'}{entry.warningCount != null && ` · ${entry.warningCount} warnings`}</li>)}</ol> : <p className="text-sm text-muted-foreground">No enforcement decisions recorded.</p>}</section>
        <section><h3 className="font-semibold mb-3">Decision and note history</h3>{detail.data.history.length ? <ol className="space-y-3">{detail.data.history.map((entry, i) => <li key={entry.sequence || entry.id || i} className="border-l-2 pl-4"><p className="text-sm font-medium">{title(entry.action)}</p><p className="text-xs text-muted-foreground mt-1">{date(entry.createdAt)} · Administrator {entry.adminId}</p><p className="text-sm whitespace-pre-wrap break-words mt-2">{entry.reason}</p></li>)}</ol> : <p className="text-sm text-muted-foreground">No administrator actions recorded.</p>}</section>
        <section><h3 className="font-semibold mb-3">Related incidents for this account</h3><div className="rounded-xl border overflow-hidden"><IncidentRows incidents={detail.data.related} onSelect={select} /></div></section>
      </div>}
    </DialogContent>
  </Dialog>;
}
