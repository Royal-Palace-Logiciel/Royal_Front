import React from 'react';
import { BarActionButton } from './BarActionButton';
import { BAR_TABS, BarTabId } from '../../data/Bar.data';
import AuthService from '../../services/authService';
import { filterTabsByRole } from '../../utils/permissions';

interface Props {
  activeTab: BarTabId;
  onTabChange: (id: BarTabId) => void;
}

export const BarTabs: React.FC<Props> = ({ activeTab, onTabChange }) => {
  const currentUser = AuthService.getCurrentUser();
  const role = String(currentUser?.role || '').toLowerCase();
  const managerTabs = [...BAR_TABS].filter((tab) =>
    !['equipement', 'historique', 'historique-produits'].includes(tab.id)
  );
  const visibleTabs = role === 'manager'
    ? managerTabs
    : filterTabsByRole([...BAR_TABS], role)
      .filter((tab) => tab.id !== 'equipement' || role === 'admin');

  return (
    <div className="flex gap-1 bg-surface border border-base rounded-2xl p-1 overflow-x-auto scrollbar-hide">
      {visibleTabs.map(tab => (
        <BarActionButton
          key={tab.id}
          onClick={() => onTabChange(tab.id as BarTabId)}
          className={`px-3 sm:px-5 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-medium transition-all whitespace-nowrap flex-shrink-0 ${
            activeTab === tab.id
              ? 'bg-accent-4 text-accent'
              : 'text-muted hover:text-primary'
          }`}
        >
          {tab.label}
        </BarActionButton>
      ))}
    </div>
  );
};