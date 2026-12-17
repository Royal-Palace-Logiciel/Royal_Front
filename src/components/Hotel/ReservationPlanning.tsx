import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Clock3,
  DoorOpen,
  History,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { useRooms } from '../../hooks/useRooms';
import { useReservations } from '../../hooks/useReservations';
import { HOTEL_BANK_ACCOUNTS, reservationService } from '../../services/reservation.service';
import { roomService, type HotelPlanningHistoryRecord } from '../../services/room.service';
import { Reservation, ReservationExtraService, ReservationPayment, Room } from '../../types/hotel.types';
import { formatCurrency } from '../../utils/data';
import { ReasonModal } from './Modal/ReasonModal';

type ViewMode = 'grid' | 'month';

interface ReservationPlanningProps {
  onCreate: (prefill?: Partial<Reservation>) => void;
  onCreateMultiple?: (prefills: Partial<Reservation>[]) => void;
  onEdit: (reservation: Reservation) => void;
  canDelete: boolean;
  onDataChange?: () => void;
  refreshTrigger?: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const dateKey = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};
const parseDate = (value: string) => new Date(`${value.slice(0, 10)}T12:00:00`);
const addDays = (value: string, amount: number) => dateKey(new Date(parseDate(value).getTime() + amount * DAY_MS));
const formatDay = (value: string) => parseDate(value).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' });
const formatMonth = (value: string) => parseDate(value).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });

const activeReservation = (reservation: Reservation) => !['ANNULEE', 'NO_SHOW', 'TERMINEE'].includes(reservation.statut);
const reservationForCell = (reservations: Reservation[], roomId: number, day: string) => reservations.find((reservation) =>
  reservation.room_id === roomId
  && activeReservation(reservation)
  && reservation.date_arrivee.slice(0, 10) <= day
  && reservation.date_depart.slice(0, 10) > day
);

const statusLabel: Record<Reservation['statut'], string> = {
  EN_ATTENTE: 'En attente',
  CONFIRMEE: 'Confirmée',
  CHECKED_IN: 'Arrivée',
  EN_COURS: 'En cours',
  ANNULEE: 'Annulée',
  TERMINEE: 'Terminée',
  NO_SHOW: 'No-show',
};

const roomCategoryStyles = [
  { row: 'bg-blue-50', cell: 'bg-blue-50/70', border: 'border-blue-300', dot: '#2563EB' },
  { row: 'bg-emerald-50', cell: 'bg-emerald-50/70', border: 'border-emerald-300', dot: '#059669' },
  { row: 'bg-violet-50', cell: 'bg-violet-50/70', border: 'border-violet-300', dot: '#7C3AED' },
  { row: 'bg-orange-50', cell: 'bg-orange-50/70', border: 'border-orange-300', dot: '#EA580C' },
  { row: 'bg-rose-50', cell: 'bg-rose-50/70', border: 'border-rose-300', dot: '#E11D48' },
  { row: 'bg-cyan-50', cell: 'bg-cyan-50/70', border: 'border-cyan-300', dot: '#0891B2' },
  { row: 'bg-yellow-50', cell: 'bg-yellow-50/70', border: 'border-yellow-300', dot: '#CA8A04' },
  { row: 'bg-indigo-50', cell: 'bg-indigo-50/70', border: 'border-indigo-300', dot: '#4F46E5' },
  { row: 'bg-teal-50', cell: 'bg-teal-50/70', border: 'border-teal-300', dot: '#0D9488' },
  { row: 'bg-fuchsia-50', cell: 'bg-fuchsia-50/70', border: 'border-fuchsia-300', dot: '#C026D3' },
];
const clientName = (reservation: Reservation) => [
  reservation.client?.prenom || reservation.client_prenom,
  reservation.client?.nom || reservation.client_nom,
]
  .filter(Boolean)
  .join(' ')
  || `Réservation #${reservation.id}`;
const isDangerReservation = (reservation: Reservation) => reservation.is_danger === true || Number(reservation.is_danger) === 1;
const mealPlanLabel: Record<NonNullable<Reservation['formule_repas']>, string> = {
  SANS_PENSION: 'Petit-déjeuner non inclus',
  PETIT_DEJEUNER: 'Petit-déjeuner',
  BED_AND_BREAKFAST: 'Bed & Breakfast',
  BED_EN_LIT: 'Bed en lit',
  DEMI_PENSION: 'Demi-pension',
  PENSION_COMPLETE: 'Pension complète',
};
const decorationLabel: Record<NonNullable<Reservation['decoration_type']>, string> = {
  NUIT_DE_NOCES: 'Nuit de noces',
  ANNIVERSAIRE_MARIAGE: 'Anniversaire de mariage',
  SAINT_VALENTIN: 'Saint-Valentin',
  ANNIVERSAIRE: 'Anniversaire',
};
const parseReservationExtras = (value: Reservation['services_extras']) => {
  if (Array.isArray(value)) return { items: value, invalid: false };
  if (!value) return { items: [] as ReservationExtraService[], invalid: false };
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? { items: parsed as ReservationExtraService[], invalid: false }
      : { items: [] as ReservationExtraService[], invalid: true };
  } catch {
    return { items: [] as ReservationExtraService[], invalid: true };
  }
};

