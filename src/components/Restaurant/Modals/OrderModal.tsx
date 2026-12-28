import { RestaurantActionButton } from '../RestaurantActionButton';
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Modal, Input, Select } from '../../UI';
import { formatCurrency } from '../../../utils/data';
import { Plus, Search, XCircle } from 'lucide-react';
import type { TableRestaurant, Product, Client, Category } from '../types';
import { useToast } from '../../../context/ToastContext';
import { NumericInput } from '../../ui/NumericInput';

const COOKING_LEVELS = ['Bleu', 'Saignant', 'Saignant Plus', 'À point', 'À point Plus', 'Bien cuit'];
type SelectedItem = { product_id: number; nom: string; quantite: number; prix: number; cuisson?: string; offert: boolean };
interface OrderModalProps { isOpen: boolean; onClose: () => void; tables: TableRestaurant[]; products: Product[]; categories: Category[]; clients: Client[]; onSubmit: (data: any) => void | Promise<void>; onNewClient: () => void; orderToEdit?: any; initialTableId?: string; initialLocation?: string; }

export const OrderModal: React.FC<OrderModalProps> = ({ isOpen, onClose, tables, products, categories, clients, onSubmit, onNewClient, orderToEdit, initialTableId, initialLocation }) => {
  const { showToast } = useToast();
  const [table, setTable] = useState('');
  const [client, setClient] = useState('');
  const [nombrePersonnes, setNombrePersonnes] = useState('1');
  const [moyenPaiement, setMoyenPaiement] = useState('ESPECES');
  const [specialPersonName, setSpecialPersonName] = useState('');
  const [notes, setNotes] = useState('');
  const [selectedItems, setSelectedItems] = useState<SelectedItem[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [menuCategory, setMenuCategory] = useState('Toutes');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showCookingModal, setShowCookingModal] = useState(false);
  const [selectedProductForCooking, setSelectedProductForCooking] = useState<Product | null>(null);
  useEffect(() => {
    const items = orderToEdit?.items || [];
    setTable(String(orderToEdit?.table_id || orderToEdit?.table?.id || initialTableId || ''));
    setClient(String(orderToEdit?.client_id || orderToEdit?.client?.id || ''));
    setNombrePersonnes(String(orderToEdit?.nombre_personnes || 1));
    setMoyenPaiement(orderToEdit?.moyen_paiement || 'ESPECES');
    setSpecialPersonName(orderToEdit?.special_person_name || '');
    setNotes(orderToEdit?.notes || '');
    setSelectedItems(items.map((item: any) => {
      const product = products.find((candidate) => candidate.id === Number(item.product_id));
      return {
        product_id: Number(item.product_id),
        nom: item.product_nom || item.product?.nom || product?.nom || `Produit #${item.product_id}`,
        quantite: Number(item.quantite) || 1,
        prix: Boolean(item.offert)
          ? Number(product?.prix_vente ?? item.prix_unitaire ?? item.prix) || 0
          : Number(item.prix_unitaire ?? item.prix) || Number(product?.prix_vente) || 0,
        cuisson: item.cuisson,
        offert: Boolean(item.offert),
      };
    }));
    setSearchTerm(''); setMenuCategory('Toutes'); setFeedback(null);
  }, [isOpen, orderToEdit, products, initialTableId, initialLocation]);

  const resetModal = () => { setTable(''); setClient(''); setNombrePersonnes('1'); setMoyenPaiement('ESPECES'); setSpecialPersonName(''); setNotes(''); setSelectedItems([]); setSearchTerm(''); setMenuCategory('Toutes'); setFeedback(null); setShowCookingModal(false); setSelectedProductForCooking(null); };
  const handleClose = () => { resetModal(); onClose(); };
  const addProductToOrder = (product: Product, cuisson?: string) => setSelectedItems((previous) => {
    const existing = previous.find((item) => item.product_id === product.id && item.cuisson === cuisson && !item.offert);
    if (existing) return previous.map((item) => item === existing ? { ...item, quantite: item.quantite + 1 } : item);
    return [...previous, { product_id: product.id, nom: product.nom, quantite: 1, prix: product.prix_vente, cuisson, offert: false }];
  });
  const handleAddItem = (product: Product) => {
    if (product.nom.toLowerCase().includes('zébu') || product.nom.toLowerCase().includes('zebu')) { setSelectedProductForCooking(product); setShowCookingModal(true); return; }
    addProductToOrder(product);
  };
  const handleUpdateItemQuantity = (index: number, delta: number) => setSelectedItems((previous) => previous.flatMap((item, itemIndex) => { if (itemIndex !== index) return [item]; const quantity = item.quantite + delta; return quantity > 0 ? [{ ...item, quantite: quantity }] : []; }));
  const handleSetItemQuantity = (index: number, value: number) => setSelectedItems((previous) => previous.map((item, itemIndex) => itemIndex === index ? { ...item, quantite: Number.isFinite(value) ? Math.max(1, Math.floor(value)) : 1 } : item));
  const isAccompaniment = (productId: number) => {
    const product = products.find((candidate) => candidate.id === productId);
    const category = categories.find((candidate) => candidate.id === product?.category_id);
    const categoryName = category?.nom.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleLowerCase('fr-FR');
    return categoryName === 'accompagnement' || categoryName === 'accompagnements';
  };
  const total = selectedItems.reduce((sum, item) => sum + item.quantite * (item.offert ? 0 : item.prix), 0);
  const menuItems = products.filter((product) => product.type_produit === 'PRODUIT_FINI' && product.actif && (menuCategory === 'Toutes' || categories.find((category) => category.id === product.category_id)?.nom === menuCategory) && (!searchTerm.trim() || product.nom.toLowerCase().includes(searchTerm.trim().toLowerCase())));
  const locationLabel = initialLocation;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSubmitting) return;
    if (!table || selectedItems.length === 0) { setFeedback('Sélectionnez une table et au moins un article.'); return; }
    if (initialLocation && !specialPersonName.trim()) { setFeedback('Saisissez le nom de la personne avant de créer la commande.'); return; }
    setIsSubmitting(true);
    try {
      await onSubmit({
        ...(orderToEdit ? { id: orderToEdit.id } : {}),
        table_id: Number(table),
        client_id: client ? Number(client) : 0,
        special_person_name: specialPersonName.trim() || undefined,
        location_type: initialLocation,
        nombre_personnes: Number(nombrePersonnes) || 1,
        moyen_paiement: moyenPaiement,
        notes,
        montant_total: total,
        items: selectedItems.map((item) => ({
          product_id: item.product_id,
          quantite: item.quantite,
          prix_unitaire: item.offert ? 0 : item.prix,
          offert: item.offert,
          cuisson: item.cuisson,
        })),
      });
      handleClose();
    } catch (error) {
      console.error('Erreur modification commande restaurant:', error);
      const serverMessage = axios.isAxiosError(error) ? (error.response?.data?.message || error.response?.data?.error?.message || error.response?.data?.error) : undefined;
      const message = typeof serverMessage === 'string' && serverMessage.trim() ? serverMessage : 'La commande n’a pas pu être enregistrée. Vérifiez les données puis réessayez.';
      setFeedback(message);
      showToast(message, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return <Modal isOpen={isOpen} onClose={handleClose} title={<span style={{ fontSize: '20px', fontWeight: 700 }}>{orderToEdit ? 'Modifier la commande · Restaurant' : 'Nouvelle commande · Restaurant'}</span>} headerExtra={locationLabel && <span className="restaurant-location-led mr-6">{locationLabel}</span>} size="full">
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <section className="min-w-0 rounded-xl border border-base bg-surface p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="text-lg font-semibold text-primary">Menu du restaurant</h2><p className="text-sm text-muted">Choisissez les articles pour la commande.</p></div>
            <label className="flex w-full items-center gap-2 rounded-lg border border-base bg-surface-2 px-3 sm:max-w-xs"><Search size={16} className="shrink-0 text-muted" /><Input value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} placeholder="Rechercher un article…" aria-label="Rechercher un article" className="w-full border-0 bg-transparent px-0 text-sm" /></label>
          </div>
          <div className="mb-4 flex gap-2 overflow-x-auto pb-1">{['Toutes', ...categories.map((category) => category.nom)].map((category) => <RestaurantActionButton key={category} type="button" onClick={() => setMenuCategory(category)} className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-medium ${menuCategory === category ? 'bg-accent text-black' : 'border border-base text-secondary hover:bg-surface-2'}`}>{category}</RestaurantActionButton>)}</div>
          {menuItems.length === 0 ? <div className="rounded-lg border border-dashed border-base py-12 text-center text-sm text-muted">Aucun article disponible.</div> : <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-3">
            {menuItems.map((product) => {
              const isAccompanimentCategory = isAccompaniment(product.id);
              return <article key={product.id} className="flex min-h-[112px] items-center justify-between gap-3 rounded-lg border border-base bg-surface-2 p-3 transition hover:border-accent/50">
              <div className="min-w-0"><p className="truncate font-medium text-primary">{product.nom}</p><p className="mt-1 text-sm font-semibold text-accent">{formatCurrency(product.prix_vente)}</p>
                {isAccompanimentCategory && <p className="mt-1 text-xs text-muted">Ajouté comme supplément payant ; possibilité de l’offrir.</p>}
              </div>
              <RestaurantActionButton type="button" onClick={() => handleAddItem(product)} aria-label={`Ajouter ${product.nom}`} title="Ajouter à la commande" className="shrink-0 rounded-lg bg-accent p-2 text-black hover:bg-accent-2"><Plus size={18} /></RestaurantActionButton>
            </article>;
            })}
          </div>}
        </section>
        <aside className="space-y-4 xl:sticky xl:top-2 xl:max-h-[calc(100dvh-12rem)] xl:overflow-y-auto xl:overscroll-contain">
          <section className="rounded-xl border border-base bg-surface p-4 pb-20 sm:p-5 sm:pb-20">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div><h2 className="text-lg font-semibold text-primary">Ticket de commande</h2><p className="text-sm text-muted">{selectedItems.length} article{selectedItems.length > 1 ? 's' : ''}</p></div>
              <span className="rounded-full bg-accent/10 p-2 text-accent"><Plus size={18} /></span>
            </div>
            <div className="mb-4 grid grid-cols-2 gap-3"><Input label="Personnes" type="number" min="1" value={nombrePersonnes} onChange={(event) => setNombrePersonnes(event.target.value)} /><Select label="Paiement prévu" value={moyenPaiement} onChange={(event) => setMoyenPaiement(event.target.value)} options={[{ value: 'ESPECES', label: 'Espèces' }, { value: 'CREDIT', label: 'Crédit' }, { value: 'TPE', label: 'TPE' }, { value: 'CHEQUE', label: 'Chèque' }, { value: 'ORANGE_MONEY', label: 'Orange Money' }, { value: 'MVOLA', label: 'MVola' }, { value: 'GRATUIT', label: 'Gratuit' }]} /></div>
            {initialLocation && <div className="mb-4"><Input label="Nom de la personne" value={specialPersonName} onChange={(event) => setSpecialPersonName(event.target.value)} placeholder={initialLocation === 'Chambre' ? 'Nom du client' : 'Nom de la personne'} /></div>}
            <div className="max-h-[min(42dvh,360px)] min-h-0 space-y-2 overflow-y-auto overscroll-contain pr-1">
              {selectedItems.length === 0 ? <p className="rounded-lg border border-dashed border-base py-8 text-center text-sm text-muted">Votre ticket est vide. Ajoutez des articles du menu.</p> : selectedItems.map((item, index) => {
                const isAccompanimentCategory = isAccompaniment(item.product_id);
                const itemTotal = item.quantite * (item.offert ? 0 : item.prix);
                return <div key={`${item.product_id}-${index}`} className="rounded-lg border border-base bg-surface-2 p-3">
                  <div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="truncate text-sm font-medium text-primary">{item.nom}</p>{item.cuisson && <p className="text-xs text-muted">Cuisson : {item.cuisson}</p>}
                    {isAccompanimentCategory && <p className="mt-1 text-xs font-medium text-accent">{item.offert ? 'Accompagnement offert' : 'Supplément à payer'}</p>}
                  </div><RestaurantActionButton type="button" aria-label={`Retirer ${item.nom}`} onClick={() => setSelectedItems((previous) => previous.filter((_, itemIndex) => itemIndex !== index))} className="text-muted hover:text-red-400"><XCircle size={16} /></RestaurantActionButton></div>
                  <div className="mt-2 flex items-center justify-between gap-2"><div className="flex items-center gap-2 rounded-lg border border-base bg-surface px-2 py-1"><RestaurantActionButton type="button" onClick={() => handleUpdateItemQuantity(index, -1)} aria-label="Diminuer" className="px-1 text-secondary hover:text-primary">−</RestaurantActionButton><NumericInput min="1" step="1" value={item.quantite} onChange={(event) => handleSetItemQuantity(index, Number(event.target.value))} className="w-10 bg-transparent text-center text-sm text-primary outline-none" /><RestaurantActionButton type="button" onClick={() => handleUpdateItemQuantity(index, 1)} aria-label="Augmenter" className="px-1 text-secondary hover:text-primary">+</RestaurantActionButton></div>
                    <div className="flex items-center gap-2">
                      {isAccompanimentCategory && <RestaurantActionButton type="button" onClick={() => setSelectedItems((previous) => previous.map((selectedItem, itemIndex) => itemIndex === index ? { ...selectedItem, offert: !selectedItem.offert } : selectedItem))} className="rounded-lg border border-accent px-2 py-1 text-xs font-semibold text-accent hover:bg-accent/10">{item.offert ? 'Rendre payant' : 'Offrir'}</RestaurantActionButton>}
                      <span className="text-sm font-semibold text-accent">{formatCurrency(itemTotal)}</span>
                    </div>
                  </div>
                </div>;
              })}
            </div>
            <div className="mt-4 border-t border-base pt-3"><label className="mb-1 block text-sm font-medium text-secondary">Informations complémentaires</label><textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Ex. Allergie aux noix, sans sauce…" className="h-20 w-full resize-none rounded-lg border border-base bg-surface-2 px-3 py-2 text-sm text-primary outline-none focus:border-accent" /></div>
            <div className="mt-4 flex items-center justify-between border-t border-base pt-4"><span className="font-semibold text-primary">Total</span><span className="text-lg font-bold text-accent">{formatCurrency(total)}</span></div>
          </section>
          <div className="sticky bottom-0 z-20 flex gap-3 border-t border-base bg-surface p-2"><RestaurantActionButton styled variant="secondary" type="button" onClick={handleClose} className="flex-1" disabled={isSubmitting}>Annuler</RestaurantActionButton><RestaurantActionButton styled type="submit" className="flex-1" disabled={selectedItems.length === 0 || isSubmitting}>{isSubmitting ? 'Enregistrement…' : orderToEdit ? 'Enregistrer' : 'Créer la commande'}</RestaurantActionButton></div>
        </aside>
      </div>
    </form>
    <Modal isOpen={Boolean(feedback)} onClose={() => setFeedback(null)} size="sm" title="Erreur de commande">
      <div className="space-y-4">
        <p className="text-sm text-secondary">{feedback}</p>
        <RestaurantActionButton styled type="button" onClick={() => setFeedback(null)} className="w-full">Compris</RestaurantActionButton>
      </div>
    </Modal>
    {showCookingModal && selectedProductForCooking && <Modal isOpen={showCookingModal} onClose={() => setShowCookingModal(false)} size="md" title="Niveau de cuisson"><div className="space-y-3"><p className="text-sm text-secondary">Sélectionnez le niveau de cuisson pour <strong>{selectedProductForCooking.nom}</strong>:</p><div className="grid grid-cols-2 gap-2">{COOKING_LEVELS.map((level) => <RestaurantActionButton key={level} type="button" onClick={() => { addProductToOrder(selectedProductForCooking, level); setShowCookingModal(false); setSelectedProductForCooking(null); }} className="rounded-lg border border-border bg-surface-2 px-3 py-2 text-xs font-semibold text-primary hover:bg-accent hover:text-black">{level}</RestaurantActionButton>)}</div><RestaurantActionButton styled type="button" variant="secondary" onClick={() => setShowCookingModal(false)} className="mt-2 w-full">Annuler</RestaurantActionButton></div></Modal>}
  </Modal>;
};
