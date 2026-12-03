import { useCallback, useEffect, useRef, useState } from 'react';
import { Play, Pause, Square, RefreshCw, Database, FileSearch } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { supplierRequest as request, SupplierRequestError, type SupplierRecovery } from '@/utils/supplierScrapingApi';
import { SupplierAccountDialog } from '@/components/SupplierAccountDialog';

type Progress = { total?:number|null;success?:number;failed?:number;processed?:number;unavailable?:number;page?:number;percent?:number|null;etaSeconds?:number|null;synced?:number };
type SyncStatus = 'IDLE'|'RUNNING'|'FAILED'|'COMPLETED';
type ReviewFilter = 'ALL'|'BLOCKED';
type Job = { id:string;supplier:string;status:string;progress:Progress;syncStatus?:SyncStatus;syncError?:string;stagedCount?:number;unreviewedCount?:number;error?:string;cachePublicationPending?:boolean;updatedAt:string };
type Supplier = { key:string;name:string;available:boolean;prerequisite:string;recovery?:SupplierRecovery;latestJob:Job|null;lastSuccessfulScrape:string|null };
type Log = { id:string;message:string;createdAt:string;level:string };
type Row = {id:string;title:string;barcode:string;caseBarcode?:string|null;packLabel:string;regularPrice:string|null;promotionPrice:string|null;effectivePrice:string|null;previousPrice:number|null;change:string;status:string;reasons:string[];promotionText:string|null;operation?:string;createProduct?:boolean;createPackaging?:boolean};
type Review = { rows:Row[];total:number;page:number;summary:Record<string,number>;reviewToken:string|null;pendingCount?:number;preparedAt?:string;syncStatus?:SyncStatus };
type Confirmation = {jobId:string;reviewToken:string;eligible:number;blocked:number;newAssociations:number;newTiers:number};
type RecordFields = {productName:string;barcode:string;caseBarcode:string|null;units:number|null;unitSize:string;effectivePrice:string|null;regularPrice?:string|null};
type RecordDetail = {id:string;status:string;editable:boolean;version:number;fields:RecordFields;original:RecordFields;review:Row;matching?:{productId:string;title:string;barcode:string;packetSize:string;caseBarcode:string|null;packaging?:{caseBarcode?:string|null;unitsPerCase?:number;packageSize?:string}[]}[]};
type RecordDraft = {productName:string;barcode:string;caseBarcode:string;units:string;unitSize:string;effectivePrice:string;regularPrice:string};
const draftOf=(fields:RecordFields):RecordDraft=>({productName:fields.productName||'',barcode:fields.barcode||'',caseBarcode:fields.caseBarcode||'',units:fields.units==null?'':String(fields.units),unitSize:fields.unitSize||'',effectivePrice:fields.effectivePrice||'',regularPrice:fields.regularPrice||''});
const active=['QUEUED','RUNNING','PAUSE_REQUESTED','STOP_REQUESTED','SYNCING'];
const resumable=['PAUSED','INTERRUPTED','AUTH_REQUIRED'];
const isSyncing=(job:Job|null)=>job?.syncStatus==='RUNNING'||job?.status==='SYNCING';
const operationLabel=(operation?:string)=>({CREATE_PRODUCT:'Add new product',CREATE_ASSOCIATION:'Add supplier product',CREATE_TIER:'Add quantity price',UPDATE_TIER:'Update quantity price'}[operation||'']);
const money=(v:string|number|null)=>v==null?'Unknown':new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'}).format(Number(v));
const startingMessage=(supplier:Supplier)=>supplier.key==='DHAMECHA'?'Starting Dhamecha. The saved device may take up to a minute to connect…':supplier.key==='COSTCUTTER'?'Checking ActiveHub login and catalogue access. This can take a minute…':'Checking Bestway login and account prices. This can take a minute…';
export default function SupplierScraping(){
  const [accountSupplier,setAccountSupplier]=useState<Supplier|null>(null),[accountNotice,setAccountNotice]=useState<string|null>(null);
  const [suppliers,setSuppliers]=useState<Supplier[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState<string|null>(null);
  const [selected,setSelected]=useState<Job|null>(null),[logs,setLogs]=useState<Log[]>([]),[review,setReview]=useState<Review|null>(null),[confirm,setConfirm]=useState<Confirmation|null>(null),[loading,setLoading]=useState(true);
  const [actionError,setActionError]=useState<{supplier:string;message:string;recovery?:SupplierRecovery}|null>(null),[reviewError,setReviewError]=useState('');
  const [starting,setStarting]=useState<string|null>(null),[reviewLoading,setReviewLoading]=useState(false),[reviewFilter,setReviewFilter]=useState<ReviewFilter>('ALL');
  const [editingId,setEditingId]=useState<string|null>(null),[record,setRecord]=useState<RecordDetail|null>(null),[draft,setDraft]=useState<RecordDraft|null>(null),[recordError,setRecordError]=useState(''),[recordBusy,setRecordBusy]=useState(false),[recordNotice,setRecordNotice]=useState('');
  const reviewFilterRef=useRef<ReviewFilter>('ALL');
  const selectedId=useRef<string|null>(null),reviewRequest=useRef(0),reviewAbort=useRef<AbortController|null>(null),observedSync=useRef<{id:string;status?:SyncStatus}|null>(null),recordRequest=useRef(0);
  const refresh=useCallback(async()=>{
    try{const data=await request<{suppliers:Supplier[]}>('/suppliers');setSuppliers(data.suppliers);setError('');}catch(e){setError((e as Error).message);}finally{setLoading(false);}
  },[]);
  const loadReview=useCallback(async(id:string,page:number,filter:ReviewFilter=reviewFilterRef.current)=>{
    reviewAbort.current?.abort();const controller=new AbortController();reviewAbort.current=controller;
    const sequence=++reviewRequest.current;setReviewLoading(true);setReviewError('');
    try{const data=await request<Review>(`/jobs/${id}/review?page=${page}&limit=50${filter==='BLOCKED'?'&status=BLOCKED':''}`,undefined,controller.signal);if(selectedId.current===id&&sequence===reviewRequest.current){setReview(data);setSelected(current=>current?.id===id?{...current,...(data.syncStatus?{syncStatus:data.syncStatus}:{}),...(data.pendingCount!==undefined?{unreviewedCount:data.pendingCount}:{})}:current);}}
    catch(e){if((e as Error).name!=='AbortError'&&selectedId.current===id&&sequence===reviewRequest.current)setReviewError((e as Error).message);}
    finally{if(sequence===reviewRequest.current)setReviewLoading(false);}
  },[]);
  useEffect(()=>{void refresh();const timer=setInterval(refresh,5000);return()=>clearInterval(timer);},[refresh]);
  useEffect(()=>{
    if(!selected)return;
    let cancelled=false;
    const poll=async()=>{try{const data=await request<{job:Job;logs:Log[]}>(`/jobs/${selected.id}`);if(cancelled)return;const previous=observedSync.current;observedSync.current={id:data.job.id,status:data.job.syncStatus};setSelected(data.job);setLogs(data.logs);if(previous?.id===data.job.id&&previous.status==='RUNNING'&&['COMPLETED','FAILED'].includes(data.job.syncStatus||''))void loadReview(data.job.id,1);}catch(e){if(!cancelled)setReviewError((e as Error).message);}};
    void poll();const timer=setInterval(poll,2000);return()=>{cancelled=true;clearInterval(timer);};
  },[selected?.id,loadReview]);
  useEffect(()=>{
    if(!editingId||!selected||!['COMPLETED','FAILED'].includes(selected.syncStatus||''))return;
    let cancelled=false;const sequence=recordRequest.current;
    void request<{record:RecordDetail}>(`/jobs/${selected.id}/records/${editingId}`).then(data=>{if(!cancelled&&sequence===recordRequest.current){setRecord(data.record);setDraft(current=>current&&JSON.stringify(current)!==JSON.stringify(draftOf(record?.fields||data.record.fields))?current:draftOf(data.record.fields));}}).catch(()=>{});
    return()=>{cancelled=true;};
  },[editingId,selected?.id,selected?.syncStatus]);
  const act=async(key:string,action:()=>Promise<unknown>)=>{
    setBusy(key);setError('');setReviewError('');setActionError(null);
    try{await action();await refresh();}catch(e){if(suppliers.some(s=>s.key===key))setActionError({supplier:key,message:(e as Error).message,recovery:(e as SupplierRequestError).recovery});else if(selectedId.current)setReviewError((e as Error).message);else setError((e as Error).message);}finally{setBusy(null);}
  };
  const closeRecord=()=>{recordRequest.current++;setEditingId(null);setRecord(null);setDraft(null);setRecordError('');setRecordNotice('');setRecordBusy(false);};
  const open=async(job:Job)=>{reviewFilterRef.current='ALL';setReviewFilter('ALL');selectedId.current=job.id;observedSync.current={id:job.id,status:job.syncStatus};setSelected(job);setReview(null);setReviewError('');setLogs([]);setConfirm(null);closeRecord();await loadReview(job.id,1);};
  const filterReview=(filter:ReviewFilter)=>{reviewFilterRef.current=filter;setReviewFilter(filter);if(selectedId.current)void loadReview(selectedId.current,1,filter);};
  const close=()=>{selectedId.current=null;reviewRequest.current++;reviewAbort.current?.abort();setSelected(null);setReview(null);setConfirm(null);setReviewError('');setReviewLoading(false);observedSync.current=null;closeRecord();};
  const openRecord=async(row:Row)=>{
    if(!selectedId.current)return;const sequence=++recordRequest.current;setEditingId(row.id);setRecord(null);setDraft(null);setRecordError('');setRecordNotice('');setRecordBusy(true);
    try{const data=await request<{record:RecordDetail}>(`/jobs/${selectedId.current}/records/${row.id}`);if(sequence===recordRequest.current){setRecord(data.record);setDraft(draftOf(data.record.fields));}}
    catch(e){if(sequence===recordRequest.current)setRecordError((e as Error).message);}finally{if(sequence===recordRequest.current)setRecordBusy(false);}
  };
  const saveRecord=async()=>{
    if(!record||!draft||!selectedId.current)return;setRecordBusy(true);setRecordError('');setRecordNotice('');
    try{
      if(!draft.productName.trim()||!draft.barcode.trim()||!Number.isInteger(Number(draft.units))||Number(draft.units)<1||!draft.unitSize.trim()||!draft.effectivePrice.trim())throw Error('Enter a product name, product barcode, positive whole case quantity, retail size and case price.');
      const fields={...draft,productName:draft.productName.trim(),barcode:draft.barcode.trim(),caseBarcode:draft.caseBarcode.trim()||null,units:Number(draft.units),unitSize:draft.unitSize.trim(),regularPrice:draft.regularPrice.trim()||null};
      const data=await request<{record:RecordDetail;job?:Job}>(`/jobs/${selectedId.current}/records/${record.id}/edit`,{version:record.version,fields});setRecord(data.record);setDraft(draftOf(data.record.fields));setConfirm(null);setRecordNotice('Correction saved. Matching has been checked again.');if(data.job)setSelected(data.job);
      setReview(current=>current?{...current,reviewToken:null,rows:current.rows.map(row=>row.id===record.id?data.record.review:row)}:current);
      await loadReview(selectedId.current,review?.page||1);
    }catch(e){setRecordError((e as Error).message);}finally{setRecordBusy(false);}
  };
  const syncRecord=async()=>{
    if(!record||!selectedId.current)return;setRecordBusy(true);setRecordError('');setRecordNotice('');
    try{const data=await request<{job:Job;record?:RecordDetail}>(`/jobs/${selectedId.current}/records/${record.id}/sync`,{version:record.version});setSelected(data.job);observedSync.current={id:data.job.id,status:data.job.syncStatus};if(data.record){setRecord(data.record);setDraft(draftOf(data.record.fields));}setConfirm(null);setRecordNotice('This product has been queued for synchronization. Other rows are excluded.');await loadReview(data.job.id,review?.page||1);}
    catch(e){setRecordError((e as Error).message);}finally{setRecordBusy(false);}
  };
  const startSupplier=async(s:Supplier)=>{
    setBusy(s.key);setStarting(s.key);setActionError(null);
    try{
      const data=await request<{job:Job}>('/jobs',{supplier:s.key});
      setSuppliers(current=>current.map(supplier=>supplier.key===s.key?{...supplier,latestJob:data.job}:supplier));
      await open(data.job);
    }catch(e){setActionError({supplier:s.key,message:(e as Error).message,recovery:(e as SupplierRequestError).recovery});}
    finally{await refresh();setBusy(null);setStarting(null);}
  };
  const syncing=isSyncing(selected),pending=selected?.unreviewedCount??review?.pendingCount??0;
  const recordDirty=!!record&&!!draft&&JSON.stringify(draft)!==JSON.stringify(draftOf(record.fields));
  return <div className="container mx-auto max-w-7xl p-4 md:p-8 space-y-6">
    <div className="flex items-start justify-between gap-4"><div><h1 className="text-2xl font-bold">Supplier Scraping Management</h1><p className="text-muted-foreground mt-2">Collect supplier prices and review or synchronize collected results while scraping continues.</p></div><Button variant="outline" onClick={()=>void refresh()}><RefreshCw className="mr-2 h-4 w-4"/>Refresh</Button></div>
    {error&&<Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    {loading&&<p role="status">Loading supplier jobs…</p>}
    <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-6">{suppliers.map(s=>{
      const job=s.latestJob,status=job?.status||(s.available?'READY':'SETUP_REQUIRED'),running=active.includes(status),paused=resumable.includes(status),merging=isSyncing(job);
      return <Card key={s.key}><CardHeader><div className="flex flex-wrap items-start justify-between gap-3"><CardTitle className="min-w-0 break-words">{s.name}</CardTitle><Badge className="shrink-0 self-start" variant={status==='FAILED'?'destructive':'secondary'}>{status.replace(/_/g,' ')}</Badge></div></CardHeader><CardContent className="space-y-5">
        <p id={`supplier-${s.key}-readiness`} role="status" className="text-sm text-muted-foreground">{starting===s.key?startingMessage(s):s.prerequisite}</p>
        {s.key==='COSTCUTTER'&&<p className="text-sm text-muted-foreground">Discovers the website catalogue, including products that are not yet in your database.</p>}
        {actionError?.supplier===s.key&&<Alert variant="destructive" role="alert"><AlertDescription>{actionError.message}{actionError.recovery&&<span className="block mt-2">{actionError.recovery.action}</span>}</AlertDescription></Alert>}
        {!s.available&&s.recovery&&actionError?.supplier!==s.key&&<div className="text-sm space-y-1"><p>{s.recovery.action}</p><p className="text-xs text-muted-foreground">Error code: {s.recovery.code}</p></div>}
        {accountNotice===s.key&&<p role="status" className="text-sm">Account details saved and collection queued. Progress will refresh automatically.</p>}
        {paused&&<p className="text-sm">{s.available?'Use Resume to continue this job, or Stop before starting a new scrape.':'Resolve the issue above, then use Resume. Collected results and the checkpoint are retained.'}</p>}
        <div className="grid grid-cols-3 gap-3 text-sm"><div><div className="text-muted-foreground">Collected</div><strong className="text-xl">{job?.progress.success??0}</strong></div><div><div className="text-muted-foreground">Failed</div><strong className="text-xl">{job?.progress.failed??0}</strong></div><div><div className="text-muted-foreground">Total</div><strong className={job?.progress.total==null?"text-sm":"text-xl"}>{job?.progress.total??'Discovering'}</strong></div></div>
        {job?.progress.percent!=null&&<div><progress className="w-full" max={100} value={job.progress.percent}/><p className="text-xs text-muted-foreground">{job.progress.percent}% processed</p></div>}
        <div className="text-xs text-muted-foreground space-y-1"><p>Page / batch: {job?.progress.page??'—'} · ETA: {job?.progress.etaSeconds!=null?`${Math.ceil(job.progress.etaSeconds/60)} minutes`:'Not yet available'}</p><p>Last complete scrape: {s.lastSuccessfulScrape?new Date(s.lastSuccessfulScrape).toLocaleString():'No completed scrape'}</p>{job&&<p>{job.progress.synced??0} synchronized{merging?' · Synchronization in progress':''}</p>}</div>
        {job?.error&&<p role="alert" className="text-sm text-destructive">Last job: {job.error}</p>}
        {job?.syncError&&<p role="alert" className="text-sm text-destructive">{job.syncError}</p>}
        <div className="flex flex-wrap gap-2">
          {['BESTWAY','COSTCUTTER'].includes(s.key)&&<Button variant="outline" disabled={!!busy||running||merging} aria-label={`Account details for ${s.name}`} onClick={()=>{setAccountNotice(null);setAccountSupplier(s);}}>Account details</Button>}
          <Button disabled={!!busy||running||paused||merging} aria-describedby={`supplier-${s.key}-readiness`} aria-busy={starting===s.key} onClick={()=>void startSupplier(s)}><Play className="mr-2 h-4 w-4"/>{starting===s.key?'Starting…':'Start'}</Button>
          <Button variant="outline" disabled={!!busy||!job||!['QUEUED','RUNNING'].includes(status)} onClick={()=>void act(s.key,()=>request(`/jobs/${job!.id}/pause`,{}))}><Pause className="mr-2 h-4 w-4"/>Pause</Button>
          <Button variant="outline" disabled={!!busy||!job||!paused} onClick={()=>void act(s.key,()=>request(`/jobs/${job!.id}/resume`,{}))}>Resume</Button>
          <Button variant="outline" disabled={!!busy||!job||(!running&&!paused)||status==='SYNCING'} onClick={()=>void act(s.key,()=>request(`/jobs/${job!.id}/stop`,{}))}><Square className="mr-2 h-4 w-4"/>Stop</Button>
          <Button variant="secondary" disabled={!job} onClick={()=>job&&void open(job)}><FileSearch className="mr-2 h-4 w-4"/>{running||paused?'Review live results':'Review scraped data'}</Button>
        </div>
      </CardContent></Card>;
    })}</div>
    <p className="text-sm text-muted-foreground">Bestway uses its displayed wholesale price; an unavailable original price stays unknown. Unit and case prices remain separate. Scraping does not change customer prices until you confirm synchronization.</p>
    {accountSupplier&&<SupplierAccountDialog key={accountSupplier.key} supplier={accountSupplier} onClose={()=>{setAccountSupplier(null);void refresh();}} onSaved={()=>{setAccountNotice(accountSupplier.key);setActionError(null);setAccountSupplier(null);void refresh();}}/>}
    <Dialog open={!!selected} onOpenChange={value=>{if(!value)close();}}><DialogContent className="max-w-6xl max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>{suppliers.find(s=>s.key===selected?.supplier)?.name} · {selected?.status.replace(/_/g,' ')}</DialogTitle><DialogDescription>Valid new ActiveHub products, case configurations and quantity prices are added automatically when synchronized. Click a product to inspect a mismatch, correct its details or synchronize that product individually.</DialogDescription></DialogHeader>
      {reviewError&&<Alert variant="destructive" role="alert"><AlertDescription>{reviewError}</AlertDescription></Alert>}
      {selected?.error&&<Alert variant="destructive"><AlertDescription>{selected.error}</AlertDescription></Alert>}
      {selected?.syncError&&<Alert variant="destructive"><AlertDescription>{selected.syncError}</AlertDescription></Alert>}
      {selected?.syncStatus==='FAILED'&&!reviewLoading&&<p className="text-sm">The saved results are retained. Refresh matching to retry the remaining products, or open a product to correct and synchronize it individually.</p>}
      {selected?.cachePublicationPending&&<Alert><AlertDescription>Prices are saved. Customer cache refresh is pending and will retry automatically.</AlertDescription></Alert>}
      {reviewLoading&&<div className="flex items-center justify-between gap-3 rounded border p-3"><p role="status" className="text-sm">Preparing product matching… Collection continues while this loads.</p><Button variant="outline" size="sm" onClick={()=>reviewAbort.current?.abort()}>Cancel loading</Button></div>}
      {selected&&<><div className="flex flex-wrap gap-3 text-sm" role="status"><span>{selected.stagedCount??review?.total??0} results staged</span><span>{selected.progress.synced??0} synchronized</span>{syncing&&<strong>Synchronizing reviewed prices…</strong>}</div><div className="flex flex-wrap gap-2"><Button variant="outline" disabled={!!busy||reviewLoading} onClick={()=>void loadReview(selected.id,review?.page||1)}>Load review</Button><Button variant="outline" disabled={!!busy||reviewLoading||syncing} onClick={()=>void act('refresh-review',async()=>{await request(`/jobs/${selected.id}/review/refresh`,{});await loadReview(selected.id,1);})}>Include new results / refresh matching</Button><Button disabled={!!busy||reviewLoading||syncing||!review?.reviewToken} onClick={()=>review?.reviewToken&&setConfirm({jobId:selected.id,reviewToken:review.reviewToken,eligible:review.summary.eligible??0,blocked:review.summary.blocked??0,newAssociations:review.summary.newAssociations??0,newTiers:review.summary.newTiers??0})}><Database className="mr-2 h-4 w-4"/>Sync to database</Button></div></>}
      {pending>0&&<Alert><AlertDescription>{pending} new results are waiting to be included in the review. Use “Include new results / refresh matching” to review them before the next synchronization.</AlertDescription></Alert>}
      {review&&<><p className="text-xs text-muted-foreground">{review.preparedAt?`Review prepared ${new Date(review.preparedAt).toLocaleString()}. `:''}Only the eligible results in this review will be synchronized. Results collected later need a new review.</p><div className="flex gap-3 flex-wrap text-sm">{Object.entries(review.summary).map(([key,value])=><Badge variant="secondary" key={key}>{key}: {value}</Badge>)}</div><div className="flex flex-wrap items-center gap-2" aria-label="Review filter"><Button variant={reviewFilter==='ALL'?'secondary':'outline'} aria-pressed={reviewFilter==='ALL'} disabled={reviewLoading} onClick={()=>filterReview('ALL')}>All results</Button><Button variant={reviewFilter==='BLOCKED'?'secondary':'outline'} aria-pressed={reviewFilter==='BLOCKED'} disabled={reviewLoading} onClick={()=>filterReview('BLOCKED')}>Needs attention ({review.summary.blocked??0})</Button>{reviewFilter==='BLOCKED'&&<p className="text-xs text-muted-foreground">Showing products that need correction. Sync to database still includes all eligible results.</p>}</div>{!review.total?<p className="py-4 text-sm text-muted-foreground">{reviewFilter==='BLOCKED'?'No products need attention in this review.':'No results in this review yet. As products are collected, include the new results to view and synchronize them.'}</p>:<div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left border-b">{['Product / quantity','Regular','Promotion','Effective','Previous','Change / review'].map(v=><th key={v} className="p-3">{v}</th>)}</tr></thead><tbody>{review.rows.map(row=><tr key={row.id} className="border-b cursor-pointer hover:bg-muted/50" onClick={()=>void openRecord(row)}><td className="p-3 min-w-56"><button type="button" className="font-medium text-left underline-offset-4 hover:underline focus-visible:underline" onClick={event=>{event.stopPropagation();void openRecord(row);}}>{row.title}</button><div className="text-xs text-muted-foreground">Product barcode: {row.barcode||'Not supplied'} · {row.packLabel}</div>{row.caseBarcode&&<div className="text-xs text-muted-foreground">Case barcode: {row.caseBarcode}</div>}{row.promotionText&&<div className="text-xs mt-1">{row.promotionText}</div>}</td><td className="p-3">{money(row.regularPrice)}</td><td className="p-3">{row.promotionPrice==null?'—':money(row.promotionPrice)}</td><td className="p-3 font-medium">{money(row.effectivePrice)}</td><td className="p-3">{money(row.previousPrice)}</td><td className="p-3"><Badge variant={row.status==='BLOCKED'?'destructive':'secondary'}>{row.status==='BLOCKED'?'Review required':row.status==='SYNCED'?'Synced':row.change}</Badge>{operationLabel(row.operation)&&<p className="text-xs mt-1">{operationLabel(row.operation)}</p>}{row.reasons?.map(reason=><p className="text-xs mt-1" key={reason}>{reason.replace(/_/g,' ')}</p>)}<button type="button" className="mt-2 text-xs underline" onClick={event=>{event.stopPropagation();void openRecord(row);}}>{row.status==='SYNCED'?'View product details':'View / edit product'}</button></td></tr>)}</tbody></table></div>}<div className="flex items-center justify-between"><Button variant="outline" disabled={!!busy||reviewLoading||review.page<=1} onClick={()=>void loadReview(selected!.id,review.page-1)}>Previous</Button><span className="text-sm">Page {review.page} · {review.total} {reviewFilter==='BLOCKED'?'products needing attention':'observations'}</span><Button variant="outline" disabled={!!busy||reviewLoading||review.page*50>=review.total} onClick={()=>void loadReview(selected!.id,review.page+1)}>Next</Button></div></>}
      <details open={!review?.total}><summary className="cursor-pointer text-sm font-medium">Live logs</summary><div className="mt-2 rounded bg-muted p-3 max-h-52 overflow-auto text-xs space-y-1" role="log">{logs.length?logs.map(log=><p key={log.id}><span className="text-muted-foreground">{new Date(log.createdAt).toLocaleTimeString()}</span> {log.message}</p>):<p>Waiting for worker events.</p>}</div></details>
    </DialogContent></Dialog>
    <Dialog open={!!editingId} onOpenChange={value=>{if(!value)closeRecord();}}><DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>Product details and corrections</DialogTitle><DialogDescription>Keep the retail product barcode separate from the outer case barcode. Quantities describe retail packs per case; for example, 7 × 4s means seven retail packs of four, priced as one case.</DialogDescription></DialogHeader>
      {recordError&&<Alert variant="destructive" role="alert"><AlertDescription>{recordError}</AlertDescription></Alert>}
      {recordNotice&&<Alert role="status"><AlertDescription>{recordNotice}</AlertDescription></Alert>}
      {recordBusy&&!record&&<p role="status">Loading product details…</p>}
      {record&&draft&&<>
        <div className="space-y-2"><Badge variant={record.review.status==='BLOCKED'?'destructive':'secondary'}>{record.review.status==='BLOCKED'?'Needs correction':record.review.status==='SYNCED'?'Synchronized':'Ready to synchronize'}</Badge>{record.review.reasons?.length>0?<ul className="list-disc pl-5 text-sm">{record.review.reasons.map(reason=><li key={reason}>{reason.replace(/_/g,' ')}</li>)}</ul>:<p className="text-sm text-muted-foreground">Product identity, quantity and price passed matching checks.</p>}{operationLabel(record.review.operation)&&<p className="text-sm">On synchronization: {operationLabel(record.review.operation)}</p>}</div>
        {!!record.matching?.length&&<div className="rounded border p-3 space-y-2"><h3 className="text-sm font-medium">Existing database matches</h3>{record.matching.map(match=><div key={match.productId} className="text-sm"><p>{match.title}</p><p className="text-muted-foreground">Product barcode: {match.barcode||'Not supplied'} · Retail size: {match.packetSize||'Not supplied'}</p>{match.caseBarcode&&<p className="text-muted-foreground">Case barcode: {match.caseBarcode}</p>}{match.packaging?.map((pack,index)=><p className="text-muted-foreground" key={index}>Case: {pack.unitsPerCase??'?'} × {pack.packageSize||match.packetSize||'?'}{pack.caseBarcode?` · ${pack.caseBarcode}`:''}</p>)}</div>)}</div>}
        <fieldset disabled={recordBusy||!record.editable||syncing} className="grid sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2 space-y-2"><Label htmlFor="record-name">Product name</Label><Input id="record-name" value={draft.productName} onChange={event=>setDraft({...draft,productName:event.target.value})}/></div>
          <div className="space-y-2"><Label htmlFor="record-barcode">Product barcode (retail pack)</Label><Input id="record-barcode" inputMode="numeric" value={draft.barcode} onChange={event=>setDraft({...draft,barcode:event.target.value})}/></div>
          <div className="space-y-2"><Label htmlFor="record-case-barcode">Case barcode (outer case)</Label><Input id="record-case-barcode" inputMode="numeric" value={draft.caseBarcode} placeholder="Not supplied by website" onChange={event=>setDraft({...draft,caseBarcode:event.target.value})}/><p className="text-xs text-muted-foreground">Optional when the supplier does not provide an outer barcode.</p></div>
          <div className="space-y-2"><Label htmlFor="record-units">Retail packs per case</Label><Input id="record-units" type="number" min="1" step="1" value={draft.units} onChange={event=>setDraft({...draft,units:event.target.value})}/></div>
          <div className="space-y-2"><Label htmlFor="record-unit-size">Size of one retail pack</Label><Input id="record-unit-size" placeholder="For example 4s, 300g or 4x440ml" value={draft.unitSize} onChange={event=>setDraft({...draft,unitSize:event.target.value})}/></div>
          <div className="space-y-2"><Label htmlFor="record-price">Displayed case price (£)</Label><Input id="record-price" inputMode="decimal" value={draft.effectivePrice} onChange={event=>setDraft({...draft,effectivePrice:event.target.value})}/></div>
          {selected?.supplier==='DHAMECHA'&&<div className="space-y-2"><Label htmlFor="record-original-price">Original case price (£)</Label><Input id="record-original-price" inputMode="decimal" value={draft.regularPrice} onChange={event=>setDraft({...draft,regularPrice:event.target.value})}/></div>}
        </fieldset>
        <p className="text-sm">Quantity price: <strong>{draft.units||'?'} × {draft.unitSize||'?'} = {draft.effectivePrice?money(draft.effectivePrice):'Unknown'}</strong> per case.</p>
        <details className="rounded border p-3 text-sm"><summary className="cursor-pointer font-medium">Original supplier observation</summary><div className="mt-2 space-y-1 text-muted-foreground"><p>{record.original.productName}</p><p>Product barcode: {record.original.barcode||'Not supplied'}</p><p>Case barcode: {record.original.caseBarcode||'Not supplied by website'}</p><p>Quantity: {record.original.units??'?'} × {record.original.unitSize||'?'}</p><p>Case price: {money(record.original.effectivePrice)}</p></div></details>
        {!record.editable&&<p className="text-sm text-muted-foreground">{record.status==='SYNCED'?'This observation is already synchronized. Its saved source and history are retained.':'Synchronization is running. You can inspect this observation now and edit it after synchronization finishes.'}</p>}
        <div className="flex justify-end flex-wrap gap-2"><Button variant="outline" onClick={closeRecord}>Close details</Button>{record.editable&&<><Button variant="outline" disabled={recordBusy||syncing||!recordDirty} onClick={()=>void saveRecord()}>Save correction</Button><Button disabled={recordBusy||syncing||recordDirty||record.review.status!=='ELIGIBLE'} onClick={()=>void syncRecord()}>{recordBusy?'Working…':'Synchronize this product'}</Button></>}</div>
        {recordDirty&&<p className="text-xs text-muted-foreground">Save the correction to recheck matching before synchronizing this product.</p>}
      </>}
    </DialogContent></Dialog>
    <Dialog open={!!confirm} onOpenChange={value=>{if(!value)setConfirm(null);}}><DialogContent><DialogHeader><DialogTitle>Synchronize reviewed prices?</DialogTitle><DialogDescription>This will publish {confirm?.eligible??0} verified observations to supplier price configurations, including {confirm?.newAssociations??0} new supplier product links and {confirm?.newTiers??0} additional quantity prices, save price history, and refresh customer prices. {confirm?.blocked??0} blocked rows will remain unchanged. Products collected after this review are excluded; scraping can continue.</DialogDescription></DialogHeader><div className="flex justify-end gap-3"><Button variant="outline" onClick={()=>setConfirm(null)}>Cancel</Button><Button disabled={!!busy||reviewLoading||syncing} onClick={()=>confirm&&void act('sync',async()=>{const snapshot=confirm;const data=await request<{job:Job}>(`/jobs/${snapshot.jobId}/sync`,{reviewToken:snapshot.reviewToken});if(selectedId.current===snapshot.jobId){setSelected(data.job);observedSync.current={id:data.job.id,status:data.job.syncStatus};setConfirm(null);setReview(null);await loadReview(snapshot.jobId,1);}})}>Confirm synchronization</Button></div></DialogContent></Dialog>
  </div>;
}
