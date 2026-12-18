import { RestaurantActionButton } from '../RestaurantActionButton';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Package, Plus, History, X,
  ChevronRight, AlertTriangle, RefreshCw, Trash2, Search, Loader2, Edit2, AlertCircle,
} from 'lucide-react';
import * as restaurantService from '../../../services/restaurantService';
import { financeService } from '../../../services/finance.service';
import { DataTable, Modal, Input, Select, Badge } from '../../UI';
import { useHDA } from '../../../context/HDAContext';
import AuthService from '../../../services/authService';
import { stockService } from '../../../services/stock.service';
import { formatCurrency } from '../../../utils/data';
import { useToast } from '../../../context/ToastContext';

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
  prix_achat?: number | null;
  prix_vente?: number | null;
  category_id?: number | null;
  subcategory_id?: number | null;
  category_nom?: string;
  subcategory_nom?: string;
}

interface StockLocation { id: number; nom: string; }
interface Category { id: number; nom: string; }
interface Subcategory { id: number; category_id: number; nom: string; }
interface StockMovement {
  id: number;
  created_at: string;
  product_nom: string;
  type_mouvement: 'ENTREE' | 'SORTIE' | 'AJUSTEMENT';
  source_module?: string | null;
  reference_id?: number | null;
  motif?: string | null;
  user_nom?: string | null;
  location_nom?: string | null;
  quantite: number;
  unite?: string | null;
  stock_before?: number | null;
  stock_after_calculated?: number | null;
}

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
const formatStockQuantity = (quantity: number | null | undefined, unit?: string | null) =>
  `${Number(quantity || 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 })}${unit ? ` ${unit}` : ''}`;
const stockMovementSource = (source?: string | null) => ({
  ACHAT: 'Achat fournisseur',
  INVENTAIRE: 'Inventaire',
  MANUEL: 'Ajustement manuel',
  STOCK_MANUEL: 'Gestion de stock',
  RESTAURANT: 'Restaurant',
} as Record<string, string>)[String(source || '').toUpperCase()] || source || 'Mouvement de stock';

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
            <RestaurantActionButton onClick={onClose} className="text-muted hover:text-primary"><X size={18} /></RestaurantActionButton>
          </div>
          {children}
        </div>
      </div>,
      document.body
    );

// ==================== STOCK TAB ====================

