import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Minus, Plus, RefreshCw, ShoppingCart, Loader2, Search, Package, History, Printer, Trash2 } from 'lucide-react';
import { toast } from 'react-hot-toast';
import api from '../../lib/api';
import { formatCurrency } from '../../utils/data';
import AuthService from '../../services/authService';

type MiniBarProduct = {
  stock_id: number;
  product_id: number;
  nom: string;
  quantite: number;
  unite: string;
  prix: number;
};

type CartLine = MiniBarProduct & { venteQuantite: number };

interface HotelMiniBarProps {
  refreshTrigger?: number;
  onSale?: () => void;
}

const PAYMENT_METHODS = [
  ['ESPECES', 'Espèces'], ['TPE', 'TPE'], ['MVOLA', 'MVola'],
  ['ORANGE_MONEY', 'Orange Money'], ['CARTE', 'Carte bancaire'], ['VIREMENT', 'Virement'],
];

export const HotelMiniBar: React.FC<HotelMiniBarProps> = ({ refreshTrigger, onSale }) => {
  const [products, setProducts] = useState<MiniBarProduct[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [selling, setSelling] = useState(false);
  const [search, setSearch] = useState('');
  const [guest, setGuest] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('ESPECES');
  const [error, setError] = useState('');
  const [showAddProduct, setShowAddProduct] = useState(false);
  const [addingProduct, setAddingProduct] = useState(false);
  const [newProduct, setNewProduct] = useState({ nom: '', prix: '', quantite: '0', seuil_minimum: '5' });
  const role = String(AuthService.getCurrentUser()?.role || '').toLowerCase();
  const canManageProducts = ['admin', 'manager', 'stock_manager'].includes(role);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await api.get('/api/stock/stocks/with-products', { params: { location_id: 5 } });
      const payload = response.data?.data ?? response.data;
      const rows = (Array.isArray(payload) ? payload : [])
        .filter((row: any) => String(row.category_name || '').toLowerCase().includes('mini'))
        .map((row: any) => ({
          stock_id: Number(row.id),
          product_id: Number(row.product_id),
          nom: String(row.product_nom || row.nom || 'Article'),
          quantite: Number(row.quantite || 0),
          unite: String(row.product_unite || row.unite || 'unités'),
          prix: Number(row.prix_vente || 0),
        }));
      setProducts(rows);
      setCart((current) => current
        .filter((line) => rows.some((product: MiniBarProduct) => product.product_id === line.product_id))
        .map((line) => {
          const latest = rows.find((product: MiniBarProduct) => product.product_id === line.product_id)!;
          return { ...latest, venteQuantite: Math.min(line.venteQuantite, latest.quantite) };
        }).filter((line) => line.venteQuantite > 0));
    } catch (err: any) {
      const message = err.response?.data?.message || 'Impossible de charger le stock du minibar.';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadProducts(); }, [loadProducts, refreshTrigger]);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const response = await api.get('/api/stock/movements/history', { params: { location_id: 5, limit: 1000 } });
      const payload = response.data?.data ?? response.data;
      const rows = Array.isArray(payload) ? payload : Array.isArray(payload?.data) ? payload.data : [];
      setHistory(rows.filter((row: any) =>
        String(row.source || '').toUpperCase().startsWith('MINIBAR') || /mini\s*[- ]?bar/i.test(String(row.categorie || ''))
      ).map((row: any) => ({ ...row, source: row.source || row.source_module, date_consommation: row.date_consommation || row.created_at })));
    } catch {
      setHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => { void loadHistory(); }, [loadHistory, refreshTrigger]);

  const filteredProducts = useMemo(() => products.filter((product) =>
    product.nom.toLowerCase().includes(search.trim().toLowerCase())), [products, search]);
  const total = cart.reduce((sum, line) => sum + line.prix * line.venteQuantite, 0);

  const printHistory = () => {
    const printWindow = window.open('', '_blank', 'width=900,height=700');
    if (!printWindow) {
      toast.error("Autorisez l'ouverture de la fenêtre d'impression pour continuer.");
      return;
    }
    const escapeHtml = (value: unknown) => {
      const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
      return String(value ?? '').replace(/[&<>"']/g, (char) => entities[char] || char);
    };
    const rows = history.map((row: any) => `<tr>
      <td>${escapeHtml(new Date(row.created_at || row.date_consommation).toLocaleDateString('fr-FR'))}</td>
      <td>${escapeHtml(row.product_nom || row.produit)}</td>
      <td>${row.type_mouvement === 'SORTIE' ? 'Vente / sortie' : 'Approvisionnement'}</td>
      <td class="number">${escapeHtml(row.quantite_totale ?? row.quantite)} ${escapeHtml(row.product_unite || row.unite)}</td>
      <td>${escapeHtml(row.source || row.source_module)}</td>
    </tr>`).join('');
    printWindow.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Historique Mini-bar</title>
      <style>body{font:14px Arial,sans-serif;color:#111;padding:24px}h1{font-size:20px}p{color:#555}table{width:100%;border-collapse:collapse;margin-top:20px}th,td{border:1px solid #bbb;padding:8px;text-align:left}th{background:#eee}.number{text-align:right}@media print{body{padding:0}}</style>
      </head><body><h1>Historique Mini-bar</h1><p>Imprimé le ${escapeHtml(new Date().toLocaleString('fr-FR'))}</p>
      <table><thead><tr><th>Date</th><th>Produit</th><th>Mouvement</th><th>Quantité</th><th>Source</th></tr></thead><tbody>${rows}</tbody></table>
      <script>window.onload=()=>window.print();</script></body></html>`);
    printWindow.document.close();
  };

  const deleteHistoryMovement = async (movement: any) => {
    const isLinkedSale = movement.type_mouvement !== 'SORTIE' || movement.source_module === 'MINIBAR_CONSUMPTION' || Boolean(movement.reference_id);
    if (!isLinkedSale) {
      toast.error('Cette ancienne vente n’est pas liée à sa recette Finance et ne peut pas être supprimée automatiquement.');
      return;
    }
    const action = movement.type_mouvement === 'SORTIE' ? 'La recette Finance associée et le stock seront corrigés.' : 'La quantité sera retirée du stock.';
    if (!window.confirm(`Supprimer cette opération Mini-bar ?\n${movement.product_nom} · ${movement.quantite} ${movement.product_unite || 'unité(s)'}\n${action}`)) return;
    try {
      await api.delete(`/api/stock/minibar/movements/${movement.id}`);
      toast.success('Opération Mini-bar supprimée.');
      await Promise.all([loadHistory(), loadProducts()]);
      onSale?.();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Impossible de supprimer cette opération.');
    }
  };

  const addToCart = (product: MiniBarProduct) => {
    if (product.quantite <= 0) return;
    setCart((current) => {
      const existing = current.find((line) => line.product_id === product.product_id);
      if (existing) return current.map((line) => line.product_id === product.product_id
        ? { ...line, venteQuantite: Math.min(line.venteQuantite + 1, product.quantite) } : line);
      return [...current, { ...product, venteQuantite: 1 }];
    });
  };

  const changeQuantity = (productId: number, difference: number) => {
    setCart((current) => current.flatMap((line) => {
      if (line.product_id !== productId) return [line];
      const next = line.venteQuantite + difference;
      if (next <= 0) return [];
      return [{ ...line, venteQuantite: Math.min(next, line.quantite) }];
    }));
  };

  const submitSale = async () => {
    if (!cart.length) return;
    setSelling(true);
    try {
      const response = await api.post('/api/stock/minibar/sales', {
        items: cart.map((line) => ({ product_id: line.product_id, quantite: line.venteQuantite })),
        moyen_paiement: paymentMethod,
        client: guest.trim() || undefined,
      });
      const result = response.data?.data ?? response.data;
      toast.success(`Vente minibar enregistrée · ${formatCurrency(Number(result.montant || total))}`);
      setCart([]);
      setGuest('');
      await loadProducts();
      await loadHistory();
      onSale?.();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'La vente minibar n’a pas pu être enregistrée.');
    } finally {
      setSelling(false);
    }
  };

  const submitNewProduct = async (event: React.FormEvent) => {
    event.preventDefault();
    const price = Number(newProduct.prix);
    const quantity = Number(newProduct.quantite);
    const minimum = Number(newProduct.seuil_minimum);
    if (!newProduct.nom.trim() || !Number.isFinite(price) || price <= 0 || !Number.isInteger(quantity) || quantity < 0 || !Number.isInteger(minimum) || minimum < 0) {
      toast.error('Renseignez le nom, un prix positif et des quantités entières valides.');
      return;
    }
    setAddingProduct(true);
    try {
      await api.post('/api/stock/products-with-stock', {
        nom: newProduct.nom.trim(), categorie: 'Mini-bar',
        code: `HOTEL-MINIBAR-${Date.now()}`, unite: 'unités',
        prix_vente: price, quantite: quantity, seuil_minimum: minimum, location_id: 5,
      });
      toast.success('Produit ajouté au minibar et à l’inventaire.');
      setNewProduct({ nom: '', prix: '', quantite: '0', seuil_minimum: '5' });
      setShowAddProduct(false);
      await loadProducts();
      await loadHistory();
      onSale?.();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Impossible d’ajouter ce produit.');
    } finally {
      setAddingProduct(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
      <section className="rounded-xl border border-base bg-surface p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-primary">Mini-bar · Inventaire</h2>
            <p className="text-sm text-muted">Les quantités disponibles sont synchronisées avec le stock hôtel.</p>
          </div>
          <div className="flex gap-2">
            {canManageProducts && <button type="button" onClick={() => setShowAddProduct(true)} className="inline-flex items-center gap-2 rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-black hover:bg-accent-2"><Plus size={15} /> Ajouter un produit</button>}
            <button type="button" onClick={() => void loadProducts()} className="inline-flex items-center gap-2 rounded-lg border border-base px-3 py-2 text-sm text-primary hover:bg-surface-2" disabled={loading}>
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Actualiser
            </button>
          </div>
        </div>
        <label className="mb-4 flex items-center gap-2 rounded-lg border border-base bg-surface-2 px-3">
          <Search size={16} className="text-muted" />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher un article minibar…" className="w-full bg-transparent py-2.5 text-sm text-primary outline-none" />
        </label>
        {error && <p className="mb-3 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-400">{error}</p>}
        {loading ? <div className="flex justify-center py-12"><Loader2 className="animate-spin text-accent" /></div>
          : filteredProducts.length === 0 ? <div className="rounded-lg border border-dashed border-base py-12 text-center text-sm text-muted"><Package className="mx-auto mb-2" />Aucun article Mini-bar en stock.</div>
          : <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-3">
            {filteredProducts.map((product) => (
              <article key={product.product_id} className="flex items-center justify-between gap-3 rounded-lg border border-base bg-surface-2 p-3">
                <div className="min-w-0">
                  <p className="truncate font-medium text-primary">{product.nom}</p>
                  <p className="mt-1 text-xs text-muted">Stock : {product.quantite} {product.unite}</p>
                  <p className="mt-1 text-sm font-semibold text-accent">{formatCurrency(product.prix)}</p>
                </div>
                <button type="button" onClick={() => addToCart(product)} disabled={product.quantite <= 0 || product.prix <= 0} aria-label={`Ajouter ${product.nom} au panier`} className="rounded-lg bg-accent p-2 text-black disabled:cursor-not-allowed disabled:opacity-40"><Plus size={17} /></button>
              </article>
            ))}
          </div>}
      </section>

      {showAddProduct && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4">
          <form onSubmit={(event) => void submitNewProduct(event)} className="w-full max-w-lg space-y-4 rounded-xl border border-base bg-surface p-5 shadow-2xl">
            <div><h3 className="text-lg font-semibold text-primary">Ajouter un produit Mini-bar</h3><p className="text-sm text-muted">Le produit sera ajouté au stock hôtel et à l’inventaire.</p></div>
            <label className="block text-sm text-muted">Nom du produit<input autoFocus value={newProduct.nom} onChange={(event) => setNewProduct({ ...newProduct, nom: event.target.value })} className="mt-1 w-full rounded-lg border border-base bg-surface-2 px-3 py-2 text-primary outline-none focus:border-accent" required /></label>
            <label className="block text-sm text-muted">Prix de vente (MGA)<input type="number" min="1" step="1" value={newProduct.prix} onChange={(event) => setNewProduct({ ...newProduct, prix: event.target.value })} className="mt-1 w-full rounded-lg border border-base bg-surface-2 px-3 py-2 text-primary outline-none focus:border-accent" required /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm text-muted">Quantité initiale<input type="number" min="0" step="1" value={newProduct.quantite} onChange={(event) => setNewProduct({ ...newProduct, quantite: event.target.value })} className="mt-1 w-full rounded-lg border border-base bg-surface-2 px-3 py-2 text-primary outline-none focus:border-accent" required /></label>
              <label className="block text-sm text-muted">Seuil d’alerte<input type="number" min="0" step="1" value={newProduct.seuil_minimum} onChange={(event) => setNewProduct({ ...newProduct, seuil_minimum: event.target.value })} className="mt-1 w-full rounded-lg border border-base bg-surface-2 px-3 py-2 text-primary outline-none focus:border-accent" required /></label>
            </div>
            <div className="flex justify-end gap-2 border-t border-base pt-4">
              <button type="button" onClick={() => setShowAddProduct(false)} disabled={addingProduct} className="rounded-lg border border-base px-4 py-2 text-sm text-primary hover:bg-surface-2">Annuler</button>
              <button type="submit" disabled={addingProduct} className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-black hover:bg-accent-2 disabled:opacity-50">{addingProduct ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />} Ajouter</button>
            </div>
          </form>
        </div>
      )}

      <aside className="h-fit rounded-xl border border-base bg-surface p-4 sm:p-5">
        <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-primary"><ShoppingCart size={19} /> Vente minibar</h2>
        {cart.length === 0 ? <p className="rounded-lg border border-dashed border-base py-8 text-center text-sm text-muted">Ajoutez des articles pour préparer une vente.</p> : <div className="mb-4 space-y-3">
          {cart.map((line) => <div key={line.product_id} className="flex items-center justify-between gap-3 border-b border-base pb-3">
            <div className="min-w-0"><p className="truncate text-sm font-medium text-primary">{line.nom}</p><p className="text-xs text-muted">{formatCurrency(line.prix)} / unité</p></div>
            <div className="flex items-center gap-2"><button type="button" onClick={() => changeQuantity(line.product_id, -1)} className="rounded border border-base p-1 text-primary"><Minus size={13} /></button><span className="min-w-5 text-center text-sm text-primary">{line.venteQuantite}</span><button type="button" onClick={() => changeQuantity(line.product_id, 1)} disabled={line.venteQuantite >= line.quantite} className="rounded border border-base p-1 text-primary disabled:opacity-40"><Plus size={13} /></button></div>
          </div>)}
        </div>}
        <label className="mb-3 block text-sm text-muted">Client / chambre (facultatif)<input value={guest} onChange={(event) => setGuest(event.target.value)} placeholder="Nom du client ou chambre" className="mt-1.5 w-full rounded-lg border border-base bg-surface-2 px-3 py-2 text-primary outline-none focus:border-accent" /></label>
        <label className="mb-4 block text-sm text-muted">Mode de paiement<select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)} className="mt-1.5 w-full rounded-lg border border-base bg-surface-2 px-3 py-2 text-primary outline-none focus:border-accent">{PAYMENT_METHODS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <div className="mb-4 flex justify-between border-t border-base pt-3 font-semibold text-primary"><span>Total</span><span>{formatCurrency(total)}</span></div>
        <button type="button" onClick={() => void submitSale()} disabled={!cart.length || selling} className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-3 font-semibold text-black hover:bg-accent-2 disabled:cursor-not-allowed disabled:opacity-50">
          {selling ? <><Loader2 size={17} className="animate-spin" /> Enregistrement…</> : 'Enregistrer la vente'}
        </button>
      </aside>

      <section className="rounded-xl border border-base bg-surface p-4 sm:p-5 xl:col-span-2">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div><h2 className="flex items-center gap-2 text-lg font-semibold text-primary"><History size={18} /> Historique Mini-bar</h2><p className="mt-1 text-sm text-muted">Ventes et mouvements de stock des produits Mini-bar.</p></div>
          <div className="flex gap-2"><button type="button" onClick={printHistory} disabled={historyLoading || history.length === 0} className="inline-flex items-center gap-2 rounded-lg border border-base px-3 py-2 text-sm text-primary hover:bg-surface-2 disabled:opacity-50"><Printer size={15} /> Imprimer</button><button type="button" onClick={() => void loadHistory()} disabled={historyLoading} className="rounded-lg border border-base px-3 py-2 text-sm text-primary hover:bg-surface-2 disabled:opacity-50">Actualiser</button></div>
        </div>
        {historyLoading ? <div className="flex justify-center py-8"><Loader2 className="animate-spin text-accent" /></div>
          : history.length === 0 ? <p className="rounded-lg border border-dashed border-base py-8 text-center text-sm text-muted">Aucun mouvement Mini-bar enregistré.</p>
          : <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm"><thead className="text-xs uppercase text-muted"><tr><th className="px-3 py-2">Date</th><th className="px-3 py-2">Produit</th><th className="px-3 py-2">Mouvement</th><th className="px-3 py-2 text-right">Quantité</th><th className="px-3 py-2">Source</th><th className="px-3 py-2 text-center">Action</th></tr></thead><tbody>{history.map((row: any) => <tr key={row.id} className="border-t border-base"><td className="px-3 py-2 text-muted">{new Date(row.created_at || row.date_consommation).toLocaleString('fr-FR')}</td><td className="px-3 py-2 font-medium text-primary">{row.product_nom || row.produit}</td><td className="px-3 py-2"><span className={row.type_mouvement === 'SORTIE' ? 'text-amber-500' : 'text-emerald-500'}>{row.type_mouvement === 'SORTIE' ? 'Vente / sortie' : 'Approvisionnement'}</span></td><td className="px-3 py-2 text-right text-primary">{row.quantite_totale ?? row.quantite} {row.product_unite || row.unite || 'unités'}</td><td className="px-3 py-2 text-muted">{row.source || row.source_module}</td><td className="px-3 py-2 text-center"><button type="button" onClick={() => void deleteHistoryMovement(row)} disabled={!canManageProducts} title={!canManageProducts ? 'Action réservée aux gestionnaires' : 'Supprimer cette opération'} className="inline-flex items-center justify-center rounded-md p-2 text-red-500 hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-40"><Trash2 size={15} /></button></td></tr>)}</tbody></table></div>}
      </section>
    </div>
  );
};
