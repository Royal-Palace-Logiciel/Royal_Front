import React, { useEffect, useState } from 'react';
import { StatCard } from '../components/UI';
import { formatCurrency } from '../utils/data';
import financeService, { FinancialStats, FinancialTransaction, isCollectedInflow, isFinancialInflow } from '../services/finance.service';
import api from '../lib/api';
import { Link } from 'react-router-dom';
import {
  DollarSign, TrendingUp, TrendingDown, Package,
  AlertTriangle, Hotel,
  UtensilsCrossed, Wine, Waves, ArrowUpRight, ArrowDownRight
} from 'lucide-react';
import { XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, BarChart, Bar } from 'recharts';

interface ModuleStockItem {
  id?: string | number;
  nom?: string;
  module?: string;
  categorie?: string;
  quantite: number;
  status?: string;
  unite?: string;
}

interface StockApiItem {
  id?: number;
  product_id?: number;
  nom?: string;
  product_nom?: string;
  categorie?: string;
  product_categorie?: string;
  category_nom?: string;
  category_name?: string;
  quantite?: number;
  seuil_minimum?: number;
  unite?: string;
  product_unite?: string;
}

const mapStockItems = (items: StockApiItem[], module: string): ModuleStockItem[] => items.map((item) => {
  const quantite = Number(item.quantite ?? 0);
  const seuilMinimum = Number(item.seuil_minimum ?? 0);
  return {
    id: item.product_id ?? item.id,
    nom: item.product_nom || item.nom || 'Article',
    categorie: item.category_nom || item.category_name || item.product_categorie || item.categorie || module,
    quantite,
    unite: item.unite || item.product_unite || 'unités',
    module,
    status: quantite <= 0 ? 'epuise' : seuilMinimum > 0 && quantite <= seuilMinimum ? 'faible' : 'disponible',
  };
});

const EMPTY_FINANCIAL_STATS: FinancialStats = {
  totalEntrees: 0, totalSorties: 0, beneficeNet: 0,
  totalValeurStock: 0, totalRevenu: 0, totalDepenses: 0, soldeGlobal: 0, modules: [],
};

const normalizeModule = (module?: string) => {
  const normalized = String(module || 'general')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  // Map disabled hebergement to hotel for display purposes
  if (normalized.includes('hebergement')) return 'hotel';
  return normalized;
};

const COLORS = ['#d4a847', '#c4953a', '#e8c86a', '#f5e4a0'];

