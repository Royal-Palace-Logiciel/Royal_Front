// src/types/restaurant.ts

export interface Table {
  id: number;
  numero: string;
  capacite: number;
  statut: 'LIBRE' | 'OCCUPEE' | 'RESERVEE';
}

export interface TableRestaurant {
  id: number;
  numero: string;
  capacite: number;
  statut: 'LIBRE' | 'OCCUPEE' | 'RESERVEE' | 'HORS_SERVICE';
}

export interface Product {
  id: number;
  code: string;
  nom: string;
  unite: string;
  prix_vente: number;
  category_id: number;
  type_produit: 'MATIERE_PREMIERE' | 'PRODUIT_FINI' | 'CONSOMMABLE' | 'SERVICE' | 'MATERIEL';
  actif: boolean;
  couleur?: string;
}

export interface MenuItem extends Product {
  category_nom: string;
  recipe_id?: number;
  recipe_nom?: string;
}

export interface OrderItem {
  id: number;
  order_id: number;
  product_id: number;
  quantite: number;
  prix_unitaire: number;
  offert?: boolean | number;
  product_nom?: string;
  product_code?: string;
  product_unite?: string;
  cuisson?: string;
  accompagnements?: Array<{
    stock_product_id: number | null;
    nom: string;
    quantite_par_plat: number;
  }>;
  supplements?: Array<{
    id: number;
    option_id: number;
    nom: string;
    quantite: number;
    prix_unitaire: number;
  }>;
}

export interface OrderSupplement {
  id?: number;
  order_id?: number;
  stock_product_id?: number | null;
  nom: string;
  quantite: number;
  prix_unitaire: number;
}

export interface RestaurantPaymentAllocation {
  moyen_paiement: string;
  montant: number;
  payment_id?: number;
  invoice_id?: number | null;
}

export interface Order {
  id: number;
  client_id: number;
  source_module: string;
  montant_total: number;
  total?: number;
  statut: string;
  created_at: string;
  client_nom?: string;
  client_prenom?: string;
  items?: OrderItem[];
  supplements?: OrderSupplement[];
  notes?: string;
  location_type?: string;
  special_person_name?: string;
  moyen_paiement?: string | null;
  modes_paiement?: RestaurantPaymentAllocation[];
  paiements?: Array<{
    payment_id: number;
    invoice_id: number | null;
    montant: number;
    moyen_paiement: string;
  }>;
}

export interface RestaurantHistoryPayment {
  payment_id: number | string;
  invoice_id?: number | null;
  order_id: number | null;
  order_total?: number;
  order_date?: string;
  client_id?: number | null;
  client_nom?: string | null;
  client_prenom?: string | null;
  nombre_personnes?: number | null;
  reservation_id?: number;
  origine?: 'RESTAURANT' | 'HEBERGEMENT';
  chambre?: string | null;
  room_numero?: string | null;
  location_type?: string | null;
  special_person_name?: string | null;
  notes?: string | null;
  caissier?: string | null;
  commentaire_comptable?: string | null;
  date_fin_service?: string;
  date_paiement: string;
  montant: number;
  moyen_paiement: string | null;
  modes_paiement?: RestaurantPaymentAllocation[];
  table_numero: string | null;
  items: Array<{
    id: number | string;
    quantite: number;
    prix_unitaire: number;
    product_nom: string;
    category_nom: string | null;
  }>;
}

export interface RecipeIngredient {
  id: number;
  recipe_id: number;
  ingredient_id: number;
  quantite: number;
  ingredient_nom?: string;
  ingredient_code?: string;
  ingredient_unite?: string;
}

export interface Recipe {
  id: number;
  product_id: number;
  nom: string;
  product_nom?: string;
  ingredients?: RecipeIngredient[];
}

export interface Cashier {
  id: number;
  nom: string;
  statut: 'OUVERTE' | 'FERMEE';
  current_session?: CashierSession;
}

export interface CashierSession {
  id: number;
  cashier_id: number;
  user_id: number;
  ouverture_at: string;
  fermeture_at?: string;
  fond_initial: number;
  fond_final?: number;
  ecart?: number;
}

export interface RestaurantStats {
  general: {
    total_commandes: number;
    chiffre_affaires: number;
    panier_moyen: number;
    clients_uniques: number;
  };
  top_products: Array<{
    id: number;
    nom: string;
    category_nom: string;
    quantite_vendue: number;
    montant_total: number;
  }>;
  ventes_par_categorie: Array<{
    id: number;
    nom: string;
    total_commandes: number;
    montant_total: number;
  }>;
}

export interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data: T;
  count?: number;
}
