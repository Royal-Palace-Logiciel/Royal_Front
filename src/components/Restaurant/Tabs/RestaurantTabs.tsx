import { RestaurantActionButton } from '../RestaurantActionButton';
import React from 'react';
import { ShoppingCart, UtensilsCrossed, Package, DollarSign, History, FileText, ClipboardList, Building2, FileSpreadsheet } from 'lucide-react';
import AuthService from '../../../services/authService';
import { filterTabsByRole } from '../../../utils/permissions';

const TABS = [
  { id: 'commandes', label: 'Commandes', icon: <ShoppingCart size={16} /> },
  { id: 'menu', label: 'Menu', icon: <UtensilsCrossed size={16} /> },
  { id: 'conference', label: 'Salle de conférence', icon: <Building2 size={16} /> },
  { id: 'stock', label: 'Stock', icon: <Package size={16} /> },
  { id: 'caisse', label: 'Caisse', icon: <DollarSign size={16} /> },
  { id: 'historique', label: 'Historique', icon: <History size={16} /> },
  { id: 'rapports', label: 'Rapports', icon: <FileText size={16} /> },
  { id: 'rapport-vente', label: 'Rapport de vente', icon: <FileSpreadsheet size={16} /> },
  { id: 'inventaire', label: 'Inventaire', icon: <ClipboardList size={16} /> },
];

interface RestaurantTabsProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
}

export const RestaurantTabs: React.FC<RestaurantTabsProps> = ({ activeTab, setActiveTab }) => {
  const currentUser = AuthService.getCurrentUser();
  const role = String(currentUser?.role || '').toLowerCase();
  const roleTabs = role === 'manager'
    ? TABS.filter((tab) => tab.id !== 'inventaire')
    : role === 'stock_manager'
      ? TABS.filter((tab) => tab.id === 'menu' || tab.id === 'stock')
      : role === 'receptioniste'
        ? TABS.filter((tab) => ['commandes', 'menu', 'conference', 'stock', 'historique'].includes(tab.id))
        : TABS;
  const visibleTabs = role === 'manager' || role === 'stock_manager'
    ? roleTabs
    : filterTabsByRole(roleTabs, role);

  return (
    <div 
      className="flex gap-1 rounded-2xl p-1 w-full overflow-x-auto hide-scrollbar xl:grid xl:grid-flow-col xl:auto-cols-max xl:gap-0.5 xl:justify-between xl:overflow-x-hidden"
      style={{
        backgroundColor: 'var(--color-surface)',
        border: '1px solid var(--color-border)',
      }}
    >
      {visibleTabs.map((tab) => (
        <RestaurantActionButton 
          key={tab.id} 
          onClick={() => setActiveTab(tab.id)}
          className={`flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-center text-xs font-medium transition-all md:px-4 md:py-2.5 md:text-sm xl:w-auto xl:gap-1 xl:px-2 xl:text-sm ${
            activeTab === tab.id ? 'text-black' : 'text-muted hover:text-secondary'
          }`}
          style={{
            backgroundColor: activeTab === tab.id ? 'var(--color-accent)' : 'transparent',
            boxShadow: activeTab === tab.id ? 'var(--shadow-accent)' : 'none',
          }}
        >
          {tab.icon}
          <span className="whitespace-nowrap leading-tight">{tab.label}</span>
        </RestaurantActionButton>
      ))}
    </div>
  );
};
