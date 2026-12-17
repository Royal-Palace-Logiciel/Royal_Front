import { RestaurantActionButton } from '../RestaurantActionButton';
// src/components/Restaurant/Modals/ProductModal.tsx
import React, { useState, useEffect, useId } from 'react';
import { Modal, Input } from '../../UI';
import { useToast } from '../../../context/ToastContext';
import { ChevronDown, Loader2, Plus, Search, Trash2 } from 'lucide-react';
import * as restaurantService from '../../../services/restaurantService';
import type { Category, Product } from '../types';
import { StockProductSearchSelect, type StockProductOption } from '../StockProductSearchSelect';

interface StockIngredient {
  product_id: number;
  product_nom: string;
  unite: string;
  quantite: number;
}

interface RecipeIngredientDraft {
  ingredient_id: string;
  quantite: string;
  unite: string;
}
interface AccompanimentDraft {
  stock_product_id: number | null;
  quantite_par_plat: number;
  legacy_name?: string;
}
interface IngredientSearchSelectProps {
  options: StockIngredient[];
  value: string;
  onChange: (ingredient: StockIngredient) => void;
}

const IngredientSearchSelect: React.FC<IngredientSearchSelectProps> = ({ options, value, onChange }) => {
  const listboxId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const selected = options.find((item) => String(item.product_id) === value);
  const normalizedQuery = normalizeProductName(query);
  const filtered = options.filter((item) => normalizeProductName(item.product_nom).includes(normalizedQuery));

  return (
    <div className="space-y-1">
      <div className="relative">
        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          value={open ? query : selected?.product_nom || ''}
          onFocus={() => { setQuery(''); setOpen(true); }}
          onClick={() => { if (!open) { setQuery(''); setOpen(true); } }}
          onChange={(event) => { setQuery(event.target.value); setOpen(true); }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') { setOpen(false); setQuery(''); }
            if (event.key === 'Enter' && filtered[0]) { event.preventDefault(); onChange(filtered[0]); setOpen(false); setQuery(''); }
          }}
          placeholder="Rechercher un ingrédient..."
          className="h-11 w-full rounded-xl border border-slate-700/50 bg-slate-900 py-2 pl-9 pr-9 text-sm text-white outline-none focus:border-accent"
        />
        <ChevronDown size={16} className={`pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </div>
      {open && (
        <div id={listboxId} role="listbox" className="max-h-52 overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-1 shadow-lg">
          {filtered.length ? filtered.map((item) => (
            <RestaurantActionButton
              key={item.product_id}
              type="button"
              role="option"
              aria-selected={String(item.product_id) === value}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => { onChange(item); setOpen(false); setQuery(''); }}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition hover:bg-surface-2 ${String(item.product_id) === value ? 'bg-accent/10 text-accent' : 'text-primary'}`}
            >
              <span>{item.product_nom}</span><span className="ml-3 shrink-0 text-xs text-muted">Stock : {item.quantite} {item.unite}</span>
            </RestaurantActionButton>
          )) : <p className="px-3 py-3 text-sm text-muted">Aucun ingrédient trouvé.</p>}
        </div>
      )}
    </div>
  );
};

const compatibleRecipeUnits = (stockUnit: string) => {
  const unit = stockUnit.trim().toUpperCase();
  if (['KG', 'KILO', 'KILOGRAMME', 'KILOGRAMMES', 'G', 'GR', 'GRAMME', 'GRAMMES'].includes(unit)) return ['G', 'KG'];
  if (['L', 'LITRE', 'LITRES', 'CL', 'CENTILITRE', 'CENTILITRES', 'ML', 'MILLILITRE', 'MILLILITRES'].includes(unit)) return ['ML', 'CL', 'L'];
  return [stockUnit];
};

interface ProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: any) => void;
  onCreateCategory: (name: string) => Promise<Category>;
  categories: Category[];
  products: Product[];
  editingProduct?: Product | null;
}

const normalizeProductName = (value: string) => value
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

const isSimilarProductName = (first: string, second: string) => {
  const firstName = normalizeProductName(first);
  const secondName = normalizeProductName(second);
  return Boolean(firstName && secondName && firstName === secondName);
};

