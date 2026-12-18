// src/services/finance.service.ts
import api from '../lib/api';

// ==================== TYPES ====================

export interface Invoice {
  id: number;
  client_id: number | null;
  montant_total: number;
  statut: string;
  created_at?: string;
}

export interface InvoiceItem {
  id: number;
  invoice_id: number;
  description: string;
  montant: number;
}

export interface Payment {
  id: number;
  client_id: number | null;
  invoice_id: number | null;
  montant: number;
  moyen_paiement: string;
  created_at?: string;
}

export interface FinancialTransaction {
  id: number;
  client_id: number | null;
  module: string;
  type_flux: string;
  montant: number;
  moyen_paiement?: string;
  reference_id: number | null;
  ref_flux_global: string | null;
  description: string;
  statut_sync: string;
  synced_at: string | null;
  created_at: string;
  cloturee?: boolean | number;
  cloture_at?: string | null;
  pdj_inclus?: boolean;
  reservation_moyen_paiement?: string;
  reservation_client_nom?: string;
  reservation_client_prenom?: string;
  reservation_room_numero?: string;
}

export interface InvoiceWithDetails extends Invoice {
  items: InvoiceItem[];
  payments: Payment[];
}

export interface ModuleCaisseSolde {
  solde: number;
  entrees: number;
  sorties: number;
}

export interface MonthlyDepartmentReport {
  department: string;
  year: number;
  month: number;
  ca: number;
  charges: number;
  solde: number;
}

export interface PeriodDepartmentReport {
  department: string;
  start_date: string;
  end_date: string;
  ca: number;
  charges: number;
  solde: number;
}

export interface FinancialStats {
  totalEntrees: number;
  totalSorties: number;
  totalValeurStock: number;
  beneficeNet: number;
  totalRevenu: number;
  totalDepenses: number;
  soldeGlobal: number;
  modules: Array<{
    module: string;
    entrees: number;
    sorties: number;
    solde: number;
    valeurStock: number;
  }>;
}

export const isFinancialInflow = (typeFlux?: string) =>
  String(typeFlux || '').trim().toUpperCase().startsWith('ENTREE');

export const isFinancialOutflow = (typeFlux?: string) =>
  String(typeFlux || '').trim().toUpperCase().startsWith('SORTIE');

export const isCollectedInflow = (transaction: Pick<FinancialTransaction, 'type_flux' | 'moyen_paiement'>) =>
  isFinancialInflow(transaction.type_flux)
  && !['', 'CREDIT', 'GRATUIT', 'OFFERT', 'CHAMBRE', 'MULTI'].includes(String(transaction.moyen_paiement || '').trim().toUpperCase());

const responseData = <T = unknown>(payload: unknown, endpoint: string): T => {
  if (!payload || typeof payload !== 'object' || !('data' in payload)) {
    throw new Error(`Réponse invalide du service Finance (${endpoint}).`);
  }
  return (payload as { data: T }).data;
};

const responseArray = <T>(payload: unknown, endpoint: string): T[] => {
  const data = responseData(payload, endpoint);
  if (!Array.isArray(data)) {
    throw new Error(`Liste invalide reçue du service Finance (${endpoint}).`);
  }
  return data as T[];
};

// ==================== API SERVICE ====================

