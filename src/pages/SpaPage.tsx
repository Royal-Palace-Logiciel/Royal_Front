// src/pages/SpaPage.tsx — module SPA : réservations, masseurs et tarifs.
import React, { useEffect, useState } from 'react';
import { CalendarDays, History, UserRoundCog, Waves } from 'lucide-react';
import AuthService from '../services/authService';
import spaService, { SpaTarif } from '../services/spa.service';
import { isAdmin, isManager } from '../utils/permissions';
import { useToast } from '../context/ToastContext';
import { SpaHistorique } from '../components/Spa/SpaHistorique';
import { SpaReservations } from '../components/Spa/SpaReservations';
import { SpaMasseurs } from '../components/Spa/SpaMasseurs';
import { SpaPiscine } from '../components/Spa/SpaPiscine';

type SpaTab = 'reservations' | 'piscine' | 'masseurs' | 'historique';

export const SpaPage: React.FC = () => {
  const { showToast } = useToast();
  const currentUser = AuthService.getCurrentUser();
  const admin = isAdmin(currentUser);
  const canSeeHistory = admin || isManager(currentUser);
  const [tab, setTab] = useState<SpaTab>('reservations');
  const [tarifs, setTarifs] = useState<SpaTarif[]>([]);

  const notify = (message: string, type: 'success' | 'error' = 'success') => showToast(message, type);

  const loadTarifs = async () => {
    try {
      setTarifs(await spaService.getTarifs(admin));
    } catch {
      notify('Impossible de charger les tarifs.', 'error');
    }
  };

  useEffect(() => { void loadTarifs(); }, []);

  const tabs: Array<{ id: SpaTab; label: string; icon: React.ReactNode; visible: boolean }> = [
    { id: 'reservations', label: 'Réservations massage', icon: <CalendarDays size={16} />, visible: true },
    { id: 'masseurs', label: 'Masseurs', icon: <UserRoundCog size={16} />, visible: admin },
    { id: 'piscine', label: 'Piscine', icon: <Waves size={16} />, visible: true },
    { id: 'historique', label: 'Historique', icon: <History size={16} />, visible: canSeeHistory },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-primary text-xl font-bold sm:text-2xl md:text-3xl" style={{ fontFamily: 'Playfair Display, serif' }}>SPA & Bien-être</h2>
          <p className="mt-1 text-xs text-muted sm:text-sm">Piscine, prestations et réservations de massage</p>
        </div>
        <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-xl bg-accent">
          <Waves size={24} className="text-black" />
        </div>
      </div>

      <div className="flex gap-1 overflow-x-auto rounded-2xl border border-base bg-surface p-1">
        {tabs.filter((item) => item.visible).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition ${tab === item.id ? 'bg-accent-4 text-accent' : 'text-muted hover:text-primary'}`}
          >
            {item.icon}{item.label}
          </button>
        ))}
      </div>

      {tab === 'reservations' && <SpaReservations isAdmin={admin} notify={notify} />}
      {tab === 'piscine' && <SpaPiscine tarifs={tarifs.filter((tarif) => tarif.actif)} notify={notify} />}
      {tab === 'masseurs' && admin && <SpaMasseurs notify={notify} />}
      {tab === 'historique' && canSeeHistory && <SpaHistorique refreshKey={0} isAdmin={admin} notify={notify} />}
    </div>
  );
};

export default SpaPage;
