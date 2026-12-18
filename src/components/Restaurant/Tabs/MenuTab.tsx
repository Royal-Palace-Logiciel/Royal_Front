import { RestaurantActionButton } from '../RestaurantActionButton';
// src/components/Restaurant/Tabs/MenuTab.tsx
import React, { useState, useEffect } from 'react';
import { Badge, Modal } from '../../UI';
import { formatCurrency } from '../../../utils/data';
import { Plus, Edit, Trash2, Search, UtensilsCrossed, Eye, Loader2 } from 'lucide-react';
import { getRestaurantProductColors } from '../../../utils/restaurantProductColors';
import type { Product, Category } from '../types';
import * as restaurantService from '../../../services/restaurantService';
import type { RestaurantAccompaniment, RestaurantRecipeIngredient } from '../../../services/restaurantService';

const PRODUCT_TYPE_LABELS: Record<Product['type_produit'], string> = {
  MATIERE_PREMIERE: 'Matière première',
  PRODUIT_FINI: 'Plat préparé',
  CONSOMMABLE: 'Consommable',
  SERVICE: 'Service',
  MATERIEL: 'Matériel',
};

interface MenuTabProps {
  products: Product[];
  categories: Category[];
  canManageMenu: boolean;
  onAddProduct: () => void;
  onEditProduct: (product: Product) => void;
  onDeleteProduct: (id: number) => void;
}

