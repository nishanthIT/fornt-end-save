import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { selectedDeletableProducts, usageDate, type UnusedProduct } from './unused';

export default function UnusedProductTable({ products, selected, onSelection, disabled = false }: {
  products: UnusedProduct[];
  selected: ReadonlySet<string>;
  onSelection: (selected: Set<string>) => void;
  disabled?: boolean;
}) {
  const eligible = products.filter(product => product.protected === false);
  const checkedCount = selectedDeletableProducts(products, selected).length;
  return <Table>
    <TableHeader><TableRow>
      <TableHead className="w-12"><Checkbox aria-label="Select all eligible products on this page" disabled={disabled || !eligible.length}
        checked={checkedCount > 0 && checkedCount < eligible.length ? 'indeterminate' : eligible.length > 0 && checkedCount === eligible.length}
        onCheckedChange={checked => onSelection(new Set(checked === true ? eligible.map(product => product.id) : []))} /></TableHead>
      <TableHead>Product</TableHead><TableHead>Barcodes</TableHead><TableHead>Last used</TableHead><TableHead>Deletion eligibility</TableHead>
    </TableRow></TableHeader>
    <TableBody>{products.map(product => <TableRow key={product.id}>
      <TableCell><Checkbox aria-label={`Select ${product.title}`} disabled={disabled || product.protected !== false}
        checked={product.protected === false && selected.has(product.id)} onCheckedChange={checked => {
          const next = new Set(selected);
          if (checked === true) next.add(product.id); else next.delete(product.id);
          onSelection(next);
        }} /></TableCell>
      <TableCell><a className="font-medium hover:underline" href={`/product/${encodeURIComponent(product.id)}`}>{product.title}</a></TableCell>
      <TableCell className="font-mono text-xs"><div>{product.barcode || 'No unit barcode'}</div>{product.caseBarcode && <div className="mt-1">Case: {product.caseBarcode}</div>}</TableCell>
      <TableCell><div>{usageDate(product.lastUsedAt)}</div>{!product.lastUsedAt && <div className="mt-1 text-xs text-muted-foreground">Tracked since {usageDate(product.createdAt)}</div>}</TableCell>
      <TableCell>{product.protected !== false ? <><Badge variant="secondary">Protected</Badge><p className="mt-1 text-xs text-muted-foreground">{product.protectionReasons?.join(', ') || 'Referenced by business records'}</p></> : <Badge variant="outline">Eligible</Badge>}</TableCell>
    </TableRow>)}</TableBody>
  </Table>;
}
