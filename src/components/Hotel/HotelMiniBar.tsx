import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Minus, Plus, RefreshCw, ShoppingCart, Loader2, Search, Package, Pencil, Trash2, X } from 'lucide-react';
import { toast } from 'react-hot-toast';
import api from '../../lib/api';
import { formatCurrency } from '../../utils/data';
import AuthService from '../../services/authService';
import { NumericInput } from '../ui/NumericInput';

type MiniBarProduct = {
  stock_id: number;
  product_id: number;
  nom: string;
  quantite: number;
  seuil_minimum: number;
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
  const [cart, setCart] = useState<CartLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [selling, setSelling] = useState(false);
  const [search, setSearch] = useState('');
  const [guest, setGuest] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('ESPECES');
  const [error, setError] = useState('');
  const [showAddProduct, setShowAddProduct] = useState(false);
  const [addingProduct, setAddingProduct] = useState(false);
  const [newProduct, setNewProduct] = useState({ nom: '', prix: '', quantite: '0', seuil_minimum: '5' });
  const [editingProduct, setEditingProduct] = useState<MiniBarProduct | null>(null);
  const [editProductForm, setEditProductForm] = useState({ nom: '', prix: '', quantite: '', seuil_minimum: '' });
  const [savingProduct, setSavingProduct] = useState(false);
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
          seuil_minimum: Number(row.seuil_minimum || 0),
          unite: String(row.product_unite || row.unite || 'unitÃ©s'),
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
      setHasLoaded(true);
    }
  }, []);

  useEffect(() => { void loadProducts(); }, [loadProducts, refreshTrigger]);

  const filteredProducts = useMemo(() => products.filter((product) =>
    product.nom.toLowerCase().includes(search.trim().toLowerCase())), [products, search]);
  const total = cart.reduce((sum, line) => sum + line.prix * line.venteQuantite, 0);
  const lowStockCount = products.filter((product) => product.quantite <= product.seuil_minimum).length;
  const totalUnits = products.reduce((sum, product) => sum + product.quantite, 0);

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
      toast.success(`Vente frigo réception enregistrée · ${formatCurrency(Number(result.montant || total))}`);
      setCart([]);
      setGuest('');
      await loadProducts();
      onSale?.();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'La vente du frigo réception n’a pas pu être enregistrée.');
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
      toast.error('Renseignez le nom, un prix positif et des quantitÃ©s entiÃ¨res valides.');
      return;
    }
    setAddingProduct(true);
    try {
      await api.post('/api/stock/products-with-stock', {
        nom: newProduct.nom.trim(), categorie: 'Mini-bar',
        code: `HOTEL-MINIBAR-${Date.now()}`, unite: 'unitÃ©s',
        prix_vente: price, quantite: quantity, seuil_minimum: minimum, location_id: 5,
      });
      toast.success('Produit ajouté au frigo réception et à l’inventaire.');
      setNewProduct({ nom: '', prix: '', quantite: '0', seuil_minimum: '5' });
      setShowAddProduct(false);
      await loadProducts();
      onSale?.();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Impossible d’ajouter ce produit.');
    } finally {
      setAddingProduct(false);
    }
  };

  const openEditProduct = (product: MiniBarProduct) => {
    setEditingProduct(product);
    setEditProductForm({ nom: product.nom, prix: String(product.prix), quantite: String(product.quantite), seuil_minimum: String(product.seuil_minimum) });
  };

  const submitEditProduct = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editingProduct) return;
    const name = editProductForm.nom.trim();
    const price = Number(editProductForm.prix);
    const quantity = Number(editProductForm.quantite);
    const minimum = Number(editProductForm.seuil_minimum);
    if (!name || !Number.isFinite(price) || price <= 0 || !Number.isInteger(quantity) || quantity < 0 || !Number.isInteger(minimum) || minimum < 0) {
      toast.error('Saisissez un nom, un prix positif et des quantites entieres valides.');
      return;
    }
    setSavingProduct(true);
    try {
      await api.put(`/api/stock/products/${editingProduct.product_id}`, { nom: name, prix_vente: price });
      await api.put(`/api/stock/stocks/${editingProduct.stock_id}`, { quantite: quantity, seuil_minimum: minimum });
      toast.success('Article du frigo réception modifié.');
      setEditingProduct(null);
      await loadProducts();
      onSale?.();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Impossible de modifier cet article.');
    } finally {
      setSavingProduct(false);
    }
  };

  const deleteProduct = async (product: MiniBarProduct) => {
    if (!canManageProducts) return;
    if (!window.confirm(`Retirer « ${product.nom} » du frigo réception ? Son historique sera conservé.`)) return;
    try {
      await api.delete(`/api/stock/stocks/${product.stock_id}`);
      toast.success('Article retiré du frigo réception.');
      setCart((current) => current.filter((line) => line.product_id !== product.product_id));
      await loadProducts();
      onSale?.();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Impossible de retirer cet article du frigo réception.');
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
      <section className="rounded-2xl border border-base bg-white p-4 shadow-sm sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-[0.12em] text-accent">Réception · Point de vente</p>
            <h2 className="text-2xl font-semibold text-primary" style={{ fontFamily: 'Playfair Display, Georgia, serif' }}>Frigo réception</h2>
            <p className="mt-1 text-sm text-muted">Stock disponible synchronisé avec l’inventaire de l’hôtel.</p>
          </div>
          <div className="flex gap-2">
            {canManageProducts && <button type="button" onClick={() => setShowAddProduct(true)} className="inline-flex items-center gap-2 rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-black hover:bg-accent-2"><Plus size={15} /> Ajouter un produit</button>}
            <button type="button" onClick={() => void loadProducts()} className="inline-flex items-center gap-2 rounded-lg border border-base px-3 py-2 text-sm text-primary hover:bg-surface-2" disabled={loading}>
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Actualiser
            </button>
          </div>
        </div>
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-base bg-[#FAF9F6] p-3"><span className="block text-xs text-muted">Articles</span><strong className="mt-1 block text-lg text-primary">{products.length}</strong></div>
          <div className="rounded-xl border border-base bg-[#FAF9F6] p-3"><span className="block text-xs text-muted">Unités en stock</span><strong className="mt-1 block text-lg text-primary">{totalUnits}</strong></div>
          <div className="col-span-2 rounded-xl border border-base bg-[#FBF6EA] p-3 sm:col-span-1"><span className="block text-xs text-muted">À réapprovisionner</span><strong className="mt-1 block text-lg text-accent">{lowStockCount}</strong></div>
        </div>
        <label className="mb-4 block text-xs font-medium text-muted">
          Rechercher un article
          <span className="mt-1 flex items-center gap-2 rounded-xl border border-base bg-[#FAF9F6] px-3">
            <Search size={16} className="text-muted" />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nom du produit…" className="w-full bg-transparent py-2.5 text-sm text-primary outline-none" />
          </span>
        </label>
        {error && <p className="mb-3 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-400">{error}</p>}
        {loading && !hasLoaded ? <div role="status" className="flex justify-center py-12"><Loader2 className="animate-spin text-accent" /></div>
          : filteredProducts.length === 0 ? error ? null : <div className="rounded-lg border border-dashed border-base py-12 text-center text-sm text-muted"><Package className="mx-auto mb-2" />Aucun article dans le frigo réception.</div>
          : <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-3">
            {filteredProducts.map((product) => (
              <article key={product.product_id} className="flex items-center justify-between gap-3 rounded-xl border border-base bg-white p-3 transition hover:border-amber-300 hover:shadow-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium text-primary">{product.nom}</p>
                  <p className="mt-1 text-xs text-muted">Stock : {product.quantite} {product.unite}</p>
                  <p className="mt-1 text-sm font-semibold text-accent">{formatCurrency(product.prix)}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {canManageProducts && <>
                    <button type="button" onClick={() => openEditProduct(product)} aria-label={`Modifier ${product.nom}`} title="Modifier l’article" className="rounded-lg border border-base p-2 text-primary hover:bg-surface"><Pencil size={15} /></button>
                    <button type="button" onClick={() => void deleteProduct(product)} aria-label={`Supprimer ${product.nom}`} title="Retirer du frigo réception" className="rounded-lg border border-red-500/30 p-2 text-red-500 hover:bg-red-50"><Trash2 size={15} /></button>
                  </>}
                  <button type="button" onClick={() => addToCart(product)} disabled={product.quantite <= 0 || product.prix <= 0} aria-label={`Ajouter ${product.nom} au panier`} title="Ajouter à la vente" className="rounded-lg bg-accent p-2 text-black disabled:cursor-not-allowed disabled:opacity-40"><Plus size={17} /></button>
                </div>
              </article>
            ))}
          </div>}
        {loading && hasLoaded && <p role="status" className="mt-3 text-sm text-muted">Actualisation du stock… Les derniers articles restent affichés.</p>}
      </section>

      {showAddProduct && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4">
          <form onSubmit={(event) => void submitNewProduct(event)} className="w-full max-w-lg space-y-4 rounded-xl border border-base bg-surface p-5 shadow-2xl">
            <div><h3 className="text-lg font-semibold text-primary">Ajouter un produit au frigo réception</h3><p className="text-sm text-muted">Le produit sera ajouté au stock hôtel et à l’inventaire.</p></div>
            <label className="block text-sm text-muted">Nom du produit<input autoFocus value={newProduct.nom} onChange={(event) => setNewProduct({ ...newProduct, nom: event.target.value })} className="mt-1 w-full rounded-lg border border-base bg-surface-2 px-3 py-2 text-primary outline-none focus:border-accent" required /></label>
            <label className="block text-sm text-muted">Prix de vente (MGA)<NumericInput min="1" step="100" value={newProduct.prix} onChange={(event) => setNewProduct({ ...newProduct, prix: event.target.value })} className="mt-1 w-full rounded-lg border border-base bg-surface-2 px-3 py-2 text-primary outline-none focus:border-accent" required /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm text-muted">QuantitÃ© initiale<NumericInput min="0" step="1" value={newProduct.quantite} onChange={(event) => setNewProduct({ ...newProduct, quantite: event.target.value })} className="mt-1 w-full rounded-lg border border-base bg-surface-2 px-3 py-2 text-primary outline-none focus:border-accent" required /></label>
              <label className="block text-sm text-muted">Seuil d’alerte<NumericInput min="0" step="1" value={newProduct.seuil_minimum} onChange={(event) => setNewProduct({ ...newProduct, seuil_minimum: event.target.value })} className="mt-1 w-full rounded-lg border border-base bg-surface-2 px-3 py-2 text-primary outline-none focus:border-accent" required /></label>
            </div>
            <div className="flex justify-end gap-2 border-t border-base pt-4">
              <button type="button" onClick={() => setShowAddProduct(false)} disabled={addingProduct} className="rounded-lg border border-base px-4 py-2 text-sm text-primary hover:bg-surface-2">Annuler</button>
              <button type="submit" disabled={addingProduct} className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-black hover:bg-accent-2 disabled:opacity-50">{addingProduct ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />} Ajouter</button>
            </div>
          </form>
        </div>
      )}

      {editingProduct && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4">
          <form onSubmit={(event) => void submitEditProduct(event)} className="w-full max-w-lg space-y-4 rounded-xl border border-base bg-surface p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div><h3 className="text-lg font-semibold text-primary">Modifier l’article du frigo réception</h3><p className="text-sm text-muted">Le stock actuel reste inchangé.</p></div>
              <button type="button" onClick={() => setEditingProduct(null)} disabled={savingProduct} aria-label="Fermer" className="rounded-lg p-2 text-muted hover:bg-surface-2"><X size={18} /></button>
            </div>
            <label className="block text-sm text-muted">Nom de l’article<input autoFocus value={editProductForm.nom} onChange={(event) => setEditProductForm({ ...editProductForm, nom: event.target.value })} className="mt-1 w-full rounded-lg border border-base bg-surface-2 px-3 py-2 text-primary outline-none focus:border-accent" required /></label>
            <label className="block text-sm text-muted">Prix de vente (MGA)<NumericInput min="1" step="100" value={editProductForm.prix} onChange={(event) => setEditProductForm({ ...editProductForm, prix: event.target.value })} className="mt-1 w-full rounded-lg border border-base bg-surface-2 px-3 py-2 text-primary outline-none focus:border-accent" required /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm text-muted">Quantit{String.fromCharCode(233)} en stock<NumericInput min="0" step="1" value={editProductForm.quantite} onChange={(event) => setEditProductForm({ ...editProductForm, quantite: event.target.value })} className="mt-1 w-full rounded-lg border border-base bg-surface-2 px-3 py-2 text-primary outline-none focus:border-accent" required /></label>
              <label className="block text-sm text-muted">Seuil d'alerte<NumericInput min="0" step="1" value={editProductForm.seuil_minimum} onChange={(event) => setEditProductForm({ ...editProductForm, seuil_minimum: event.target.value })} className="mt-1 w-full rounded-lg border border-base bg-surface-2 px-3 py-2 text-primary outline-none focus:border-accent" required /></label>
            </div>
            <div className="flex justify-end gap-2 border-t border-base pt-4">
              <button type="button" onClick={() => setEditingProduct(null)} disabled={savingProduct} className="rounded-lg border border-base px-4 py-2 text-sm text-primary hover:bg-surface-2">Annuler</button>
              <button type="submit" disabled={savingProduct} className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-black hover:bg-accent-2 disabled:opacity-50">{savingProduct ? <Loader2 size={15} className="animate-spin" /> : <Pencil size={15} />} Enregistrer</button>
            </div>
          </form>
        </div>
      )}

      <aside className="h-fit rounded-2xl border border-base bg-white p-4 shadow-sm sm:p-5 xl:sticky xl:top-4">
        <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-primary"><ShoppingCart size={19} /> Vente frigo réception</h2>
        {cart.length === 0 ? <p className="rounded-lg border border-dashed border-base py-8 text-center text-sm text-muted">Ajoutez des articles pour préparer une vente.</p> : <div className="mb-4 space-y-3">
          {cart.map((line) => <div key={line.product_id} className="flex items-center justify-between gap-3 border-b border-base pb-3">
            <div className="min-w-0"><p className="truncate text-sm font-medium text-primary">{line.nom}</p><p className="text-xs text-muted">{formatCurrency(line.prix)} / unitÃ©</p></div>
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

    </div>
  );
};