export const MenuTab: React.FC<MenuTabProps> = ({
  products,
  categories,
  canManageMenu,
  onAddProduct,
  onEditProduct,
  onDeleteProduct,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<number | 'tous'>('tous');
  const [searchTerm, setSearchTerm] = useState('');
  const [productColors, setProductColors] = useState<Record<string, string>>({});
  const [showProductDetailsModal, setShowProductDetailsModal] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [selectedProductIngredients, setSelectedProductIngredients] = useState<RestaurantRecipeIngredient[]>([]);
  const [selectedProductAccompaniments, setSelectedProductAccompaniments] = useState<RestaurantAccompaniment[]>([]);
  const [ingredientsLoading, setIngredientsLoading] = useState(false);
  const [ingredientsError, setIngredientsError] = useState<string | null>(null);
  const [accompanimentsLoading, setAccompanimentsLoading] = useState(false);
  const [accompanimentsError, setAccompanimentsError] = useState<string | null>(null);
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

  const handleViewProductDetails = async (product: Product) => {
    setSelectedProduct(product);
    setShowProductDetailsModal(true);
    setIngredientsLoading(true);
    setIngredientsError(null);
    setSelectedProductIngredients([]);
    setAccompanimentsLoading(true);
    setAccompanimentsError(null);
    setSelectedProductAccompaniments([]);

    const recipeRequest = restaurantService.getProductRecipe(product.id)
      .then((response) => ({ response }))
      .catch((error: unknown) => ({ error }));
    const accompanimentsRequest = restaurantService.getProductOrderOptions(product.id)
      .then((response) => ({ response }))
      .catch((error: unknown) => ({ error }));

    const [recipeResult, accompanimentsResult] = await Promise.all([recipeRequest, accompanimentsRequest]);

    if ('response' in recipeResult) {
      if (recipeResult.response.success) {
        setSelectedProductIngredients(recipeResult.response.data);
      } else {
        setIngredientsError(recipeResult.response.message || 'Impossible de charger les ingrédients.');
      }
    } else {
      console.error('Erreur lors du chargement des ingrédients:', recipeResult.error);
      setIngredientsError(recipeResult.error instanceof Error ? recipeResult.error.message : 'Erreur lors du chargement des ingrédients.');
    }
    setIngredientsLoading(false);

    if ('response' in accompanimentsResult) {
      if (accompanimentsResult.response.success && accompanimentsResult.response.data) {
        setSelectedProductAccompaniments(accompanimentsResult.response.data.accompagnements || []);
      } else {
        setAccompanimentsError(accompanimentsResult.response.message || 'Impossible de charger les accompagnements.');
      }
    } else {
      console.error('Erreur lors du chargement des accompagnements:', accompanimentsResult.error);
      setAccompanimentsError(accompanimentsResult.error instanceof Error ? accompanimentsResult.error.message : 'Erreur lors du chargement des accompagnements.');
    }
    setAccompanimentsLoading(false);
  };

  const closeProductDetails = () => {
    setShowProductDetailsModal(false);
    setSelectedProduct(null);
    setIngredientsLoading(false);
    setAccompanimentsLoading(false);
  };

  return (
    <div className="w-full space-y-6">
      {/* En-tête */}
      <div
        className="rounded-2xl p-4 sm:p-6 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 shadow-sm lg:shrink-0"
        style={{ backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)' }}
      >
        <div>
          <span className="text-xs uppercase tracking-wider text-accent font-bold block mb-1">RESTAURANT & CARTE</span>
          <h3 className="text-primary font-bold text-xl flex items-center gap-2">
            <UtensilsCrossed className="text-accent" size={22} />
            Gestion du Menu & Carte
          </h3>
          <p className="text-sm text-subtle mt-0.5">
            {canManageMenu
              ? "Gérez vos plats, boissons et spécialités par catégorie."
              : "Consultez la carte et les menus disponibles."}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full md:w-auto">
          <label className="flex-1 text-xs font-medium text-muted sm:w-64">
            Rechercher un plat
          <div className="relative mt-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-subtle" size={16} />
            <input
              type="text"
              placeholder="Nom du plat..."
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
          </label>

          {canManageMenu && (
            <RestaurantActionButton styled icon={<Plus size={16} />} onClick={onAddProduct} className="text-sm h-10 whitespace-nowrap">
              Ajouter un plat
            </RestaurantActionButton>
          )}
        </div>
      </div>

      {/* Conteneur unique */}
      <div
        className="flex min-h-0 flex-col rounded-2xl p-4 sm:p-6 shadow-sm lg:sticky lg:top-7 lg:h-[calc(100dvh-140px)] lg:overflow-hidden lg:pb-0"
        style={{ backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)' }}
      >
        <div className="grid min-h-0 grid-cols-1 gap-6 lg:flex-1 lg:grid-cols-4 lg:grid-rows-1 lg:items-stretch">

          {/* Filtres verticaux (Masque les catégories à 0 et garde "Toutes") */}
          <div className="space-y-2 lg:col-span-1 lg:min-h-0 lg:space-y-1 lg:overflow-y-auto lg:overscroll-contain lg:pr-1">
            <RestaurantActionButton
              onClick={() => setSelectedCategory('tous')}
              className={`w-full text-left px-4 py-3 lg:py-2 rounded-xl text-sm font-medium transition-all flex justify-between items-center ${selectedCategory === 'tous' ? 'bg-accent text-white shadow-md' : 'text-primary hover:bg-surface-2'
                }`}
              style={{
                backgroundColor: selectedCategory === 'tous' ? '#f59e0b' : 'var(--color-surface-2)',
                border: '1px solid var(--color-border)',
              }}
            >
              <span>Toutes</span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-black/10 font-bold">{menuProducts.length}</span>
            </RestaurantActionButton>

            {categories
              .map((cat) => ({
                ...cat,
                count: menuProducts.filter(p => p.category_id === cat.id).length,
              }))
              .filter((cat) => cat.count > 0)
              .map((cat) => {
                const isSelected = selectedCategory === cat.id;
                return (
                  <RestaurantActionButton
                    key={cat.id}
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`w-full text-left px-4 py-3 lg:py-2 rounded-xl text-sm font-medium transition-all flex justify-between items-center ${isSelected ? 'bg-accent text-white shadow-md' : 'text-primary hover:bg-surface-2'
                      }`}
                    style={{
                      backgroundColor: isSelected ? '#f59e0b' : 'var(--color-surface-2)',
                      border: '1px solid var(--color-border)',
                    }}
                  >
                    <span>{cat.nom}</span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-black/10 font-bold">{cat.count}</span>
                  </RestaurantActionButton>
                );
              })}
          </div>

          {/* Grille des produits */}
          <div className="lg:col-span-3 lg:min-h-0 lg:overflow-y-auto lg:pr-1">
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
                        {canManageMenu && (
                          <div className="flex items-center gap-1.5">
                            <RestaurantActionButton styled size="sm" variant="secondary" onClick={() => handleViewProductDetails(p)} title="Détails du plat">
                              <Eye size={14} />
                            </RestaurantActionButton>
                            <RestaurantActionButton styled size="sm" variant="secondary" onClick={() => onEditProduct(p)} title="Modifier">
                              <Edit size={14} />
                            </RestaurantActionButton>
                            {p.actif && (
                              <RestaurantActionButton styled size="sm" variant="danger" onClick={() => onDeleteProduct(p.id)} title="Supprimer">
                                <Trash2 size={14} />
                              </RestaurantActionButton>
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

      <Modal
        isOpen={showProductDetailsModal}
        onClose={closeProductDetails}
        title={selectedProduct ? `Détails du plat · ${selectedProduct.nom}` : 'Détails du plat'}
        size="lg"
      >
        {selectedProduct && (
          <div className="space-y-5">
            <section className="rounded-2xl border border-base bg-surface-2 p-4 sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="mb-2 flex flex-wrap gap-2">
                    <span className="rounded-full bg-accent-4 px-3 py-1 text-xs font-semibold text-accent">
                      {categories.find((category) => category.id === selectedProduct.category_id)?.nom || selectedProduct.category?.nom || 'Général'}
                    </span>
                    <span className="rounded-full bg-surface px-3 py-1 text-xs font-medium text-secondary">
                      {PRODUCT_TYPE_LABELS[selectedProduct.type_produit]}
                    </span>
                  </div>
                  <h4 className="break-words text-xl font-bold text-primary">{selectedProduct.nom}</h4>
                  <p className="mt-1 text-sm text-muted">
                    Code : <span className="font-mono text-secondary">{selectedProduct.code || 'Non renseigné'}</span>
                  </p>
                </div>
                <Badge variant={selectedProduct.actif ? 'success' : 'danger'}>
                  {selectedProduct.actif ? 'Actif' : 'Inactif'}
                </Badge>
              </div>
            </section>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-base bg-surface p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-muted">Prix de vente</p>
                <p className="mt-1 text-xl font-bold text-accent">{formatCurrency(selectedProduct.prix_vente)}</p>
              </div>
              <div className="rounded-xl border border-base bg-surface p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-muted">Prix d’achat</p>
                <p className="mt-1 text-xl font-bold text-primary">{formatCurrency(selectedProduct.prix_achat)}</p>
              </div>
              <div className="rounded-xl border border-base bg-surface p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-muted">Unité</p>
                <p className="mt-1 font-semibold text-primary">{selectedProduct.unite || 'Non renseignée'}</p>
              </div>
              <div className="rounded-xl border border-base bg-surface p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-muted">Stock disponible</p>
                <p className="mt-1 font-semibold text-primary">
                  {selectedProduct.quantite_stock == null
                    ? 'Non renseigné'
                    : `${Number(selectedProduct.quantite_stock).toLocaleString('fr-FR')} ${selectedProduct.unite || ''}`.trim()}
                </p>
              </div>
            </div>

            <section className="space-y-3 rounded-2xl border border-base bg-surface p-4">
              <div>
                <h4 className="font-semibold text-primary">Composition du plat</h4>
                <p className="mt-0.5 text-sm text-muted">Ingrédients et quantités nécessaires à la préparation.</p>
              </div>

              {ingredientsLoading && (
                <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted">
                  <Loader2 className="animate-spin text-accent" size={20} />
                  Chargement des ingrédients…
                </div>
              )}

              {ingredientsError && (
                <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-700">
                  {ingredientsError}
                </div>
              )}

              {!ingredientsLoading && !ingredientsError && selectedProductIngredients.length === 0 && (
                <p className="rounded-xl border border-dashed border-base bg-surface-2 px-4 py-6 text-center text-sm text-muted">
                  Aucun ingrédient associé à ce plat.
                </p>
              )}

              {!ingredientsLoading && !ingredientsError && selectedProductIngredients.length > 0 && (
                <ul className="divide-y divide-base overflow-hidden rounded-xl border border-base">
                  {selectedProductIngredients.map((ingredient, index) => (
                    <li key={`${ingredient.ingredient_id}-${index}`} className="flex items-center justify-between gap-4 bg-surface-2 px-4 py-3">
                      <span className="min-w-0 font-medium text-primary">
                        {ingredient.ingredient_nom || `Ingrédient #${ingredient.ingredient_id}`}
                      </span>
                      <span className="shrink-0 rounded-lg bg-surface px-3 py-1 text-sm font-semibold text-secondary">
                        {Number(ingredient.quantite).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} {ingredient.unite || ''}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="space-y-3 rounded-2xl border border-base bg-surface p-4">
              <div>
                <h4 className="font-semibold text-primary">Accompagnements inclus</h4>
                <p className="mt-0.5 text-sm text-muted">Articles servis avec chaque portion de ce plat.</p>
              </div>

              {accompanimentsLoading && (
                <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted">
                  <Loader2 className="animate-spin text-accent" size={20} />
                  Chargement des accompagnements…
                </div>
              )}

              {accompanimentsError && (
                <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-700">
                  {accompanimentsError}
                </div>
              )}

              {!accompanimentsLoading && !accompanimentsError && selectedProductAccompaniments.length === 0 && (
                <p className="rounded-xl border border-dashed border-base bg-surface-2 px-4 py-6 text-center text-sm text-muted">
                  Aucun accompagnement configuré pour ce plat.
                </p>
              )}

              {!accompanimentsLoading && !accompanimentsError && selectedProductAccompaniments.length > 0 && (
                <ul className="divide-y divide-base overflow-hidden rounded-xl border border-base">
                  {selectedProductAccompaniments.map((accompaniment, index) => (
                    <li key={`${accompaniment.stock_product_id ?? accompaniment.nom}-${index}`} className="flex items-center justify-between gap-4 bg-surface-2 px-4 py-3">
                      <div className="min-w-0">
                        <p className="font-medium text-primary">{accompaniment.nom}</p>
                        {accompaniment.legacy && (
                          <p className="mt-0.5 text-xs text-muted">Article non relié au stock</p>
                        )}
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="rounded-lg bg-surface px-3 py-1 text-sm font-semibold text-secondary">
                          {Number(accompaniment.quantite_par_plat).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} {accompaniment.unite || ''} / plat
                        </p>
                        {!accompaniment.legacy && (
                          <p className="mt-1 text-xs text-muted">
                            Stock : {Number(accompaniment.stock_disponible).toLocaleString('fr-FR')} {accompaniment.unite || ''}
                          </p>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <div className="flex justify-end">
              <RestaurantActionButton styled onClick={closeProductDetails}>Fermer</RestaurantActionButton>
            </div>
          </div>
        )}
      </Modal>

    </div>
  );
};
