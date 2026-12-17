import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw, Search, ShoppingBag, Trash2 } from 'lucide-react';
import { toast } from 'react-hot-toast';
import api from '../../lib/api';
import AuthService from '../../services/authService';

interface MiniBarSaleMovement {
  id: number;
  created_at: string;
  type_mouvement: string;
  product_nom: string;
  quantite: number;
  product_unite?: string;
  source_module: string;
  reference_id?: number | null;
  motif?: string | null;
}

interface Props {
  refreshTrigger?: number;
  onChange?: () => void;
}

export const HotelMiniBarSalesHistory: React.FC<Props> = ({ refreshTrigger, onChange }) => {
  const [sales, setSales] = useState<MiniBarSaleMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [error, setError] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const role = String(AuthService.getCurrentUser()?.role || '').toLowerCase();
  const canManageSales = ['admin', 'manager', 'stock_manager'].includes(role);

  const loadSales = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await api.get('/api/stock/movements/history', {
        params: { location_id: 5, limit: 1000, start_date: dateFrom || undefined, end_date: dateTo || undefined },
      });
      const payload = response.data?.data ?? response.data;
      const rows = Array.isArray(payload) ? payload : Array.isArray(payload?.data) ? payload.data : [];
      setSales(rows.filter((row: MiniBarSaleMovement) =>
        row.type_mouvement === 'SORTIE' && String(row.source_module || '').toUpperCase().startsWith('MINIBAR')
      ));
    } catch (err: any) {
      setError(err.response?.data?.message
        || "Impossible de charger l'historique des ventes du frigo réception. Les derniers résultats chargés, s'ils existent, sont conservés.");
    } finally {
      setLoading(false);
      setHasLoaded(true);
    }
  }, [dateFrom, dateTo]);

  useEffect(() => { void loadSales(); }, [loadSales, refreshTrigger]);

  const deleteSale = async (sale: MiniBarSaleMovement) => {
    if (!canManageSales) return;
    if (!sale.reference_id && sale.source_module !== 'MINIBAR_CONSUMPTION') {
      toast.error('Cette ancienne vente n’est pas liée à sa recette Finance et ne peut pas être supprimée automatiquement.');
      return;
    }
    if (!window.confirm(`Supprimer cette vente du frigo réception ?\n${sale.product_nom} · ${sale.quantite} ${sale.product_unite || 'unité(s)'}\nLe stock et la recette Finance associée seront corrigés.`)) return;
    try {
      await api.delete(`/api/stock/minibar/movements/${sale.id}`);
      toast.success('Vente du frigo réception supprimée.');
      await loadSales();
      onChange?.();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Impossible de supprimer cette vente.');
    }
  };

  return (
    <section className="mt-5 rounded-xl border border-base bg-surface p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-primary"><ShoppingBag size={18} /> Ventes du frigo réception</h2>
          <p className="mt-1 text-sm text-muted">Ventes enregistrées dans le stock de l’hôtel.</p>
        </div>
      </div>
      <div className="mb-4 flex flex-wrap items-end gap-2">
        <label className="text-xs text-muted">Du<input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} className="mt-1 block rounded-lg border border-base bg-surface-2 px-3 py-2 text-sm text-primary" /></label>
        <label className="text-xs text-muted">Au<input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} className="mt-1 block rounded-lg border border-base bg-surface-2 px-3 py-2 text-sm text-primary" /></label>
        <button type="button" onClick={() => void loadSales()} disabled={loading} className="inline-flex items-center gap-2 rounded-lg bg-accent px-3 py-2 text-sm font-medium text-black hover:bg-accent-2 disabled:opacity-50"><Search size={15} /> Rechercher</button>
        <button type="button" onClick={() => { setDateFrom(''); setDateTo(''); }} disabled={loading || (!dateFrom && !dateTo)} className="inline-flex items-center gap-2 rounded-lg border border-base px-3 py-2 text-sm text-primary hover:bg-surface-2 disabled:opacity-50"><RefreshCw size={15} /> Réinitialiser</button>
      </div>
      {error && <p className="mb-3 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}
      {loading && !hasLoaded ? <div role="status" className="flex justify-center py-8"><Loader2 className="animate-spin text-accent" /></div>
        : sales.length === 0 ? error ? null : <p className="rounded-lg border border-dashed border-base py-8 text-center text-sm text-muted">Aucune vente du frigo réception enregistrée.</p>
          : <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm">
            <thead className="text-xs uppercase text-muted"><tr><th className="px-3 py-2">Date</th><th className="px-3 py-2">Produit</th><th className="px-3 py-2 text-right">Quantité</th><th className="px-3 py-2">Client / chambre</th><th className="px-3 py-2 text-center">Action</th></tr></thead>
            <tbody>{sales.map((sale) => <tr key={sale.id} className="border-t border-base">
              <td className="px-3 py-2 text-muted">{new Date(sale.created_at).toLocaleString('fr-FR')}</td>
              <td className="px-3 py-2 font-medium text-primary">{sale.product_nom}</td>
              <td className="px-3 py-2 text-right text-primary">{sale.quantite} {sale.product_unite || 'unités'}</td>
              <td className="px-3 py-2 text-muted">{sale.motif?.replace(/^Vente minibar\s*-?\s*/i, '') || '—'}</td>
              <td className="px-3 py-2 text-center"><button type="button" onClick={() => void deleteSale(sale)} disabled={!canManageSales || (sale.source_module !== 'MINIBAR_CONSUMPTION' && !sale.reference_id)} title={!canManageSales ? 'Action réservée aux gestionnaires' : sale.reference_id || sale.source_module === 'MINIBAR_CONSUMPTION' ? 'Supprimer cette vente' : 'Cette vente ancienne n’est pas liée à Finance'} className="inline-flex items-center justify-center rounded-md p-2 text-red-500 hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-40"><Trash2 size={15} /></button></td>
            </tr>)}</tbody>
          </table></div>}
      {loading && hasLoaded && <p role="status" className="mt-3 text-sm text-muted">Actualisation… Les derniers résultats restent affichés.</p>}
    </section>
  );
};
