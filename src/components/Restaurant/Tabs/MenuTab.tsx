// src/components/Restaurant/Tabs/MenuTab.tsx
import React, { useState, useEffect } from 'react';
import { Badge, Button, Input, Modal } from '../../UI';
import { formatCurrency } from '../../../utils/data';
import { Plus, Edit, Trash2, Search, UtensilsCrossed, Eye, X, Loader2, Package } from 'lucide-react';
import { getRestaurantProductColors } from '../../../utils/restaurantProductColors';
import type { Product, Category } from '../types';
import * as restaurantService from '../../../services/restaurantService';

interface MenuTabProps {
  products: Product[];
  categories: Category[];
  userIsAdmin: boolean;
  onAddProduct: () => void;
  onEditProduct: (product: Product) => void;
  onDeleteProduct: (id: number) => void;
  onUpdateStock: (productId: number, quantity: number) => Promise<void>;
}

export const MenuTab: React.FC<MenuTabProps> = ({
  products,
  categories,
  userIsAdmin,
  onAddProduct,
  onEditProduct,
  onDeleteProduct,
  onUpdateStock,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<number | 'tous'>('tous');
  const [searchTerm, setSearchTerm] = useState('');
  const [productColors, setProductColors] = useState<Record<string, string>>({});
  const [showIngredientsModal, setShowIngredientsModal] = useState(false);
  const [selectedProductIngredients, setSelectedProductIngredients] = useState<any[]>([]);
  const [ingredientsLoading, setIngredientsLoading] = useState(false);
  const [ingredientsError, setIngredientsError] = useState<string | null>(null);
  const [stockProduct, setStockProduct] = useState<Product | null>(null);
  const [stockQuantity, setStockQuantity] = useState('0');
  const [stockSaving, setStockSaving] = useState(false);
  const [stockError, setStockError] = useState<string | null>(null);

  const saveStock = async (event: React.FormEvent) => {
    event.preventDefault();
    const quantity = Number(stockQuantity);
    if (!stockProduct || !Number.isFinite(quantity) || quantity < 0) {
      setStockError('Saisissez une quantité valide supérieure ou égale à zéro.');
      return;
    }
    setStockSaving(true);
    setStockError(null);
    try {
      await onUpdateStock(stockProduct.id, quantity);
      setStockProduct(null);
    } catch (error) {
      setStockError(error instanceof Error ? error.message : 'Impossible de modifier le stock.');
    } finally {
      setStockSaving(false);
    }
  };

  // Charger les couleurs du localStorage au chargement et à chaque modification
  useEffect(() => {
    const loadColors = () => {
      setProductColors(getRestaurantProductColors());
    };
    loadColors();
    window.addEventListener('storage', loadColors);
    return () => window.removeEventListener('storage', loadColors);
  }, [products]);

  const menuProducts = products.filter(p =>
    ['PRODUIT_FINI', 'BOISSON', 'SERVICE'].includes(p.type_produit)
  );

  const filteredProducts = menuProducts.filter(p => {
    const matchesCategory = selectedCategory === 'tous' || p.category_id === selectedCategory;
    const matchesSearch = p.nom.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (p.code && p.code.toLowerCase().includes(searchTerm.toLowerCase()));
    return matchesCategory && matchesSearch;
  });

  const handleViewIngredients = async (product: Product) => {
    setShowIngredientsModal(true);
    setIngredientsLoading(true);
    setIngredientsError(null);
    setSelectedProductIngredients([]);

    try {
      const response = await restaurantService.getProductRecipe(product.id);
      if (response.success) {
        setSelectedProductIngredients(response.data);
      } else {
        setIngredientsError(response.message || 'Impossible de charger les ingrédients');
      }
    } catch (error) {
      console.error('Erreur lors du chargement des ingrédients:', error);
      setIngredientsError('Erreur lors du chargement des ingrédients');
    } finally {
      setIngredientsLoading(false);
    }
  };

  return (
    <div className="space-y-6 w-full">
      {/* En-tête */}
      <div
        className="rounded-2xl p-4 sm:p-6 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 shadow-sm"
        style={{ backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)' }}
      >
        <div>
          <span className="text-xs uppercase tracking-wider text-accent font-bold block mb-1">RESTAURANT & CARTE</span>
          <h3 className="text-primary font-bold text-xl flex items-center gap-2">
            <UtensilsCrossed className="text-accent" size={22} />
            Gestion du Menu & Carte
          </h3>
          <p className="text-sm text-subtle mt-0.5">
            {userIsAdmin
              ? "Gérez vos plats, boissons et spécialités par catégorie."
              : "Consultez la carte et les menus disponibles."}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full md:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-subtle" size={16} />
            <input
              type="text"
              placeholder="Rechercher un plat..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full h-10 pl-9 pr-4 rounded-xl text-sm transition-all"
              style={{
                backgroundColor: 'var(--color-surface-2)',
                border: '1px solid var(--color-border)',
                color: 'var(--color-primary)',
                outline: 'none',
              }}
            />
          </div>

          {/* Bouton d'ajout visible uniquement pour l'admin */}
          {userIsAdmin && (
            <Button icon={<Plus size={16} />} onClick={onAddProduct} className="text-sm h-10 whitespace-nowrap">
              Ajouter un plat
            </Button>
          )}
        </div>
      </div>

      {/* Conteneur unique */}
      <div
        className="rounded-2xl p-4 sm:p-6 shadow-sm"
        style={{ backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)' }}
      >
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">

          {/* Filtres verticaux (Masque les catégories à 0 et garde "Toutes") */}
          <div className="lg:col-span-1 space-y-2">
            <button
              onClick={() => setSelectedCategory('tous')}
              className={`w-full text-left px-4 py-3 rounded-xl text-sm font-medium transition-all flex justify-between items-center ${selectedCategory === 'tous' ? 'bg-accent text-white shadow-md' : 'text-primary hover:bg-surface-2'
                }`}
              style={{
                backgroundColor: selectedCategory === 'tous' ? '#f59e0b' : 'var(--color-surface-2)',
                border: '1px solid var(--color-border)',
              }}
            >
              <span>Toutes</span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-black/10 font-bold">{menuProducts.length}</span>
            </button>

            {categories
              .map((cat) => ({
                ...cat,
                count: menuProducts.filter(p => p.category_id === cat.id).length,
              }))
              .filter((cat) => cat.count > 0)
              .map((cat) => {
                const isSelected = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`w-full text-left px-4 py-3 rounded-xl text-sm font-medium transition-all flex justify-between items-center ${isSelected ? 'bg-accent text-white shadow-md' : 'text-primary hover:bg-surface-2'
                      }`}
                    style={{
                      backgroundColor: isSelected ? '#f59e0b' : 'var(--color-surface-2)',
                      border: '1px solid var(--color-border)',
                    }}
                  >
                    <span>{cat.nom}</span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-black/10 font-bold">{cat.count}</span>
                  </button>
                );
              })}
          </div>

          {/* Grille des produits */}
          <div className="lg:col-span-3">
            {filteredProducts.length === 0 ? (
              <div
                className="text-center py-16 rounded-2xl border border-dashed p-8"
                style={{ backgroundColor: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }}
              >
                <UtensilsCrossed className="mx-auto text-subtle mb-3" size={40} />
                <p className="text-primary font-medium text-base">Aucun élément trouvé</p>
                <p className="text-sm text-subtle mt-1">Essayez de modifier votre recherche ou changez de catégorie.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredProducts.map((p) => {
                  const categoryObj = categories.find(c => c.id === p.category_id);

                  // Récupère la couleur depuis l'objet produit (BDD) ou le localStorage en secours
                  const customBg = p.couleur || productColors[p.id] || productColors[p.nom?.trim().toLowerCase()] || '';

                  return (
                    <div
                      key={p.id}
                      className="group rounded-2xl p-4 flex flex-col justify-between transition-all hover:shadow-lg border relative"
                      style={{
                        backgroundColor: customBg || 'var(--color-surface-2)',
                        borderColor: customBg ? 'transparent' : 'var(--color-border)',
                        color: customBg ? '#ffffff' : 'inherit',
                      }}
                    >
                      <div>
                        <div className="flex justify-between items-start gap-2 mb-3">
                          <span
                            className="text-xs font-semibold px-2.5 py-1 rounded-lg uppercase tracking-wider border"
                            style={{
                              backgroundColor: customBg ? 'rgba(0,0,0,0.2)' : 'var(--color-surface)',
                              borderColor: customBg ? 'rgba(255,255,255,0.1)' : 'var(--color-border)',
                              color: customBg ? '#ffffff' : 'var(--color-subtle)'
                            }}
                          >
                            {categoryObj ? categoryObj.nom : 'Général'}
                          </span>
                          <Badge variant={p.actif ? 'success' : 'danger'}>
                            {p.actif ? 'Actif' : 'Inactif'}
                          </Badge>
                        </div>

                        <h4
                          className="font-bold text-base line-clamp-1 mb-1 transition-colors"
                          style={{ color: customBg ? '#ffffff' : 'var(--color-primary)' }}
                        >
                          {p.nom}
                        </h4>
                        <p
                          className="mb-3 flex items-center gap-1.5 text-xs font-medium"
                          style={{ color: customBg ? 'rgba(255,255,255,0.85)' : 'var(--color-subtle)' }}
                        >
                          <Package size={13} /> Stock : {Number(p.quantite_stock ?? 0)} {p.unite || 'pièce(s)'}
                        </p>
                        {p.code && (
                          <p
                            className="text-xs mb-3 font-mono"
                            style={{ color: customBg ? 'rgba(255,255,255,0.8)' : 'var(--color-subtle)' }}
                          >
                            Code: {p.code}
                          </p>
                        )}
                      </div>

                      <div
                        className="pt-3 flex items-center justify-between mt-3 border-t"
                        style={{ borderColor: customBg ? 'rgba(255,255,255,0.2)' : 'var(--color-border)' }}
                      >
                        <div>
                          <span
                            className="text-xs block"
                            style={{ color: customBg ? 'rgba(255,255,255,0.8)' : 'var(--color-subtle)' }}
                          >
                            Prix de vente
                          </span>
                          <span
                            className="text-base sm:text-lg font-bold"
                            style={{ color: customBg ? '#ffffff' : 'var(--color-accent)' }}
                          >
                            {formatCurrency(p.prix_vente)}
                          </span>
                        </div>

                        {/* Boutons Modifier/Supprimer affichés uniquement si l'utilisateur est admin */}
                        {userIsAdmin && (
                          <div className="flex items-center gap-1.5">
                            <Button size="sm" variant="secondary" onClick={() => { setStockProduct(p); setStockQuantity(String(Number(p.quantite_stock ?? 0))); setStockError(null); }} title="Modifier le stock">
                              <Package size={14} />
                            </Button>
                            <Button size="sm" variant="secondary" onClick={() => handleViewIngredients(p)} title="Voir les ingrédients">
                              <Eye size={14} />
                            </Button>
                            <Button size="sm" variant="secondary" onClick={() => onEditProduct(p)} title="Modifier">
                              <Edit size={14} />
                            </Button>
                            {p.actif && (
                              <Button size="sm" variant="danger" onClick={() => onDeleteProduct(p.id)} title="Supprimer">
                                <Trash2 size={14} />
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

        </div>
      </div>

      {/* Modal pour afficher les ingrédients */}
      <Modal
        isOpen={showIngredientsModal}
        onClose={() => setShowIngredientsModal(false)}
        title="Ingrédients du plat"
        size="md"
      >
        <div className="space-y-4">
          {ingredientsLoading && (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="animate-spin text-accent mr-2" size={20} />
              <span className="text-slate-400 text-sm">Chargement des ingrédients...</span>
            </div>
          )}

          {ingredientsError && (
            <div className="bg-red-500/10 border border-red-500/30 text-red-400 rounded-xl p-4 text-sm">
              {ingredientsError}
            </div>
          )}

          {!ingredientsLoading && !ingredientsError && selectedProductIngredients.length === 0 && (
            <div className="text-center py-8">
              <p className="text-slate-400 text-sm">Ce plat ne contient pas d'ingrédients.</p>
            </div>
          )}

          {!ingredientsLoading && !ingredientsError && selectedProductIngredients.length > 0 && (
            <div className="space-y-2">
              {selectedProductIngredients.map((ingredient, index) => (
                <div
                  key={index}
                  className="flex justify-between items-center p-3 rounded-lg"
                  style={{ backgroundColor: 'var(--color-surface-2)', border: '1px solid var(--color-border)' }}
                >
                  <span className="text-primary text-sm">{ingredient.product_nom || ingredient.nom}</span>
                  <span className="text-slate-400 text-sm font-medium">
                    {Number(ingredient.quantite).toFixed(2)} {ingredient.unite}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-end pt-2">
            <Button onClick={() => setShowIngredientsModal(false)}>Fermer</Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={stockProduct !== null}
        onClose={() => { if (!stockSaving) { setStockProduct(null); setStockError(null); } }}
        title={`Modifier le stock${stockProduct ? ` · ${stockProduct.nom}` : ''}`}
        size="sm"
      >
        <form onSubmit={saveStock} className="space-y-4">
          {stockError && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-600">{stockError}</p>}
          <Input
            autoFocus
            type="number"
            min="0"
            step="0.01"
            label={`Quantité en stock (${stockProduct?.unite || 'pièce(s)'})`}
            value={stockQuantity}
            onChange={(event) => setStockQuantity(event.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" disabled={stockSaving} onClick={() => setStockProduct(null)}>Annuler</Button>
            <Button type="submit" disabled={stockSaving}>{stockSaving ? 'Enregistrement…' : 'Enregistrer le stock'}</Button>
          </div>
        </form>
      </Modal>

    </div>
  );
};