export const StockTab: React.FC = () => {
  return (
    <div className="rounded-2xl w-full" style={{ backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)' }}>
      <div className="p-4">
        <h3 className="text-primary font-semibold flex items-center gap-2 mb-4">
          <Package size={18} className="text-accent" /> Gestion des Stocks — Restaurant
        </h3>
        <StockPanel />
      </div>
    </div>
  );
};

// ==================== PANEL STOCK ====================

const StockPanel: React.FC = () => {
  const { addNotification } = useHDA();
  const { showToast } = useToast();
  const [locations, setLocations] = useState<StockLocation[]>([]);
  const [selectedLoc, setSelectedLoc] = useState<number | null>(null);
  const [stockType, setStockType] = useState<'MATIERE_PREMIERE' | 'CONSOMMABLE' | 'MATERIEL'>('MATIERE_PREMIERE');
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [stocks, setStocks] = useState<StockItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stocksLoaded = useRef(false);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [histLoading, setHistLoading] = useState(false);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historySearch, setHistorySearch] = useState('');
  const [historyType, setHistoryType] = useState('');
  const [historyError, setHistoryError] = useState('');
  const [movementMotif, setMovementMotif] = useState('');

  const visibleLocations = useMemo(() => {
    const normalizeName = (name: string) => name.trim().toLocaleLowerCase('fr-FR');
    const primaryRestaurant = locations.find(
      (location) => location.id === 2 && normalizeName(location.nom) === 'restaurant'
    ) || locations.find((location) => normalizeName(location.nom) === 'restaurant');
    return locations.filter((location) => {
      const name = normalizeName(location.nom);
      if (name === 'salle de conférence') return true;
      return name === 'restaurant' && location.id === primaryRestaurant?.id;
    });
  }, [locations]);
  const isConferenceLocation = visibleLocations.some(
    (location) =>
      location.id === selectedLoc &&
      location.nom.trim().toLocaleLowerCase('fr-FR') === 'salle de conférence'
  );

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [editItem, setEditItem] = useState<StockItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StockItem | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [editLoading, setEditLoading] = useState(false);

  // Ajout produit
  const [categories, setCategories] = useState<Category[]>([]);
  const [subcategories, setSubcategories] = useState<Subcategory[]>([]);
  const [form, setForm] = useState({
    nom: '', category_id: '', subcategory_id: '', type_produit: 'MATIERE_PREMIERE', unite: '',
    uniteCustom: '', prix_achat: 0, prix_vente: 0, quantite: 0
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
        const restaurantLocation = loc.data.find(
          (location: StockLocation) => location.id === 2 && location.nom.trim().toLocaleLowerCase('fr-FR') === 'restaurant'
        ) || loc.data.find((location: StockLocation) => location.nom.toLowerCase().includes('restaurant'));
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
    if (stocksLoaded.current) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      if (stockType === 'MATERIEL') {
        const rows = await stockService.getWithProducts(selectedLoc);
        const locationName = locations.find((location) => location.id === selectedLoc)?.nom || '';
        setStocks(rows
          .filter((item) => item.type_produit === 'MATERIEL')
          .map((item) => ({
            id: item.id,
            product_id: item.product_id,
            location_id: item.location_id,
            quantite: Number(item.quantite),
            product_nom: item.product_nom,
            unite: item.product_unite || '',
            code: item.product_code || '',
            location_nom: locationName,
            type_produit: item.type_produit,
            prix_achat: item.prix_achat,
            prix_vente: item.prix_vente,
            category_id: item.category_id,
            subcategory_id: item.subcategory_id,
            category_nom: item.category_name || undefined,
          })));
      } else {
        const res = await restaurantService.getStocks({
          location_id: selectedLoc,
          type_produit: stockType,
        });
        if (res.success) setStocks(res.data);
        else setError('Erreur lors du chargement du stock');
      }
    } catch (err) {
      setError(getErrorMessage(err));
      console.error(err);
    } finally {
      stocksLoaded.current = true;
      setLoading(false);
      setRefreshing(false);
    }
  }, [locations, selectedLoc, stockType]);

  useEffect(() => { loadStocks(); }, [loadStocks]);

  const loadHistory = async (append = false) => {
    if (!selectedLoc) return;
    setHistLoading(true);
    setHistoryError('');
    try {
      const offset = append ? movements.length : 0;
      const res = await restaurantService.getStockMovements({
        location_id: selectedLoc,
        limit: 100,
        offset,
        q: historySearch.trim() || undefined,
        type: historyType || undefined,
        type_produit: stockType,
      });
      if (!res.success) throw new Error(res.message || 'Impossible de charger l’historique des mouvements.');
      setMovements(prev => append ? [...prev, ...res.data] : res.data);
      setHistoryTotal(Number(res.meta?.total ?? res.data.length));
      setShowHistory(true);
    } catch (err) {
      setHistoryError(getErrorMessage(err));
    } finally {
      setHistLoading(false);
    }
  };

  const quickAdjust = async (productId: number, delta: number) => {
    if (!selectedLoc) return;
    try {
      const res = await restaurantService.adjustStock({
        product_id: productId,
        location_id: selectedLoc,
        type_mouvement: delta > 0 ? 'ENTREE' : 'SORTIE',
        quantite: Math.abs(delta),
        source_module: 'INVENTAIRE',
        motif: 'Ajustement rapide du stock',
      });
      if (!res.success) throw new Error(res.message || 'Impossible de modifier le stock.');
      if (showHistory) await loadHistory();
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
      showToast(delta > 0 ? 'Entrée de stock enregistrée.' : 'Sortie de stock enregistrée.', 'success');
    } catch (e: any) {
      showToast(getErrorMessage(e), 'error');
    }
  };

  const handleAddProduct = async () => {
    if (!selectedLoc) return;
    const finalUnite = form.unite.trim();
    const stockItemLabel = stockType === 'CONSOMMABLE' ? 'article' : 'ingrédient';
    if (!form.nom.trim()) { setAddErr('Nom requis.'); showToast(`Le nom de ${stockItemLabel} est requis.`, 'error'); return; }
    if (!finalUnite) { setAddErr('Unité requise.'); showToast('L’unité est requise.', 'error'); return; }
    if (stockType === 'CONSOMMABLE' && form.prix_vente <= 0) { setAddErr('Prix de vente requis et supérieur à 0.'); showToast('Le prix de vente doit être supérieur à 0.', 'error'); return; }
    if (stockType !== 'CONSOMMABLE' && form.prix_achat <= 0) { setAddErr("Prix d'achat requis et supérieur à 0."); showToast("Le prix d'achat doit être supérieur à 0.", 'error'); return; }
    if (form.quantite <= 0) { setAddErr('Quantité initiale > 0.'); showToast('La quantité initiale doit être supérieure à 0.', 'error'); return; }
    setAddLoading(true); setAddErr('');
    try {
      const prodRes = await restaurantService.createProduct({
        nom: form.nom.trim(),
        unite: finalUnite,
        type_produit: stockType,
        prix_achat: stockType === 'CONSOMMABLE' ? 0 : form.prix_achat,
        prix_vente: stockType === 'CONSOMMABLE' ? form.prix_vente : 0,
      });
      if (!prodRes.data) throw new Error(prodRes.message || 'Erreur');
      const stockRes = await restaurantService.adjustStock({
        product_id: prodRes.data.id,
        location_id: selectedLoc,
        type_mouvement: 'ENTREE',
        quantite: form.quantite,
        source_module: 'INVENTAIRE',
        motif: movementMotif.trim() || 'Stock initial - création de l’ingrédient',
      });
      if (!stockRes.success) throw new Error(stockRes.message || 'Le produit a été créé, mais son stock n’a pas été mis à jour.');

      const totalCost = stockType === 'CONSOMMABLE' ? 0 : form.quantite * Number(form.prix_achat || 0);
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
      if (showHistory) await loadHistory();
      setShowAddModal(false);
      setForm({ nom: '', category_id: '', subcategory_id: '', type_produit: 'MATIERE_PREMIERE', unite: '', uniteCustom: '', prix_achat: 0, prix_vente: 0, quantite: 0 });
      notifyStockLevel(form.nom.trim(), form.quantite, finalUnite);
      addNotification('success', `Produit ${form.nom.trim()} ajouté avec succès`, 'Restaurant');
      showToast(`${stockType === 'CONSOMMABLE' ? 'Article dédié' : 'Ingrédient'} ajouté au stock avec succès.`, 'success');
    } catch (e: any) {
      setAddErr(getErrorMessage(e));
      showToast(getErrorMessage(e), 'error');
    }
    finally { setAddLoading(false); }
  };

  const openEdit = (item: StockItem) => {
    setEditItem(item);
    setMovementMotif('Ajustement manuel du stock');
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
        if (showHistory) await loadHistory();
        setShowDeleteModal(false);
        setDeleteTarget(null);
        addNotification(
          'success',
          res.data.deleted
            ? 'Produit et stocks supprimés définitivement'
            : 'Produit archivé car il est lié à un historique; son nom peut être ajouté de nouveau',
          'Restaurant'
        );
        showToast(res.data.deleted ? 'Produit et stocks supprimés.' : 'Produit archivé pour préserver l’historique.', 'success');
      } else {
        throw new Error(res.message || 'Impossible de supprimer le produit.');
      }
    } catch (e: any) {
      console.error('Delete error:', e);
      addNotification('error', e.message || 'Erreur lors de la suppression', 'Restaurant');
      showToast(getErrorMessage(e), 'error');
    } finally {
      setDeleteLoading(false);
    }
  };

  const currentUser = AuthService.getCurrentUser();
  const userCanManageStock = ['admin', 'manager', 'stock_manager'].includes(String(currentUser?.role || '').toLowerCase());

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
    prixUnitaire: stockType === 'CONSOMMABLE' ? item.prix_vente : item.prix_achat ?? item.prix_vente,
    seuilMinimum: 5,
  }));

  const totalValue = enrichedStocks.reduce((sum, i) => sum + (Number(i.quantite) * Number(i.prixUnitaire || 0)), 0);
  const alerts = enrichedStocks.filter(i => i.status !== 'disponible').length;

  const stockTypeLabel = stockType === 'MATERIEL'
    ? 'Matériel'
    : stockType === 'CONSOMMABLE'
      ? 'Accompagnement / supplément'
      : 'Ingrédient';

  const baseColumns = [
    {
      key: 'product_nom', label: stockTypeLabel, render: (item: any) => (
        <div>
          <p className="text-white font-medium">{item.product_nom}</p>
          <p className="text-emerald-400 text-xs font-semibold">
            Stock disponible : {Number(item.quantite ?? 0).toLocaleString('fr-FR')} {item.unite || ''}
          </p>
      <p className="text-slate-500 text-xs">
        {stockTypeLabel} • {item.location_nom}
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
      key: 'prix_achat', label: stockType === 'CONSOMMABLE' ? 'Prix de vente' : 'Prix achat', render: (item: any) => (
        <span className="text-white">{item.prixUnitaire == null ? 'Non renseigné' : formatCurrency(item.prixUnitaire)}</span>
      )
    },
    {
      key: 'valeur', label: 'Valeur', render: (item: any) => (
        <span className="text-accent font-semibold">{item.prixUnitaire == null ? '—' : formatCurrency(Number(item.quantite) * item.prixUnitaire)}</span>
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

  const columns = userCanManageStock ? [
    ...baseColumns,
    {
      key: 'actions', label: '', render: (item: any) => (
        <div className="flex gap-2">
        <RestaurantActionButton onClick={() => openEdit(item)} className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-400 hover:text-white transition-all" title={`Modifier ${stockTypeLabel.toLocaleLowerCase('fr-FR')}`}>
          <Edit2 size={14} />
        </RestaurantActionButton>
        <RestaurantActionButton onClick={() => { setDeleteTarget(item); setShowDeleteModal(true); }} className="w-8 h-8 rounded-lg bg-red-500/10 hover:bg-red-500/20 flex items-center justify-center text-red-400 transition-all" title="Supprimer l'article">
          <Trash2 size={14} />
        </RestaurantActionButton>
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
              { label: stockType === 'MATERIEL' ? 'Matériels' : stockType === 'CONSOMMABLE' ? 'Accompagnements et suppléments' : 'Ingrédients', value: enrichedStocks.length, color: 'text-white', sub: 'articles en stock' },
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
            <div className="flex flex-wrap items-end justify-between gap-4 px-6 py-4 border-b border-slate-800/50">
              <div className="flex w-full flex-wrap items-end gap-3 xl:w-auto">
                <label className="flex shrink-0 flex-col gap-1">
                  <span className="text-xs text-slate-400">Emplacement</span>
                  <select
                    value={selectedLoc || ''}
                    onChange={e => {
                      const locationId = Number(e.target.value);
                      setSelectedLoc(locationId);
                      const location = visibleLocations.find((item) => item.id === locationId);
                      if (location?.nom.trim().toLocaleLowerCase('fr-FR') === 'salle de conférence') {
                        setStockType('MATERIEL');
                        setShowHistory(false);
                      }
                    }}
                    className="h-9 max-w-full px-3 bg-slate-800 border border-slate-700/50 rounded-xl text-slate-300 text-sm focus:outline-none"
                  >
                    {visibleLocations.map(l => <option key={l.id} value={l.id}>{l.nom}</option>)}
                  </select>
                </label>
                <label className="flex shrink-0 flex-col gap-1">
                  <span className="text-xs text-slate-400">Type de stock</span>
                  <select
                    value={stockType}
                    onChange={e => {
                      const value = e.target.value;
                      if (value === 'MATIERE_PREMIERE' || value === 'CONSOMMABLE' || value === 'MATERIEL') {
                        setStockType(value);
                        setShowHistory(false);
                      }
                    }}
                    className="h-9 max-w-full px-3 bg-slate-800 border border-slate-700/50 rounded-xl text-slate-300 text-sm focus:outline-none"
                  >
                    <option value="MATIERE_PREMIERE" disabled={isConferenceLocation}>Ingrédients</option>
                    <option value="CONSOMMABLE" disabled={isConferenceLocation}>Accompagnements / suppléments</option>
                    <option value="MATERIEL">Matériel / divers</option>
                  </select>
                </label>
              </div>
              <div className="flex w-full min-w-0 flex-wrap items-end gap-3 xl:w-auto xl:flex-1 xl:justify-end">
                <label className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-none">
                  <span className="text-xs text-slate-400">Recherche</span>
                  <span className="relative">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                    <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Nom du produit" className="w-full sm:w-48 h-9 pl-9 pr-3 bg-slate-800 border border-slate-700/50 rounded-xl text-slate-300 placeholder-slate-500 text-sm focus:outline-none focus:border-[var(--color-accent)]" />
                  </span>
                </label>
                <label className="flex shrink-0 flex-col gap-1">
                  <span className="text-xs text-slate-400">État du stock</span>
                  <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} className="h-9 max-w-full px-3 bg-slate-800 border border-slate-700/50 rounded-xl text-slate-300 text-sm focus:outline-none">
                    <option value="all">Tous</option>
                    <option value="disponible">Disponible</option>
                    <option value="faible">Faible</option>
                    <option value="epuise">Épuisé</option>
                  </select>
                </label>
                <RestaurantActionButton onClick={loadStocks} className="h-9 shrink-0 px-3 bg-slate-800 border border-slate-700/50 rounded-xl text-slate-400 hover:text-white transition-all" title={refreshing ? 'Actualisation du stock…' : 'Actualiser le stock'}>
                  <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
                </RestaurantActionButton>
                {(stockType === 'MATIERE_PREMIERE' || stockType === 'CONSOMMABLE') && (
                  <RestaurantActionButton onClick={() => void loadHistory()} className="h-9 shrink-0 whitespace-nowrap px-3 bg-slate-800 border border-slate-700/50 rounded-xl text-slate-400 hover:text-white transition-all flex items-center gap-2">
                    <History size={14} /> Historique
                  </RestaurantActionButton>
                )}
                {userCanManageStock && (stockType === 'MATIERE_PREMIERE' || stockType === 'CONSOMMABLE') && (
                  <RestaurantActionButton styled icon={<Plus size={16} />} onClick={() => { setAddErr(''); setMovementMotif(`Stock initial - création ${stockType === 'CONSOMMABLE' ? 'de l’article' : 'de l’ingrédient'}`); setShowAddModal(true); }} className="shrink-0 whitespace-nowrap">
                    Ajouter
                  </RestaurantActionButton>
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
            <ModalShell title={`Ajouter ${stockType === 'CONSOMMABLE' ? 'un accompagnement / supplément' : 'un ingrédient'}`} onClose={() => { setShowAddModal(false); setForm({ nom: '', category_id: '', subcategory_id: '', type_produit: 'MATIERE_PREMIERE', unite: '', uniteCustom: '', prix_achat: 0, prix_vente: 0, quantite: 0 }); }}>
              <div className="space-y-4">
                <Input label={stockType === 'CONSOMMABLE' ? 'Libellé de l’accompagnement / supplément' : 'Nom de l’ingrédient'} value={form.nom} onChange={e => setForm({ ...form, nom: e.target.value })} placeholder={stockType === 'CONSOMMABLE' ? 'Ex. Portion de frites, sauce' : 'Ex: Farine, sel, poulet'} required className="!text-black" />
                <Input
                  label={stockType === 'CONSOMMABLE' ? 'Prix de vente unitaire (MGA)' : "Prix d'achat (MGA)"}
                  type="number"
                  min="0.01"
                  step="100"
                  value={stockType === 'CONSOMMABLE' ? form.prix_vente : form.prix_achat}
                  onChange={e => setForm({
                    ...form,
                    ...(stockType === 'CONSOMMABLE'
                      ? { prix_vente: Number(e.target.value) }
                      : { prix_achat: Number(e.target.value) }),
                  })}
                  required
                  className="!text-black"
                />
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
                  <Input label="Motif de l’entrée de stock" value={movementMotif} onChange={e => setMovementMotif(e.target.value)} placeholder="Ex. Stock initial, livraison fournisseur..." className="!text-black" />
                {addErr && <p className="text-red-400 text-sm">{addErr}</p>}
                <div className="flex gap-3 pt-2">
                  <RestaurantActionButton
                    onClick={() => { setShowAddModal(false); setForm({ nom: '', category_id: '', subcategory_id: '', type_produit: 'MATIERE_PREMIERE', unite: '', uniteCustom: '', prix_achat: 0, prix_vente: 0, quantite: 0 }); }}
                    className="flex-1 h-10 px-4 rounded-xl text-sm font-medium transition-all bg-red-500 text-white hover:bg-red-400"
                  >
                    Annuler
                  </RestaurantActionButton>
                  <RestaurantActionButton styled onClick={handleAddProduct} className="flex-1" disabled={addLoading}>{addLoading ? 'Ajout...' : 'Ajouter'}</RestaurantActionButton>
                </div>
              </div>
            </ModalShell>
          )}

          {/* Edit Stock Modal */}
          <Modal isOpen={showEditModal} onClose={() => { setShowEditModal(false); setEditItem(null); }} title={`Modifier ${stockTypeLabel.toLocaleLowerCase('fr-FR')} et son stock`}>
            <div className="space-y-4">
              <Input label="Nom du produit" value={form.nom} onChange={e => setForm({ ...form, nom: e.target.value })} />
              {stockType === 'MATIERE_PREMIERE' && (
                <Input label="Prix d'achat (MGA)" type="number" step="100" value={form.prix_achat} onChange={e => setForm({ ...form, prix_achat: Number(e.target.value) })} />
              )}
              {stockType === 'CONSOMMABLE' && (
                <Input label="Prix de vente unitaire (MGA)" type="number" min="0.01" step="100" value={form.prix_vente} onChange={e => setForm({ ...form, prix_vente: Number(e.target.value) })} />
              )}
              <div className="grid grid-cols-2 gap-4">
                <Input label="Quantité" type="number" value={form.quantite} onChange={e => setForm({ ...form, quantite: Number(e.target.value) })} />
                <Input label="Unité" value={form.unite} onChange={e => setForm({ ...form, unite: e.target.value })} placeholder="kg, pièce, l..." />
              </div>
              <Input label="Motif de l’ajustement" value={movementMotif} onChange={e => setMovementMotif(e.target.value)} placeholder="Ex. Correction après inventaire" />
              <div className="flex gap-3 pt-2">
                <RestaurantActionButton
                  onClick={() => { setShowEditModal(false); setEditItem(null); }}
                  className="flex-1 h-10 px-4 rounded-xl text-sm font-medium transition-all bg-red-500 text-white hover:bg-red-400"
                  disabled={editLoading}
                >
                  Annuler
                </RestaurantActionButton>
                <RestaurantActionButton styled onClick={async () => {
                  if (!editItem || !selectedLoc) return;
                  setEditLoading(true);
                  try {
                    const productUpdate: { nom: string; unite: string; prix_achat?: number; prix_vente?: number } = {
                      nom: form.nom,
                      unite: form.unite,
                    };
                    if (stockType === 'MATIERE_PREMIERE') {
                      productUpdate.prix_achat = form.prix_achat;
                      productUpdate.prix_vente = form.prix_vente;
                    } else if (stockType === 'CONSOMMABLE') {
                      if (form.prix_vente <= 0) throw new Error('Le prix de vente doit être supérieur à 0.');
                      productUpdate.prix_vente = form.prix_vente;
                    }
                    await restaurantService.updateProduct(editItem.product_id, productUpdate);

                    const delta = form.quantite - Number(editItem.quantite);
                    if (delta !== 0) {
                      await restaurantService.adjustStock({
                        product_id: editItem.product_id,
                        location_id: selectedLoc,
                        type_mouvement: delta > 0 ? 'ENTREE' : 'SORTIE',
                        quantite: Math.abs(delta),
                        source_module: 'INVENTAIRE',
                        motif: movementMotif.trim() || 'Ajustement manuel du stock',
                      });
                    }
                    await loadStocks();
                    if (showHistory) await loadHistory();
                    setShowEditModal(false);
                    setEditItem(null);
                    notifyStockLevel(form.nom, form.quantite, form.unite);
                    addNotification('success', 'Article de stock mis à jour', 'Restaurant');
                    showToast('Article de stock mis à jour avec succès.', 'success');
                  } catch (e: any) {
                    const message = getErrorMessage(e);
                    setError(message);
                    showToast(message, 'error');
                  } finally {
                    setEditLoading(false);
                  }
                }} className="flex-1" disabled={editLoading}>
                  {editLoading ? 'Mise à jour...' : 'Mettre à jour'}
                </RestaurantActionButton>
              </div>
            </div>
          </Modal>

          {/* Delete Modal */}
          {showDeleteModal && deleteTarget && (
            <ModalShell title="Confirmer la suppression" onClose={() => setShowDeleteModal(false)}>
              <div className="space-y-3">
                <p className="text-sm text-slate-300">Êtes-vous sûr de vouloir supprimer <span className="text-white font-medium">{deleteTarget.product_nom}</span> et ses stocks ? Si ce produit est lié à un historique, il sera archivé pour préserver ces données.</p>
                <div className="flex gap-2 justify-end pt-1">
                  <RestaurantActionButton
                    className="px-4 py-2 rounded-lg text-sm font-medium transition-all bg-slate-800 text-slate-300 hover:bg-slate-700"
                    onClick={() => setShowDeleteModal(false)}
                  >
                    Annuler
                  </RestaurantActionButton>
                  <RestaurantActionButton
                    className="px-4 py-2 rounded-lg text-sm font-medium transition-all bg-red-500 text-white hover:bg-red-400"
                    onClick={handleDeleteStock}
                    disabled={deleteLoading}
                  >
                    {deleteLoading ? 'Suppression...' : 'Supprimer'}
                  </RestaurantActionButton>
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
                  Historique des mouvements ({historyTotal})
                </h3>
                <RestaurantActionButton onClick={() => setShowHistory(false)} className="text-slate-400 hover:text-white text-sm">Fermer</RestaurantActionButton>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 p-4 border-b border-slate-800/50">
                <input
                  value={historySearch}
                  onChange={e => setHistorySearch(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') void loadHistory(); }}
                  placeholder="Filtrer par ingrédient..."
                  className="h-9 flex-1 px-3 bg-slate-800 border border-slate-700/50 rounded-xl text-slate-300 text-sm"
                />
                <select value={historyType} onChange={e => setHistoryType(e.target.value)} className="h-9 px-3 bg-slate-800 border border-slate-700/50 rounded-xl text-slate-300 text-sm">
                  <option value="">Tous les mouvements</option>
                  <option value="ENTREE">Entrées</option>
                  <option value="SORTIE">Sorties</option>
                </select>
                <RestaurantActionButton onClick={() => void loadHistory()} className="h-9 px-4 bg-slate-800 rounded-xl text-slate-300 text-sm">
                  Filtrer
                </RestaurantActionButton>
              </div>
              {historyError && <p className="m-4 p-3 rounded-lg bg-red-500/10 text-red-400 text-sm">{historyError}</p>}
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-slate-500 border-b border-slate-800/50">
                      <th className="text-left p-4">Date</th>
                      <th className="text-left p-4">{stockTypeLabel}</th>
                      <th className="text-left p-4">Mouvement</th>
                      <th className="text-left p-4">Motif / référence</th>
                      <th className="text-left p-4">Effectué par</th>
                      <th className="text-right p-4">Avant</th>
                      <th className="text-right p-4">Variation</th>
                      <th className="text-right p-4">Après</th>
                    </tr>
                  </thead>
                  <tbody>
                    {movements.map(m => (
                      <tr key={m.id} className="border-b border-slate-800/30 hover:bg-slate-800/30">
                        <td className="p-4 text-slate-300 whitespace-nowrap">{m.created_at ? new Date(m.created_at).toLocaleString('fr-FR') : '—'}</td>
                        <td className="p-4 text-white font-medium">{m.product_nom}<span className="block text-xs text-slate-500">{m.location_nom || ''}</span></td>
                        <td className="p-4">
                          <span className={`px-2 py-1 rounded text-xs font-medium ${m.type_mouvement === 'ENTREE' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-red-500/20 text-red-400'}`}>
                            {m.type_mouvement === 'ENTREE' ? 'Entrée' : m.type_mouvement === 'SORTIE' ? 'Sortie' : 'Ajustement'}
                          </span>
                        </td>
                        <td className="p-4 text-slate-300 min-w-56">
                          <span>{m.motif || stockMovementSource(m.source_module)}</span>
                          <span className="block text-xs text-slate-500">
                            {stockMovementSource(m.source_module)}{m.reference_id ? ` • Réf. #${m.reference_id}` : ''}
                          </span>
                        </td>
                        <td className="p-4 text-slate-400">{m.user_nom || 'Système'}</td>
                        <td className="p-4 text-right text-slate-300 whitespace-nowrap">{formatStockQuantity(m.stock_before, m.unite)}</td>
                        <td className={`p-4 text-right font-medium whitespace-nowrap ${m.type_mouvement === 'ENTREE' ? 'text-emerald-400' : 'text-red-400'}`}>
                          {m.type_mouvement === 'SORTIE' ? '−' : '+'}{formatStockQuantity(m.quantite, m.unite)}
                        </td>
                        <td className="p-4 text-right text-white font-medium whitespace-nowrap">{formatStockQuantity(m.stock_after_calculated, m.unite)}</td>
                      </tr>
                    ))}
                    {histLoading && (
                      <tr><td colSpan={8} className="p-8 text-center text-slate-400">Chargement des mouvements...</td></tr>
                    )}
                    {!histLoading && movements.length === 0 && (
                      <tr><td colSpan={8} className="p-8 text-center text-slate-500">Aucun mouvement de stock</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              {movements.length < historyTotal && (
                <div className="p-4 text-center">
                  <RestaurantActionButton disabled={histLoading} onClick={() => void loadHistory(true)} className="px-4 py-2 bg-slate-800 rounded-xl text-slate-300 text-sm disabled:opacity-50">
                    {histLoading ? 'Chargement...' : `Charger la suite (${movements.length}/${historyTotal})`}
                  </RestaurantActionButton>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </>
  );
};

