import type { RestaurantPaymentAllocation } from '../../types/restaurant';

export interface TableRestaurant {
  id: number;
  numero: string;
  capacite: number;
  statut: 'LIBRE' | 'OCCUPEE' | 'RESERVEE' | 'HORS_SERVICE';
}

export interface Order {
  id: number;
  client_id: number | null;
  table_id: number | null;
  source_module: 'RESTAURANT' | 'BAR' | 'HOTEL';
  montant_total: number;
  total?: number;
  statut: 'EN_ATTENTE' | 'EN_COURS' | 'SERVIE' | 'PAYE' | 'PAYEE' | 'ANNULEE';
  created_at: string;
  moyen_paiement?: string | null;
  modes_paiement?: RestaurantPaymentAllocation[];
  paiements?: Array<{
    payment_id: number;
    invoice_id: number | null;
    montant: number;
    moyen_paiement: string;
  }>;
  table_numero?: string;
  table?: TableRestaurant;
  items?: OrderItem[];
  supplements?: OrderSupplement[];
  notes?: string;
  location_type?: string;
  special_person_name?: string;
}

export interface OrderSupplement {
  id?: number;
  order_id?: number;
  stock_product_id?: number | null;
  nom: string;
  quantite: number;
  prix_unitaire: number;
}

export interface OrderItem {
  id: number;
  order_id: number;
  product_id: number;
  quantite: number;
  prix_unitaire: number;
  product_nom?: string;
  offert?: boolean | number;
  product?: Product;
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

export interface Product {
  id: number;
  category_id: number;
  code: string;
  nom: string;
  unite: string;
  prix_achat: number;
  prix_vente: number;
  quantite_stock?: number;
  actif: boolean;
  type_produit: 'MATIERE_PREMIERE' | 'PRODUIT_FINI' | 'CONSOMMABLE' | 'SERVICE' | 'MATERIEL';
  category?: Category;
  couleur?: string; // <-- Propriété de couleur ajoutée ici
}

export interface Category {
  id: number;
  nom: string;
}

export interface Client {
  id: number;
  code_client: string;
  nom: string;
  prenom: string;
  telephone: string;
  email: string;
  adresse?: string;
  date_naissance?: string;
  type_piece?: string;
  numero_piece?: string;
  statut?: string;
}

// ==================== INVENTAIRE ====================

export interface ProductHistoryItem {
  date_vente: string;      // 'YYYY-MM-DD'
  product_id: number;
  produit: string;
  categorie: string;
  quantite_totale: number;
  montant_total: number;
  nb_commandes: number;
}

export interface ProductHistoryGroup {
  date: string;
  totalArticles: number;
  totalMontant: number;
  items: ProductHistoryItem[];
}
