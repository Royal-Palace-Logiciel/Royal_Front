import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Package, Plus, History, X, BookOpen,
  ChevronRight, AlertTriangle, RefreshCw, Trash2, Search, Loader2, Edit2, AlertCircle,
} from 'lucide-react';
import * as restaurantService from '../../../services/restaurantService';
import { financeService } from '../../../services/finance.service';
import { Button, DataTable, Modal, Input, Select, Badge } from '../../UI';
import { useHDA } from '../../../context/HDAContext';
import AuthService from '../../../services/authService';
import { isAdmin } from '../../../utils/permissions';
import { formatCurrency } from '../../../utils/data';

// ==================== TYPES ====================

interface StockItem {
  id: number;
  product_id: number;
  location_id: number;
  quantite: number;
  product_nom: string;
  unite: string;
  code: string;
  location_nom: string;
  type_produit: string;
  prix_achat?: number;
  prix_vente?: number;
  category_id?: number;
  subcategory_id?: number;
  category_nom?: string;
  subcategory_nom?: string;
  portion_size?: number;
  portion_unite?: string;
}

interface StockLocation { id: number; nom: string; }
interface Category { id: number; nom: string; }
interface Subcategory { id: number; category_id: number; nom: string; }

interface Product {
  id: number; nom: string; unite: string;
  type_produit: string; code: string;
  prix_achat: number; prix_vente: number;
  actif: boolean; category_id: number | null;
  subcategory_id: number | null;
  category_nom?: string;
  subcategory_nom?: string;
  portion_size?: number | null;
  portion_unite?: string | null;
}

type InnerTab = 'ingredients' | 'menu';

// ==================== HELPERS ====================

const inputClass = "w-full h-9 px-3 rounded-xl text-primary text-sm";
const inputStyle = { backgroundColor: 'var(--color-surface-2)', border: '1px solid var(--color-border)' };
const ingredientUnits = [
  { value: 'SACHET', label: 'Sachet' },
  { value: 'BOITE', label: 'Boite' },
  { value: 'BOUTEILLE', label: 'Bouteille' },
  { value: 'PORTION', label: 'Portion' },
  { value: 'PIECE', label: 'Pièce' },
  { value: 'ML', label: 'Millilitre' },
  { value: 'CL', label: 'Centilitre' },
  { value: 'L', label: 'Litre' },
  { value: 'G', label: 'Grammes' },
  { value: 'KG', label: 'Kilogrammes' },
];

