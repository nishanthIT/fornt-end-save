import api from '@/utils/axiosInstance';

export interface UnusedProduct {
  id: string;
  title: string;
  barcode: string | null;
  caseBarcode: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  protected: boolean;
  protectionReasons: string[];
}

export interface UnusedProductPage {
  products: UnusedProduct[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export interface CleanupResult {
  deletedIds: string[];
  skipped: { id: string; reason: string }[];
}

export const unusedProductQueryKey = ['unused-products'] as const;
export const validUnusedDays = (value: number) => Number.isInteger(value) && value >= 1 && value <= 3650;

/** Always re-derive selection from the current page, including refreshed protection. */
export function selectedDeletableProducts(products: UnusedProduct[], selected: ReadonlySet<string>) {
  return products.filter(product => selected.has(product.id) && product.protected === false);
}

export async function fetchUnusedProducts(days: number, search: string, page: number, signal?: AbortSignal) {
  if (!validUnusedDays(days)) throw new Error('Enter a whole number of days from 1 to 3650.');
  return (await api.get<UnusedProductPage>('/admin/products/unused', {
    params: { days, search: search.trim(), page, limit: 50 }, signal,
  })).data;
}

export async function deleteUnusedProducts(productIds: string[], days: number) {
  const ids = [...new Set(productIds)];
  if (!validUnusedDays(days) || !ids.length || ids.length > 50) throw new Error('Select between 1 and 50 products and a valid unused period.');
  return (await api.post<CleanupResult>('/admin/products/unused/bulk-delete', { productIds: ids, days })).data;
}

export function cleanupError(error: unknown) {
  const failure = error as { response?: { data?: { error?: string } }; message?: string };
  return failure?.response?.data?.error || failure?.message || 'Unable to complete this request. Please retry.';
}

export function usageDate(value: string | null) {
  if (!value) return 'No recorded use';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Unknown date' : date.toLocaleDateString();
}