export const ProductModal: React.FC<ProductModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  onCreateCategory,
  categories,
  products,
  editingProduct
}) => {
  const { showToast } = useToast();
  const [submissionError, setSubmissionError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [categoryName, setCategoryName] = useState('');
  const [stockIngredients, setStockIngredients] = useState<StockIngredient[]>([]);
  const [stockAccompaniments, setStockAccompaniments] = useState<StockProductOption[]>([]);
  const [recipeIngredients, setRecipeIngredients] = useState<RecipeIngredientDraft[]>([]);
  const [ingredientsLoading, setIngredientsLoading] = useState(false);
  const [ingredientsError, setIngredientsError] = useState<string | null>(null);
  const [accompagnements, setAccompagnements] = useState<AccompanimentDraft[]>([]);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [optionsError, setOptionsError] = useState<string | null>(null);
  const [codePreviewError, setCodePreviewError] = useState<string | null>(null);
  const [form, setForm] = useState({
    nom: '',
    code: '',
    category_id: 0,
    prix_vente: 0,
    type_produit: 'PRODUIT_FINI' as const,
    actif: true
  });

  useEffect(() => {
    if (!isOpen) return;
    setSubmissionError(null);
    setCategoryName(editingProduct
      ? categories.find((category) => category.id === editingProduct.category_id)?.nom || ''
      : '');
    setRecipeIngredients([]);
    setAccompagnements([]);
    if (editingProduct) {
      setForm({
        nom: editingProduct.nom || '',
        code: editingProduct.code || '',
        category_id: editingProduct.category_id || 0,
        prix_vente: editingProduct.prix_vente || 0,
        type_produit: (editingProduct.type_produit || 'PRODUIT_FINI') as any,
        actif: editingProduct.actif ?? true
      });
    } else {
      setForm({
        nom: '',
        code: '',
        category_id: 0,
        prix_vente: 0,
        type_produit: 'PRODUIT_FINI',
        actif: true
      });
    }
    if (editingProduct) {
      setCodePreviewError(null);
      return;
    }

    let cancelled = false;
    setCodePreviewError(null);
    restaurantService.getNextRestaurantProductCode()
      .then((response) => {
        if (!response.success) throw new Error(response.message || 'Aperçu du code produit indisponible.');
        if (!cancelled) setForm((current) => ({ ...current, code: response.data.code }));
      })
      .catch((error) => {
        if (cancelled) return;
        console.error('Erreur aperçu code plat Restaurant:', error);
        setCodePreviewError('Le code sera généré automatiquement à l’enregistrement.');
      });
    return () => { cancelled = true; };
  }, [isOpen, editingProduct]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    const loadIngredients = async () => {
      setIngredientsLoading(true);
      setIngredientsError(null);
      setOptionsLoading(true);
      setOptionsError(null);
      try {
        const locationsResponse = await restaurantService.getStockLocations();
        if (!locationsResponse.success || !Array.isArray(locationsResponse.data)) {
          throw new Error(locationsResponse.message || 'Impossible de charger les emplacements de stock.');
        }
        const restaurantLocation = locationsResponse.data.find(
          (location: { id: number; nom: string }) => location.id === 2 && location.nom.trim().toLocaleLowerCase('fr-FR') === 'restaurant'
        ) || locationsResponse.data.find(
          (location: { nom: string }) => location.nom.trim().toLocaleLowerCase('fr-FR') === 'restaurant'
        ) || locationsResponse.data.find(
          (location: { nom: string }) => location.nom.toLowerCase().includes('restaurant')
        );
        if (!restaurantLocation) {
          throw new Error('Aucun emplacement de stock Restaurant n’a été trouvé.');
        }

        const [stockResponse, accompanimentStockResponse, recipeResponse, optionsResponse] = await Promise.all([
          restaurantService.getStocks({
            location_id: restaurantLocation.id,
            type_produit: 'MATIERE_PREMIERE',
          }),
          restaurantService.getStocks({
            location_id: restaurantLocation.id,
            type_produit: 'CONSOMMABLE',
          }),
          editingProduct
            ? restaurantService.getProductRecipe(editingProduct.id)
            : Promise.resolve({ success: true, message: undefined as string | undefined, data: [] as restaurantService.RestaurantRecipeIngredient[] }),
          editingProduct
            ? restaurantService.getProductOrderOptions(editingProduct.id)
            : Promise.resolve({ success: true, message: undefined as string | undefined, data: { accompagnements: [] as restaurantService.RestaurantAccompaniment[] } }),
        ]);
        if (!stockResponse.success || !Array.isArray(stockResponse.data)) {
          throw new Error(stockResponse.message || 'Impossible de charger les ingrédients du stock Restaurant.');
        }
        if (!accompanimentStockResponse.success || !Array.isArray(accompanimentStockResponse.data)) {
          throw new Error(accompanimentStockResponse.message || 'Impossible de charger le stock des accompagnements et suppléments.');
        }
        if (!recipeResponse.success || !Array.isArray(recipeResponse.data)) {
          throw new Error(recipeResponse.message || 'Impossible de charger la recette du plat.');
        }
        if (!optionsResponse.success || !optionsResponse.data) {
          throw new Error(optionsResponse.message || 'Impossible de charger les accompagnements et suppléments du plat.');
        }
        if (cancelled) return;

        setStockIngredients(stockResponse.data);
        setStockAccompaniments(accompanimentStockResponse.data);
        setAccompagnements((optionsResponse.data.accompagnements || []).map((item) => ({
          stock_product_id: item.stock_product_id,
          quantite_par_plat: item.quantite_par_plat,
          legacy_name: item.legacy ? item.nom : undefined,
        })));
        setRecipeIngredients(recipeResponse.data.map((ingredient) => ({
          ingredient_id: String(ingredient.ingredient_id),
          quantite: String(ingredient.quantite),
          unite: ingredient.unite || '',
        })));
      } catch (error) {
        if (cancelled) return;
        console.error('Erreur lors du chargement des ingrédients du restaurant:', error);
        setIngredientsError(error instanceof Error ? error.message : 'Impossible de charger les ingrédients.');
        setOptionsError(error instanceof Error ? error.message : 'Impossible de charger la configuration du plat.');
      } finally {
        if (!cancelled) {
          setIngredientsLoading(false);
          setOptionsLoading(false);
        }
      }
    };
    void loadIngredients();
    return () => { cancelled = true; };
  }, [isOpen, editingProduct]);

  const handleSubmit = async () => {
    if (!form.nom.trim() || isSubmitting) return;
    if (recipeIngredients.some((ingredient) =>
      !ingredient.ingredient_id || !Number.isFinite(Number(ingredient.quantite)) || Number(ingredient.quantite) <= 0 || !ingredient.unite
    )) {
      showToast('Choisissez un ingrédient et saisissez une quantité positive pour chaque ligne.', 'error');
      return;
    }
    if (accompagnements.some((item) => !item.stock_product_id
      || !Number.isFinite(item.quantite_par_plat) || item.quantite_par_plat <= 0)) {
      showToast('Choisissez un article du stock dédié et une quantité positive pour chaque accompagnement.', 'error');
      return;
    }
    if (!editingProduct) {
      const matches = products.filter((product) =>
        isSimilarProductName(product.nom, form.nom)
      );
      if (matches.length > 0) {
        showToast(`Le produit « ${form.nom.trim()} » est déjà enregistré et ne peut pas être ajouté une deuxième fois.`, 'error');
        return;
      }
    }
    setSubmissionError(null);
    setIsSubmitting(true);

    try {
      let categoryId: number | null = null;
      if (categoryName.trim()) {
        const normalizedCategoryName = normalizeProductName(categoryName);
        const existingCategory = categories.find(
          (category) => normalizeProductName(category.nom) === normalizedCategoryName
        );
        const category = existingCategory || await onCreateCategory(categoryName.trim());
        categoryId = category.id;
      }

      const payload: any = {
        nom: form.nom.trim(),
        category_id: categoryId,
        prix_vente: form.prix_vente,
        unite: editingProduct?.unite || 'PIECE',
        type_produit: form.type_produit,
        actif: form.actif,
        ingredients: recipeIngredients.map((ingredient) => ({
          ingredient_id: Number(ingredient.ingredient_id),
          quantite: Number(ingredient.quantite),
          unite: ingredient.unite,
        })),
        accompagnements: accompagnements.map((item) => ({
          stock_product_id: item.stock_product_id,
          quantite_par_plat: item.quantite_par_plat,
        })),
      };

      if (editingProduct) {
        payload.id = editingProduct.id;
      } else {
        payload.code = form.code;
      }
      await onSubmit(payload);
      onClose();
    } catch (error) {
      const apiError = error as { response?: { status?: number; data?: { message?: string } } };
      if (apiError.response?.status === 409) {
        showToast(apiError.response.data?.message || `Le produit « ${form.nom.trim()} » est déjà enregistré et ne peut pas être ajouté une deuxième fois.`, 'error');
        return;
      }
      setSubmissionError(error instanceof Error ? error.message : 'Impossible d’ajouter ce produit. Veuillez réessayer.');
      showToast(error instanceof Error ? error.message : 'Impossible d’enregistrer le plat.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <Modal isOpen={isOpen} onClose={onClose} title={editingProduct ? "Modifier le plat" : "Ajouter un plat"} size="lg">
        <div className="space-y-4">
        <Input
          label="Nom du plat"
          value={form.nom}
          onChange={(e) => {
            setForm({ ...form, nom: e.target.value });
            setSubmissionError(null);
          }}
          placeholder="Ex: Burger Deluxe"
        />
        {submissionError && (
          <p role="alert" className="rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-2 text-sm text-red-300">
            {submissionError}
          </p>
        )}

        <Input
          label="Code du plat"
          value={form.code}
          readOnly
          placeholder="Génération du code..."
        />
        {codePreviewError && <p className="text-xs text-muted">{codePreviewError}</p>}

        <Input
          label="Catégorie (facultatif)"
          value={categoryName}
          onChange={(e) => setCategoryName(e.target.value)}
          placeholder="Ex: Pizza"
        />

        <div className="grid grid-cols-1 gap-4">
          <Input
            label="Prix de vente (MGA)"
            type="number"
            value={form.prix_vente}
            onChange={(e) => setForm({ ...form, prix_vente: Number(e.target.value) })}
            placeholder="0"
            min={0}
            step={1000}
          />
        </div>

        <section className="space-y-3 rounded-xl border border-slate-700/70 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h4 className="text-sm font-semibold text-primary">Ingrédients du plat</h4>
              <p className="text-xs text-subtle">
                Sélectionnez les ingrédients disponibles dans le stock Restaurant et définissez la quantité nécessaire.
              </p>
            </div>
            <RestaurantActionButton styled
              type="button"
              variant="secondary"
              size="sm"
              icon={<Plus size={14} />}
              onClick={() => setRecipeIngredients((current) => [...current, { ingredient_id: '', quantite: '', unite: '' }])}
            >
              Ajouter
            </RestaurantActionButton>
          </div>

          {ingredientsLoading && (
            <p className="flex items-center gap-2 text-xs text-subtle">
              <Loader2 size={14} className="animate-spin" /> Chargement des ingrédients...
            </p>
          )}
          {ingredientsError && <p role="alert" className="text-xs text-red-400">{ingredientsError}</p>}
          {!ingredientsLoading && !ingredientsError && stockIngredients.length === 0 && (
            <p className="text-xs text-subtle">Aucun ingrédient disponible dans le stock Restaurant.</p>
          )}

          {recipeIngredients.map((ingredient, index) => {
            const selectedIngredient = stockIngredients.find(
              (item) => String(item.product_id) === ingredient.ingredient_id
            );
            const usedIds = new Set(recipeIngredients
              .filter((_, ingredientIndex) => ingredientIndex !== index)
              .map((item) => item.ingredient_id));
            return (
              <div key={index} className="grid grid-cols-1 gap-2 rounded-lg bg-slate-800/70 p-3 sm:grid-cols-[minmax(0,1.5fr)_minmax(90px,0.7fr)_minmax(90px,0.9fr)_36px] sm:items-end">
                <label className="space-y-1 text-xs font-medium text-secondary">
                  <span>Ingrédient</span>
                  <IngredientSearchSelect
                    options={stockIngredients.filter((item) => !usedIds.has(String(item.product_id)))}
                    value={ingredient.ingredient_id}
                    onChange={(selected) => setRecipeIngredients((current) => current.map((item, itemIndex) =>
                      itemIndex === index ? {
                        ...item,
                        ingredient_id: String(selected.product_id),
                        unite: selected.unite || '',
                      } : item
                    ))}
                  />
                </label>
                <Input
                  label="Quantité"
                  type="number"
                  min="0"
                  step="any"
                  value={ingredient.quantite}
                  onChange={(event) => setRecipeIngredients((current) => current.map((item, itemIndex) =>
                    itemIndex === index ? { ...item, quantite: event.target.value } : item
                  ))}
                  placeholder="0"
                />
                <label className="space-y-1 text-xs font-medium text-secondary">
                  <span>Unité</span>
                  <select
                    value={ingredient.unite || selectedIngredient?.unite || ''}
                    onChange={(event) => setRecipeIngredients((current) => current.map((item, itemIndex) =>
                      itemIndex === index ? { ...item, unite: event.target.value } : item
                    ))}
                    className="h-11 w-full rounded-xl border border-slate-700/50 bg-slate-900 px-3 text-sm text-white"
                  >
                    <option value="">Choisir</option>
                    {compatibleRecipeUnits(selectedIngredient?.unite || '').map((unit) => (
                      <option key={unit} value={unit}>{unit}</option>
                    ))}
                  </select>
                </label>
                <RestaurantActionButton
                  type="button"
                  aria-label="Supprimer cet ingrédient"
                  title="Supprimer cet ingrédient"
                  onClick={() => setRecipeIngredients((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                  className="flex h-9 items-center justify-center rounded-lg text-red-400 hover:bg-red-500/10 hover:text-red-300"
                >
                  <Trash2 size={16} />
                </RestaurantActionButton>
              </div>
            );
          })}
        </section>

        <section className="space-y-3 rounded-xl border border-slate-700/70 p-4">
          <div>
            <h4 className="text-sm font-semibold text-primary">Accompagnements inclus</h4>
            <p className="text-xs text-subtle">Ils sont compris dans le prix du plat. Vous pouvez en ajouter plusieurs.</p>
          </div>
          {optionsLoading && <p className="text-xs text-subtle">Chargement des accompagnements…</p>}
          {optionsError && <p role="alert" className="text-xs text-red-400">{optionsError}</p>}
          {accompagnements.map((item, index) => (
            <div key={index} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_120px_auto] sm:items-end">
              <div>
                <StockProductSearchSelect
                  label={`Accompagnement ${index + 1}`}
                  options={stockAccompaniments}
                  value={item.stock_product_id}
                  onChange={(option) => setAccompagnements((current) => current.map((draft, itemIndex) => itemIndex === index
                    ? { ...draft, stock_product_id: option.product_id, legacy_name: undefined }
                    : draft))}
                  placeholder="Rechercher dans le stock dédié…"
                />
                {item.legacy_name && !item.stock_product_id && (
                  <p className="mt-1 text-xs text-amber-400">
                    Ancien libellé « {item.legacy_name} » : choisissez sa référence de stock.
                  </p>
                )}
              </div>
              <Input
                label="Qté par plat"
                type="number"
                min="0.01"
                step="0.01"
                value={item.quantite_par_plat}
                onChange={(event) => setAccompagnements((current) => current.map((draft, itemIndex) => itemIndex === index
                  ? { ...draft, quantite_par_plat: Number(event.target.value) }
                  : draft))}
              />
              <RestaurantActionButton
                type="button"
                aria-label={`Supprimer l’accompagnement ${index + 1}`}
                onClick={() => setAccompagnements((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                className="flex h-9 shrink-0 items-center justify-center rounded-lg text-red-400 hover:bg-red-500/10"
              >
                <Trash2 size={16} />
              </RestaurantActionButton>
            </div>
          ))}
          <RestaurantActionButton styled type="button" variant="secondary" size="sm" icon={<Plus size={14} />} onClick={() => setAccompagnements((current) => [...current, { stock_product_id: null, quantite_par_plat: 1 }])}>
            Ajouter un accompagnement
          </RestaurantActionButton>
        </section>

        <div className="flex items-center gap-3 pt-1">
          <input
            type="checkbox"
            checked={form.actif}
            onChange={(e) => setForm({ ...form, actif: e.target.checked })}
            className="w-4 h-4 rounded border-base bg-surface-2 text-accent focus:ring-accent/20"
          />
          <label className="text-secondary text-sm">Produit actif (disponible à la vente)</label>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <RestaurantActionButton styled variant="secondary" onClick={onClose} className="flex-1">Annuler</RestaurantActionButton>
          <RestaurantActionButton styled
            onClick={handleSubmit}
            className="flex-1"
            disabled={!form.nom.trim() || ingredientsLoading || Boolean(ingredientsError) || optionsLoading || Boolean(optionsError) || isSubmitting}
          >
            {isSubmitting ? 'Enregistrement…' : editingProduct ? 'Modifier' : 'Ajouter'}
          </RestaurantActionButton>
        </div>
      </div>
      </Modal>
    </>
  );
};
