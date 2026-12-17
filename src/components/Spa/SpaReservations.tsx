import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Ban, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Clock3, Trash2, UserRound, UsersRound } from 'lucide-react';
import { formatCurrency } from '../../utils/data';
import spaService, { SPA_PAYMENT_LABELS, SpaMassageReservation, SpaMasseur, SpaPaymentMethod } from '../../services/spa.service';
import { Modal } from '../UI';

interface Props { isAdmin: boolean; notify: (message: string, type?: 'success' | 'error') => void }

const SERVICES = [
  { code: 'CALIFORNIEN', name: 'Massage Californien', group: 'Soin du corps', duration: 60, price: 65000, description: 'Soin relaxant et élimination des tensions musculaires.' },
  { code: 'INDIEN', name: 'Massage Indien', group: 'Soin du corps', duration: 60, price: 65000, description: 'Soin enveloppant aux huiles chaudes.' },
  { code: 'HAWAIEN', name: 'Massage Hawaïen', group: 'Soin du corps', duration: 60, price: 65000, description: 'Apaisement du système nerveux à l’aide des avant-bras.' },
  { code: 'VISAGE', name: 'Visage', group: 'Massage partiel', duration: 30, price: 45000, description: 'Soin ciblé du visage.' },
  { code: 'DOS', name: 'Dos', group: 'Massage partiel', duration: 30, price: 45000, description: 'Massage ciblé du dos.' },
  { code: 'JAMBES', name: 'Jambes', group: 'Massage partiel', duration: 30, price: 45000, description: 'Massage ciblé des jambes.' },
  { code: 'REFLEXOLOGIE', name: 'Réflexologie plantaire', group: 'Massage partiel', duration: 30, price: 45000, description: 'Soin de réflexologie des pieds.' },
  { code: 'HAMMAM', name: 'Hammam', group: 'Spa', duration: 30, price: 40000, description: 'Séance de hammam.' },
];
const ROOMS = [
  { id: 'SINGLE' as const, label: 'Salle Single', detail: '1 personne', icon: UserRound },
  { id: 'DUO' as const, label: 'Salle Duo', detail: '2 personnes', icon: UsersRound },
];
const pad = (n: number) => String(n).padStart(2, '0');
const localDate = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const errorMessage = (error: any) => error?.response?.data?.error?.message || error?.message || 'Une erreur est survenue.';

