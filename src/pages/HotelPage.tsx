// src/pages/HotelPage.tsx
import React, { useState, useEffect, useRef } from 'react';
import {
  Hotel,
  Wifi,
  Coffee,
  Car,
  Sparkles,
  DoorOpen,
  Calendar,
  Users,
  ClipboardList,
  Hammer,
  Brush,
  LucideIcon,
  Plus,
  BedDouble,
  Menu,
  X,
  ChevronDown,
  Home,
  BarChart3,
  Settings,
  LogOut,
  User,
  TrendingUp,
  Bell,
  Search,
  Moon,
  Sun,
  Package,
  History
} from 'lucide-react';
import { formatCurrency, formatDate } from '../utils/data';
import { NumericInput } from '../components/ui/NumericInput';
import { RoomList } from '../components/Hotel/HotelRoomList';
import { ReservationList } from '../components/Hotel/HotellReservationList';
import { ReservationPlanning } from '../components/Hotel/ReservationPlanning';
import { EquipmentManager } from '../components/Hotel/HotelEquipmentManager';
import { MaintenanceManager } from '../components/Hotel/HotelMaintenanceManager';
import { HousekeepingManager } from '../components/Hotel/HotelHousekeepingManager';
import { HotelDailyOperationsReport } from '../components/Hotel/HotelDailyOperationsReport';
import { HotelRoomingList } from '../components/Hotel/HotelRoomingList';
import { ClientSearch } from '../components/Hotel/ClientSearch';
import { RoomFormModal } from '../components/Hotel/Modal/RoomFormModal';
import { ReservationFormModal } from '../components/Hotel/Modal/ReservationFormModal';
import { useRooms } from '../hooks/useRooms';
import { useReservations } from '../hooks/useReservations';
import { HOTEL_BANK_ACCOUNTS, reservationService } from '../services/reservation.service';
import { maintenanceService } from '../services/maintenance.service';
import type { HotelBankAccountId, HotelPaymentMethod } from '../services/reservation.service';
import { Room, Reservation } from '../types/hotel.types';
import { CaisseManager } from '../components/StockManager';
import { HotelMiniBar } from '../components/Hotel/HotelMiniBar';
import { HotelMiniBarSalesHistory } from '../components/Hotel/HotelMiniBarSalesHistory';
import { HotelProductHistory } from '../components/Hotel/HotelProductHistory';
import AuthService from '../services/authService';
import { filterTabsByRole, getDefaultTabForRole, isAdmin, isCashier } from '../utils/permissions';
import api from '../lib/api';
import { useToast } from '../context/ToastContext';

interface Tab {
  id: string;
  label: string;
  icon: LucideIcon;
  mobileLabel?: string;
}

const tabs: Tab[] = [
  { id: 'reservations', label: 'Réservations', icon: Calendar, mobileLabel: 'Réserv.' },
  { id: 'roomingList', label: 'Rooming List', icon: BedDouble, mobileLabel: 'Rooming' },
  { id: 'chambres', label: 'Chambres', icon: DoorOpen, mobileLabel: 'Chambres' },
  { id: 'clients', label: 'Clients', icon: Users, mobileLabel: 'Clients' },
  { id: 'equipements', label: 'Équipements', icon: Sparkles, mobileLabel: 'Équip.' },
  { id: 'maintenance', label: 'Maintenance', icon: Hammer, mobileLabel: 'Mainten.' },
  { id: 'housekeeping', label: 'Ménage', icon: Brush, mobileLabel: 'Ménage' },
  { id: 'stock', label: 'Frigo réception', icon: Package, mobileLabel: 'Frigo réception' },
  { id: 'rapports', label: 'Rapports', icon: ClipboardList, mobileLabel: 'Rapport' },
  { id: 'caisse', label: 'Finances', icon: BarChart3, mobileLabel: 'Finance' },
  
  { id: 'historiqueReservations', label: 'Historique', icon: History, mobileLabel: 'Historique' },
];

const hotelPaymentMethods: Array<{ value: HotelPaymentMethod; label: string }> = [
  { value: 'ESPECES', label: 'Espèces' },
  { value: 'TPE', label: 'TPE' },
  { value: 'MVOLA', label: 'MVola' },
  { value: 'ORANGE_MONEY', label: 'Orange Money' },
  { value: 'CARTE', label: 'Carte bancaire' },
  { value: 'VIREMENT', label: 'Virement bancaire' },
  { value: 'CREDIT', label: 'Crédit' },
  { value: 'GRATUIT', label: 'Gratuit' },
];

