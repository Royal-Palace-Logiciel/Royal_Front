import React, { useMemo, useState } from 'react';
import { Download, RefreshCw, Search } from 'lucide-react';
import { aggregateMonthlyProductSales, MonthlyProductSale } from '../utils/monthlyProductSales';
import { NumericInput } from './ui/NumericInput';

const MONTHS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
const formatQuantity = (quantity: number) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(quantity);

const csvCell = (value: unknown) => {
  let text = String(value ?? '');
  if (/^[-=+@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};

interface MonthlyProductSalesReportProps {
  moduleLabel: string;
  filePrefix: string;
  year: number;
  onYearChange: (year: number) => void;
  entries: MonthlyProductSale[];
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}

export const MonthlyProductSalesReport: React.FC<MonthlyProductSalesReportProps> = ({
  moduleLabel, filePrefix, year, onYearChange, entries, loading, error, onRefresh,
}) => {
  const [search, setSearch] = useState('');
  const products = useMemo(() => aggregateMonthlyProductSales(entries), [entries]);
  const visibleProducts = useMemo(() => {
    const query = search.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return query
      ? products.filter((product) => `${product.productName} ${product.categoryName}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes(query))
      : products;
  }, [products, search]);
  const totals = useMemo(() => {
    const months = Array(12).fill(0) as number[];
    let quantity = 0;
    for (const product of visibleProducts) {
      product.months.forEach((value, index) => { months[index] += value; });
      quantity += product.total;
    }
    return { months, quantity };
  }, [visibleProducts]);

  const exportCsv = () => {
    const headers = ['Produit', 'Catégorie', ...MONTHS, 'Total annuel'];
    const rows = [
      ...visibleProducts.map((product) => [product.productName, product.categoryName || '—', ...product.months, product.total]),
      ['TOTAL', '', ...totals.months, totals.quantity],
    ];
    const content = `\uFEFF${[headers, ...rows].map((row) => row.map(csvCell).join(';')).join('\r\n')}`;
    const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${filePrefix}-rapport-ventes-${year}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="min-w-0 space-y-5 rounded-2xl border border-base bg-surface p-3 shadow-sm sm:p-5 lg:p-6">
      <header className="flex flex-col gap-4 rounded-2xl bg-gradient-to-br from-surface-2/80 to-transparent p-4 sm:p-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">{moduleLabel}</p>
          <h2 className="text-xl font-bold text-primary">Rapport de vente annuel</h2>
          <p className="mt-1 text-xs text-muted">Quantités vendues par produit et par mois.</p>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:grid-cols-[minmax(120px,1fr)_auto_auto]">
          <label className="text-xs text-secondary">
            <span className="mb-1 block font-semibold">Année</span>
            <NumericInput
              min="2000"
              max={new Date().getFullYear()}
              value={year}
              onChange={(event) => {
                const nextYear = Number(event.target.value);
                if (Number.isInteger(nextYear) && nextYear >= 2000 && nextYear <= new Date().getFullYear()) onYearChange(nextYear);
              }}
              className="min-h-11 w-full rounded-xl border border-base bg-surface-2 px-3 py-2 text-sm text-primary"
            />
          </label>
          <button type="button" onClick={onRefresh} disabled={loading} className="inline-flex min-h-11 items-center justify-center gap-2 self-end rounded-xl border border-base bg-surface-2 px-3 text-sm text-primary disabled:opacity-50">
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Actualiser
          </button>
          <button type="button" onClick={exportCsv} disabled={loading || Boolean(error) || !visibleProducts.length} className="inline-flex min-h-11 items-center justify-center gap-2 self-end rounded-xl bg-accent px-3 text-sm font-semibold text-black disabled:opacity-50">
            <Download size={15} /> Exporter Excel
          </button>
        </div>
      </header>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-base bg-surface-2 p-4">
          <p className="text-xs text-muted">Produits vendus</p>
          <p className="mt-1 text-xl font-bold text-primary">{loading ? '…' : visibleProducts.length}</p>
        </div>
        <div className="rounded-xl border border-accent/30 bg-accent/5 p-4">
          <p className="text-xs text-muted">Quantité totale vendue</p>
          <p className="mt-1 text-xl font-bold text-accent">{loading ? '…' : formatQuantity(totals.quantity)}</p>
        </div>
      </div>

      <label className="relative block w-full text-xs font-medium text-secondary sm:max-w-xs">
        Rechercher un produit
        <span className="relative mt-1 block">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher un produit…" className="h-10 w-full rounded-lg border border-base bg-surface-2 pl-9 pr-3 text-sm text-primary" />
        </span>
      </label>

      {error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-400">{error}</p>}
      {loading && <p role="status" className="text-sm text-muted">Chargement du rapport de vente…</p>}

      <div className="overflow-x-auto rounded-xl border border-base">
        <table className="w-full min-w-[1250px] border-collapse text-sm">
          <thead className="bg-surface-2 text-xs font-semibold uppercase text-secondary">
            <tr>
              <th className="sticky left-0 z-10 border border-base bg-surface-2 px-3 py-3 text-left">Produit</th>
              {MONTHS.map((month) => <th key={month} className="border border-base px-3 py-3 text-right">{month}</th>)}
              <th className="border border-base px-3 py-3 text-right">Total annuel</th>
            </tr>
          </thead>
          <tbody>
            {visibleProducts.map((product) => (
              <tr key={product.key} className="text-primary even:bg-surface-2/40">
                <td className="sticky left-0 border border-base bg-surface px-3 py-2 font-medium">
                  {product.productName}
                  {product.categoryName && <span className="ml-2 text-xs text-muted">{product.categoryName}</span>}
                </td>
                {product.months.map((quantity, index) => <td key={MONTHS[index]} className="border border-base px-3 py-2 text-right">{quantity ? formatQuantity(quantity) : '—'}</td>)}
                <td className="border border-base px-3 py-2 text-right font-semibold">{formatQuantity(product.total)}</td>
              </tr>
            ))}
            {!loading && !error && visibleProducts.length === 0 && (
              <tr><td colSpan={14} className="border border-base px-4 py-10 text-center text-muted">Aucune vente trouvée pour cette année.</td></tr>
            )}
          </tbody>
          {visibleProducts.length > 0 && (
            <tfoot className="bg-surface-2 font-bold text-primary">
              <tr>
                <td className="sticky left-0 border border-base bg-surface-2 px-3 py-3">Total</td>
                {totals.months.map((quantity, index) => <td key={MONTHS[index]} className="border border-base px-3 py-3 text-right">{quantity ? formatQuantity(quantity) : '—'}</td>)}
                <td className="border border-base px-3 py-3 text-right text-accent">{formatQuantity(totals.quantity)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </section>
  );
};
