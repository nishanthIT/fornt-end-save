export default function IncidentTrend({ rows }: { rows: { day: string; incidents: number }[] }) {
  const counts = new Map(rows.map(row => [row.day, row.incidents]));
  const days = Array.from({ length: 10 }, (_, i) => new Date(Date.now() - (9 - i) * 86400000).toISOString().slice(0, 10));
  const max = Math.max(1, ...rows.map(row => row.incidents));
  return <section className="rounded-xl border p-5"><h2 className="font-semibold">Incident trend</h2><p className="text-xs text-muted-foreground mt-1">Distinct detections by day (UTC), last 10 days. Ordinary requests are excluded.</p><div className="grid grid-cols-10 gap-2 mt-5" role="img" aria-label={days.map(day => `${day}: ${counts.get(day) || 0} incidents`).join(', ')}>{days.map(day => <div key={day} className="text-center"><div className="h-20 flex flex-col justify-end"><span className="text-xs tabular-nums text-muted-foreground">{counts.get(day) || 0}</span><div className="bg-sky-500 rounded-t-sm mt-1" style={{ height: `${(counts.get(day) || 0) / max * 60}px` }} /></div><p className="text-[10px] text-muted-foreground border-t pt-2">{day.slice(5)}</p></div>)}</div></section>;
}