export const financeService = {
  // ==================== INVOICES ====================
  
  async getInvoices(params?: { client_id?: number; statut?: string }): Promise<Invoice[]> {
    const response = await api.get('/api/finance/invoices', { params });
    return responseArray<Invoice>(response.data, 'factures');
  },

  async getInvoiceById(id: number): Promise<Invoice> {
    const response = await api.get(`/api/finance/invoices/${id}`);
    return responseData<Invoice>(response.data, 'facture');
  },

  async getInvoiceDetail(id: number): Promise<InvoiceWithDetails> {
    const response = await api.get(`/api/finance/invoices/${id}/detail`);
    return responseData<InvoiceWithDetails>(response.data, 'détail de facture');
  },

  async createInvoice(data: { client_id: number; items: Array<{ description: string; montant: number }> }) {
    try {
      const response = await api.post('/api/finance/invoices', data);
      return response.data.data;
    } catch (error) {
      console.error('❌ Erreur createInvoice:', error);
      throw error;
    }
  },

  // ==================== PAYMENTS ====================
  
  async getPayments(params?: { client_id?: number; invoice_id?: number }) {
    const response = await api.get('/api/finance/payments', { params });
    return responseArray<Payment>(response.data, 'paiements');
  },

  async getPaymentById(id: number): Promise<Payment> {
    const response = await api.get(`/api/finance/payments/${id}`);
    return responseData<Payment>(response.data, 'paiement');
  },

  async recordPayment(data: { client_id: number; invoice_id: number; montant: number; moyen_paiement: string }) {
    try {
      const response = await api.post('/api/finance/payments', data);
      return response.data.data;
    } catch (error) {
      console.error('❌ Erreur recordPayment:', error);
      throw error;
    }
  },

  // ==================== FINANCIAL TRANSACTIONS ====================
  
  async getTransactions(params?: { client_id?: number; module?: string; type_flux?: string; include_closed?: boolean }) {
    // The API paginates at 20 rows by default. Finance needs the complete
    // ledger; otherwise a module total can exist while its history is absent.
    const allTransactions: FinancialTransaction[] = [];
    let page = 1;
    let totalPages = 1;
    let expectedTotal: number | null = null;

    do {
      const response = await api.get('/api/finance/transactions', {
        params: { ...params, page, limit: 100, sort: 'created_at', order: 'DESC' }
      });
      const pageTransactions = responseArray<FinancialTransaction>(response.data, 'transactions');
      if (pageTransactions.some((transaction) => !Number.isFinite(Number(transaction.montant)))) {
        throw new Error('Une transaction Finance contient un montant invalide.');
      }
      allTransactions.push(...pageTransactions);
      const pageCount = Number(response.data?.meta?.totalPages);
      if (!Number.isInteger(pageCount) || pageCount < 0) {
        throw new Error('Métadonnées de pagination invalides pour les transactions Finance.');
      }
      const pageTotal = Number(response.data?.meta?.total);
      if (!Number.isInteger(pageTotal) || pageTotal < 0 || (expectedTotal !== null && expectedTotal !== pageTotal)) {
        throw new Error('Le nombre total de transactions Finance est invalide ou incohérent entre les pages.');
      }
      expectedTotal = pageTotal;
      totalPages = pageCount;
      if (page <= totalPages && pageTransactions.length === 0) {
        throw new Error('La pagination Finance annonce des données mais aucune transaction n’a été renvoyée.');
      }
      page += 1;
    } while (page <= totalPages);

    if (expectedTotal !== allTransactions.length) {
      throw new Error('L’historique Finance reçu est incomplet.');
    }
    return allTransactions;
  },

  async getTransactionById(id: number): Promise<FinancialTransaction> {
    const response = await api.get(`/api/finance/transactions/${id}`);
    return responseData<FinancialTransaction>(response.data, 'transaction');
  },

  async createTransaction(data: {
    module: string;
    type_flux: 'ENTREE' | 'SORTIE';
    montant: number;
    description: string;
    client_id?: number | null;
    reference_id?: number | null;
  }) {
    const response = await api.post('/api/finance/transactions', data);
    return response.data.data as FinancialTransaction;
  },

  // Clôture de caisse : les transactions sortent de la caisse du jour (restent en historique).
  async closeTransactions(module: string, transactionIds: number[]) {
    const response = await api.post('/api/finance/transactions/close', { module, transaction_ids: transactionIds });
    return response.data.data as { closed_transactions: number };
  },

  // ==================== CLIENT STATEMENTS ====================
  
  async getClientStatement(clientId: number) {
    const response = await api.get(`/api/finance/clients/${clientId}/statement`);
    return responseArray(response.data, 'relevé client');
  },

  // ==================== FINANCIAL STATISTICS ====================
  
  async getFinancialStats(): Promise<FinancialStats> {
    const response = await api.get('/api/finance/summary');
    const data = responseData(response.data, 'synthèse');
    if (!data || typeof data !== 'object') {
      throw new Error('Synthèse financière invalide.');
    }
    const stats = data as Record<string, unknown>;
    const numericFields = ['totalEntrees', 'totalSorties', 'totalValeurStock', 'beneficeNet', 'totalRevenu', 'totalDepenses', 'soldeGlobal'];
    if (numericFields.some((field) => !Number.isFinite(Number(stats[field])))
      || !Array.isArray(stats.modules) || stats.modules.length === 0) {
      throw new Error('La synthèse financière est incomplète.');
    }
    const modules = (stats.modules as FinancialStats['modules']).map((module) => {
      if (!module.module
        || !Number.isFinite(Number(module.entrees))
        || !Number.isFinite(Number(module.sorties))
        || !Number.isFinite(Number(module.solde))
        || !Number.isFinite(Number(module.valeurStock))) {
        throw new Error('Une ventilation par module Finance est invalide.');
      }
      const entrees = Number(module.entrees);
      const sorties = Number(module.sorties);
      const solde = Number(module.solde);
      const valeurStock = Number(module.valeurStock);
      if (Math.abs(solde - (entrees - sorties)) > 0.01) {
        throw new Error(`Le solde du module ${module.module} est incohérent.`);
      }
      return { ...module, entrees, sorties, solde, valeurStock };
    });
    const result: FinancialStats = {
      totalEntrees: Number(stats.totalEntrees),
      totalSorties: Number(stats.totalSorties),
      totalValeurStock: Number(stats.totalValeurStock),
      beneficeNet: Number(stats.beneficeNet),
      totalRevenu: Number(stats.totalRevenu),
      totalDepenses: Number(stats.totalDepenses),
      soldeGlobal: Number(stats.soldeGlobal),
      modules,
    };
    const moduleTotals = modules.reduce((totals, module) => ({
      entrees: totals.entrees + module.entrees,
      sorties: totals.sorties + module.sorties,
      valeurStock: totals.valeurStock + module.valeurStock,
    }), { entrees: 0, sorties: 0, valeurStock: 0 });
    if (Math.abs(result.totalEntrees - moduleTotals.entrees) > 0.01
      || Math.abs(result.totalSorties - moduleTotals.sorties) > 0.01
      || Math.abs(result.totalValeurStock - moduleTotals.valeurStock) > 0.01
      || Math.abs(result.totalRevenu - result.totalEntrees) > 0.01
      || Math.abs(result.totalDepenses - result.totalSorties) > 0.01
      || Math.abs(result.beneficeNet - (result.totalEntrees - result.totalSorties)) > 0.01
      || Math.abs(result.soldeGlobal - result.beneficeNet) > 0.01) {
      throw new Error('Les totaux de la synthèse Finance sont incohérents.');
    }
    return result;
  },

  // ==================== MODULE CAISSE SOLDE ====================
  
  async getModuleCaisseSolde(module: string): Promise<ModuleCaisseSolde> {
    const transactions = await this.getTransactions({ module });

    const entrees = transactions
      .filter(isCollectedInflow)
      .reduce((sum, transaction) => sum + Number(transaction.montant), 0);

    const sorties = transactions
      .filter((transaction) => isFinancialOutflow(transaction.type_flux))
      .reduce((sum, transaction) => sum + Number(transaction.montant), 0);

    return {
      solde: entrees - sorties,
      entrees,
      sorties
    };
  },

  // ==================== MONTHLY / DEPARTMENT REPORTING ====================

  async getMonthlyDepartmentReport(params?: { department?: string; year?: number }): Promise<MonthlyDepartmentReport[]> {
    const response = await api.get('/api/finance/reports/monthly', { params });
    const rows = responseArray<MonthlyDepartmentReport>(response.data, 'rapport mensuel').map((row) => {
      if (!row.department
        || !Number.isInteger(Number(row.year))
        || !Number.isInteger(Number(row.month))
        || Number(row.month) < 1 || Number(row.month) > 12
        || ![row.ca, row.charges, row.solde].every((value) => Number.isFinite(Number(value)))) {
        throw new Error('Une ligne du rapport mensuel Finance est invalide.');
      }
      return {
        ...row,
        year: Number(row.year),
        month: Number(row.month),
        ca: Number(row.ca),
        charges: Number(row.charges),
        solde: Number(row.solde),
      };
    });
    if (params?.year !== undefined && rows.some((row) => row.year !== params.year)) {
      throw new Error('Le rapport mensuel Finance renvoie une année inattendue.');
    }
    return rows;
  },

  async getPeriodDepartmentReport(params: {
    period: 'daily' | 'weekly';
    department?: string;
    startDate: string;
    endDate: string;
  }): Promise<PeriodDepartmentReport[]> {
    const response = await api.get('/api/finance/reports/period', { params });
    return responseArray<PeriodDepartmentReport>(response.data, 'rapport périodique').map((row) => {
      if (!row.department || !row.start_date || !row.end_date
        || ![row.ca, row.charges, row.solde].every((value) => Number.isFinite(Number(value)))) {
        throw new Error('Une ligne du rapport Finance périodique est invalide.');
      }
      return {
        ...row,
        ca: Number(row.ca),
        charges: Number(row.charges),
        solde: Number(row.solde),
      };
    });
  },

  // ==================== INVOICE ITEMS ====================
  
  async getInvoiceItems(params?: { invoice_id?: number }) {
    const response = await api.get('/api/finance/invoice-items', { params });
    return responseArray<InvoiceItem>(response.data, 'lignes de facture');
  }
};

export default financeService;