export const Dashboard: React.FC = () => {
  const [financialStats, setFinancialStats] = useState<FinancialStats>(EMPTY_FINANCIAL_STATS);
  const [financialLoaded, setFinancialLoaded] = useState(false);
  const [recentTransactions, setRecentTransactions] = useState<FinancialTransaction[]>([]);
  const [revenueData, setRevenueData] = useState<Array<Record<string, string | number>>>([]);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [liveStocks, setLiveStocks] = useState<{
    bar: ModuleStockItem[];
    restaurant: ModuleStockItem[];
    hotel: ModuleStockItem[];
  }>({
    bar: [],
    restaurant: [],
    hotel: [],
  });

  useEffect(() => {
    const loadDashboardData = async () => {
      const currentYear = new Date().getFullYear();
      try {
        const [summary, transactions, currentYearReports, previousYearReports] = await Promise.all([
          financeService.getFinancialStats(),
          financeService.getTransactions({ include_closed: true }),
          financeService.getMonthlyDepartmentReport({ year: currentYear }),
          financeService.getMonthlyDepartmentReport({ year: currentYear - 1 }),
        ]);

        setFinancialStats(summary);
        setFinancialLoaded(true);
        setRecentTransactions(transactions
          .filter((transaction) => !isFinancialInflow(transaction.type_flux) || isCollectedInflow(transaction))
          .slice(0, 6));
        const reports = [...previousYearReports, ...currentYearReports];
        const months = Array.from({ length: 6 }, (_, index) => {
          const date = new Date(currentYear, new Date().getMonth() - 5 + index, 1);
          const entry: Record<string, string | number> = {
            mois: date.toLocaleDateString('fr-FR', { month: 'short' }),
            hotel: 0,
            restaurant: 0,
            bar: 0,
            spa: 0,
          };
          reports
            .filter((report) => Number(report.year) === date.getFullYear() && Number(report.month) === date.getMonth() + 1)
            .forEach((report) => {
              const department = normalizeModule(report.department);
              if (department in entry && department !== 'mois') {
                entry[department] = Number(entry[department]) + Number(report.ca || 0);
              }
            });
          return entry;
        });
        setRevenueData(months);
        setDashboardError(null);
      } catch (err) {
        console.error('Erreur chargement finances dashboard:', err);
        setDashboardError('Les données financières du tableau de bord n’ont pas pu être chargées.');
      }

      // Récupérer dynamiquement les stocks depuis les APIs backend si disponibles
      try {
        const [barRes, locationsRes, hotelRes] = await Promise.allSettled([
          api.get('/api/bar/stock'),
          api.get('/api/restaurant/stock/locations'),
          api.get('/api/stock/stocks/with-products?location_id=5'),
        ]);

        const barData = barRes.status === 'fulfilled' ? barRes.value.data?.data : null;
        const hotelData = hotelRes.status === 'fulfilled' ? hotelRes.value.data?.data : null;
        let restaurantData: StockApiItem[] | null = null;
        let restaurantStockFailed = locationsRes.status === 'rejected';
        if (locationsRes.status === 'fulfilled' && Array.isArray(locationsRes.value.data?.data)) {
          const restaurantLocation = locationsRes.value.data.data.find(
            (location: { id: number; nom: string }) => location.nom.trim().toLocaleLowerCase('fr-FR') === 'restaurant'
          );
          if (restaurantLocation) {
            const [ingredientsRes, extrasRes] = await Promise.allSettled([
              api.get('/api/restaurant/stock', { params: { location_id: restaurantLocation.id } }),
              api.get('/api/restaurant/stock', { params: { location_id: restaurantLocation.id, type_produit: 'CONSOMMABLE' } }),
            ]);
            if (ingredientsRes.status === 'fulfilled' && extrasRes.status === 'fulfilled'
              && Array.isArray(ingredientsRes.value.data?.data) && Array.isArray(extrasRes.value.data?.data)) {
              restaurantData = [...ingredientsRes.value.data.data, ...extrasRes.value.data.data];
            } else {
              restaurantStockFailed = true;
            }
          } else {
            restaurantStockFailed = true;
          }
        } else {
          restaurantStockFailed = true;
        }

        if ([barRes, hotelRes].some((result) => result.status === 'rejected')
          || restaurantStockFailed
          || !Array.isArray(barData)
          || !Array.isArray(hotelData)) {
          setDashboardError((current) => current || 'Certains stocks n’ont pas pu être chargés depuis le serveur.');
        }

        setLiveStocks({
          bar: Array.isArray(barData) ? mapStockItems(barData, 'Bar') : [],
          restaurant: restaurantData ? mapStockItems(restaurantData, 'Restaurant') : [],
          hotel: Array.isArray(hotelData) ? mapStockItems(hotelData, 'Hôtel') : [],
        });
      } catch (err) {
        console.error('Erreur chargement stocks live:', err);
        setDashboardError((current) => current || 'Les stocks n’ont pas pu être chargés depuis le serveur.');
      }
    };
    void loadDashboardData();
  }, []);

  const moduleSummary = (module: string) => financialStats.modules
    .filter(item => normalizeModule(item.module) === module)
    .reduce(
      (total, item) => ({
        module,
        entrees: total.entrees + Number(item.entrees || 0),
        sorties: total.sorties + Number(item.sorties || 0),
        solde: total.solde + Number(item.solde || 0),
        valeurStock: total.valeurStock + Number(item.valeurStock || 0),
      }),
      { module, entrees: 0, sorties: 0, solde: 0, valeurStock: 0 }
    );
  // Note: 'hebergement' module removed from display as it's disabled
  const hotel = moduleSummary('hotel');
  const restaurant = moduleSummary('restaurant');
  const bar = moduleSummary('bar');
  const spa = moduleSummary('spa');

  const barItems = liveStocks.bar;
  const restaurantItems = liveStocks.restaurant;
  const hotelItems = liveStocks.hotel;

  const totalStockValue = financialStats.totalValeurStock;

  // Liste consolidée pour les alertes de stock
  const allStockItems: ModuleStockItem[] = [...barItems, ...restaurantItems, ...hotelItems];
  const stockAlerts = allStockItems.filter(s => s.status && s.status !== 'disponible').length;
  const displayAlertItems = allStockItems.filter(s => s.status && s.status !== 'disponible').slice(0, 6);

  const pieData = [
    { name: 'Hôtel', value: hotel.entrees },
    { name: 'Restaurant', value: restaurant.entrees },
    { name: 'Bar', value: bar.entrees },
    { name: 'SPA', value: spa.entrees },
  ];

  const moduleCards = [
    { label: 'Hôtel', solde: hotel.solde, entrees: hotel.entrees, sorties: hotel.sorties, valeurStock: hotel.valeurStock, icon: <Hotel size={16} className="text-black" />, gradient: 'from-accent to-accent-2' },
    { label: 'Restaurant', solde: restaurant.solde, entrees: restaurant.entrees, sorties: restaurant.sorties, valeurStock: restaurant.valeurStock, icon: <UtensilsCrossed size={16} className="text-black" />, gradient: 'from-accent to-accent-2' },
    { label: 'Bar & Lounge', solde: bar.solde, entrees: bar.entrees, sorties: bar.sorties, valeurStock: bar.valeurStock, icon: <Wine size={16} className="text-black" />, gradient: 'from-accent to-accent-2' },
    { label: 'SPA — Piscine', solde: spa.solde, entrees: spa.entrees, sorties: spa.sorties, valeurStock: spa.valeurStock, icon: <Waves size={16} className="text-black" />, gradient: 'from-accent to-accent-2' },
  ];

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div 
          style={{
            backgroundColor: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
            borderRadius: '12px',
            padding: '16px',
            boxShadow: 'var(--shadow-lg)',
          }}
        >
          <p style={{ color: 'var(--color-muted)', fontSize: '11px', fontWeight: 600, marginBottom: '8px' }}>{label}</p>
          {payload.map((entry: any) => (
            <div key={entry.name} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px' }}>
              <div style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: entry.color }} />
              <span style={{ color: 'var(--color-muted)' }}>{entry.name}:</span>
              <span style={{ color: 'var(--color-primary)', fontWeight: 600 }}>{formatCurrency(entry.value)}</span>
            </div>
          ))}
        </div>
      );
    }
    return null;
  };

  return (
    <div className="w-full space-y-8">
      {dashboardError && (
        <div role="alert" className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          {dashboardError}
        </div>
      )}
      {/* Hero Stats */}
      <div className="w-full">
        <div className="mb-6">
          <h2 className="text-primary text-2xl font-bold" style={{ fontFamily: 'Playfair Display, serif' }}>
            Vue d'ensemble
          </h2>
          <p className="text-muted text-sm mt-1">Performance globale de la plateforme Royal Palace</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 w-full">
          <StatCard
            title="Solde Global"
            value={financialLoaded ? financialStats.beneficeNet : '—'}
            icon={<DollarSign size={20} className="text-black" />}
            gradient="from-accent to-accent-2"
            subtitle="Entrées moins sorties financières enregistrées"
            isCurrency
          />
          <StatCard
            title="Encaissements réels"
            value={financialLoaded ? financialStats.totalEntrees : '—'}
            icon={<TrendingUp size={20} className="text-black" />}
            gradient="from-accent to-accent-2"
            subtitle={financialLoaded
              ? `${recentTransactions.filter(isCollectedInflow).length} encaissements récents`
              : 'Données financières indisponibles'}
            isCurrency
          />
          <StatCard
            title="Dépenses enregistrées"
            value={financialLoaded ? financialStats.totalSorties : '—'}
            icon={<TrendingDown size={20} className="text-black" />}
            gradient="from-accent to-accent-2"
            subtitle={financialLoaded
              ? `${recentTransactions.filter(t => !isFinancialInflow(t.type_flux)).length} transactions récentes`
              : 'Données financières indisponibles'}
            isCurrency
          />
          <StatCard
            title="Valeur des stocks valorisables"
            value={financialLoaded ? totalStockValue : '—'}
            icon={<Package size={20} className="text-black" />}
            gradient="from-accent to-accent-2"
            subtitle={`${stockAlerts} alertes • coût d’achat Bar indisponible`}
            isCurrency
          />
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 w-full">
        {/* Revenue Chart */}
        <div 
          className="lg:col-span-2 rounded-2xl p-6 w-full"
          style={{
            backgroundColor: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
          }}
        >
          <div className="flex items-center justify-between mb-6">
            <div>
              <h3 className="text-primary font-semibold">Encaissements mensuels par module</h3>
              <p className="text-muted text-sm">Données issues des rapports financiers</p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--color-accent)', fontSize: '14px', fontWeight: 600 }}>
              <TrendingUp size={16} />
              <span>Solde : {financialLoaded ? formatCurrency(financialStats.beneficeNet) : '—'}</span>
            </div>
          </div>
          <div className="w-full h-[280px]">
            {financialLoaded ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={revenueData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                  <XAxis dataKey="mois" tick={{ fill: 'var(--color-muted)', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: 'var(--color-muted)', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => `${(v/1000).toFixed(0)}k MGA`} />
                  <Tooltip content={<CustomTooltip />} />
                  <Bar dataKey="hotel" name="Hôtel" fill="#d4a847" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="restaurant" name="Restaurant" fill="#c4953a" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="bar" name="Bar" fill="#e8c86a" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="spa" name="SPA" fill="#f5e4a0" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div role="status" className="flex h-full items-center justify-center text-sm text-muted">
                Rapport financier indisponible
              </div>
            )}
          </div>
        </div>

        {/* Pie Chart */}
        <div 
          className="rounded-2xl p-6 w-full"
          style={{
            backgroundColor: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
          }}
        >
          <div className="mb-6">
            <h3 className="text-primary font-semibold">Répartition Revenus</h3>
            <p className="text-muted text-sm">Par module</p>
          </div>
          <div className="w-full h-[180px]">
            {financialLoaded ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={pieData} cx="50%" cy="50%" innerRadius={50} outerRadius={80} paddingAngle={3} dataKey="value">
                    {pieData.map((_, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value: number) => [formatCurrency(value), '']} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div role="status" className="flex h-full items-center justify-center text-sm text-muted">
                Données financières indisponibles
              </div>
            )}
          </div>
          <div className="space-y-2 mt-4">
            {pieData.map((entry, i) => (
              <div key={entry.name} className="flex items-center justify-between text-sm">
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: COLORS[i] }} />
                  <span className="text-muted">{entry.name}</span>
                </div>
                <span className="text-primary font-medium">{financialLoaded ? formatCurrency(entry.value) : '—'}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Module Cards */}
      <div className="w-full">
        <h3 className="text-primary font-semibold mb-4">Performance par Module</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 w-full">
          {moduleCards.map((mod) => (
            <div 
              key={mod.label} 
              className="rounded-2xl p-5 transition-all group relative overflow-hidden w-full"
              style={{
                backgroundColor: 'var(--color-surface)',
                border: '1px solid var(--color-border)',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.borderColor = 'var(--color-accent)';
                e.currentTarget.style.boxShadow = 'var(--shadow-accent)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = 'var(--color-border)';
                e.currentTarget.style.boxShadow = 'none';
              }}
            >
              <div className={`absolute inset-0 bg-gradient-to-br ${mod.gradient} opacity-0 group-hover:opacity-5 transition-opacity`} />
              <div className="flex items-center justify-between mb-3">
                <div className={`w-9 h-9 rounded-xl bg-gradient-to-br ${mod.gradient} flex items-center justify-center`}>
                  {mod.icon}
                </div>
                {financialLoaded ? (
                  <div className={`flex items-center gap-1 text-xs font-semibold ${mod.solde >= 0 ? 'text-accent' : 'text-danger'}`}>
                    {mod.solde >= 0 ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
                    Net
                  </div>
                ) : <span className="text-xs font-semibold text-muted">Indisponible</span>}
              </div>
              <p className="text-muted text-xs font-medium mb-1">{mod.label}</p>
              <p className="text-primary font-bold text-xl">{financialLoaded ? formatCurrency(mod.solde) : '—'}</p>
              <div className="grid grid-cols-1 gap-1 mt-3 pt-3" style={{ borderTop: '1px solid var(--color-border)' }}>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-muted">Entrées</p>
                  <p className="text-xs text-accent font-semibold text-right whitespace-nowrap">{financialLoaded ? formatCurrency(mod.entrees) : '—'}</p>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-muted">Sorties</p>
                  <p className="text-xs text-danger font-semibold text-right whitespace-nowrap">{financialLoaded ? formatCurrency(mod.sorties) : '—'}</p>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-muted">Stock</p>
                  <p className="text-xs text-primary font-semibold text-right whitespace-nowrap">{financialLoaded ? formatCurrency(mod.valeurStock) : '—'}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 w-full">
        {/* Recent Transactions */}
        <div 
          className="rounded-2xl overflow-hidden w-full"
          style={{
            backgroundColor: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
          }}
        >
          <div className="flex items-center justify-between px-6 py-4" style={{ borderBottom: '1px solid var(--color-border)' }}>
            <h3 className="text-primary font-semibold">Dernières Transactions</h3>
            <Link to="/finances" className="text-accent text-sm hover:text-accent-2 transition-colors">Tout voir</Link>
          </div>
          <div className="divide-y" style={{ borderColor: 'var(--color-border)' }}>
            {recentTransactions.map(tx => {
              const isInflow = isFinancialInflow(tx.type_flux);
              return (
              <div key={tx.id} className="flex items-center gap-4 px-6 py-3 transition-colors" style={{ borderBottom: '1px solid var(--color-border)' }}>
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${
                  isInflow ? 'bg-accent-4' : 'bg-danger-bg'
                }`}>
                  {isInflow
                    ? <ArrowUpRight size={16} className="text-accent" />
                    : <ArrowDownRight size={16} className="text-danger" />
                  }
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-primary text-sm font-medium truncate">{tx.description}</p>
                  <p className="text-muted text-xs capitalize">{tx.module} • {tx.type_flux}</p>
                </div>
                <div className="text-right">
                  <p className={`font-bold text-sm ${isInflow ? 'text-accent' : 'text-danger'}`}>
                    {isInflow ? '+' : '-'}{formatCurrency(tx.montant)}
                  </p>
                  <p className="text-subtle text-xs">
                    {new Date(tx.created_at).toLocaleDateString('fr-FR')}
                  </p>
                </div>
              </div>
              );
            })}
            {recentTransactions.length === 0 && (
              <p className="px-6 py-8 text-center text-sm text-muted">
                {financialLoaded ? 'Aucune transaction récente.' : 'Historique financier indisponible.'}
              </p>
            )}
          </div>
        </div>

        {/* Stock Alerts */}
        <div 
          className="rounded-2xl overflow-hidden w-full"
          style={{
            backgroundColor: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
          }}
        >
          <div className="flex items-center justify-between px-6 py-4" style={{ borderBottom: '1px solid var(--color-border)' }}>
            <h3 className="text-primary font-semibold flex items-center gap-2">
              <AlertTriangle size={16} className="text-accent" />
              Alertes Stock
            </h3>
            <span 
              className="text-xs px-2.5 py-0.5 rounded-full font-medium"
              style={{
                backgroundColor: 'var(--color-accent-4)',
                color: 'var(--color-accent)',
                border: '1px solid var(--color-accent)',
              }}
            >
              {stockAlerts} alertes
            </span>
          </div>
          <div className="divide-y" style={{ borderColor: 'var(--color-border)' }}>
            {displayAlertItems.map((item, index) => (
              <div key={item.id ?? `alert-${index}`} className="flex items-center gap-4 px-6 py-3 transition-colors" style={{ borderBottom: '1px solid var(--color-border)' }}>
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${
                  item.status === 'epuise' ? 'bg-danger-bg' : 'bg-accent-4'
                }`}>
                  <Package size={16} className={item.status === 'epuise' ? 'text-danger' : 'text-accent'} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-primary text-sm font-medium truncate">{item.nom}</p>
                  <p className="text-muted text-xs capitalize">{item.module} • {item.categorie || 'Stock'}</p>
                </div>
                <div className="text-right">
                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                    item.status === 'epuise' 
                      ? 'text-danger border border-danger' 
                      : 'text-accent border border-accent'
                  }`} style={{
                    backgroundColor: item.status === 'epuise' ? 'var(--color-danger-bg)' : 'var(--color-accent-4)',
                  }}>
                    {item.status === 'epuise' ? 'Épuisé' : `Faible: ${item.quantite} ${item.unite || 'unités'}`}
                  </span>
                </div>
              </div>
            ))}
            {displayAlertItems.length === 0 && (
              <p className="px-6 py-8 text-center text-sm text-muted">Aucune alerte de stock.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
