import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import api from '@/utils/axiosInstance';
import { Button } from '@/components/ui/button';

type SecurityStatus = { blocked: boolean; reason?: string; warningId?: string; warningCount: number; warningMessage?: string; warningAcknowledged: boolean; restrictedUntil?: string };
export default function AccountSecurityNotice() {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const status = useQuery<SecurityStatus>({
    queryKey: ['account-security', user?.userType, user?.id],
    queryFn: async () => (await api.get('/security/status')).data,
    enabled: !!user && user.userType !== 'ADMIN', refetchInterval: 60000, retry: false,
  });
  const state = status.data;
  if (!user || !state || (!state.blocked && !state.restrictedUntil && (!state.warningId || state.warningAcknowledged))) return null;
  async function acknowledge() {
    setBusy(true); setError('');
    try { await api.post(`/security/warnings/${encodeURIComponent(state!.warningId!)}/acknowledge`); await status.refetch(); }
    catch { setError('Unable to acknowledge. Please retry.'); }
    finally { setBusy(false); }
  }
  return <aside role="status" className="m-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
    <p className="font-semibold">{state.blocked ? 'Protected data access needs review' : `Account security notice · warning ${state.warningCount}`}</p>
    <p className="mt-1 text-sm">{state.blocked ? state.reason : state.warningMessage}</p>
    {state.restrictedUntil && <p className="mt-1 text-sm">Temporary limits apply until {new Date(state.restrictedUntil).toLocaleString()}.</p>}
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <a className="text-sm underline" href="mailto:support@paymi.co.uk?subject=Account%20security%20review">Request a review</a>
      {!state.blocked && state.warningId && !state.warningAcknowledged && <Button size="sm" disabled={busy} onClick={acknowledge}>{busy ? 'Saving…' : 'I understand'}</Button>}
    </div>
    {error && <p role="alert" className="mt-2 text-sm">{error}</p>}
  </aside>;
}
