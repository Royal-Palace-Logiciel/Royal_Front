import { RestaurantActionButton } from '../RestaurantActionButton';
// src/components/Restaurant/Tabs/MenuTab.tsx
import React, { useState, useEffect } from 'react';
import { Badge, Modal } from '../../UI';
import { formatCurrency } from '../../../utils/data';
import { Plus, Edit, Trash2, Search, UtensilsCrossed, Eye, Loader2 } from 'lucide-react';
import { getRestaurantProductColors } from '../../../utils/restaurantProductColors';
import type { Product, Category } from '../types';
import * as restaurantService from '../../../services/restaurantService';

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
  const [showIngredientsModal, setShowIngredientsModal] = useState(false);
  const [selectedProductIngredients, setSelectedProductIngredients] = useState<any[]>([]);
  const [ingredientsLoading, setIngredientsLoading] = useState(false);
  const [ingredientsError, setIngredientsError] = useState<string | null>(null);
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
                            <RestaurantActionButton styled size="sm" variant="secondary" onClick={() => handleViewIngredients(p)} title="Voir les ingrédients">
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
            <RestaurantActionButton styled onClick={() => setShowIngredientsModal(false)}>Fermer</RestaurantActionButton>
          </div>
        </div>
      </Modal>

    </div>
  );
};
