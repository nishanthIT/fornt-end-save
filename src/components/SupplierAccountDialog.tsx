import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { supplierRequest, SupplierRequestError } from '@/utils/supplierScrapingApi';

type Account = { login:string; accountScope:string; passwordConfigured:boolean; loginLabel:string };
export function SupplierAccountDialog({supplier,onClose,onSaved}:{supplier:{key:string;name:string};onClose:()=>void;onSaved:()=>void}) {
  const [account,setAccount]=useState<Account|null>(null),[password,setPassword]=useState('');
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    void supplierRequest<{account:Account}>(`/suppliers/${supplier.key}/account`,undefined,controller.signal)
      .then(data=>setAccount(data.account)).catch(e=>{if(e.name!=='AbortError')setError(e.message);});
    return()=>controller.abort();
  },[supplier.key]);
  const submit=async(event:React.FormEvent)=>{
    event.preventDefault();if(!account||busy)return;
    setBusy(true);setError('');setSaved(false);
    try {
      await supplierRequest(`/suppliers/${supplier.key}/account`,{login:account.login,accountScope:account.accountScope,password});
      setPassword('');onSaved();
    } catch(e) {
      const failure=e as SupplierRequestError;
      setSaved(failure.accountSaved===true);
      if(failure.accountSaved){setPassword('');setAccount(current=>current?{...current,passwordConfigured:true}:current);}
      setError([failure.message,failure.recovery?.category!=='account'&&failure.recovery?.action].filter(Boolean).join(' '));
    } finally { setBusy(false); }
  };
  return <Dialog open onOpenChange={open=>{if(!open&&!busy){setPassword('');onClose();}}}>
    <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto"><DialogHeader>
      <DialogTitle>{supplier.name} account details</DialogTitle>
      <DialogDescription>Use your supplier website login. Saving checks the account and retries collection, resuming the saved job when possible. This does not change your Paymi login or publish supplier prices.</DialogDescription>
    </DialogHeader>
    {saved&&<p role="status" className="text-sm">Account details saved. Collection has not restarted because the check below still needs attention.</p>}
    {error&&<Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    {!account&&!error&&<p role="status">Loading account settings…</p>}
    {account&&<form onSubmit={submit} className="space-y-4">
      <div className="space-y-2"><Label htmlFor="supplier-login">{account.loginLabel}</Label>
        <Input id="supplier-login" autoComplete="username" type={supplier.key==='BESTWAY'?'email':'text'} required maxLength={254} disabled={busy} value={account.login} onChange={e=>setAccount({...account,login:e.target.value})}/></div>
      <div className="space-y-2"><Label htmlFor="supplier-password">Supplier password</Label>
        <Input id="supplier-password" autoComplete="new-password" type="password" required={!account.passwordConfigured} maxLength={4096} disabled={busy} value={password} onChange={e=>setPassword(e.target.value)} aria-describedby="supplier-password-help"/>
        <p id="supplier-password-help" className="text-xs text-muted-foreground">{account.passwordConfigured?'A password is saved. Leave blank to keep it, or enter a replacement.':'Enter the password for this supplier account.'} Saved passwords are never displayed.</p></div>
      <div className="space-y-2"><Label htmlFor="supplier-account-label">Account label</Label>
        <Input id="supplier-account-label" autoComplete="off" required maxLength={80} pattern="[A-Za-z0-9][A-Za-z0-9_.\-]*" disabled={busy} value={account.accountScope} onChange={e=>setAccount({...account,accountScope:e.target.value})} aria-describedby="supplier-account-help"/>
        <p id="supplier-account-help" className="text-xs text-muted-foreground">A fixed name for this supplier account, for example shop-main. Keep the existing label to resume a saved job. To switch accounts, stop that job and use a new label.</p></div>
      <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={()=>{setPassword('');onClose();}}>Cancel</Button>
        <Button type="submit" disabled={busy}>{busy?'Saving and checking login…':'Save and retry collection'}</Button></div>
      {busy&&<p role="status" className="text-xs text-muted-foreground">The supplier login check can take about two minutes. Please keep this window open.</p>}
    </form>}
    </DialogContent>
  </Dialog>;
}