const ModalShell: React.FC<{
  title: string; onClose: () => void; wide?: boolean; children: React.ReactNode;
}> = ({ title, onClose, wide, children }) =>
    createPortal(
      <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-4 pt-10 pb-4">
        <div
          className={`rounded-xl p-6 w-full ${wide ? 'max-w-2xl' : 'max-w-sm'} max-h-[90vh] overflow-y-auto`}
          style={{ backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)' }}
        >
          <div className="flex justify-between items-center mb-4">
            <h4 className="text-primary font-semibold">{title}</h4>
            <button onClick={onClose} className="text-muted hover:text-primary"><X size={18} /></button>
          </div>
          {children}
        </div>
      </div>,
      document.body
    );

// ==================== TAB BAR ====================

const TabBar: React.FC<{ active: InnerTab; onChange: (t: InnerTab) => void }> = ({ active, onChange }) => (
  <div className="flex gap-1 mb-5 p-1 rounded-xl w-fit" style={{ backgroundColor: 'var(--color-surface-2)' }}>
    {([
      { key: 'ingredients' as const, label: 'Ingrédients', icon: <Package size={14} /> },
      { key: 'menu' as const, label: 'Stock menu', icon: <BookOpen size={14} /> },
    ]).map(t => (
      <button
        key={t.key}
        onClick={() => onChange(t.key)}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-all"
        style={{
          backgroundColor: active === t.key ? 'var(--color-accent)' : 'transparent',
          color: active === t.key ? '#fff' : 'var(--color-text-secondary)',
        }}
      >
        {t.icon}{t.label}
      </button>
    ))}
  </div>
);

// ==================== STOCK TAB ====================

export const StockTab: React.FC = () => {
  const [inner, setInner] = useState<InnerTab>('ingredients');
  return (
    <div className="rounded-2xl w-full" style={{ backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)' }}>
      <div className="p-4">
        <h3 className="text-primary font-semibold flex items-center gap-2 mb-4">
          <Package size={18} className="text-accent" /> Gestion des Stocks — Restaurant
        </h3>
        <TabBar active={inner} onChange={setInner} />
        {inner === 'ingredients' && <StockPanel stockType="MATIERE_PREMIERE" />}
        {inner === 'menu' && <StockPanel stockType="PRODUIT_FINI" />}
      </div>
    </div>
  );
};

// ==================== PANEL STOCK ====================

const StockPanel: React.FC<{ stockType: 'MATIERE_PREMIERE' | 'PRODUIT_FINI' }> = ({ stockType }) => {
  const { addNotification } = useHDA();
  const [locations, setLocations] = useState<StockLocation[]>([]);
  const [selectedLoc, setSelectedLoc] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [stocks, setStocks] = useState<StockItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [movements, setMovements] = useState<any[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [histLoading, setHistLoading] = useState(false);

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [editItem, setEditItem] = useState<StockItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StockItem | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Ajout produit
  const [categories, setCategories] = useState<Category[]>([]);
  const [subcategories, setSubcategories] = useState<Subcategory[]>([]);
  const [form, setForm] = useState({
    nom: '', category_id: '', subcategory_id: '', type_produit: 'MATIERE_PREMIERE', unite: '',
    uniteCustom: '', prix_achat: 0, prix_vente: 0, quantite: 0,
    portion_size: 0, portion_unite: 'g'
  });
  const [addErr, setAddErr] = useState('');
  const [addLoading, setAddLoading] = useState(false);


  const getErrorMessage = (err: unknown) => {
    if (typeof err === 'object' && err !== null && 'response' in err) {
      const response = (err as { response?: { data?: { message?: string; error?: { message?: string } } } }).response;
      return response?.data?.message || response?.data?.error?.message || 'Erreur réseau';
    }
    return err instanceof Error ? err.message : 'Erreur de connexion';
  };

  const computeStatus = (qty: number) => {
    if (qty === 0) return 'epuise';
    if (qty < 5) return 'faible';
    return 'disponible';
  };

  const notifyStockLevel = (nom: string, quantite: number, unite: string) => {
    if (quantite <= 3) {
      addNotification('error', `Stock critique: ${nom} (${quantite} ${unite})`, 'Restaurant', '/restaurant?tab=stock');
    } else if (quantite <= 5) {
      addNotification('warning', `Stock faible: ${nom} (${quantite} ${unite})`, 'Restaurant', '/restaurant?tab=stock');
    }
  };

  useEffect(() => {
    Promise.all([
      restaurantService.getStockLocations(),
      restaurantService.getCategories().catch(() => ({ success: false, data: [] })),
    ]).then(([loc, cat]) => {
      if (loc.success) {
        setLocations(loc.data);
        const restaurantLocation = loc.data.find((location: StockLocation) => location.nom.toLowerCase().includes('restaurant'));
        if (restaurantLocation) setSelectedLoc(restaurantLocation.id);
        else if (loc.data.length > 0) setSelectedLoc(loc.data[0].id);
      }
      if (cat.success) setCategories(cat.data);
    });
  }, []);

  // Load subcategories when category changes
  useEffect(() => {
    if (form.category_id) {
      restaurantService.getSubcategories({ category_id: Number(form.category_id) })
        .then(res => {
          if (res.success) setSubcategories(res.data);
        })
        .catch(() => setSubcategories([]));
    } else {
      setSubcategories([]);
    }
  }, [form.category_id]);

  const loadStocks = useCallback(async () => {
    if (!selectedLoc) return;
    setLoading(true);
    setError(null);
    const params: Record<string, any> = { location_id: selectedLoc, type_produit: stockType };
    try {
      const res = await restaurantService.getStocks(params);
      if (res.success) setStocks(res.data);
      else setError('Erreur lors du chargement du stock');
    } catch (err) {
      setError(getErrorMessage(err));
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [selectedLoc, stockType]);

  useEffect(() => { loadStocks(); }, [loadStocks]);

  const loadHistory = () => {
    if (!selectedLoc) return;
    setHistLoading(true);
    restaurantService.getStockMovements({ location_id: selectedLoc })
      .then(res => { if (res.success) { setMovements(res.data); setShowHistory(true); } })
      .catch(console.error)
      .finally(() => setHistLoading(false));
  };

  const quickAdjust = async (productId: number, delta: number) => {
    if (!selectedLoc) return;
    try {
      const res = await restaurantService.adjustStock({
        product_id: productId,
        location_id: selectedLoc,
        type_mouvement: delta > 0 ? 'ENTREE' : 'SORTIE',
        quantite: Math.abs(delta),
        source_module: 'MANUEL',
      });
      if (res.success) {
        setStocks(prev => {
          const updated = prev.map(s =>
            s.product_id === productId ? { ...s, quantite: res.data.newQty } : s
          );

          const updatedItem = updated.find(s => s.product_id === productId);
          if (updatedItem && updatedItem.quantite <= 5) {
            notifyStockLevel(updatedItem.product_nom, updatedItem.quantite, updatedItem.unite);
          }

          return updated;
        });
      }
    } catch (e: any) { alert(e.message); }
  };

  const handleAddProduct = async () => {
    if (!selectedLoc) return;
    const finalUnite = form.unite.trim();
    if (!form.nom.trim()) { setAddErr('Nom requis.'); return; }
    if (!finalUnite) { setAddErr('Unité requise.'); return; }
    if (form.prix_achat <= 0) { setAddErr("Prix d'achat requis et supérieur à 0."); return; }
    if (form.quantite <= 0) { setAddErr('Quantité initiale > 0.'); return; }
    setAddLoading(true); setAddErr('');
    try {
      const prodRes = await restaurantService.createProduct({
        nom: form.nom.trim(),
        unite: finalUnite,
        type_produit: 'MATIERE_PREMIERE',
        prix_achat: form.prix_achat,
        prix_vente: 0,
      });
      if (!prodRes.data) throw new Error(prodRes.message || 'Erreur');
      const stockRes = await restaurantService.adjustStock({
        product_id: prodRes.data.id,
        location_id: selectedLoc,
        type_mouvement: 'ENTREE',
        quantite: form.quantite,
        source_module: 'INVENTAIRE',
      });
      if (!stockRes.success) throw new Error(stockRes.message || 'Le produit a été créé, mais son stock n’a pas été mis à jour.');

      const totalCost = form.quantite * Number(form.prix_achat || 0);
      if (totalCost > 0) {
        try {
          await financeService.createTransaction({
            module: 'RESTAURANT',
            type_flux: 'SORTIE',
            montant: totalCost,
            description: `Achat initial stock - ${form.nom.trim()} (${form.quantite} ${finalUnite})`,
          });
        } catch (fErr) {
          console.error('Erreur journalisation finance:', fErr);
        }
      }

      await loadStocks();
      setShowAddModal(false);
      setForm({ nom: '', category_id: '', subcategory_id: '', type_produit: 'MATIERE_PREMIERE', unite: '', uniteCustom: '', prix_achat: 0, prix_vente: 0, quantite: 0, portion_size: 0, portion_unite: 'g' });
      notifyStockLevel(form.nom.trim(), form.quantite, finalUnite);
      addNotification('success', `Produit ${form.nom.trim()} ajouté avec succès`, 'Restaurant');
    } catch (e: any) { setAddErr(e.message); }
    finally { setAddLoading(false); }
  };

  const openEdit = (item: StockItem) => {
    setEditItem(item);
    setForm({
      nom: item.product_nom || '',
      category_id: item.category_id ? String(item.category_id) : '',
      subcategory_id: item.subcategory_id ? String(item.subcategory_id) : '',
      type_produit: item.type_produit || 'MATIERE_PREMIERE',
      unite: item.unite || '',
      uniteCustom: '',
      prix_achat: Number(item.prix_achat || 0),
      prix_vente: Number(item.prix_vente || 0),
      quantite: Number(item.quantite || 0),
      portion_size: Number(item.portion_size || 0),
      portion_unite: item.portion_unite || 'g',
    });
    setShowEditModal(true);
  };

  const handleDeleteStock = async () => {
    if (!deleteTarget || deleteLoading) return;
    setDeleteLoading(true);
    try {
      const res = await restaurantService.deleteProduct(deleteTarget.product_id);
      if (res.success) {
        setStocks(prev => prev.filter(s => s.product_id !== deleteTarget.product_id));
        setShowDeleteModal(false);
        setDeleteTarget(null);
        addNotification(
          'success',
          res.data.deleted
            ? 'Produit et stocks supprimés définitivement'
            : 'Produit archivé car il est lié à un historique; son nom peut être ajouté de nouveau',
          'Restaurant'
        );
      }
    } catch (e: any) {
      console.error('Delete error:', e);
      addNotification('error', e.message || 'Erreur lors de la suppression', 'Restaurant');
    } finally {
      setDeleteLoading(false);
    }
  };

  const currentUser = AuthService.getCurrentUser();
  const userIsAdmin = isAdmin(currentUser);

  const filteredStocks = stocks.filter(item => {
    const matchSearch = item.product_nom.toLowerCase().includes(search.toLowerCase());
    const matchType = item.type_produit === stockType;
    const status = computeStatus(Number(item.quantite));
    const matchStatus = filterStatus === 'all' || status === filterStatus;
    return matchSearch && matchType && matchStatus;
  });

  const enrichedStocks = filteredStocks.map(item => ({
    ...item,
    status: computeStatus(Number(item.quantite)),
    prixUnitaire: Number(item.prix_achat || item.prix_vente || 0),
    seuilMinimum: 5,
  }));

  const totalValue = enrichedStocks.reduce((sum, i) => sum + (Number(i.quantite) * i.prixUnitaire), 0);
  const alerts = enrichedStocks.filter(i => i.status !== 'disponible').length;

  const baseColumns = [
    {
      key: 'product_nom', label: stockType === 'MATIERE_PREMIERE' ? 'Ingrédient' : 'Plat / menu', render: (item: any) => (
        <div>
          <p className="text-white font-medium">{item.product_nom}</p>
          <p className="text-emerald-400 text-xs font-semibold">
            Stock disponible : {Number(item.quantite ?? 0).toLocaleString('fr-FR')} {item.unite || ''}
          </p>
      <p className="text-slate-500 text-xs">
        {item.type_produit === 'PRODUIT_FINI' ? 'Plat / menu' : 'Ingrédient'} • {item.location_nom}
      </p>
          {item.category_nom && <p className="text-slate-600 text-xs">Catégorie: {item.category_nom}</p>}
          {item.subcategory_nom && <p className="text-slate-600 text-xs">Sous-catégorie: {item.subcategory_nom}</p>}
        </div>
      )
    },
    {
      key: 'quantite', label: 'Stock', render: (item: any) => (
        <div>
          <p className="text-white font-semibold">{Number(item.quantite ?? 0).toLocaleString('fr-FR')} {item.unite}</p>
        </div>
      )
    },
    {
      key: 'prix_achat', label: 'Prix Achat', render: (item: any) => (
        <span className="text-white">{formatCurrency(item.prixUnitaire || item.prix_achat || 0)}</span>
      )
    },
    {
      key: 'valeur', label: 'Valeur', render: (item: any) => (
        <span className="text-accent font-semibold">{formatCurrency(Number(item.quantite) * (item.prixUnitaire || item.prix_achat || 0))}</span>
      )
    },
    {
      key: 'status', label: 'Statut', render: (item: any) => (
        <Badge variant={item.status}>
          {item.status === 'disponible' ? 'Disponible' : item.status === 'faible' ? 'Faible' : 'Épuisé'}
        </Badge>
      )
    },
  ];

  const columns = userIsAdmin ? [
    ...baseColumns,
    {
      key: 'actions', label: '', render: (item: any) => (
        <div className="flex gap-2">
        <button onClick={() => openEdit(item)} className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-400 hover:text-white transition-all" title={stockType === 'PRODUIT_FINI' ? 'Ajuster le stock du plat' : 'Modifier l’ingrédient'}>
          <Edit2 size={14} />
        </button>
        {item.type_produit !== 'PRODUIT_FINI' && <button onClick={() => { setDeleteTarget(item); setShowDeleteModal(true); }} className="w-8 h-8 rounded-lg bg-red-500/10 hover:bg-red-500/20 flex items-center justify-center text-red-400 transition-all" title="Supprimer l'article">
          <Trash2 size={14} />
        </button>}
        </div>
      )
    },
  ] : baseColumns;

  return (
    <>
      {loading && (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="animate-spin text-accent mr-2" size={20} />
          <span className="text-slate-400 text-sm">Chargement du stock...</span>
        </div>
      )}

      {error && !loading && (
        <div className="bg-red-500/10 border border-red-500/30 text-red-400 rounded-xl p-4 text-sm flex items-center gap-2">
          <AlertCircle size={16} />
          {error}
        </div>
      )}

      {!loading && !error && (
        <>
          {/* Stats Dashboard */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            {[
              { label: stockType === 'MATIERE_PREMIERE' ? 'Ingrédients' : 'Plats du menu', value: enrichedStocks.length, color: 'text-white', sub: 'articles en stock' },
              { label: 'Valeur Totale', value: formatCurrency(totalValue), color: 'text-accent', sub: 'en stock' },
              { label: 'Alertes', value: alerts, color: alerts > 0 ? 'text-amber-400' : 'text-emerald-400', sub: 'à surveiller' },
              { label: 'Épuisés', value: enrichedStocks.filter(i => i.status === 'epuise').length, color: 'text-red-400', sub: 'rupture de stock' },
            ].map(stat => (
              <div key={stat.label} className="bg-slate-900 border border-slate-800/50 rounded-2xl p-4">
                <p className="text-slate-500 text-xs font-medium mb-1">{stat.label}</p>
                <p className={`${stat.color} font-bold text-xl`}>{stat.value}</p>
                <p className="text-slate-600 text-xs">{stat.sub}</p>
              </div>
            ))}
          </div>

          {/* Controls */}
          <div className="bg-slate-900 border border-slate-800/50 rounded-2xl overflow-hidden mb-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 px-6 py-4 border-b border-slate-800/50">
              <div className="flex items-center gap-3 w-full sm:w-auto">
                <select
                  value={selectedLoc || ''}
                  onChange={e => setSelectedLoc(Number(e.target.value))}
                  className="h-9 px-3 bg-slate-800 border border-slate-700/50 rounded-xl text-slate-300 text-sm focus:outline-none"
                >
                  {locations.map(l => <option key={l.id} value={l.id}>{l.nom}</option>)}
                </select>
              </div>
              <div className="flex items-center gap-3 w-full sm:w-auto">
                <div className="relative flex-1 sm:flex-none">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Rechercher..." className="w-full sm:w-48 h-9 pl-9 pr-3 bg-slate-800 border border-slate-700/50 rounded-xl text-slate-300 placeholder-slate-500 text-sm focus:outline-none focus:border-[var(--color-accent)]" />
                </div>
                <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} className="h-9 px-3 bg-slate-800 border border-slate-700/50 rounded-xl text-slate-300 text-sm focus:outline-none">
                  <option value="all">Tous</option>
                  <option value="disponible">Disponible</option>
                  <option value="faible">Faible</option>
                  <option value="epuise">Épuisé</option>
                </select>
                <button onClick={loadStocks} className="h-9 px-3 bg-slate-800 border border-slate-700/50 rounded-xl text-slate-400 hover:text-white transition-all">
                  <RefreshCw size={14} />
                </button>
                <button onClick={loadHistory} className="h-9 px-3 bg-slate-800 border border-slate-700/50 rounded-xl text-slate-400 hover:text-white transition-all flex items-center gap-2">
                  <History size={14} /> Historique
                </button>
                {userIsAdmin && stockType === 'MATIERE_PREMIERE' && (
                  <Button icon={<Plus size={16} />} onClick={() => { setAddErr(''); setShowAddModal(true); }}>
                    Ajouter
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* Data Table */}
          <div className="bg-slate-900 border border-slate-800/50 rounded-2xl overflow-hidden">
            <DataTable data={enrichedStocks} columns={columns} />
          </div>

          {/* Add Product Modal */}
          {showAddModal && (
            <ModalShell title="Ajouter un ingrédient" onClose={() => { setShowAddModal(false); setForm({ nom: '', category_id: '', subcategory_id: '', type_produit: 'MATIERE_PREMIERE', unite: '', uniteCustom: '', prix_achat: 0, prix_vente: 0, quantite: 0, portion_size: 0, portion_unite: 'g' }); }}>
              <div className="space-y-4">
                <Input label="Nom de l’ingrédient" value={form.nom} onChange={e => setForm({ ...form, nom: e.target.value })} placeholder="Ex: Farine, sel, poulet" required className="!text-black" />
                <Input label="Prix d'achat (MGA)" type="number" min="0.01" value={form.prix_achat} onChange={e => setForm({ ...form, prix_achat: Number(e.target.value) })} required className="!text-black" />
                <Select
                  label="Unité"
                  value={form.unite}
                  onChange={e => setForm({ ...form, unite: e.target.value })}
                  options={[{ value: '', label: 'Choisir une unité' }, ...ingredientUnits]}
                  required
                  className="!text-black"
                />
                <div className="grid grid-cols-2 gap-4">
                  <Input label="Quantité initiale" type="number" min="0.01" value={form.quantite} onChange={e => setForm({ ...form, quantite: Number(e.target.value) })} required className="!text-black" />
                </div>
                {addErr && <p className="text-red-400 text-sm">{addErr}</p>}
                <div className="flex gap-3 pt-2">
                  <button
                    onClick={() => { setShowAddModal(false); setForm({ nom: '', category_id: '', subcategory_id: '', type_produit: 'MATIERE_PREMIERE', unite: '', uniteCustom: '', prix_achat: 0, prix_vente: 0, quantite: 0, portion_size: 0, portion_unite: 'g' }); }}
                    className="flex-1 h-10 px-4 rounded-xl text-sm font-medium transition-all bg-red-500 text-white hover:bg-red-400"
                  >
                    Annuler
                  </button>
                  <Button onClick={handleAddProduct} className="flex-1" disabled={addLoading}>{addLoading ? 'Ajout...' : 'Ajouter'}</Button>
                </div>
              </div>
            </ModalShell>
          )}

          {/* Edit Stock Modal */}
          <Modal isOpen={showEditModal} onClose={() => { setShowEditModal(false); setEditItem(null); }} title={stockType === 'PRODUIT_FINI' ? 'Ajuster le stock du plat' : 'Modifier l’ingrédient et son stock'}>
            <div className="space-y-4">
              <Input label="Nom du produit" value={form.nom} onChange={e => setForm({ ...form, nom: e.target.value })} />
              <Input label="Prix d'achat (MGA)" type="number" value={form.prix_achat} onChange={e => setForm({ ...form, prix_achat: Number(e.target.value) })} />
              <div className="grid grid-cols-2 gap-4">
                <Input label="Quantité" type="number" value={form.quantite} onChange={e => setForm({ ...form, quantite: Number(e.target.value) })} />
                <Input label="Unité" value={form.unite} onChange={e => setForm({ ...form, unite: e.target.value })} placeholder="kg, pièce, l..." />
              </div>
              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => { setShowEditModal(false); setEditItem(null); }}
                  className="flex-1 h-10 px-4 rounded-xl text-sm font-medium transition-all bg-red-500 text-white hover:bg-red-400"
                >
                  Annuler
                </button>
                <Button onClick={async () => {
                  if (!editItem || !selectedLoc) return;
                  try {
                    await restaurantService.updateProduct(editItem.product_id, {
                      nom: form.nom,
                      prix_achat: form.prix_achat,
                      prix_vente: form.prix_vente,
                      unite: form.unite,
                    });

                    const delta = form.quantite - Number(editItem.quantite);
                    if (delta !== 0) {
                      await restaurantService.adjustStock({
                        product_id: editItem.product_id,
                        location_id: selectedLoc,
                        type_mouvement: delta > 0 ? 'ENTREE' : 'SORTIE',
                        quantite: Math.abs(delta),
                        source_module: 'MANUEL',
                      });
                    }
                    await loadStocks();
                    setShowEditModal(false);
                    setEditItem(null);
                    notifyStockLevel(form.nom, form.quantite, form.unite);
                    addNotification('success', 'Article de stock mis à jour', 'Restaurant');
                  } catch (e: any) {
                    setError(e.message);
                  }
                }} className="flex-1">Mettre à jour</Button>
              </div>
            </div>
          </Modal>

          {/* Delete Modal */}
          {showDeleteModal && deleteTarget && (
            <ModalShell title="Confirmer la suppression" onClose={() => setShowDeleteModal(false)}>
              <div className="space-y-3">
                <p className="text-sm text-slate-300">Êtes-vous sûr de vouloir supprimer <span className="text-white font-medium">{deleteTarget.product_nom}</span> et ses stocks ? Si ce produit est lié à un historique, il sera archivé pour préserver ces données.</p>
                <div className="flex gap-2 justify-end pt-1">
                  <button
                    className="px-4 py-2 rounded-lg text-sm font-medium transition-all bg-slate-800 text-slate-300 hover:bg-slate-700"
                    onClick={() => setShowDeleteModal(false)}
                  >
                    Annuler
                  </button>
                  <button
                    className="px-4 py-2 rounded-lg text-sm font-medium transition-all bg-red-500 text-white hover:bg-red-400"
                    onClick={handleDeleteStock}
                    disabled={deleteLoading}
                  >
                    {deleteLoading ? 'Suppression...' : 'Supprimer'}
                  </button>
                </div>
              </div>
            </ModalShell>
          )}

          {/* Stock History */}
          {showHistory && (
            <div className="mt-6 bg-slate-900 border border-slate-800/50 rounded-2xl overflow-hidden">
              <div className="flex justify-between items-center px-6 py-4 border-b border-slate-800/50">
                <h3 className="text-white font-semibold flex items-center gap-2">
                  <History size={18} className="text-accent" />
                  Mouvements de stock récents
                </h3>
                <button onClick={() => setShowHistory(false)} className="text-slate-400 hover:text-white text-sm">Fermer</button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-slate-500 border-b border-slate-800/50">
                      <th className="text-left p-4">Date</th>
                      <th className="text-left p-4">Produit</th>
                      <th className="text-left p-4">Type</th>
                      <th className="text-left p-4">Source</th>
                      <th className="text-right p-4">Quantité</th>
                    </tr>
                  </thead>
                  <tbody>
                    {movements.map(m => (
                      <tr key={m.id} className="border-b border-slate-800/30 hover:bg-slate-800/30">
                        <td className="p-4 text-slate-300">{new Date(m.created_at).toLocaleString('fr-FR')}</td>
                        <td className="p-4 text-white font-medium">{m.product_nom}</td>
                        <td className="p-4">
                          <span className={`px-2 py-1 rounded text-xs font-medium ${m.type_mouvement === 'ENTREE' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-red-500/20 text-red-400'}`}>
                            {m.type_mouvement}
                          </span>
                        </td>
                        <td className="p-4 text-slate-400">{m.source_module || '—'}</td>
                        <td className="p-4 text-right text-white font-medium">{Number(m.quantite).toFixed(2)} {m.unite}</td>
                      </tr>
                    ))}
                    {movements.length === 0 && (
                      <tr><td colSpan={5} className="p-8 text-center text-slate-500">Aucun mouvement de stock</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
};

