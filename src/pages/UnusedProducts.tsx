import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowLeft, RefreshCw, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import UnusedProductTable from '@/features/products/UnusedProductTable';
import { cleanupError, deleteUnusedProducts, fetchUnusedProducts, selectedDeletableProducts, unusedProductQueryKey, validUnusedDays, type CleanupResult, type UnusedProduct } from '@/features/products/unused';

export default function UnusedProducts() {
  const client = useQueryClient();
  const [daysDraft, setDaysDraft] = useState('90');
  const [searchDraft, setSearchDraft] = useState('');
  const [filters, setFilters] = useState({ days: 90, search: '' });
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [review, setReview] = useState<{ days: number; products: UnusedProduct[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<CleanupResult | null>(null);
  const [resultNames, setResultNames] = useState<Record<string, string>>({});
  const query = useQuery({
    queryKey: [...unusedProductQueryKey, filters, page],
    queryFn: ({ signal }) => fetchUnusedProducts(filters.days, filters.search, page, signal),
    staleTime: 30_000,
    retry: false,
    refetchOnWindowFocus: !review && !busy,
  });
  const rows = query.data?.products || [];
  const selectedRows = selectedDeletableProducts(rows, selected);
  const validDays = validUnusedDays(Number(daysDraft));
  const locked = busy || !!review;

  function changePage(next: number) { setSelected(new Set()); setPage(next); }
  async function removeSelected() {
    if (!review || busy) return;
    setBusy(true); setError('');
    try {
      const response = await deleteUnusedProducts(review.products.map(product => product.id), review.days);
      setResultNames(Object.fromEntries(review.products.map(product => [product.id, product.title])));
      setResult(response); setSelected(new Set()); setReview(null);
      await client.invalidateQueries({ queryKey: unusedProductQueryKey });
    } catch (failure) { setError(cleanupError(failure)); }
    finally { setBusy(false); }
  }

  return <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-8">
    <Link className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:underline" to="/products"><ArrowLeft className="h-4 w-4" />Products</Link>
    <header className="flex flex-wrap items-start justify-between gap-4"><div>
      <h1 className="text-3xl font-semibold">Unused products</h1>
      <p className="mt-2 max-w-3xl text-sm text-muted-foreground">Review products without recorded scans or use for the selected period. Products referenced by shopping lists or retained business records are protected.</p>
    </div><Button variant="outline" disabled={locked || query.isFetching} onClick={() => { setSelected(new Set()); void query.refetch(); }}><RefreshCw className="mr-2 h-4 w-4" />Refresh</Button></header>

    <form className="flex flex-wrap items-end gap-4 rounded-lg border p-4" onSubmit={event => {
      event.preventDefault(); if (!validDays || locked) return;
      setSelected(new Set()); setResult(null); setPage(1); setFilters({ days: Number(daysDraft), search: searchDraft.trim() });
    }}>
      <label className="space-y-1 text-sm">Unused period<select aria-label="Unused period" className="block h-10 rounded-md border bg-background px-3" disabled={locked}
        value={['30', '60', '90', '180'].includes(daysDraft) ? daysDraft : 'custom'} onChange={event => { if (event.target.value !== 'custom') setDaysDraft(event.target.value); else setDaysDraft(''); }}>
        {[30, 60, 90, 180].map(days => <option key={days} value={days}>{days} days</option>)}<option value="custom">Custom</option>
      </select></label>
      <label className="space-y-1 text-sm">Days<Input aria-label="Days unused" className="w-28" type="number" min={1} max={3650} step={1} value={daysDraft} disabled={locked} onChange={event => setDaysDraft(event.target.value)} /></label>
      <label className="min-w-52 flex-1 space-y-1 text-sm">Product or barcode<Input value={searchDraft} disabled={locked} maxLength={200} onChange={event => setSearchDraft(event.target.value)} placeholder="Search unused products" /></label>
      <Button type="submit" disabled={!validDays || locked}>Apply filters</Button>
      {!validDays && <p className="w-full text-sm text-destructive" role="alert">Enter a whole number of days from 1 to 3650.</p>}
    </form>
    <p className="text-xs text-muted-foreground">Use recorded by an offline device appears after it reconnects. Products with unknown older usage become eligible only after the tracking period has elapsed. Deleted products leave device caches during the next synchronization.</p>

    {result && <div className="rounded-lg border p-4" role="status"><p>{result.deletedIds.length} product{result.deletedIds.length === 1 ? '' : 's'} deleted. {result.skipped.length} skipped.</p>{result.skipped.length > 0 && <ul className="mt-2 space-y-1 text-sm text-muted-foreground">{result.skipped.map(item => <li key={item.id}>{resultNames[item.id] || item.id}: {item.reason}</li>)}</ul>}</div>}
    <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted-foreground">{query.data ? `${query.data.pagination.total.toLocaleString()} products match · ${selectedRows.length} selected on this page` : 'Reviewing unused products'}{query.isFetching && query.data ? ' · Updating…' : ''}</p>
      <Button variant="destructive" disabled={!selectedRows.length || locked || query.isFetching || query.isError} onClick={() => { setError(''); setReview({ days: filters.days, products: selectedRows }); }}><Trash2 className="mr-2 h-4 w-4" />Review deletion ({selectedRows.length})</Button>
    </div>
    <section className="overflow-hidden rounded-lg border" aria-label="Unused product results">
      {query.isPending && <p className="p-6" role="status">Loading unused products…</p>}
      {query.isError && <p className="p-6" role="alert">{cleanupError(query.error)} <Button variant="link" onClick={() => { setSelected(new Set()); void query.refetch(); }}>Retry</Button></p>}
      {query.data && !query.isError && (rows.length ? <UnusedProductTable products={rows} selected={selected} onSelection={setSelected} disabled={locked || query.isFetching} /> : <p className="p-6 text-muted-foreground">No unused products match these filters.</p>)}
    </section>
    <div className="flex items-center justify-end gap-3"><Button variant="outline" disabled={page <= 1 || locked || query.isFetching} onClick={() => changePage(page - 1)}>Previous</Button><span className="text-sm">Page {page} of {Math.max(1, query.data?.pagination.totalPages || 1)}</span><Button variant="outline" disabled={!query.data || page >= query.data.pagination.totalPages || locked || query.isFetching} onClick={() => changePage(page + 1)}>Next</Button></div>

    <Dialog open={!!review} onOpenChange={open => { if (!open && !busy) { setReview(null); setError(''); } }}><DialogContent>
      <DialogHeader><DialogTitle>Delete {review?.products.length} unused products?</DialogTitle><DialogDescription>These products have no recorded use for {review?.days} days. Deletion cannot be undone. Their barcodes and product information will be removed from device caches during synchronization.</DialogDescription></DialogHeader>
      <ul className="max-h-52 space-y-2 overflow-auto text-sm">{review?.products.map(product => <li key={product.id}><strong>{product.title}</strong><span className="ml-2 text-muted-foreground">{product.barcode || product.caseBarcode || product.id}</span></li>)}</ul>
      <p className="text-sm text-muted-foreground">The server checks current use and references again. Products that became active or are referenced by shopping lists or business records will be skipped.</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <DialogFooter><Button variant="outline" disabled={busy} onClick={() => setReview(null)}>Cancel</Button><Button variant="destructive" disabled={busy || !review?.products.length} onClick={removeSelected}>{busy ? 'Deleting…' : 'Delete selected products'}</Button></DialogFooter>
    </DialogContent></Dialog>
  </div>;
}
