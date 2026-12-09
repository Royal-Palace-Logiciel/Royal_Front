import { useEffect, useState } from 'react';
import { BarActionButton } from './BarActionButton';
import { AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import { stockService } from '../../services/stock.service';
import { formatDate } from '../../utils/data';

interface StockOutflow {
  id: number;
  product_nom: string;
  product_unite?: string;
  quantite: number;
  motif?: string;
  source_module?: string;
  created_at: string;
}

export default function BarStockOutflows({ refreshTrigger = 0 }: { refreshTrigger?: number }) {
  const [items, setItems] = useState<StockOutflow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const movements = await stockService.getMovementHistory({ location_id: 3, type: 'SORTIE', limit: 200 });
      setItems(Array.isArray(movements) ? movements : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les articles sortis.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, [refreshTrigger]);

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-800/50 bg-slate-900">
      <div className="flex items-center justify-between border-b border-slate-800/50 px-6 py-4">
        <div>
          <h3 className="font-semibold text-white">Détails des articles sortis</h3>
          <p className="mt-1 text-xs text-slate-400">Mouvements de stock du bar</p>
        </div>
        <BarActionButton type="button" onClick={() => void load()} aria-label="Actualiser les sorties" className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800 text-slate-400 transition hover:bg-slate-700 hover:text-white">
          <RefreshCw size={14} />
        </BarActionButton>
      </div>
      {loading ? (
        <div className="flex items-center justify-center gap-2 p-8 text-sm text-slate-400"><Loader2 className="animate-spin" size={18} /> Chargement des sorties…</div>
      ) : error ? (
        <p className="flex items-center gap-2 p-5 text-sm text-red-400"><AlertCircle size={16} /> {error}</p>
      ) : items.length === 0 ? (
        <p className="p-6 text-center text-sm text-slate-400">Aucun article sorti du stock du bar.</p>
      ) : (
        <div className="max-h-96 divide-y divide-slate-800/50 overflow-y-auto">
          {items.map((item) => (
            <div key={item.id} className="flex flex-col gap-2 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-white">{item.product_nom || 'Article'}</p>
                <p className="mt-1 text-xs text-slate-400">{item.motif || item.source_module || 'Sortie de stock'} · {formatDate(item.created_at)}</p>
              </div>
              <p className="shrink-0 font-semibold text-red-400">− {Number(item.quantite)} {item.product_unite || 'unité(s)'}</p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
