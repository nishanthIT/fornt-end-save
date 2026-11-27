import { date, quantity, type Overview } from './model';

export default function AnalysisHealth({ worker }: { worker: Overview['worker'] }) {
  const analysisFailed = !!worker?.lastFailureAt && (!worker.lastSuccessAt || Date.parse(worker.lastFailureAt) > Date.parse(worker.lastSuccessAt));
  const cleanupFailed = !!worker?.retention?.lastFailureAt && (!worker.retention.lastSuccessAt || Date.parse(worker.retention.lastFailureAt) > Date.parse(worker.retention.lastSuccessAt));
  const needsReview = analysisFailed || cleanupFailed || (worker?.overflowCandidates || 0) > 0 || (worker?.expiredCandidates || 0) > 0;
  return <section className="rounded-xl border p-5 space-y-3" aria-label="Security monitoring health">
    <div className="flex flex-wrap justify-between gap-2"><h2 className="font-semibold">Monitoring health</h2><span className="text-sm text-muted-foreground">{!worker ? 'Unavailable' : needsReview ? 'Operator review needed' : worker.running ? 'Analysis running' : 'Analysis stopped'}</span></div>
    {needsReview && <p role="alert" className="text-sm text-amber-800 dark:text-amber-300">Analysis or cleanup needs attention. Review service logs and the pending queue before enabling stronger enforcement.</p>}
    <dl className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
      {[
        ['Pending analysis', quantity(worker?.pendingCandidates)], ['Awaiting persistence retry', quantity(worker?.retryBufferCandidates)],
        ['Last successful analysis', date(worker?.lastSuccessAt)], ['Last successful cleanup', date(worker?.retention?.lastSuccessAt)],
        ['Analysis failures', quantity(worker?.failures)], ['Cleanup failures', quantity(worker?.retention?.failures)],
        ['Unprocessed records expired', quantity(worker?.expiredCandidates)], ['Retry buffer losses', quantity(worker?.overflowCandidates)],
      ].map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 tabular-nums">{value}</dd></div>)}
    </dl>
    <p className="text-xs text-muted-foreground">Analysis status and failure counts describe the API process serving this view. Pending records and expired records are shared across processes.</p>
  </section>;
}