// Composant pour les statistiques responsives
const StatsCard: React.FC<{
  label: string;
  value: string | number;
  subValue?: string;
  icon?: LucideIcon;
  color?: string;
  className?: string;
}> = ({ label, value, subValue, icon: Icon, color = 'accent', className = '' }) => {
  return (
    <div className={`bg-surface border border-base rounded-2xl p-4 md:p-5 hover:border-accent/30 transition-all ${className}`}>
      <div className="flex items-start justify-between">
        <div className="min-w-0">
          <p className="text-muted text-[10px] md:text-xs uppercase tracking-wider font-medium mb-1 truncate">
            {label}
          </p>
          <p className="text-primary font-bold text-lg md:text-xl lg:text-2xl truncate">
            {value}
          </p>
          {subValue && (
            <p className="text-muted text-[10px] md:text-xs mt-0.5 truncate">{subValue}</p>
          )}
        </div>
        {Icon && (
          <div className={`w-8 h-8 md:w-10 md:h-10 rounded-xl flex items-center justify-center flex-shrink-0 bg-${color}/10`}>
            <Icon size={16} className={`md:w-5 md:h-5 text-${color}`} />
          </div>
        )}
      </div>
    </div>
  );
};

// Composant pour les tabs responsive
const TabButton: React.FC<{
  tab: Tab;
  isActive: boolean;
  onClick: () => void;
}> = ({ tab, isActive, onClick }) => {
  const Icon = tab.icon;
  return (
    <button
      onClick={onClick}
      className={`
        flex w-full min-w-0 items-center justify-start gap-2 rounded-xl px-3 py-3
        text-xs font-medium transition-all sm:justify-center md:w-auto md:min-w-[120px]
        md:justify-start md:px-5 md:py-2.5 md:text-sm
        ${isActive
          ? 'bg-accent-4 text-accent shadow-soft-sm'
          : 'text-muted hover:text-primary hover:bg-surface-2'
        }
      `}
    >
      <Icon size={16} className="md:w-[18px] md:h-[18px] flex-shrink-0" />
      <span className="hidden sm:inline">{tab.label}</span>
      <span className="sm:hidden">{tab.mobileLabel || tab.label}</span>
    </button>
  );
};