export const ReservationPlanning: React.FC<ReservationPlanningProps> = ({ onCreate, onCreateMultiple, onEdit, canDelete, onDataChange, refreshTrigger }) => {
  const { rooms, loading: roomsLoading, loadRooms } = useRooms();
  const { reservations, loading: reservationsLoading, loadReservations } = useReservations();
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [anchorDate, setAnchorDate] = useState(() => dateKey(new Date()));
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('TOUS');
  const [roomStatusFilter, setRoomStatusFilter] = useState('TOUS');
  const [context, setContext] = useState<{ x: number; y: number; room: Room; day: string; reservation?: Reservation } | null>(null);
  const [busy, setBusy] = useState(false);
  const [draggedReservation, setDraggedReservation] = useState<Reservation | null>(null);
  const [selectedCells, setSelectedCells] = useState<Set<string>>(new Set());
  const [isMultiSelectMode, setIsMultiSelectMode] = useState(false);
  const [planningHistory, setPlanningHistory] = useState<HotelPlanningHistoryRecord[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyScope, setHistoryScope] = useState<'TODAY' | 'ALL'>('TODAY');
  const [historyDateSearch, setHistoryDateSearch] = useState('');
  const [reasonRequest, setReasonRequest] = useState<{ title: string; submit: (reason: string) => Promise<void> } | null>(null);
  const [reasonSubmitting, setReasonSubmitting] = useState(false);
  const [detailReservation, setDetailReservation] = useState<Reservation | null>(null);
  const [reservationPayments, setReservationPayments] = useState<ReservationPayment[]>([]);
  const [loadingReservationPayments, setLoadingReservationPayments] = useState(false);
  const [reservationPaymentsError, setReservationPaymentsError] = useState<string | null>(null);
  const [loadingReservationDetail, setLoadingReservationDetail] = useState(false);
  const [reservationDetailError, setReservationDetailError] = useState<string | null>(null);
  const [deleteReservationTarget, setDeleteReservationTarget] = useState<Reservation | null>(null);
  const [deletingReservation, setDeletingReservation] = useState(false);
  const [deleteHistoryTarget, setDeleteHistoryTarget] = useState<HotelPlanningHistoryRecord | null>(null);
  const [deletingHistory, setDeletingHistory] = useState(false);

  const days = useMemo(() => Array.from({ length: viewMode === 'grid' ? 14 : 35 }, (_, index) =>
    addDays(viewMode === 'grid' ? anchorDate : `${anchorDate.slice(0, 7)}-01`, index)
  ), [anchorDate, viewMode]);

  const filteredRooms = rooms.filter((room) =>
    (!search || room.numero.toLowerCase().includes(search.toLowerCase())
      || reservations.some((reservation) => reservation.room_id === room.id && clientName(reservation).toLowerCase().includes(search.toLowerCase())))
    && (roomStatusFilter === 'TOUS' || room.statut === roomStatusFilter)
  ).sort((left, right) => left.numero.localeCompare(right.numero, undefined, { numeric: true, sensitivity: 'base' }));
  const roomGroups = Array.from(filteredRooms.reduce((groups, room) => {
    const name = room.room_type?.nom || 'Autres chambres';
    groups.set(name, [...(groups.get(name) || []), room]);
    return groups;
  }, new Map<string, Room[]>()).entries());
  const filteredReservations = reservations.filter((reservation) =>
    statusFilter === 'TOUS' || reservation.statut === statusFilter
  );
  const detailExtras = detailReservation
    ? parseReservationExtras(detailReservation.services_extras)
    : { items: [] as ReservationExtraService[], invalid: false };
  const filteredPlanningHistory = planningHistory.filter((entry) => {
    const changedDate = dateKey(new Date(String(entry.changed_at).replace(' ', 'T')));
    if (historyDateSearch) return changedDate === historyDateSearch;
    return historyScope === 'ALL' || changedDate === dateKey(new Date());
  });
  const availableRoomCounts = days.map((day) => rooms.filter((room) =>
    !['MAINTENANCE', 'HORS_SERVICE'].includes(String(room.statut).toUpperCase())
    && !reservationForCell(reservations, room.id, day)
  ).length);
  const categoryStyles = useMemo(() => {
    return new Map(filteredRooms.map((room) => [
      room.id,
      roomCategoryStyles[Number(room.numero.trim().match(/^\d/)?.[0] || 0)],
    ]));
  }, [filteredRooms]);
  const selectedRooms = filteredRooms.filter((room) =>
    selectedCellsHasRoom(room.id)
  );
  const selectedReservationPrefills = Array.from(selectedCells)
    .map((key) => {
      const [roomIdText, day] = key.split(':');
      const roomId = Number(roomIdText);
      const room = rooms.find((item) => item.id === roomId);
      if (!room || reservationForCell(filteredReservations, roomId, day)
        || ['MAINTENANCE', 'HORS_SERVICE'].includes(String(room.statut).toUpperCase())) return null;
      return { room_id: roomId, date_arrivee: day, date_depart: addDays(day, 1) } as Partial<Reservation>;
    })
    .filter((item): item is Partial<Reservation> => item !== null)
    .sort((a, b) => String(a.date_arrivee).localeCompare(String(b.date_arrivee)) || Number(a.room_id) - Number(b.room_id));

  function selectedCellsHasRoom(roomId: number) {
    return Array.from(selectedCells).some((key) => key.startsWith(`${roomId}:`));
  }

  useEffect(() => {
    void Promise.all([loadRooms(), loadReservations()]);
    void roomService.getPlanningHistory().then(setPlanningHistory).catch(() => {});
  }, [loadRooms, loadReservations, refreshTrigger]);

  useEffect(() => {
    const close = () => setContext(null);
    window.addEventListener('click', close);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('scroll', close, true);
    };
  }, []);

  useEffect(() => {
    if (!detailReservation) {
      setReservationDetailError(null);
      return;
    }

    const reservationId = detailReservation.id;
    let active = true;
    setLoadingReservationDetail(true);
    setReservationDetailError(null);
    reservationService.getReservationById(reservationId)
      .then((reservation) => {
        if (active) setDetailReservation(reservation);
      })
      .catch((error: unknown) => {
        if (active) {
          setReservationDetailError(error instanceof Error ? error.message : 'Détails complémentaires indisponibles.');
        }
      })
      .finally(() => {
        if (active) setLoadingReservationDetail(false);
      });

    return () => { active = false; };
  }, [detailReservation?.id]);

  useEffect(() => {
    if (!detailReservation) {
      setReservationPayments([]);
      setReservationPaymentsError(null);
      return;
    }

    let active = true;
    setLoadingReservationPayments(true);
    setReservationPaymentsError(null);
    reservationService.getReservationPayments(detailReservation.id)
      .then((payments) => {
        if (active) setReservationPayments(payments);
      })
      .catch((error: unknown) => {
        if (active) {
          setReservationPaymentsError(error instanceof Error ? error.message : 'Historique des paiements indisponible.');
        }
      })
      .finally(() => {
        if (active) setLoadingReservationPayments(false);
      });

    return () => { active = false; };
  }, [detailReservation?.id]);

  const movePeriod = (amount: number) => setAnchorDate(addDays(anchorDate, viewMode === 'grid' ? amount * 7 : amount * 35));
  const confirmDeleteReservation = async () => {
    if (!deleteReservationTarget || !canDelete || deletingReservation) return;
    setDeletingReservation(true);
    try {
      await reservationService.deleteReservation(deleteReservationTarget.id);
      toast.success('Réservation supprimée.');
      setDeleteReservationTarget(null);
      await Promise.all([loadRooms(), loadReservations()]);
      onDataChange?.();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'Impossible de supprimer la réservation.');
    } finally {
      setDeletingReservation(false);
    }
  };
  const confirmDeleteHistory = async () => {
    if (!deleteHistoryTarget || !canDelete || deletingHistory) return;
    setDeletingHistory(true);
    try {
      await roomService.deletePlanningHistory(deleteHistoryTarget.id);
      setPlanningHistory((current) => current.filter((entry) => entry.id !== deleteHistoryTarget.id));
      setDeleteHistoryTarget(null);
      toast.success('Entrée supprimée de l’historique du planning.');
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'Impossible de supprimer cette entrée.');
    } finally {
      setDeletingHistory(false);
    }
  };
  const toggleCell = (roomId: number, day: string, additive: boolean) => {
    const key = `${roomId}:${day}`;
    setSelectedCells((previous) => {
      const next = additive ? new Set(previous) : new Set<string>();
      if (additive && next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  const openContext = (event: React.MouseEvent, room: Room, day: string) => {
    event.preventDefault();
    event.stopPropagation();
    setContext({ x: Math.min(event.clientX, window.innerWidth - 250), y: Math.min(event.clientY, window.innerHeight - 310), room, day, reservation: reservationForCell(filteredReservations, room.id, day) });
  };

  const confirmReason = async (reason: string) => {
    if (!reasonRequest) return;
    setReasonSubmitting(true);
    try {
      await reasonRequest.submit(reason.trim());
      setReasonRequest(null);
    } finally {
      setReasonSubmitting(false);
    }
  };

  const executeAction = async (action: 'block' | 'maintenance' | 'release' | 'checkin' | 'checkout', reason = '') => {
    if (!context) return;
    setBusy(true);
    try {
      if (action === 'checkin' && context.reservation) {
        await reservationService.checkIn(context.reservation.id);
      } else if (action === 'checkout' && context.reservation) {
        const stays = await reservationService.getStays({ reservation_id: context.reservation.id });
        const stay = stays.find((item) => !item.checkout_at) || stays[0];
        if (!stay) throw new Error('Aucun s?jour actif pour cette r?servation.');
        await reservationService.checkOut(stay.id);
      } else {
        await roomService.updateRoomStatus(context.room.id, action === 'block' ? 'HORS_SERVICE' : action === 'maintenance' ? 'MAINTENANCE' : 'LIBRE', reason);
      }
      toast.success('Action effectu?e');
      setContext(null);
      await Promise.all([loadRooms(), loadReservations()]);
      setPlanningHistory(await roomService.getPlanningHistory());
      onDataChange?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Action impossible');
    } finally {
      setBusy(false);
    }
  };

  const runAction = async (action: 'block' | 'maintenance' | 'release' | 'checkin' | 'checkout') => {
    if (!context) return;
    if (['block', 'maintenance', 'release'].includes(action)) {
      const title = action === 'maintenance' ? 'Motif de mise en maintenance' : action === 'block' ? 'Motif du blocage' : 'Motif de la lib?ration';
      setReasonRequest({ title, submit: (reason) => executeAction(action, reason) });
      return;
    }
    await executeAction(action);
  };

  const executeBulkRoomAction = async (action: 'block' | 'maintenance' | 'release', reason: string) => {
    if (!selectedRooms.length) return;
    setBusy(true);
    try {
      const status = action === 'block' ? 'HORS_SERVICE' : action === 'maintenance' ? 'MAINTENANCE' : 'LIBRE';
      await Promise.all(selectedRooms.map((room) => roomService.updateRoomStatus(room.id, status, reason)));
      toast.success(`${selectedRooms.length} chambre(s) mise(s) ? jour`);
      setSelectedCells(new Set());
      await loadRooms();
      setPlanningHistory(await roomService.getPlanningHistory());
      onDataChange?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Action group?e impossible');
    } finally {
      setBusy(false);
    }
  };

  const runBulkRoomAction = async (action: 'block' | 'maintenance' | 'release') => {
    if (!selectedRooms.length) return;
    const actionLabel = action === 'maintenance' ? 'mise en maintenance' : action === 'block' ? 'blocage' : 'lib?ration';
    setReasonRequest({
      title: `Motif de ${actionLabel} (${selectedRooms.length} chambres)`,
      submit: (reason) => executeBulkRoomAction(action, reason),
    });
  };

  const executeMoveReservation = async (reservation: Reservation, room: Room, targetDay: string, newDeparture: string, reason: string) => {
    setBusy(true);
    try {
      await reservationService.updateReservation(reservation.id, {
        room_id: room.id,
        date_arrivee: targetDay,
        date_depart: newDeparture,
        reason,
      });
      toast.success(`R?servation #${reservation.id} d?plac?e vers la chambre ${room.numero}`);
      await Promise.all([loadRooms(), loadReservations()]);
      setPlanningHistory(await roomService.getPlanningHistory());
      onDataChange?.();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'Impossible de d?placer cette r?servation');
    } finally {
      setDraggedReservation(null);
      setBusy(false);
    }
  };

  const moveReservation = async (reservation: Reservation, room: Room, targetDay: string) => {
    const oldArrival = String(reservation.date_arrivee).slice(0, 10);
    const oldDeparture = String(reservation.date_depart).slice(0, 10);
    const nights = Math.max(1, Math.round((parseDate(oldDeparture).getTime() - parseDate(oldArrival).getTime()) / DAY_MS));
    const newDeparture = addDays(targetDay, nights);
    if (reservation.room_id === room.id && oldArrival === targetDay) return;
    setReasonRequest({
      title: 'Motif du déplacement de la réservation',
      submit: (reason) => executeMoveReservation(reservation, room, targetDay, newDeparture, reason),
    });
  };

  const renderCell = (room: Room, day: string) => {
    const reservation = reservationForCell(filteredReservations, room.id, day);
    const isRoomUnavailable = room.statut === 'HORS_SERVICE' || room.statut === 'MAINTENANCE';
    const categoryStyle = categoryStyles.get(room.id) || roomCategoryStyles[0];
    return (
      <button
        type="button"
        key={`${room.id}-${day}`}
        onClick={(event) => {
          if (isMultiSelectMode || event.ctrlKey || event.metaKey || event.shiftKey) {
            toggleCell(room.id, day, true);
            return;
          }
          setSelectedCells(new Set());
          if (reservation) setDetailReservation(reservation);
          else onCreate({ room_id: room.id, date_arrivee: day, date_depart: addDays(day, 1) });
        }}
        onContextMenu={(event) => openContext(event, room, day)}
        draggable={Boolean(reservation)}
        onDragStart={(event) => {
          if (!reservation) return;
          setDraggedReservation(reservation);
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', String(reservation.id));
        }}
        onDragEnd={() => setDraggedReservation(null)}
        onDragOver={(event) => {
          if (draggedReservation && !reservation && !isRoomUnavailable && !busy) event.preventDefault();
        }}
        onDrop={(event) => {
          event.preventDefault();
          if (draggedReservation && !reservation && !isRoomUnavailable && !busy) void moveReservation(draggedReservation, room, day);
        }}
        className={`relative min-h-10 min-w-28 border-r border-b border-base p-1 text-left transition-colors hover:bg-amber-50 ${draggedReservation && !reservation && !isRoomUnavailable ? 'ring-2 ring-inset ring-accent/50' : ''} ${selectedCells.has(`${room.id}:${day}`) ? 'ring-2 ring-inset ring-accent bg-accent/10' : ''} ${isRoomUnavailable ? 'bg-red-50' : reservation ? categoryStyle.cell : 'bg-white'}`}
        title={reservation ? `${isDangerReservation(reservation) ? 'DANGER — ' : ''}${clientName(reservation)} - ${statusLabel[reservation.statut]}${reservation.observation ? ` — ${reservation.observation}` : ''}` : 'Cliquer pour créer une réservation'}
      >
        {reservation ? (
          <span className={`block rounded-md border px-1.5 py-1 text-[10px] font-semibold leading-3 ${paymentColorClass(reservation)}`}>
            <span className="block truncate">{isDangerReservation(reservation) && <span className="mr-1 inline-flex items-center gap-0.5 rounded bg-red-600 px-1 py-0.5 align-middle text-[8px] font-bold leading-none text-white"><AlertTriangle size={9} /> DANGER</span>}{clientName(reservation)}</span>
            <span className="block truncate text-[9px] font-normal leading-3">{paymentStatus(reservation)} · {statusLabel[reservation.statut]}</span>
            {reservation.observation && <span className="block truncate text-[9px] font-normal leading-3" title={reservation.observation}>{reservation.observation}</span>}
          </span>
        ) : isRoomUnavailable ? (
          <span className="text-[10px] font-medium text-red-600">{room.statut === 'MAINTENANCE' ? 'Maintenance' : 'Hors service'}</span>
        ) : (
          <span className="text-[10px] text-muted">Disponible</span>
        )}
      </button>
    );
  };

  return (
    <section className="hotel-planning space-y-4 rounded-2xl border border-base bg-surface p-3 md:p-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted">Hôtel · {rooms.length} chambres</p>
          <h3 className="flex items-center gap-2 text-2xl font-semibold text-primary" style={{ fontFamily: 'Playfair Display, Georgia, serif' }}><CalendarDays size={20} className="text-accent" /> Planning</h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setHistoryOpen((open) => !open)} className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium ${historyOpen ? 'border-amber-800 bg-amber-800 text-white' : 'border-base bg-white text-muted'}`}><History size={14} /> Historique</button>
          <button type="button" onClick={() => { setIsMultiSelectMode((active) => !active); setSelectedCells(new Set()); }} className={`rounded-lg border px-3 py-2 text-xs font-medium ${isMultiSelectMode ? 'border-amber-800 bg-amber-800 text-white' : 'border-base bg-white text-muted'}`}>{isMultiSelectMode ? 'Terminer la sélection' : 'Sélection multiple'}</button>
          <div className="flex gap-1 rounded-lg bg-stone-100 p-1">
            <button type="button" onClick={() => setViewMode('grid')} className={`rounded-md px-3 py-2 text-xs font-semibold ${viewMode === 'grid' ? 'bg-white text-primary shadow-sm' : 'text-muted'}`}>14 jours</button>
            <button type="button" onClick={() => setViewMode('month')} className={`rounded-md px-3 py-2 text-xs font-semibold ${viewMode === 'month' ? 'bg-white text-primary shadow-sm' : 'text-muted'}`}>Mois</button>
          </div>
          <button type="button" onClick={() => { void Promise.all([loadRooms(), loadReservations()]); }} className="rounded-lg border border-base bg-white p-2 text-muted hover:text-primary" title="Actualiser"><RefreshCw size={16} /></button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-xs font-medium text-muted">Rechercher une chambre ou un client<input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Chambre ou client" className="input-field mt-1 min-w-52 rounded-lg border border-base bg-white px-3 py-2 text-sm" /></label>
        <label className="text-xs font-medium text-muted">Statut de réservation<select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="input-field mt-1 min-w-48 rounded-lg border border-base bg-white px-3 py-2 text-sm">
          <option value="TOUS">Toutes les réservations</option>
          {Object.entries(statusLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label className="text-xs font-medium text-muted">État de la chambre<select value={roomStatusFilter} onChange={(event) => setRoomStatusFilter(event.target.value)} className="input-field mt-1 min-w-44 rounded-lg border border-base bg-white px-3 py-2 text-sm">
          <option value="TOUS">Tous les états chambre</option>
          {['LIBRE', 'RESERVEE', 'OCCUPEE', 'NETTOYAGE', 'MAINTENANCE', 'HORS_SERVICE'].map((value) => <option key={value} value={value}>{value.replace('_', ' ')}</option>)}
        </select></label>
        <div className="ml-auto flex items-center gap-1">
          <button type="button" onClick={() => movePeriod(-1)} className="rounded-lg border border-base bg-white p-2 text-muted hover:text-primary" aria-label="Période précédente"><ChevronLeft size={17} /></button>
          <span className="min-w-40 text-center text-xs font-semibold capitalize text-primary">{viewMode === 'grid' ? `${formatDay(days[0])} - ${formatDay(days[days.length - 1])}` : formatMonth(days[0])}</span>
          <button type="button" onClick={() => movePeriod(1)} className="rounded-lg border border-base bg-white p-2 text-muted hover:text-primary" aria-label="Période suivante"><ChevronRight size={17} /></button>
          <button type="button" onClick={() => setAnchorDate(dateKey(new Date()))} className="rounded-lg border border-base bg-white px-3 py-2 text-xs font-semibold text-primary">Aujourd'hui</button>
        </div>
        {selectedCells.size > 0 && (
          <div className="flex flex-col gap-2 rounded-xl border border-accent/30 bg-accent/5 p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-xs text-primary">
              <strong>{selectedCells.size}</strong> cellule(s) sélectionnée(s), <strong>{selectedRooms.length}</strong> chambre(s) concernée(s).
              <span className="ml-1 text-muted">Ctrl/Cmd + clic pour ajouter.</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {onCreateMultiple && <button type="button" disabled={busy || !selectedReservationPrefills.length} onClick={() => { setSelectedCells(new Set()); setIsMultiSelectMode(false); onCreateMultiple(selectedReservationPrefills); }} className="rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-black disabled:opacity-40">Créer la réservation ({selectedReservationPrefills.length} chambre(s))</button>}
              <button type="button" disabled={busy} onClick={() => void runBulkRoomAction('release')} className="rounded-lg bg-emerald-500/15 px-3 py-2 text-xs font-medium text-emerald-700 disabled:opacity-40">Libérer</button>
              <button type="button" disabled={busy} onClick={() => void runBulkRoomAction('maintenance')} className="rounded-lg bg-amber-500/15 px-3 py-2 text-xs font-medium text-amber-700 disabled:opacity-40">Maintenance</button>
              <button type="button" disabled={busy} onClick={() => void runBulkRoomAction('block')} className="rounded-lg bg-red-500/15 px-3 py-2 text-xs font-medium text-red-700 disabled:opacity-40">Bloquer</button>
              <button type="button" onClick={() => { setSelectedCells(new Set()); setIsMultiSelectMode(false); }} className="rounded-lg bg-surface-2 px-3 py-2 text-xs text-muted">Annuler</button>
            </div>
          </div>
        )}
      </div>
      {(roomsLoading || reservationsLoading) ? <div className="flex items-center justify-center py-12 text-muted"><Clock3 className="mr-2 animate-pulse" size={18} /> Chargement du planning...</div> : (
        <div className="overflow-x-auto overflow-y-hidden rounded-xl border border-base">
          <div className="min-w-max">
            <div className="h-[calc(92vh-42px)] overflow-y-auto">
            <div className="grid" style={{ gridTemplateColumns: `180px repeat(${days.length}, minmax(112px, 1fr))` }}>
              <div className="sticky left-0 top-0 z-30 border-r border-b border-base bg-surface-2 p-2 text-xs font-bold text-primary">Chambre</div>
              {days.map((day) => {
                const isToday = day === dateKey(new Date());
                const isWeekend = [0, 6].includes(parseDate(day).getDay());
                return <div key={day} className="sticky top-0 z-20 border-b-2 p-2 text-center capitalize" style={{ background: isToday ? '#F6EDD9' : isWeekend ? '#F8F6F1' : '#FAF9F6', borderColor: isToday ? '#8C6A1F' : '#E7E3D9' }}><span className="block text-[10px] text-muted">{parseDate(day).toLocaleDateString('fr-FR', { weekday: 'short' })}</span><strong className="text-sm" style={{ color: isToday ? '#7A5A12' : '#1D1B16' }}>{parseDate(day).getDate()}</strong></div>;
              })}
              {roomGroups.map(([groupName, groupRooms]) => <React.Fragment key={groupName}>
                <div className="bg-stone-50 px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-muted" style={{ gridColumn: '1 / -1' }}>{groupName}</div>
                {groupRooms.map((room) => <React.Fragment key={room.id}>
                  <div title={room.room_type?.nom || 'Type non défini'} className={`sticky left-0 z-10 flex min-h-10 items-center gap-2 border-r border-b border-base px-2 py-1 ${categoryStyles.get(room.id)?.row || roomCategoryStyles[0].row}`}>
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: categoryStyles.get(room.id)?.dot || '#2563EB' }} />
                    <span className="truncate text-xs font-bold text-primary">{room.numero}</span>
                    <span className="ml-auto truncate text-[10px] text-muted">{room.room_type?.nom || ''}</span>
                  </div>
                  {days.map((day) => renderCell(room, day))}
                </React.Fragment>)}
              </React.Fragment>)}
            </div>
            </div>
            <div className="grid" style={{ gridTemplateColumns: `180px repeat(${days.length}, minmax(112px, 1fr))` }}>
              <div className="sticky left-0 z-10 border-r border-t-2 border-base bg-green-50 px-2 py-2 text-xs font-bold text-primary">Disponibles</div>
              {days.map((day, index) => (
                <div key={`available-${day}`} className="border-t-2 border-base bg-green-50 p-2 text-center text-sm font-bold text-green-800" title={`${availableRoomCounts[index]} chambre(s) disponible(s)`}>
                  {availableRoomCounts[index]}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
      {!roomsLoading && !filteredRooms.length && <div className="py-8 text-center text-sm text-muted">Aucune chambre ne correspond aux filtres.</div>}
      {historyOpen && (
        <div className="overflow-hidden rounded-xl border border-base">
          <div className="border-b border-base bg-surface-2 px-4 py-3">
            <h4 className="flex items-center gap-2 text-sm font-bold text-primary"><History size={16} /> Historique du planning</h4>
            <p className="mt-1 text-xs text-muted">Déplacements, changements de dates, maintenances et blocages avec leur motif et leur responsable.</p>
          </div>
          <div className="border-b border-base bg-surface-2 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-lg border border-base bg-white p-1" role="group" aria-label="Filtrer l’historique">
                <button type="button" onClick={() => { setHistoryScope('TODAY'); setHistoryDateSearch(''); }} aria-pressed={!historyDateSearch && historyScope === 'TODAY'} className={`rounded-md px-3 py-1.5 text-xs font-semibold ${!historyDateSearch && historyScope === 'TODAY' ? 'bg-accent text-black' : 'text-muted hover:bg-surface-2'}`}>Aujourd’hui</button>
                <button type="button" onClick={() => { setHistoryScope('ALL'); setHistoryDateSearch(''); }} aria-pressed={!historyDateSearch && historyScope === 'ALL'} className={`rounded-md px-3 py-1.5 text-xs font-semibold ${!historyDateSearch && historyScope === 'ALL' ? 'bg-accent text-black' : 'text-muted hover:bg-surface-2'}`}>Tous</button>
              </div>
              <label className="flex items-center gap-2 text-xs text-muted">Rechercher par date
                <input type="date" value={historyDateSearch} onChange={(event) => setHistoryDateSearch(event.target.value)} className="rounded-lg border border-base bg-white px-2.5 py-1.5 text-xs text-primary" />
              </label>
              {historyDateSearch && <button type="button" onClick={() => setHistoryDateSearch('')} className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted hover:bg-white">Effacer la date</button>}
              <span className="ml-auto text-xs text-muted">{filteredPlanningHistory.length} action(s)</span>
            </div>
          </div>
          <div className="max-h-80 overflow-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="sticky top-0 bg-surface-2 text-muted"><tr><th className="px-3 py-2">Date</th><th className="px-3 py-2">Action</th><th className="px-3 py-2">Détail</th><th className="px-3 py-2">Motif</th><th className="px-3 py-2">Responsable</th><th className="px-3 py-2 text-center">Actions</th></tr></thead>
              <tbody>
                {filteredPlanningHistory.map((entry) => {
                  const responsible = [entry.changed_by_prenom, entry.changed_by_nom].filter(Boolean).join(' ') || 'Utilisateur';
                  const action = entry.action === 'RESERVATION_MOVE' ? 'Déplacement / dates'
                    : entry.action === 'ROOM_BLOCK' ? 'Blocage'
                      : entry.action === 'ROOM_MAINTENANCE' ? 'Maintenance' : 'Statut chambre';
                  const detail = entry.action === 'RESERVATION_MOVE'
                    ? `${[entry.client_prenom, entry.client_nom].filter(Boolean).join(' ') || `Réservation #${entry.reservation_id}`} · ${entry.old_room_numero || `#${entry.old_room_id}`} → ${entry.room_numero || `#${entry.room_id}`} · ${entry.old_date_arrivee ? formatDay(entry.old_date_arrivee.slice(0, 10)) : '—'} au ${entry.old_date_depart ? formatDay(entry.old_date_depart.slice(0, 10)) : '—'} → ${entry.new_date_arrivee ? formatDay(entry.new_date_arrivee.slice(0, 10)) : '—'} au ${entry.new_date_depart ? formatDay(entry.new_date_depart.slice(0, 10)) : '—'}`
                    : `Chambre ${entry.room_numero || `#${entry.room_id}`} · ${entry.old_status || '—'} → ${entry.new_status || '—'}`;
                  return <tr key={entry.id} className="border-t border-base align-top text-primary">
                    <td className="whitespace-nowrap px-3 py-2">{new Date(entry.changed_at).toLocaleString('fr-FR')}</td>
                    <td className="whitespace-nowrap px-3 py-2 font-semibold">{action}</td>
                    <td className="px-3 py-2">{detail}</td>
                    <td className="max-w-64 whitespace-normal px-3 py-2">{entry.reason}</td>
                    <td className="whitespace-nowrap px-3 py-2">{responsible}</td>
                    <td className="px-3 py-2 text-center">{canDelete && <button type="button" onClick={() => setDeleteHistoryTarget(entry)} className="inline-flex rounded-lg p-1.5 text-red-600 hover:bg-red-50" title="Supprimer cette entrée de l’historique" aria-label="Supprimer cette entrée de l’historique"><Trash2 size={16} /></button>}</td>
                  </tr>;
                })}
                {!filteredPlanningHistory.length && <tr><td colSpan={6} className="px-3 py-8 text-center text-muted">{planningHistory.length ? 'Aucune action pour le filtre choisi.' : 'Aucune action enregistrée pour le moment.'}</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {context && (
        <div className="fixed z-[80] w-60 rounded-xl border border-base bg-surface p-1.5 shadow-2xl" style={{ left: context.x, top: context.y }} onClick={(event) => event.stopPropagation()}>
          <div className="flex items-center justify-between border-b border-base px-3 py-2">
            <span className="text-xs font-bold text-primary">Chambre {context.room.numero}</span>
            <button type="button" onClick={() => setContext(null)} className="text-muted"><X size={14} /></button>
          </div>
          <button type="button" disabled={busy || Boolean(context.reservation)} onClick={() => { onCreate({ room_id: context.room.id, date_arrivee: context.day, date_depart: addDays(context.day, 1) }); setContext(null); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs hover:bg-accent/10 disabled:cursor-not-allowed disabled:opacity-40"><CalendarDays size={15} /> Nouvelle réservation</button>
          {context.reservation && <button type="button" onClick={() => { setDetailReservation(context.reservation!); setContext(null); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs hover:bg-accent/10"><MoreHorizontal size={15} /> Voir les détails</button>}
          {context.reservation && <button type="button" onClick={() => { onEdit(context.reservation!); setContext(null); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs hover:bg-accent/10"><Pencil size={15} /> Modifier la réservation</button>}
          {context.reservation && canDelete && <button type="button" aria-label="Supprimer la réservation" title="Supprimer la réservation" onClick={() => { setDeleteReservationTarget(context.reservation!); setContext(null); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-red-700 hover:bg-red-50"><Trash2 aria-hidden="true" size={17} strokeWidth={2.5} className="shrink-0 text-red-600" /><span>Supprimer la réservation</span></button>}
          {context.reservation && !['CHECKED_IN', 'EN_COURS', 'TERMINEE', 'ANNULEE'].includes(context.reservation.statut) && <button type="button" disabled={busy} onClick={() => void runAction('checkin')} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs hover:bg-accent/10 disabled:opacity-40"><CircleCheck size={15} /> Check-in</button>}
          {context.reservation && ['CHECKED_IN', 'EN_COURS'].includes(context.reservation.statut) && <button type="button" disabled={busy} onClick={() => void runAction('checkout')} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs hover:bg-accent/10 disabled:opacity-40"><CircleCheck size={15} /> Check-out</button>}
          <button type="button" disabled={busy || Boolean(context.reservation)} onClick={() => void runAction(context.room.statut === 'HORS_SERVICE' ? 'release' : 'block')} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs hover:bg-accent/10 disabled:opacity-40"><DoorOpen size={15} /> {context.room.statut === 'HORS_SERVICE' ? 'Débloquer la chambre' : 'Bloquer la chambre'}</button>
          <button type="button" disabled={busy || Boolean(context.reservation)} onClick={() => void runAction(context.room.statut === 'MAINTENANCE' ? 'release' : 'maintenance')} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs hover:bg-accent/10 disabled:opacity-40"><Wrench size={15} /> {context.room.statut === 'MAINTENANCE' ? 'Terminer maintenance' : 'Mettre en maintenance'}</button>
        </div>
      )}
      {reasonRequest && <ReasonModal title={reasonRequest.title} isSubmitting={reasonSubmitting} onCancel={() => setReasonRequest(null)} onConfirm={(reason) => void confirmReason(reason)} />}
      {detailReservation && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-3 sm:p-5" onClick={() => setDetailReservation(null)}>
          <section role="dialog" aria-modal="true" aria-labelledby="planning-reservation-title" className="w-full max-w-lg max-h-[90vh] overflow-hidden rounded-2xl border border-base bg-surface shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <header className="flex items-start justify-between gap-3 border-b border-base p-5">
              <div><p className="text-xs font-medium uppercase tracking-wide text-muted">Détail de la réservation</p><h2 id="planning-reservation-title" className="mt-1 text-xl font-semibold text-primary">{clientName(detailReservation)}</h2></div>
              <button type="button" aria-label="Fermer" onClick={() => setDetailReservation(null)} className="rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-primary"><X size={18} /></button>
            </header>
            <div className="max-h-[calc(90vh-150px)] space-y-4 overflow-y-auto p-5">
              {loadingReservationDetail && <p className="text-sm text-muted">Chargement des informations client…</p>}
              {reservationDetailError && (
                <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                  Impossible de charger les coordonnées complètes du client : {reservationDetailError}
                </p>
              )}
              <DetailGroup title="Séjour" items={[
                ['Chambre', detailReservation.room?.numero || detailReservation.room_numero || rooms.find((room) => room.id === detailReservation.room_id)?.numero || `#${detailReservation.room_id}`],
                ['Type de chambre', detailReservation.room?.room_type?.nom || rooms.find((room) => room.id === detailReservation.room_id)?.room_type?.nom || '—'],
                ['Statut', statusLabel[detailReservation.statut]], ['Arrivée', displayDate(detailReservation.date_arrivee)],
                ['Départ', displayDate(detailReservation.date_depart)], ['Nombre de nuits', String(stayNights(detailReservation))],
                ['Nombre de personnes', String(detailReservation.pax || 1)],
                ['Type', detailReservation.type_reservation === 'BOOKING' ? 'Booking.com' : detailReservation.type_reservation === 'GRATUIT' ? 'Gratuit' : 'Sur place'],
                ['Origine', displayCode(detailReservation.origine_reservation)],
                ['Catégorie tarifaire', displayCode(detailReservation.tarif_category)],
              ]} />
              <DetailGroup title="Client" items={[
                ['Nom', clientName(detailReservation)],
                ['Type de client', displayCode(detailReservation.client_type_client || detailReservation.client?.type_client)],
                ['Société', detailReservation.client_nom_societe || '—'],
                ['Téléphone', detailReservation.client?.telephone || detailReservation.client_telephone || '—'],
                ['E-mail', detailReservation.client?.email || detailReservation.client_email || '—'],
                ['Adresse', detailReservation.client?.adresse || detailReservation.client_adresse || '—'],
                ...(detailReservation.client_nif ? [['NIF', detailReservation.client_nif] as [string, string]] : []),
                ...(detailReservation.client_stat ? [['STAT', detailReservation.client_stat] as [string, string]] : []),
                ...(detailReservation.client_rcs ? [['RCS', detailReservation.client_rcs] as [string, string]] : []),
              ]} />
              <DetailGroup title="Options de réservation" items={[
                ['Formule repas', mealPlanLabel[detailReservation.formule_repas || (detailReservation.pdj_inclus ? 'PETIT_DEJEUNER' : 'SANS_PENSION')]],
                ['Petit-déjeuner', detailReservation.pdj_inclus ? 'Inclus' : 'Non inclus'],
                ['Article petit-déjeuner', detailReservation.pdj_inclus ? detailReservation.pdj_article_nom || 'Non précisé' : '—'],
                ['Tarif petit-déjeuner', detailReservation.pdj_inclus ? displayMoney(detailReservation.pdj_tarif) : '—'],
                ['Lit bébé', detailReservation.lit_bebe ? 'Oui' : 'Non'],
                ['Lit supplémentaire', detailReservation.lit_supplementaire ? 'Oui' : 'Non'],
                ['Décoration', detailReservation.decoration_type ? decorationLabel[detailReservation.decoration_type] : 'Aucune'],
                ['Signalement', isDangerReservation(detailReservation) ? 'DANGER — Client à surveiller' : 'Aucun'],
                ['Observation', detailReservation.observation || '—'],
              ]} />
              <DetailGroup title="Tarification" items={[
                ['Montant brut', displayMoney(detailReservation.montant_brut)],
                ['Remise (%)', detailReservation.remise_pourcentage == null ? '—' : `${Number(detailReservation.remise_pourcentage)} %`],
                ['Montant de la remise', displayMoney(detailReservation.montant_remise)],
                ['Blanchisserie incluse', detailReservation.laundry_included ? 'Oui' : 'Non'],
                ['Tarif blanchisserie', detailReservation.laundry_included ? displayMoney(detailReservation.laundry_price) : '—'],
                ['Tarif manuel par nuit', detailReservation.manual_price ? `${Number(detailReservation.manual_price).toLocaleString('fr-FR')} €` : '—'],
                ['Taux de change', detailReservation.exchange_rate ? String(detailReservation.exchange_rate) : '—'],
                ['Total des prestations', displayMoney(detailReservation.services_extras_total)],
                ['Montant total', displayMoney(detailReservation.montant_total)],
              ]} />
              {!!detailExtras.items.length && (
                <div>
                  <h3 className="mb-2 text-sm font-semibold text-primary">Prestations supplémentaires</h3>
                  <div className="grid gap-2">
                    {detailExtras.items.map((service, index) => (
                      <div key={`${service.type}-${service.date}-${index}`} className="rounded-xl bg-surface-2 px-3 py-2.5 text-sm text-primary">
                        <p className="font-medium">{displayCode(service.type)} — {service.description || 'Sans description'}</p>
                        <p className="mt-1 text-xs text-muted">
                          {displayDate(service.date)} · {service.heure || 'Heure non précisée'} · {service.personnes || 1} personne(s) · {displayMoney(service.prix)}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {detailExtras.invalid && <p role="alert" className="text-sm text-red-600">Les prestations supplémentaires enregistrées sont illisibles.</p>}
              <DetailGroup title="Paiement" items={[
                ['État', paymentStatus(detailReservation)], ['Moyen de paiement', displayCode(detailReservation.moyen_paiement)],
                ['Montant payé', displayMoney(detailReservation.montant_paye ?? detailReservation.montant_encaisse)],
                ['Montant encaissé', displayMoney(detailReservation.montant_encaisse)],
                ['Montant à crédit', displayMoney(detailReservation.montant_credit)],
                ['Montant gratuit', displayMoney(detailReservation.montant_gratuit)],
                ['Reste à payer', displayMoney(paymentDue(detailReservation))],
              ]} />
              <div>
                <h3 className="mb-2 text-sm font-semibold text-primary">Historique des paiements</h3>
                {loadingReservationPayments && <p className="text-sm text-muted">Chargement des paiements…</p>}
                {reservationPaymentsError && <p role="alert" className="text-sm text-red-600">Impossible de charger l’historique : {reservationPaymentsError}</p>}
                {!loadingReservationPayments && !reservationPaymentsError && !reservationPayments.length && (
                  <p className="rounded-xl bg-surface-2 px-3 py-2.5 text-sm text-muted">Aucun encaissement enregistré.</p>
                )}
                {!!reservationPayments.length && (
                  <div className="grid gap-2">
                    {reservationPayments.map((payment) => {
                      const methods = payment.details?.modes_paiement?.length
                        ? payment.details.modes_paiement.map((method) => `${displayCode(method.moyen_paiement)} : ${displayMoney(method.montant)}`).join(' · ')
                        : displayCode(payment.moyen_paiement);
                      const hasTransfer = payment.details?.modes_paiement?.some((method) => method.moyen_paiement === 'VIREMENT');
                      const bankAccount = HOTEL_BANK_ACCOUNTS.find((account) => account.id === payment.details?.compte_bancaire);
                      return (
                        <div key={payment.id} className="rounded-xl bg-surface-2 px-3 py-2.5 text-sm text-primary">
                          <p className="font-medium">Encaissement du {displayDateTime(payment.created_at)}</p>
                          <p className="mt-1 text-xs text-muted">Modes : {methods}</p>
                          <p className="mt-1 text-xs text-muted">
                            Encaissé {displayMoney(payment.montant_encaisse)} · Crédit {displayMoney(payment.montant_credit)} · Gratuit {displayMoney(payment.montant_gratuit)}
                          </p>
                          {hasTransfer && <p className="mt-1 text-xs text-muted">Compte crédité : {bankAccount ? `${bankAccount.bank} · ${bankAccount.number} · ${bankAccount.holder}` : 'Non renseigné'}</p>}
                          {(payment.created_by_nom || payment.created_by_prenom) && (
                            <p className="mt-1 text-xs text-muted">Enregistré par {[payment.created_by_prenom, payment.created_by_nom].filter(Boolean).join(' ')}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
              <DetailGroup title="Traçabilité" items={[
                ...(detailReservation.reservation_group_id ? [['Groupe de réservations', detailReservation.reservation_group_id] as [string, string]] : []),
                ['Créée le', displayDateTime(detailReservation.created_at)],
                ['Créée par', [detailReservation.created_by_prenom, detailReservation.created_by_nom].filter(Boolean).join(' ') || '—'],
                ['Modifiée le', displayDateTime(detailReservation.updated_at)],
                ['Modifiée par', [detailReservation.modified_by_prenom, detailReservation.modified_by_nom].filter(Boolean).join(' ') || '—'],
              ]} />
              {detailReservation.latest_modification && (
                <DetailGroup title="Dernière modification" items={[
                  ['Date', displayDateTime(detailReservation.latest_modification.changed_at)],
                  ['Avant', reservationSnapshotLabel(detailReservation.latest_modification.previous_data)],
                  ['Après', reservationSnapshotLabel(detailReservation.latest_modification.new_data)],
                ]} />
              )}
              {!!detailReservation.occupants?.length && <div><h3 className="mb-2 text-sm font-semibold text-primary">Occupants</h3><div className="grid gap-2 sm:grid-cols-2">{detailReservation.occupants.map((occupant) => <div key={occupant.id} className="rounded-xl bg-surface-2 px-3 py-2.5 text-sm text-primary"><p className="font-medium">{[occupant.prenom, occupant.nom].filter(Boolean).join(' ')}</p><p className="mt-1 text-xs text-muted">{occupant.telephone || 'Téléphone —'} · {occupant.email || 'E-mail —'}</p></div>)}</div></div>}
            </div>
            <footer className="flex justify-end border-t border-base p-4"><button type="button" onClick={() => setDetailReservation(null)} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-black">Fermer</button></footer>
          </section>
        </div>
      )}
      {deleteReservationTarget && canDelete && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4" onClick={() => !deletingReservation && setDeleteReservationTarget(null)}>
          <section role="alertdialog" aria-modal="true" aria-labelledby="delete-planning-reservation-title" className="w-full max-w-md rounded-2xl border border-base bg-surface p-5 shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-start gap-3"><div className="rounded-full bg-red-100 p-2 text-red-700"><Trash2 size={18} /></div><div><h2 id="delete-planning-reservation-title" className="font-semibold text-primary">Supprimer la réservation ?</h2><p className="mt-1 text-sm text-muted">Confirmez la suppression de la réservation de {clientName(deleteReservationTarget)}. Cette action est définitive.</p></div></div>
            <div className="mt-5 flex justify-end gap-2"><button type="button" disabled={deletingReservation} onClick={() => setDeleteReservationTarget(null)} className="rounded-lg border border-base px-4 py-2 text-sm text-primary hover:bg-surface-2 disabled:opacity-50">Annuler</button><button type="button" disabled={deletingReservation} onClick={() => void confirmDeleteReservation()} className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">{deletingReservation ? 'Suppression…' : 'Supprimer'}</button></div>
          </section>
        </div>
      )}
      {deleteHistoryTarget && canDelete && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 p-4" onClick={() => !deletingHistory && setDeleteHistoryTarget(null)}>
          <section role="alertdialog" aria-modal="true" aria-labelledby="delete-planning-history-title" className="w-full max-w-md rounded-2xl border border-base bg-surface p-5 shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-start gap-3"><div className="rounded-full bg-red-100 p-2 text-red-700"><Trash2 size={18} /></div><div><h2 id="delete-planning-history-title" className="font-semibold text-primary">Supprimer cette entrée ?</h2><p className="mt-1 text-sm text-muted">Cette action retirera définitivement cette ligne de l’historique du planning. La réservation ou l’état de la chambre ne sera pas modifié.</p></div></div>
            <div className="mt-5 flex justify-end gap-2"><button type="button" disabled={deletingHistory} onClick={() => setDeleteHistoryTarget(null)} className="rounded-lg border border-base px-4 py-2 text-sm text-primary hover:bg-surface-2 disabled:opacity-50">Annuler</button><button type="button" disabled={deletingHistory} onClick={() => void confirmDeleteHistory()} className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">{deletingHistory ? 'Suppression…' : 'Supprimer'}</button></div>
          </section>
        </div>
      )}
    </section>
  );
};

const Detail: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="rounded-xl bg-surface-2 px-3 py-2.5"><p className="text-xs text-muted">{label}</p><p className="mt-1 break-words whitespace-pre-line text-sm font-medium text-primary">{value}</p></div>
);

const DetailGroup: React.FC<{ title: string; items: [string, string][] }> = ({ title, items }) => (
  <div><h3 className="mb-2 text-sm font-semibold text-primary">{title}</h3><div className="grid gap-2 sm:grid-cols-2">{items.map(([label, value]) => <Detail key={label} label={label} value={value} />)}</div></div>
);

const displayCode = (value?: string | null) => value ? value.replaceAll('_', ' ') : '—';
const displayMoney = (value?: number | null) => value === null || value === undefined ? '—' : formatCurrency(Number(value));
const displayDate = (value?: string | null) => value ? new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '—';
const displayDateTime = (value?: string | null) => {
  if (!value) return '—';
  const date = new Date(value.includes('T') ? value : value.replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('fr-FR');
};
const stayNights = (reservation: Reservation) => {
  const arrival = Date.parse(`${reservation.date_arrivee.slice(0, 10)}T00:00:00Z`);
  const departure = Date.parse(`${reservation.date_depart.slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(arrival) && Number.isFinite(departure)
    ? Math.max(0, Math.round((departure - arrival) / DAY_MS))
    : 0;
};
const reservationSnapshotLabel = (snapshot: NonNullable<Reservation['latest_modification']>['previous_data']) =>
  `${snapshot.pax} pers. · ${snapshot.room_type} · ${displayDate(snapshot.date_arrivee)} → ${displayDate(snapshot.date_depart)} · ${displayCode(snapshot.formule_repas)}`;
const paymentDue = (reservation: Reservation) => {
  if (reservation.montant_restant !== null && reservation.montant_restant !== undefined) return Number(reservation.montant_restant);
  const total = Number(reservation.montant_total || 0);
  const paid = Number(reservation.montant_paye ?? reservation.montant_encaisse ?? 0) + Number(reservation.montant_gratuit || 0);
  return Math.max(0, total - paid);
};
const paymentStatus = (reservation: Reservation) => {
  if (reservation.statut_paiement === 'GRATUIT' || reservation.moyen_paiement === 'GRATUIT') return 'Gratuit';
  if (reservation.statut_paiement === 'CREDIT' || reservation.moyen_paiement === 'CREDIT') return 'À crédit';
  if (reservation.statut_paiement === 'PAYE' || reservation.est_payee === true || reservation.est_payee === 1
    || (reservation.montant_restant !== null && reservation.montant_restant !== undefined && Number(reservation.montant_restant) <= 0)
    || (Number(reservation.montant_total || 0) > 0 && paymentDue(reservation) <= 0)) return 'Payé';
  if (reservation.statut_paiement === 'PARTIELLEMENT_PAYE' || Number(reservation.montant_paye ?? reservation.montant_encaisse ?? 0) > 0) return 'Partiellement payé';
  return 'Pas encore payé';
};
const paymentColorClass = (reservation: Reservation) => {
  switch (paymentStatus(reservation)) {
    case 'Payé': return 'bg-emerald-100 text-emerald-900 border-emerald-300';
    case 'Partiellement payé': return 'bg-amber-100 text-amber-900 border-amber-300';
    case 'À crédit': return 'bg-rose-100 text-rose-900 border-rose-300';
    case 'Gratuit': return 'bg-violet-100 text-violet-900 border-violet-300';
    default: return 'bg-red-100 text-red-900 border-red-300';
  }
};