export const SpaReservations: React.FC<Props> = ({ isAdmin, notify }) => {
  const [serviceCode, setServiceCode] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState(localDate(new Date()));
  const [masseurs, setMasseurs] = useState<SpaMasseur[]>([]);
  const [masseurId, setMasseurId] = useState('');
  const [reservations, setReservations] = useState<SpaMassageReservation[]>([]);
  const [monthReservations, setMonthReservations] = useState<SpaMassageReservation[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<{ room: 'SINGLE' | 'DUO'; time: string } | null>(null);
  const [extraSlots, setExtraSlots] = useState<string[]>([]);
  const [bookingOpen, setBookingOpen] = useState(false);
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [moyenPaiement, setMoyenPaiement] = useState<SpaPaymentMethod>('ESPECES');
  const [loading, setLoading] = useState(false);
  const [loadedDate, setLoadedDate] = useState('');
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [actionReservationId, setActionReservationId] = useState<number | null>(null);
  const [reservationAction, setReservationAction] = useState<{ type: 'cancel' | 'delete'; booking: SpaMassageReservation } | null>(null);

  const service = SERVICES.find((item) => item.code === serviceCode);
  const selectedMonth = selectedDate.slice(0, 7);
  const selectedMasseur = masseurs.find((item) => String(item.id) === masseurId);
  const selectedTimes = selectedSlot ? [selectedSlot.time, ...extraSlots].sort() : [];
  const requiredSlots = service ? service.duration / 30 : 1;
  const selectionComplete = selectedTimes.length >= requiredSlots && selectedTimes.every((time, index) => {
    if (index === 0) return true;
    const previous = selectedTimes[index - 1].split(':').map(Number);
    const current = time.split(':').map(Number);
    return current[0] * 60 + current[1] === previous[0] * 60 + previous[1] + 30;
  });

  const loadDay = async (date = selectedDate) => {
    setLoading(true);
    setLoadError('');
    try {
      const [staff, bookings] = await Promise.all([spaService.getMasseurs(), spaService.getMassageReservations(date)]);
      setMasseurs(staff);
      setReservations(bookings);
      setLoadedDate(date);
    } catch (error) {
      const message = errorMessage(error);
      setLoadError(message);
      notify(message, 'error');
    }
    finally { setLoading(false); }
  };

  const confirmReservationAction = async () => {
    if (!reservationAction) return;
    const { booking, type } = reservationAction;
    setActionReservationId(booking.id);
    try {
      if (type === 'cancel') await spaService.cancelMassageReservation(booking.id);
      else await spaService.deleteMassageReservation(booking.id);
      setReservations((current) => current.filter((item) => item.id !== booking.id));
      setMonthReservations((current) => current.filter((item) => item.id !== booking.id));
      notify(type === 'cancel' ? 'Réservation annulée.' : 'Réservation supprimée.');
      setReservationAction(null);
    } catch (error) { notify(errorMessage(error), 'error'); }
    finally { setActionReservationId(null); }
  };

  const markDone = async (booking: SpaMassageReservation) => {
    setActionReservationId(booking.id);
    try {
      await spaService.markMassageReservationDone(booking.id);
      const completed = { ...booking, status: 'EFFECTUEE' as const };
      setReservations((current) => current.map((item) => item.id === booking.id ? completed : item));
      setMonthReservations((current) => current.map((item) => item.id === booking.id ? completed : item));
      notify('Massage marqué comme effectué.');
    } catch (error) { notify(errorMessage(error), 'error'); }
    finally { setActionReservationId(null); }
  };

  useEffect(() => { void loadDay(); }, [selectedDate]);

  useEffect(() => {
    const [year, month] = selectedDate.split('-').map(Number);
    const start = `${selectedMonth}-01`;
    const end = localDate(new Date(year, month, 0, 12));
    spaService.getMassageReservationsRange(start, end)
      .then(setMonthReservations)
      .catch((error) => notify(errorMessage(error), 'error'));
  }, [selectedMonth]);

  // Afficher aussi 21:00 comme repère de fermeture ; les créneaux réservables
  // restent ceux qui se terminent au plus tard à 21:00.
  const slots = useMemo(() => Array.from({ length: 31 }, (_, index) => `${pad(6 + Math.floor(index / 2))}:${index % 2 ? '30' : '00'}`), []);
  const moveDate = (delta: number) => {
    const next = new Date(`${selectedDate}T12:00:00`);
    next.setDate(next.getDate() + delta);
    setSelectedDate(localDate(next));
    setSelectedSlot(null); setExtraSlots([]); setBookingOpen(false);
  };
  const overlaps = (start: string, end: string, room: string) => reservations.find((booking) => {
    const bookingStart = booking.startsAt.replace('T', ' ').slice(0, 19);
    const bookingEnd = booking.endsAt.replace('T', ' ').slice(0, 19);
    return start < bookingEnd && end > bookingStart && booking.room === room;
  });
  const slotRange = (time: string, durationMinutes = service?.duration || 30) => {
    const [hour, minute] = time.split(':').map(Number);
    const endMinutes = hour * 60 + minute + durationMinutes;
    const endDate = new Date(`${selectedDate}T12:00:00`);
    if (endMinutes >= 1440) endDate.setDate(endDate.getDate() + 1);
    const endTime = endMinutes % 1440;
    return { start: `${selectedDate} ${time}:00`, end: `${localDate(endDate)} ${pad(Math.floor(endTime / 60))}:${pad(endTime % 60)}:00` };
  };
  const isPast = (time: string) => new Date(`${selectedDate}T${time}:00`).getTime() < Date.now();

  const submitReservation = async () => {
    if (!service || !selectedSlot || !selectionComplete || !selectedMasseur || !clientName.trim()) return;
    setSaving(true);
    try {
      const created = await spaService.createMassageReservation({
        serviceCode: service.code, room: selectedSlot.room, masseurId: selectedMasseur.id, durationMinutes: selectedTimes.length * 30,
        startsAt: `${selectedDate} ${selectedTimes[0]}:00`, clientName: clientName.trim(), clientPhone: clientPhone.trim() || undefined, moyenPaiement,
      });
      setReservations((current) => [...current, { ...created, masseurName: selectedMasseur.name }]);
      setMonthReservations((current) => [...current, { ...created, masseurName: selectedMasseur.name }]);
      setSelectedSlot(null); setExtraSlots([]); setBookingOpen(false); setClientName(''); setClientPhone(''); setMasseurId(''); setMoyenPaiement('ESPECES');
      notify('Réservation de massage enregistrée.');
    } catch (error) { notify(errorMessage(error), 'error'); await loadDay(); }
    finally { setSaving(false); }
  };

  const handleSlotClick = (event: React.MouseEvent<HTMLButtonElement>, room: 'SINGLE' | 'DUO', time: string) => {
    if (event.ctrlKey || event.metaKey) {
      if (selectedSlot && selectedSlot.room !== room) {
        notify('Choisissez tous les créneaux dans la même salle.', 'error');
        return;
      }
      if (!selectedSlot) setSelectedSlot({ room, time });
      else if (extraSlots.includes(time)) setExtraSlots((current) => current.filter((slot) => slot !== time));
      else if (time !== selectedSlot.time && !extraSlots.includes(time)) {
        const nextSlots = [...selectedTimes, time].sort();
        const contiguous = nextSlots.every((slot, index) => {
          if (index === 0) return true;
          const previous = nextSlots[index - 1].split(':').map(Number); const current = slot.split(':').map(Number);
          return current[0] * 60 + current[1] === previous[0] * 60 + previous[1] + 30;
        });
        if (!contiguous) {
          notify('Les créneaux doivent se suivre sans interruption.', 'error');
          return;
        }
        setExtraSlots(nextSlots.filter((slot) => slot !== selectedSlot.time));
      }
      return;
    }
    if (selectedSlot?.room === room && selectedTimes.includes(time)) {
      setBookingOpen(true);
      return;
    }
    setSelectedSlot({ room, time });
    setExtraSlots([]);
    setBookingOpen(requiredSlots === 1);
  };

  return (
    <div className="space-y-5">
      {!service ? <>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,640px)_minmax(320px,1fr)]">
        <section className="w-full rounded-2xl border border-base bg-surface p-3">
          <div className="flex items-center justify-between gap-3"><div><h3 className="text-base font-semibold text-primary">Calendrier du Spa</h3><p className="text-xs text-muted">Réservations et dates disponibles.</p></div><CalendarDays className="text-emerald-800" size={20} /></div>
          {(() => {
            const selected = new Date(`${selectedDate}T12:00:00`);
            const monthStart = new Date(selected.getFullYear(), selected.getMonth(), 1, 12);
            const gridStart = new Date(monthStart);
            gridStart.setDate(1 - ((monthStart.getDay() + 6) % 7));
            const days = Array.from({ length: 42 }, (_, index) => { const day = new Date(gridStart); day.setDate(gridStart.getDate() + index); return day; });
            const monthLabel = selected.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
            const today = localDate(new Date());
            return <>
              <div className="mt-2 flex items-center justify-between rounded-lg bg-surface-2 p-1"><button type="button" aria-label="Mois précédent" onClick={() => { const month = new Date(selected.getFullYear(), selected.getMonth() - 1, 1, 12); setSelectedDate(localDate(month)); }} className="rounded-md p-1.5 text-muted hover:bg-surface hover:text-primary"><ChevronLeft size={16} /></button><span className="text-sm font-semibold capitalize text-primary">{monthLabel}</span><button type="button" aria-label="Mois suivant" onClick={() => { const month = new Date(selected.getFullYear(), selected.getMonth() + 1, 1, 12); setSelectedDate(localDate(month)); }} className="rounded-md p-1.5 text-muted hover:bg-surface hover:text-primary"><ChevronRight size={16} /></button></div>
              <div className="mt-2 grid grid-cols-7 gap-0.5 text-center">{['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((day, index) => <span key={`${day}-${index}`} className="py-1 text-[10px] font-semibold text-muted">{day}</span>)}{days.map((day) => { const date = localDate(day); const sameMonth = day.getMonth() === selected.getMonth(); const isSelected = date === selectedDate; const dayBookings = monthReservations.filter((booking) => booking.startsAt.slice(0, 10) === date); return <button key={date} type="button" onClick={() => setSelectedDate(date)} aria-pressed={isSelected} title={dayBookings.map((booking) => `${booking.startsAt.slice(11, 16)} ${booking.clientName} · ${booking.serviceName}`).join('\n') || undefined} className={`min-h-[54px] overflow-hidden rounded-lg px-0.5 py-1 text-left transition ${isSelected ? 'bg-emerald-800 text-white' : date === today ? 'border border-emerald-700 text-emerald-800' : sameMonth ? 'text-primary hover:bg-surface-2' : 'text-muted/40 hover:bg-surface-2'}`}><span className={`block text-center text-xs ${isSelected ? 'font-semibold' : ''}`}>{day.getDate()}</span>{dayBookings.slice(0, 2).map((booking) => <span key={booking.id} className={`mt-0.5 block truncate rounded px-0.5 text-[8px] leading-3 ${isSelected ? 'bg-white/20 text-white' : 'bg-emerald-100 text-emerald-900'}`}>{booking.startsAt.slice(11, 16)} {booking.clientName}</span>)}{dayBookings.length > 2 && <span className={`block text-center text-[8px] ${isSelected ? 'text-white' : 'text-muted'}`}>+{dayBookings.length - 2}</span>}</button>; })}</div>
              <p className="mt-2 text-center text-xs font-medium text-primary">{selected.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
            </>;
          })()}
        </section>
        <aside className="min-h-[300px] rounded-2xl border border-base bg-surface p-4">
          <div className="flex items-start justify-between gap-3"><div><h3 className="text-base font-semibold text-primary">Données Spa</h3><p className="mt-1 text-xs capitalize text-muted">{new Date(`${selectedDate}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p></div><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">{reservations.length} réservation{reservations.length === 1 ? '' : 's'}</span></div>
          {loadError && <p role="alert" className="mt-3 rounded-lg border border-red-300 bg-red-50 p-2 text-xs text-red-800">{loadError}{loadedDate && loadedDate !== selectedDate ? ` Les réservations du ${loadedDate} restent affichées.` : ''}</p>}
          {loading && <p role="status" className="py-2 text-center text-xs text-muted">{loadedDate && loadedDate !== selectedDate ? `Actualisation… Les réservations du ${loadedDate} restent affichées.` : 'Chargement des réservations…'}</p>}
          {!loading && !loadError && reservations.length === 0 ? <div className="mt-3 rounded-xl bg-surface-2 p-3 text-center"><CalendarDays className="mx-auto text-muted" size={20} /><p className="mt-1.5 text-xs font-medium text-primary">Aucune réservation ce jour</p><p className="mt-0.5 text-[11px] text-muted">Choisissez une autre date dans le calendrier.</p></div> : reservations.length > 0 && <div className="mt-2 space-y-1.5">{reservations.map((booking) => <article key={booking.id} className="rounded-lg border border-base px-2.5 py-2"><div className="flex items-center justify-between gap-2"><div className="min-w-0"><h4 className="truncate text-[13px] font-semibold leading-4 text-primary">{booking.clientName}</h4><p className="truncate text-[11px] leading-4 text-muted">{booking.serviceName} · {SPA_PAYMENT_LABELS[booking.moyenPaiement]}</p></div><span className="shrink-0 rounded-md bg-emerald-50 px-1.5 py-1 text-[11px] font-semibold leading-4 text-emerald-800">{booking.startsAt.slice(11, 16)}–{booking.endsAt.slice(11, 16)}</span></div><div className="mt-1.5 grid grid-cols-2 gap-x-2 gap-y-0.5 border-t border-base pt-1.5 text-[11px] leading-4"><p><span className="text-muted">Salle : </span><span className="font-medium text-primary">{booking.room === 'SINGLE' ? 'Single' : 'Duo'}</span></p><p><span className="text-muted">Masseur : </span><span className="font-medium text-primary">{booking.masseurName || 'Non indiqué'}</span></p><p><span className="text-muted">Durée : </span><span className="font-medium text-primary">{booking.duration} min</span></p><p><span className="text-muted">Tarif : </span><span className="font-medium text-primary">{formatCurrency(booking.price)}</span></p></div>{booking.status === 'EFFECTUEE' ? <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold leading-4 text-emerald-800"><CheckCircle2 size={12} />Massage effectué</p> : <div className="mt-1.5 flex flex-wrap justify-end gap-1">{isAdmin && new Date(booking.endsAt.replace(' ', 'T')).getTime() <= Date.now() && <button type="button" disabled={loading || actionReservationId === booking.id} onClick={() => void markDone(booking)} className="inline-flex items-center gap-1 rounded-md border border-emerald-700/30 px-1.5 py-0.5 text-[10px] font-medium leading-4 text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"><CheckCircle2 size={12} />Effectué</button>}<button type="button" disabled={loading} onClick={() => setReservationAction({ type: 'cancel', booking })} className="inline-flex items-center gap-1 rounded-md border border-amber-300 px-1.5 py-0.5 text-[10px] font-medium leading-4 text-amber-800 hover:bg-amber-50 disabled:opacity-50"><Ban size={12} />Annuler</button><button type="button" disabled={loading} onClick={() => setReservationAction({ type: 'delete', booking })} className="inline-flex items-center gap-1 rounded-md border border-red-200 px-1.5 py-0.5 text-[10px] font-medium leading-4 text-red-700 hover:bg-red-50 disabled:opacity-50"><Trash2 size={12} />Supprimer</button></div>}</article>)}</div>}
          <Modal isOpen={Boolean(reservationAction)} onClose={() => actionReservationId === null && setReservationAction(null)} title={reservationAction?.type === 'delete' ? 'Supprimer la réservation' : 'Annuler la réservation'} size="sm">
            {reservationAction && <div className="space-y-4"><p className="text-sm text-secondary">{reservationAction.type === 'delete' ? <>Confirmer la suppression définitive de la réservation de <strong>{reservationAction.booking.clientName}</strong> à {reservationAction.booking.startsAt.slice(11, 16)} ?</> : <>Confirmer l’annulation de la réservation de <strong>{reservationAction.booking.clientName}</strong> à {reservationAction.booking.startsAt.slice(11, 16)} ? Le créneau sera libéré.</>}</p><div className="flex justify-end gap-2"><button type="button" onClick={() => setReservationAction(null)} disabled={actionReservationId !== null} className="rounded-xl border border-base px-4 py-2 text-sm text-muted disabled:opacity-50">Retour</button><button type="button" onClick={() => void confirmReservationAction()} disabled={actionReservationId !== null} className={`rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 ${reservationAction.type === 'delete' ? 'bg-red-700' : 'bg-amber-700'}`}>{actionReservationId !== null ? 'Traitement…' : reservationAction.type === 'delete' ? 'Supprimer' : 'Confirmer l’annulation'}</button></div></div>}
          </Modal>
        </aside>
        </div>
        {['Soin du corps', 'Massage partiel', 'Spa'].map((group) => (
          <section key={group} className="space-y-3"><div className="flex items-center gap-3"><h3 className="text-sm font-semibold uppercase tracking-wider text-primary">{group}</h3><div className="h-px flex-1 bg-base" /></div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{SERVICES.filter((item) => item.group === group).map((item) => (
              <button key={item.code} type="button" onClick={() => setServiceCode(item.code)} className="group rounded-2xl border border-base bg-surface p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-700/50 hover:shadow-md">
                <div className="flex items-start justify-between gap-3"><div><span className="text-base font-semibold text-primary group-hover:text-emerald-800">{item.name}</span><p className="mt-1 text-xs leading-5 text-muted">{item.description}</p></div><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800">{item.duration} min</span></div>
                <div className="mt-4 flex items-center justify-between border-t border-base pt-3"><span className="text-xs text-muted">Tarif</span><span className="text-lg font-bold text-primary">{formatCurrency(item.price)}</span></div>
              </button>
            ))}</div>
          </section>
        ))}
      </> : <>
        <div className="flex flex-wrap items-center justify-between gap-3"><button type="button" onClick={() => { setServiceCode(null); setSelectedSlot(null); setExtraSlots([]); setBookingOpen(false); }} className="flex items-center gap-2 text-sm font-medium text-muted hover:text-primary"><ArrowLeft size={16} /> Toutes les prestations</button><div className="rounded-xl border border-base bg-surface px-4 py-2"><span className="font-semibold text-primary">{service.name}</span><span className="ml-3 text-sm text-muted">{service.duration} min · {formatCurrency(service.price)}</span></div></div>
        <section className="rounded-2xl border border-base bg-surface p-4 sm:p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><h3 className="text-lg font-semibold text-primary">Choisir une date et une heure</h3><p className="mt-1 text-xs text-muted">Créneaux de 30 minutes, de 06:00 à 21:00.</p></div>
            <label className="text-xs font-medium text-muted sm:w-56">Date<input type="date" value={selectedDate} onChange={(e) => { setSelectedDate(e.target.value); setSelectedSlot(null); setExtraSlots([]); setBookingOpen(false); }} className="mt-1 block w-full rounded-xl border border-base bg-surface px-3 py-2 text-sm text-primary" /></label>
          </div>
          <div className="mt-4 flex items-center justify-between rounded-xl bg-surface-2 p-2"><button type="button" onClick={() => moveDate(-1)} className="rounded-lg p-2 text-muted hover:bg-surface hover:text-primary"><ChevronLeft size={18} /></button><div className="flex items-center gap-2 text-sm font-semibold text-primary"><CalendarDays size={16} />{new Date(`${selectedDate}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</div><button type="button" onClick={() => moveDate(1)} className="rounded-lg p-2 text-muted hover:bg-surface hover:text-primary"><ChevronRight size={18} /></button></div>
        </section>
        {!masseurs.length && <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Aucun masseur actif n’est enregistré. Un administrateur peut les ajouter dans l’onglet « Masseurs ».</p>}
        <p className="text-xs text-muted">Cliquez une fois pour choisir le début, puis maintenez <kbd className="rounded border border-base px-1.5 py-0.5">Ctrl</kbd> (ou <kbd className="rounded border border-base px-1.5 py-0.5">⌘</kbd> sur Mac) et cliquez autant de créneaux consécutifs de 30 min que nécessaire. Cliquez à nouveau sur une heure sélectionnée pour ouvrir le formulaire.</p>
        <div className="grid gap-4 xl:grid-cols-2">{ROOMS.map((room) => {
          const RoomIcon = room.icon;
          return <section key={room.id} className="overflow-hidden rounded-2xl border border-base bg-surface">
            <header className="flex items-center justify-between border-b border-base bg-surface-2 px-4 py-3"><div className="flex items-center gap-3"><span className="rounded-xl bg-emerald-100 p-2 text-emerald-900"><RoomIcon size={18} /></span><div><h3 className="font-semibold text-primary">{room.label}</h3><p className="text-xs text-muted">{room.detail}</p></div></div><span className="text-xs text-muted">06:00–21:00</span></header>
            <div className="p-2 sm:p-3"><div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 lg:grid-cols-5">{slots.map((time) => {
              const isClosingTime = time === '21:00';
              const range = slotRange(time, 30); const booking = overlaps(range.start, range.end, room.id);
              const outsideHours = range.end > `${selectedDate} 21:00:00`;
              const blocked = isClosingTime || Boolean(booking) || isPast(time) || outsideHours || loading;
              const isSelected = selectedSlot?.room === room.id && selectedTimes.includes(time);
              return <button key={time} type="button" disabled={blocked} onClick={(event) => handleSlotClick(event, room.id, time)} className={`min-h-10 rounded-lg border px-2 py-1.5 text-left transition ${isClosingTime ? 'cursor-not-allowed border-amber-200 bg-amber-50 text-amber-800' : booking ? 'cursor-not-allowed border-rose-200 bg-rose-50 text-rose-800' : isPast(time) ? 'cursor-not-allowed border-slate-300 bg-slate-200 text-slate-500' : outsideHours ? 'cursor-not-allowed border-base bg-surface-2 text-muted/50' : isSelected ? 'border-emerald-700 bg-emerald-800 text-white' : 'border-base bg-surface hover:border-emerald-600 hover:bg-emerald-50'}`}>
                <span className="flex items-center justify-between gap-1"><span className="text-sm font-semibold">{time}</span><Clock3 size={12} /></span><span className="mt-0.5 block truncate text-[9px] leading-3">{isClosingTime ? 'Fermeture' : booking ? `${booking.serviceName} · ${booking.masseurName || 'Réservé'}` : outsideHours ? 'Fin après 21:00' : isPast(time) ? 'Passé' : isSelected ? 'Sélectionné' : 'Disponible'}</span>
              </button>;
            })}</div></div>
          </section>;
        })}</div>
        {selectedSlot && !bookingOpen && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-700/30 bg-emerald-50 p-3"><span className="text-sm text-primary">{selectedTimes.length} créneau(x) · {selectedTimes.length * 30} min · {selectedSlot.room === 'SINGLE' ? 'Salle Single' : 'Salle Duo'} · {selectedTimes.join(' · ')}</span><div className="flex gap-2"><button type="button" onClick={() => { setSelectedSlot(null); setExtraSlots([]); }} className="rounded-lg border border-base px-3 py-2 text-sm text-muted">Effacer</button>{selectionComplete && <button type="button" onClick={() => setBookingOpen(true)} className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white">Continuer la réservation</button>}</div></div>}
        <Modal isOpen={bookingOpen} onClose={() => setBookingOpen(false)} title="Nouvelle réservation massage" size="md">
          <div className="space-y-4"><div className="rounded-xl bg-slate-800 p-3 text-sm text-white"><p className="font-semibold">{service.name}</p><p className="mt-1 text-xs text-slate-300">{selectedSlot?.room === 'SINGLE' ? 'Salle Single' : 'Salle Duo'} · Masseur : {selectedMasseur?.name || 'Non choisi'}</p><p className="mt-1 text-xs text-slate-300">{selectedTimes[0]} – {selectedTimes[selectedTimes.length - 1]} · durée {selectedTimes.length * 30} min</p><p className="mt-2 font-semibold">Tarif : {formatCurrency(service.price * (selectedTimes.length * 30) / service.duration)}</p></div>
            <label className="block space-y-1 text-sm text-slate-300">Masseur *<select autoFocus value={masseurId} onChange={(e) => setMasseurId(e.target.value)} className="h-11 w-full rounded-xl border border-slate-700 bg-slate-800 px-4 text-sm text-white"><option value="">Choisir un masseur</option>{masseurs.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
            <label className="block space-y-1 text-sm text-slate-300">Nom du client *<span className="block text-xs text-slate-400">Pour un client de l’hôtel, saisissez le nom de l’occupant.</span><input value={clientName} onChange={(e) => setClientName(e.target.value)} className="h-11 w-full rounded-xl border border-slate-700 bg-slate-800 px-4 text-sm text-white placeholder:text-slate-500" placeholder="Nom et prénom" /></label>
            <label className="block space-y-1 text-sm text-slate-300">Téléphone<input value={clientPhone} onChange={(e) => setClientPhone(e.target.value)} className="h-11 w-full rounded-xl border border-slate-700 bg-slate-800 px-4 text-sm text-white placeholder:text-slate-500" placeholder="034 00 000 00" /></label>
            <label className="block space-y-1 text-sm text-slate-300">Mode de paiement<select value={moyenPaiement} onChange={(event) => setMoyenPaiement(event.target.value as SpaPaymentMethod)} className="h-11 w-full rounded-xl border border-slate-700 bg-slate-800 px-4 text-sm text-white">{Object.entries(SPA_PAYMENT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setBookingOpen(false)} className="rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-200">Annuler</button><button type="button" onClick={() => void submitReservation()} disabled={saving || !clientName.trim() || !selectedMasseur || !selectionComplete} className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'Enregistrement…' : 'Enregistrer la réservation'}</button></div>
          </div>
        </Modal>
      </>}
    </div>
  );
};
