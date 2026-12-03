import { apiFetch } from '@/utils/apiFetch';
import { API_CONFIG } from '@/config/api';

export type SupplierRecovery = { code:string; category:'ready'|'account'|'worker'|'supplier'; accountEditable:boolean; action:string };
export class SupplierRequestError extends Error {
  recovery?: SupplierRecovery;
  accountSaved: boolean;
  constructor(data: { error?:string; recovery?:SupplierRecovery; accountSaved?:boolean }) {
    super(data.error || 'Supplier request failed.');
    this.recovery=data.recovery;
    this.accountSaved=data.accountSaved === true;
  }
}
export async function supplierRequest<T>(url:string,body?:unknown,signal?:AbortSignal):Promise<T> {
  const response=await apiFetch(`${API_CONFIG.BASE_URL}/admin/supplier-scraping${url}`,body===undefined?{signal}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});
  const data=await response.json();
  if(!response.ok)throw new SupplierRequestError(data);
  return data;
}