// Composant principal
const HotelPage: React.FC = () => {
  const { showToast } = useToast();
  const currentUser = AuthService.getCurrentUser();
  const role = String(currentUser?.role || '').toLowerCase();
  const userIsAdmin = isAdmin(currentUser);
  const userIsCashier = isCashier(currentUser);
  const userCanReadReservations = ['admin', 'manager', 'caisse', 'caissier', 'receptioniste'].includes(role);
  const userCanManageReservations = ['admin', 'manager', 'receptioniste'].includes(role);
  const userCanReadMaintenance = ['admin', 'manager', 'receptioniste', 'housekeeping'].includes(role);
  const userCanAccessCashier = userIsAdmin || userIsCashier || role === 'manager';
  const roomActions: Array<'equipment' | 'maintenance' | 'housekeeping'> =
    role === 'admin' || role === 'manager'
      ? ['equipment', 'maintenance', 'housekeeping']
      : role === 'housekeeping'
        ? ['maintenance', 'housekeeping']
        : role === 'stock_manager'
          ? ['equipment']
          : [];

  const roleTabs = role === 'housekeeping'
    ? tabs.filter((tab) => tab.id === 'maintenance' || tab.id === 'housekeeping')
    : role === 'receptioniste'
      ? tabs.filter((tab) => !['equipements', 'maintenance', 'housekeeping'].includes(tab.id))
      : role === 'caisse' || role === 'caissier'
        ? tabs.filter((tab) => tab.id === 'caisse')
        : role === 'stock_manager'
          ? tabs.filter((tab) => tab.id === 'stock' || tab.id === 'equipements')
        : tabs;
  const visibleTabs = role === 'manager' || role === 'stock_manager'
    ? roleTabs
    : filterTabsByRole(roleTabs, role);

  const {
    rooms,
    loading: roomsLoading,
    error: roomsError,
    refresh: refreshRooms,
  } = useRooms();

  const {
    reservations,
    loading: reservationsLoading,
    error: reservationsError,
    loadReservations,
  } = useReservations(userCanReadReservations);

  const [activeTab, setActiveTab] = useState(() =>
    role === 'housekeeping' ? 'housekeeping' : getDefaultTabForRole('chambres', role)
  );
  const [isRoomModalOpen, setIsRoomModalOpen] = useState(false);
  const [isReservationModalOpen, setIsReservationModalOpen] = useState(false);
  const [selectedRoom, setSelectedRoom] = useState<Room | null>(null);
  const [selectedReservation, setSelectedReservation] = useState<Reservation | null>(null);
  const [reservationPrefill, setReservationPrefill] = useState<Partial<Reservation> | undefined>();
  const [reservationScheduleLocked, setReservationScheduleLocked] = useState(false);
  const [reservationBatch, setReservationBatch] = useState<Partial<Reservation>[]>([]);
  const [reservationBatchIndex, setReservationBatchIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [dataRefreshKey, setDataRefreshKey] = useState(0);
  const [hotelRevenue, setHotelRevenue] = useState<number | null>(null);
  const [checkedOutReservationIds, setCheckedOutReservationIds] = useState<Set<number> | null>(null);
  const [activeMaintenanceCount, setActiveMaintenanceCount] = useState<number | null>(null);
  const [equipmentRoomId, setEquipmentRoomId] = useState<number | null>(null);
  const [housekeepingRoomId, setHousekeepingRoomId] = useState<number | null>(null);
  const [maintenanceRoomId, setMaintenanceRoomId] = useState<number | null>(null);
  const [paymentReservation, setPaymentReservation] = useState<Reservation | null>(null);
  const [paymentType, setPaymentType] = useState<'TOTAL' | 'PARTIEL'>('TOTAL');
  const [paymentAllocations, setPaymentAllocations] = useState<Partial<Record<HotelPaymentMethod, string>>>({});
  const [paymentBankAccount, setPaymentBankAccount] = useState<HotelBankAccountId | ''>('');
  const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);
  const paymentRequestLock = useRef(false);
  const paymentIdempotencyKey = useRef('');
  const [paymentCancelledTrigger, setPaymentCancelledTrigger] = useState(0);

  const roomsData = Array.isArray(rooms) ? rooms : [];
  const reservationsData = Array.isArray(reservations) ? reservations : [];

  useEffect(() => {
    let active = true;
    setHotelRevenue(null);
    setCheckedOutReservationIds(null);
    setActiveMaintenanceCount(null);

    const loadDashboardMetrics = async () => {
      const [reservationStatsResult, staysResult, maintenanceStatsResult] = await Promise.allSettled([
        userCanReadReservations ? reservationService.getReservationStats() : Promise.resolve(null),
        userCanManageReservations ? reservationService.getStays() : Promise.resolve(null),
        userCanReadMaintenance ? maintenanceService.getMaintenanceStats() : Promise.resolve(null),
      ]);
      if (!active) return;

      if (userCanReadReservations && reservationStatsResult.status === 'fulfilled') {
        setHotelRevenue(Number(reservationStatsResult.value?.montant_encaisse) || 0);
      } else if (reservationStatsResult.status === 'rejected' && userCanReadReservations) {
        console.error('Erreur lors du chargement des encaissements hôtel:', reservationStatsResult.reason);
        showToast('Impossible de charger le revenu hôtel.', 'error');
      }

      if (userCanManageReservations && staysResult.status === 'fulfilled') {
        setCheckedOutReservationIds(new Set(
          (staysResult.value || []).filter((stay) => stay.checkout_at).map((stay) => stay.reservation_id)
        ));
      } else if (staysResult.status === 'rejected' && userCanManageReservations) {
        console.error('Erreur lors du chargement des check-out:', staysResult.reason);
        showToast('Impossible de vérifier les check-out des réservations.', 'error');
      }

      if (userCanReadMaintenance && maintenanceStatsResult.status === 'fulfilled') {
        const activeStatuses = new Set(['OUVERT', 'EN_COURS']);
        const count = (maintenanceStatsResult.value?.par_statut || [])
          .filter((status: { statut: string }) => activeStatuses.has(String(status.statut).toUpperCase()))
          .reduce((total: number, status: { total: number }) => total + Number(status.total || 0), 0);
        setActiveMaintenanceCount(count);
      } else if (maintenanceStatsResult.status === 'rejected' && userCanReadMaintenance) {
        console.error('Erreur lors du chargement des maintenances:', maintenanceStatsResult.reason);
        showToast('Impossible de charger les maintenances en cours.', 'error');
      }
    };

    void loadDashboardMetrics();
    return () => { active = false; };
  }, [dataRefreshKey, userCanManageReservations, userCanReadMaintenance, userCanReadReservations]);

  const handleEncaisser = (res: Reservation) => {
    const due = Math.max(0, Number(res.montant_total || 0) - Number(res.montant_paye || 0));
    setPaymentReservation(res);
    setPaymentType('TOTAL');
    setPaymentAllocations({ ESPECES: due > 0 ? String(due) : '' });
    setPaymentBankAccount('');
   
    paymentIdempotencyKey.current = globalThis.crypto?.randomUUID?.()
      || `hotel-${res.id}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  };

  // Annulation de l'encaissement
  const handleCancelEncaissement = () => {
    setPaymentReservation(null);
   
    setPaymentCancelledTrigger(prev => prev + 1);
  };

  // Check-in logic: Change status from CONFIRMEE to CHECKED_IN
  const handleCheckIn = async (res: Reservation) => {
    try {
      setIsLoading(true);
      await reservationService.checkIn(res.id);
      setDataRefreshKey((prev) => prev + 1);
    } catch (error: any) {
      console.error("Erreur lors du check-in", error);
      showToast(error?.response?.data?.message || "Erreur lors du check-in de la réservation.", 'error');
    } finally {
      setIsLoading(false);
    }
  };

  const confirmEncaissement = async () => {
    if (!paymentReservation) return;
    if (paymentRequestLock.current) return;
    const due = Math.max(0, Number(paymentReservation.montant_total || 0) - Number(paymentReservation.montant_paye || 0));
    const modes = Object.entries(paymentAllocations)
      .filter(([, value]) => value !== undefined)
      .map(([moyen_paiement, value]) => ({ moyen_paiement: moyen_paiement as HotelPaymentMethod, montant: Number(value) }));
    const allocated = modes.reduce((sum, mode) => sum + (Number.isFinite(mode.montant) ? mode.montant : 0), 0);
    const amount = Math.round(allocated * 100) / 100;
    const hasBankTransfer = modes.some((mode) => mode.moyen_paiement === 'VIREMENT');
    if (!Number.isFinite(amount) || amount <= 0 || amount > due) {
      showToast('Le montant à régler doit être positif et ne peut pas dépasser le solde restant.', 'error');
      return;
    }
    if (!modes.length || modes.some(mode => !Number.isFinite(mode.montant) || mode.montant <= 0)) {
      showToast('Sélectionnez au moins un mode et saisissez un montant positif pour chacun.', 'error');
      return;
    }
    if (Math.round(allocated * 100) !== Math.round(amount * 100)) {
      showToast('La somme des modes de paiement doit être exactement égale au montant à régler.', 'error');
      return;
    }
    if (paymentType === 'TOTAL' && Math.round(amount * 100) !== Math.round(due * 100)) {
      showToast('Le paiement total doit couvrir tout le solde restant.', 'error');
      return;
    }
    if (hasBankTransfer && !paymentBankAccount) {
      showToast('Indiquez le compte bancaire crédité par le virement.', 'error');
      return;
    }
    paymentRequestLock.current = true;
    try {
      setIsSubmittingPayment(true);
      await reservationService.createReservationPayment(paymentReservation.id, {
        montant: amount,
        modes_paiement: modes,
        ...(hasBankTransfer && paymentBankAccount ? { compte_bancaire: paymentBankAccount } : {}),
        idempotency_key: paymentIdempotencyKey.current,
      });
      setDataRefreshKey((prev) => prev + 1);
      setPaymentReservation(null);
     
    } catch (error: any) {
      console.error("Erreur lors de l'encaissement", error);
      showToast(error?.response?.data?.message || "Erreur lors de l'encaissement de la réservation.", 'error');
    } finally {
      paymentRequestLock.current = false;
      setIsSubmittingPayment(false);
    }
  };

  const paymentDue = paymentReservation
    ? Math.max(0, Number(paymentReservation.montant_total || 0) - Number(paymentReservation.montant_paye || 0))
    : 0;
  const paymentAllocated = Object.values(paymentAllocations)
    .reduce((sum, value) => sum + (value === undefined || value === '' ? 0 : Number(value) || 0), 0);
  const distributePayment = (allocations: Partial<Record<HotelPaymentMethod, string>>, amount: number) => {
    const methods = Object.keys(allocations) as HotelPaymentMethod[];
    if (!methods.length) return allocations;
    const totalCents = Math.max(0, Math.round(amount * 100));
    const baseCents = Math.floor(totalCents / methods.length);
    let remainder = totalCents - baseCents * methods.length;
    return methods.reduce<Partial<Record<HotelPaymentMethod, string>>>((result, method) => {
      const cents = baseCents + (remainder-- > 0 ? 1 : 0);
      result[method] = (cents / 100).toFixed(2);
      return result;
    }, {});
  };
  const canAuthorizeFree = ['admin', 'manager'].includes(String(currentUser?.role || '').toLowerCase());

  useEffect(() => {
    const loadData = async () => {
      setIsLoading(true);
      setError(null);
      try {
        await Promise.all([
          refreshRooms(),
          userCanReadReservations ? loadReservations() : Promise.resolve(),
        ]);
      } catch (error: any) {
        console.error('Erreur lors du chargement des données:', error);
        setError(error?.response?.data?.message || 'Impossible de charger les données. Veuillez réessayer.');
      } finally {
        setIsLoading(false);
      }
    };
    void loadData();
  }, [refreshRooms, loadReservations, dataRefreshKey, userCanReadReservations]);

  // Statistiques sécurisées
  const safeRooms = roomsData;
  const safeReservations = reservationsData;
  const safeProducts: any[] = [];

  const totalRooms = safeRooms.length;
  const occupiedRooms = safeRooms.filter(r => r?.statut === 'OCCUPEE').length;
  const availableRooms = safeRooms.filter(r => r?.statut === 'LIBRE').length;
  const activeReservations = checkedOutReservationIds
    ? safeReservations.filter((reservation) =>
      !['ANNULEE', 'NO_SHOW'].includes(String(reservation.statut).toUpperCase())
      && !checkedOutReservationIds.has(reservation.id)
    ).length
    : null;

  if (isLoading && roomsData.length === 0) {
    return (
      <div className="flex items-center justify-center min-h-[50vh] p-4">
        <div className="text-center">
          <div className="w-12 h-12 md:w-16 md:h-16 border-4 border-accent border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-muted text-sm md:text-base">Chargement des données...</p>
        </div>
      </div>
    );
  }

  const loadError = error || roomsError || reservationsError;
  if (loadError) {
    return (
      <div className="flex items-center justify-center min-h-[50vh] p-4">
        <div className="text-center max-w-md">
          <div className="text-5xl mb-4">⚠️</div>
          <p className="text-danger font-medium text-base md:text-lg">{loadError}</p>
          <button
            onClick={() => window.location.reload()}
            className="mt-4 px-6 py-2.5 rounded-xl font-medium text-white bg-accent hover:bg-accent/90 transition-colors"
          >
            Réessayer
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 md:space-y-6 p-3 md:p-6 max-w-full overflow-x-hidden">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-primary text-xl md:text-2xl font-bold" style={{ fontFamily: 'Playfair Display, serif' }}>
            Hôtel
          </h2>
          <p className="text-muted text-xs md:text-sm mt-0.5">Gestion complète de l'hôtel</p>
        </div>

        {/* Actions - Mobile Friendly */}
        {userCanManageReservations && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => {
                setReservationScheduleLocked(false);
                setIsReservationModalOpen(true);
              }}
              className="flex-1 sm:flex-none px-3 py-2 md:px-4 md:py-2.5 rounded-xl text-xs md:text-sm font-medium text-black bg-accent hover:bg-accent/90 transition-colors flex items-center justify-center gap-1.5"
            >
              <Plus size={14} className="md:w-4 md:h-4" />
              <span>Réservation</span>
            </button>
            <button
              onClick={() => setIsRoomModalOpen(true)}
              className="flex-1 sm:flex-none px-3 py-2 md:px-4 md:py-2.5 rounded-xl text-xs md:text-sm font-medium text-black bg-accent hover:bg-accent/90 transition-colors flex items-center justify-center gap-1.5"
            >
              <Plus size={14} className="md:w-4 md:h-4" />
              <span>Chambre</span>
            </button>
          </div>
        )}
      </div>

      {/* Quick Stats - Responsive Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        {userCanReadReservations && (
          <StatsCard
            label="Revenu Hôtel"
            value={hotelRevenue === null ? '—' : formatCurrency(hotelRevenue)}
            icon={Hotel}
            color="accent"
          />
        )}
        {userCanManageReservations && (
          <StatsCard
            label="Réservations"
            value={activeReservations ?? '—'}
            subValue="actives"
            icon={Calendar}
            color="green"
          />
        )}
        <StatsCard
          label="Chambres"
          value={`${occupiedRooms}/${totalRooms}`}
          subValue={`${availableRooms} disponibles`}
          icon={DoorOpen}
          color="blue"
        />
        {userCanReadMaintenance && (
          <StatsCard
            label="Maintenance"
            value={activeMaintenanceCount ?? '—'}
            subValue="en cours"
            icon={Hammer}
            color="orange"
          />
        )}
      </div>

      {/* Onglets en grille sur mobile, avec retour à la ligne sur écran intermédiaire */}
      <div className="relative">
        <div className="grid grid-cols-2 gap-1 rounded-2xl border border-base bg-surface p-2 shadow-soft-sm sm:grid-cols-3 md:flex md:flex-wrap">
          {visibleTabs.map(tab => (
            <TabButton
              key={tab.id}
              tab={tab}
              isActive={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
            />
          ))}
        </div>
      </div>

      {/* Tab Content */}
      <div className="mt-4 md:mt-6">
        {activeTab === 'chambres' && (
          <div className="overflow-x-auto">
            <RoomList
              allowedRoomActions={roomActions}
              onViewEquipment={(room) => {
                setEquipmentRoomId(room.id);
                setActiveTab('equipements');
              }}
              onViewHousekeeping={(room) => {
                setHousekeepingRoomId(room.id);
                setActiveTab('housekeeping');
              }}
              onViewMaintenance={(room) => {
                setMaintenanceRoomId(room.id);
                setActiveTab('maintenance');
              }}
              onEdit={(room) => {
                setSelectedRoom(room);
                setIsRoomModalOpen(true);
              }}
              refreshTrigger={dataRefreshKey}
            />
          </div>
        )}
        {activeTab === 'reservations' && (
          <div className="overflow-x-auto">
            <ReservationPlanning
              refreshTrigger={dataRefreshKey}
              canDelete={userIsAdmin}
              onDataChange={() => setDataRefreshKey((prev) => prev + 1)}
              onCreate={(prefill) => {
                setReservationBatch([]);
                setSelectedReservation(null);
                setReservationPrefill(prefill);
                setReservationScheduleLocked(true);
                setIsReservationModalOpen(true);
              }}
              onCreateMultiple={(prefills) => {
                if (!prefills.length) return;
                setReservationBatch(prefills);
                setReservationBatchIndex(0);
                setSelectedReservation(null);
                setReservationPrefill(prefills[0]);
                setReservationScheduleLocked(true);
                setIsReservationModalOpen(true);
              }}
              onEdit={(res) => {
                setReservationBatch([]);
                setReservationPrefill(undefined);
                setSelectedReservation(res);
                setReservationScheduleLocked(false);
                setIsReservationModalOpen(true);
              }}
            />
            <ReservationList
              view="active"
              onEdit={(res) => {
                setReservationPrefill(undefined);
                setSelectedReservation(res);
                setReservationScheduleLocked(false);
                setIsReservationModalOpen(true);
              }}
              onEncaisser={handleEncaisser}
              onCheckIn={handleCheckIn}
              onDataChange={() => setDataRefreshKey((prev) => prev + 1)}
              refreshTrigger={dataRefreshKey}
              paymentCancelledTrigger={paymentCancelledTrigger}
            />
            {safeReservations.filter((reservation) =>
              reservation.statut === 'TERMINEE' && Number(reservation.montant_credit || 0) > 0
            ).length > 0 && (
              <div className="mt-5 rounded-2xl border border-orange-400/30 bg-orange-500/10 p-4">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <h3 className="font-semibold text-orange-200">Clients à crédit</h3>
                    <p className="text-sm text-orange-100/70">Séjours terminés avec un solde restant dû.</p>
                  </div>
                  <span className="rounded-full bg-orange-400/20 px-3 py-1 text-sm font-semibold text-orange-200">
                    {safeReservations.filter((reservation) =>
                      reservation.statut === 'TERMINEE' && Number(reservation.montant_credit || 0) > 0
                    ).length}
                  </span>
                </div>
                <div className="space-y-2">
                  {safeReservations.filter((reservation) =>
                    reservation.statut === 'TERMINEE' && Number(reservation.montant_credit || 0) > 0
                  ).map((reservation) => (
                    <div key={reservation.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-orange-300/20 bg-surface px-3 py-2">
                      <div>
                        <p className="font-medium text-primary">
                          {reservation.client_prenom || 'Client'} {reservation.client_nom || ''}
                        </p>
                        <p className="text-xs text-muted">Chambre {reservation.room_numero || reservation.room_id}</p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-semibold text-orange-300">{formatCurrency(reservation.montant_credit)}</span>
                        <button
                          type="button"
                          onClick={() => handleEncaisser(reservation)}
                          className="rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-black hover:bg-accent/90"
                        >
                          Encaisser
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
        {activeTab === 'roomingList' && (
          <HotelRoomingList reservations={reservationsData} rooms={roomsData} refreshTrigger={dataRefreshKey} />
        )}
        {activeTab === 'historiqueReservations' && (
          <div className="overflow-x-auto">
            <ReservationList
              view="history"
              onEdit={(res) => {
                setSelectedReservation(res);
                setReservationScheduleLocked(false);
                setIsReservationModalOpen(true);
              }}
              onEncaisser={handleEncaisser}
              onCheckIn={handleCheckIn}
              onDataChange={() => setDataRefreshKey((prev) => prev + 1)}
              refreshTrigger={dataRefreshKey}
              paymentCancelledTrigger={paymentCancelledTrigger}
            />
            <HotelMiniBarSalesHistory refreshTrigger={dataRefreshKey} onChange={() => setDataRefreshKey((prev) => prev + 1)} />
          </div>
        )}
        {activeTab === 'clients' && (
          <div className="bg-surface border border-base rounded-2xl p-4 md:p-6">
            <ClientSearch
              onSelect={(client) => {
                console.log('Client sélectionné:', client);
              }}
            />
          </div>
        )}
        {activeTab === 'equipements' && (
          <div className="overflow-x-auto">
            <EquipmentManager initialRoomId={equipmentRoomId} />
          </div>
        )}
        {activeTab === 'maintenance' && (
          <div className="overflow-x-auto">
            <MaintenanceManager
              initialRoomId={maintenanceRoomId}
              onDataChange={() => setDataRefreshKey((prev) => prev + 1)}
              onMaintenanceCompleted={() => {
                setMaintenanceRoomId(null);
                setDataRefreshKey((prev) => prev + 1);
                setActiveTab('chambres');
              }}
            />
          </div>
        )}
        {activeTab === 'housekeeping' && (
          <div className="overflow-x-auto">
            <HousekeepingManager
              initialRoomId={housekeepingRoomId}
              onTaskCompleted={() => {
                setHousekeepingRoomId(null);
                setDataRefreshKey((prev) => prev + 1);
                setActiveTab('chambres');
              }}
            />
          </div>
        )}
        {activeTab === 'stock' && (
          <HotelMiniBar refreshTrigger={dataRefreshKey} onSale={() => setDataRefreshKey((prev) => prev + 1)} />
        )}
        {activeTab === 'rapports' && (
          <HotelDailyOperationsReport
            reservations={reservationsData}
            rooms={roomsData}
            refreshTrigger={dataRefreshKey}
          />
        )}
        {userCanAccessCashier && activeTab === 'caisse' && (
          <div className="overflow-x-auto">
            <CaisseManager
              module="hotel"
              categories={['Réservations', 'Frigo réception', 'Achats', 'Maintenance', 'Autre']}
            />
          </div>
        )}
      </div>

      {/* Modals - Responsive */}
      <RoomFormModal
        isOpen={isRoomModalOpen}
        onClose={() => {
          setIsRoomModalOpen(false);
          setSelectedRoom(null);
        }}
        initialData={selectedRoom}
        onSuccess={() => {
          setDataRefreshKey((prev) => prev + 1);
          setIsRoomModalOpen(false);
          setSelectedRoom(null);
        }}
      />

      <ReservationFormModal
        isOpen={isReservationModalOpen}
        onClose={() => {
          setIsReservationModalOpen(false);
          setSelectedReservation(null);
          setReservationPrefill(undefined);
          setReservationScheduleLocked(false);
          setReservationBatch([]);
          setReservationBatchIndex(0);
        }}
        initialData={selectedReservation}
        prefill={reservationPrefill}
        scheduleLocked={reservationScheduleLocked}
        batchSelections={reservationBatch}
        batchCurrentIndex={reservationBatchIndex}
        onSuccess={() => {
          setDataRefreshKey((prev) => prev + 1);
          setIsReservationModalOpen(false);
          setSelectedReservation(null);
          setReservationPrefill(undefined);
          setReservationScheduleLocked(false);
          setReservationBatch([]);
          setReservationBatchIndex(0);
        }}
      />

      {paymentReservation && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-3 sm:p-5">
          <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-base bg-surface shadow-2xl">
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-base p-4 sm:p-5">
              <div>
                <h2 className="text-lg font-bold text-primary">Encaisser la réservation</h2>
                <p className="mt-1 text-sm text-muted">Choisissez le montant et répartissez-le entre les modes de paiement.</p>
              </div>
              <button type="button" onClick={handleCancelEncaissement} className="rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-primary" disabled={isSubmittingPayment}>
                <X size={18} />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
            <div className="mb-4 space-y-1 rounded-lg bg-surface-2 p-3 text-sm">
              <div className="flex justify-between text-muted"><span>Total de la réservation</span><span>{formatCurrency(paymentReservation.montant_total || 0)}</span></div>
              <div className="flex justify-between text-emerald-400"><span>Déjà encaissé</span><span>{formatCurrency(paymentReservation.montant_encaisse ?? paymentReservation.montant_paye ?? 0)}</span></div>
              {Number(paymentReservation.montant_gratuit || 0) > 0 && <div className="flex justify-between text-violet-300"><span>Couvert gratuitement</span><span>{formatCurrency(paymentReservation.montant_gratuit || 0)}</span></div>}
              {Number(paymentReservation.montant_credit || 0) > 0 && <div className="flex justify-between text-orange-300"><span>Crédit restant dû</span><span>{formatCurrency(paymentReservation.montant_credit || 0)}</span></div>}
              <div className="flex justify-between border-t border-base pt-1 font-semibold text-accent"><span>Solde réellement dû</span><span>{formatCurrency(paymentDue)}</span></div>
            </div>
            <div className="mb-4 grid grid-cols-2 gap-2 text-sm">
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-base px-3 py-2.5">
                <input type="radio" name="paymentType" checked={paymentType === 'TOTAL'} onChange={() => { setPaymentType('TOTAL'); setPaymentAllocations((previous) => Object.keys(previous).length ? distributePayment(previous, paymentDue) : previous); }} disabled={isSubmittingPayment} />
                <span>Paiement total</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-base px-3 py-2.5">
                <input type="radio" name="paymentType" checked={paymentType === 'PARTIEL'} onChange={() => { setPaymentType('PARTIEL'); }} disabled={isSubmittingPayment} />
                <span>Paiement partiel</span>
              </label>
            </div>
            <div className="mb-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-primary">Modes de paiement <span className="font-normal text-muted">({Object.keys(paymentAllocations).length} sélectionné(s))</span></p>
                {Object.keys(paymentAllocations).length > 1 && <button type="button" disabled={isSubmittingPayment} onClick={() => setPaymentAllocations((previous) => distributePayment(previous, paymentType === 'TOTAL' ? paymentDue : paymentAllocated))} className="rounded-lg border border-accent/40 px-3 py-1.5 text-xs font-semibold text-accent hover:bg-accent/10 disabled:opacity-50">Répartir également</button>}
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
              {hotelPaymentMethods.map(({ value, label }) => {
                const selected = paymentAllocations[value] !== undefined;
                const freeDisabled = value === 'GRATUIT' && !canAuthorizeFree;
                return (
                  <div key={value} className={`rounded-xl border p-3 transition-colors ${selected ? 'border-accent bg-accent/5 shadow-sm' : 'border-base bg-surface'} ${freeDisabled ? 'opacity-50' : ''}`}>
                    <label className={`flex items-center gap-2 text-sm font-medium ${freeDisabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
                      <input
                        type="checkbox"
                        checked={selected}
                        disabled={isSubmittingPayment || freeDisabled}
                        onChange={(event) => {
                          if (!event.target.checked) {
                            if (value === 'VIREMENT') setPaymentBankAccount('');
                            setPaymentAllocations((previous) => {
                              const next = { ...previous };
                              delete next[value];
                              return next;
                            });
                            return;
                          }
                          setPaymentAllocations((previous) => {
                            const next = { ...previous, [value]: '' };
                            const currentAmount = Object.values(previous).reduce((sum, amount) => sum + (amount === undefined || amount === '' ? 0 : Number(amount) || 0), 0);
                            const targetAmount = paymentType === 'TOTAL' ? paymentDue : (currentAmount || paymentDue);
                            return distributePayment(next, targetAmount);
                          });
                        }}
                      />
                      <span>{label}</span>
                      {value === 'GRATUIT' && freeDisabled && <span className="text-xs text-muted">(direction uniquement)</span>}
                    </label>
                    {selected && (
                      <div className="mt-2 flex gap-2">
                        <NumericInput
                          type="number"
                          min="0.01"
                          max={paymentDue}
                          step="100"
                          value={paymentAllocations[value] ?? ''}
                          onChange={(event) => { setPaymentAllocations((previous) => ({ ...previous, [value]: event.target.value })); }}
                          className="input-field min-w-0 flex-1 rounded-lg px-3 py-2.5 text-sm"
                          placeholder={`Montant ${label} en Ar`}
                          disabled={isSubmittingPayment}
                          aria-label={`Montant ${label}`}
                        />
                        <button type="button" disabled={isSubmittingPayment} onClick={() => setPaymentAllocations((previous) => {
                          const allocatedByOthers = Object.entries(previous).reduce((sum, [mode, amount]) => mode === value ? sum : sum + (amount ? Number(amount) || 0 : 0), 0);
                          return { ...previous, [value]: String(Math.max(0, Math.round((paymentDue - allocatedByOthers) * 100) / 100)) };
                        })} className="shrink-0 rounded-lg border border-base px-3 text-xs font-medium text-muted hover:bg-surface-2 disabled:opacity-50">Solde restant</button>
                      </div>
                    )}
                  </div>
                );
              })}
              </div>
            </div>
            {paymentAllocations.VIREMENT !== undefined && (
              <label className="mb-4 block text-sm font-medium text-primary">
                Compte bancaire crédité par le virement
                <select
                  value={paymentBankAccount}
                  onChange={(event) => setPaymentBankAccount(event.target.value as HotelBankAccountId | '')}
                  disabled={isSubmittingPayment}
                  className="input-field mt-1.5 w-full rounded-lg px-3 py-2.5 text-sm"
                  required
                >
                  <option value="">Sélectionner le compte crédité</option>
                  {HOTEL_BANK_ACCOUNTS.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.bank} · {account.number} · {account.holder}
                    </option>
                  ))}
                </select>
                <span className="mt-1 block text-xs font-normal text-muted">Sélectionnez le compte indiqué par le client pour ce versement.</span>
              </label>
            )}
            <div className="mb-3 flex flex-wrap justify-between gap-2 rounded-lg bg-surface-2 px-3 py-2 text-sm">
              <span className="text-muted">Montant encaissé (selon les modes)</span><strong>{formatCurrency(paymentAllocated)}</strong>
              <span className="text-muted">Solde après encaissement</span><strong>{formatCurrency(Math.max(0, paymentDue - paymentAllocated))}</strong>
            </div>
            </div>
            <div className="flex shrink-0 gap-3 border-t border-base bg-surface p-4 sm:px-5">
              <button type="button" onClick={handleCancelEncaissement} className="flex-1 rounded-lg border border-base px-4 py-2.5 text-sm text-primary hover:bg-surface-2" disabled={isSubmittingPayment}>
                Annuler
              </button>
              <button
                type="button"
                onClick={() => void confirmEncaissement()}
                className="flex-1 rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-black hover:bg-accent-2 disabled:opacity-50"
                disabled={isSubmittingPayment}
              >
                {isSubmittingPayment ? 'Encaissement...' : 'Confirmer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default HotelPage;

