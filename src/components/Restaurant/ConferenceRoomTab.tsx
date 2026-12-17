import { RestaurantActionButton } from './RestaurantActionButton';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, CalendarDays, Loader2, RefreshCw, Search, Users } from 'lucide-react';
import { toast } from 'react-hot-toast';
import api from '../../lib/api';
import { formatCurrency } from '../../utils/data';

type Booking = {
  id: number;
  salle: 'GRANDE' | 'PETITE';
  duree: 'JOURNEE' | 'DEMI_JOURNEE';
  date_reservation: string;
  client?: string | null;
  montant: number;
  moyen_paiement: string;
  created_at: string;
};

const rooms = [
  { id: 'GRANDE' as const, name: 'Grande salle', capacity: 'Jusqu’à 100 personnes', price: 600000 },
  { id: 'PETITE' as const, name: 'Petite salle', capacity: 'Jusqu’à 40 personnes', price: 400000 },
];
const payments = [['ESPECES', 'Espèces'], ['TPE', 'TPE'], ['MVOLA', 'MVola'], ['ORANGE_MONEY', 'Orange Money'], ['CARTE', 'Carte bancaire'], ['VIREMENT', 'Virement']];
const localDate = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

export const ConferenceRoomTab: React.FC = () => {
  const [selectedRoom, setSelectedRoom] = useState<'GRANDE' | 'PETITE'>('GRANDE');
  const [duration, setDuration] = useState<'JOURNEE' | 'DEMI_JOURNEE'>('JOURNEE');
  const [date, setDate] = useState(localDate());
  const [client, setClient] = useState('');
  const [payment, setPayment] = useState('ESPECES');
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const room = rooms.find((item) => item.id === selectedRoom)!;
  const price = duration === 'DEMI_JOURNEE' ? room.price / 2 : room.price;

  const loadBookings = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const response = await api.get('/api/restaurant/conference/bookings', {
        params: { start_date: dateFrom || undefined, end_date: dateTo || undefined },
      });
      const payload = response.data?.data ?? response.data;
      setBookings(Array.isArray(payload) ? payload : []);
      setLoadError('');
    } catch (error: any) {
      const message = error.response?.data?.message || 'Impossible de charger l’historique des salles.';
      setLoadError(message);
      toast.error(message);
    } finally {
      setLoading(false);
      setHasLoaded(true);
    }
  }, [dateFrom, dateTo]);

  useEffect(() => { void loadBookings(); }, [loadBookings]);

  const total = useMemo(() => bookings.reduce((sum, booking) => sum + Number(booking.montant || 0), 0), [bookings]);

  const submitBooking = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      await api.post('/api/restaurant/conference/bookings', {
        salle: selectedRoom, duree: duration, date_reservation: date, client: client.trim() || undefined, moyen_paiement: payment,
      });
      toast.success(`${room.name} enregistrée · ${formatCurrency(price)}`);
      setClient('');
      await loadBookings();
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Impossible d’enregistrer cette réservation.');
    } finally { setSaving(false); }
  };

  return <div className="space-y-5">
    <form onSubmit={(event) => void submitBooking(event)} className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
      <section className="rounded-xl border border-base bg-surface p-4 sm:p-5">
        <div className="mb-4"><h2 className="flex items-center gap-2 text-lg font-semibold text-primary"><Building2 size={19} /> Location de salle</h2><p className="mt-1 text-sm text-muted">Choisissez une salle et enregistrez la réservation.</p></div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {rooms.map((item) => <RestaurantActionButton key={item.id} type="button" onClick={() => setSelectedRoom(item.id)} aria-pressed={selectedRoom === item.id} className={`rounded-xl border p-4 text-left transition-colors ${selectedRoom === item.id ? 'border-accent bg-accent/10' : 'border-base bg-surface-2 hover:border-accent/50'}`}>
            <span className="flex items-center justify-between gap-2"><span className="font-semibold text-primary">{item.name}</span><Users size={17} className="text-muted" /></span>
            <span className="mt-3 block text-lg font-bold text-accent">{formatCurrency(duration === 'DEMI_JOURNEE' ? item.price / 2 : item.price)}</span>
          </RestaurantActionButton>)}
        </div>
      </section>
      <section className="h-fit rounded-xl border border-base bg-surface p-4 sm:p-5">
        <h3 className="mb-4 flex items-center gap-2 font-semibold text-primary"><CalendarDays size={18} /> Nouvelle réservation</h3>
        <label className="mb-3 block text-sm text-muted">Date de réservation<input type="date" value={date} onChange={(event) => setDate(event.target.value)} className="mt-1.5 w-full rounded-lg border border-base bg-surface-2 px-3 py-2 text-primary" required /></label>
        <label className="mb-3 block text-sm text-muted">Durée<select value={duration} onChange={(event) => setDuration(event.target.value as typeof duration)} className="mt-1.5 w-full rounded-lg border border-base bg-surface-2 px-3 py-2 text-primary"><option value="JOURNEE">Journée entière</option><option value="DEMI_JOURNEE">½ journée</option></select></label>
        <label className="mb-3 block text-sm text-muted">Client / société (facultatif)<input value={client} onChange={(event) => setClient(event.target.value)} placeholder="Nom du client ou de la société" className="mt-1.5 w-full rounded-lg border border-base bg-surface-2 px-3 py-2 text-primary" /></label>
        <label className="mb-4 block text-sm text-muted">Mode de paiement<select value={payment} onChange={(event) => setPayment(event.target.value)} className="mt-1.5 w-full rounded-lg border border-base bg-surface-2 px-3 py-2 text-primary">{payments.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <div className="mb-4 flex justify-between border-t border-base pt-3 font-semibold text-primary"><span>{room.name} · {duration === 'DEMI_JOURNEE' ? '½ journée' : 'Journée'}</span><span>{formatCurrency(price)}</span></div>
        <RestaurantActionButton type="submit" disabled={saving} className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-3 font-semibold text-black hover:bg-accent-2 disabled:opacity-50">{saving && <Loader2 size={17} className="animate-spin" />}{saving ? 'Enregistrement…' : 'Enregistrer la réservation'}</RestaurantActionButton>
      </section>
    </form>

    <section className="rounded-xl border border-base bg-surface p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-semibold text-primary">Historique des réservations</h2><p className="mt-1 text-sm text-muted">{bookings.length} réservation(s) · Total {formatCurrency(total)}</p></div><RestaurantActionButton type="button" onClick={loadBookings} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-base px-3 py-2 text-sm text-primary hover:bg-surface-2 disabled:opacity-50">{loading ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />} {loading ? 'Chargement…' : 'Actualiser'}</RestaurantActionButton></div>
      <div className="mb-4 flex flex-wrap items-end gap-2">
        <label className="text-xs text-muted">Du<input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} className="mt-1 block rounded-lg border border-base bg-surface-2 px-3 py-2 text-sm text-primary" /></label>
        <label className="text-xs text-muted">Au<input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} className="mt-1 block rounded-lg border border-base bg-surface-2 px-3 py-2 text-sm text-primary" /></label>
        <RestaurantActionButton type="button" onClick={loadBookings} disabled={loading} className="inline-flex items-center gap-2 rounded-lg bg-accent px-3 py-2 text-sm font-medium text-black disabled:opacity-50">{loading ? <Loader2 size={15} className="animate-spin" /> : <Search size={15} />} {loading ? 'Recherche…' : 'Rechercher'}</RestaurantActionButton>
        <RestaurantActionButton type="button" onClick={() => { setDateFrom(''); setDateTo(''); }} disabled={loading || (!dateFrom && !dateTo)} className="rounded-lg border border-base px-3 py-2 text-sm text-primary disabled:opacity-50">Réinitialiser</RestaurantActionButton>
      </div>
      {loadError && <p role="alert" className="mb-3 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{loadError}{bookings.length > 0 ? ' Les derniers résultats chargés restent affichés.' : ''}</p>}
      {loading && hasLoaded && <p role="status" className="mb-3 text-sm text-muted">Actualisation… Les derniers résultats restent affichés.</p>}
      {!hasLoaded && loading ? <div role="status" className="flex justify-center py-8"><Loader2 className="animate-spin text-accent" /></div> : bookings.length === 0 ? loadError ? null : <p className="rounded-lg border border-dashed border-base py-8 text-center text-sm text-muted">Aucune réservation pour cette période.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="text-xs uppercase text-muted"><tr><th className="px-3 py-2">Date réservation</th><th className="px-3 py-2">Salle</th><th className="px-3 py-2">Durée</th><th className="px-3 py-2">Client / société</th><th className="px-3 py-2">Paiement</th><th className="px-3 py-2 text-right">Montant</th></tr></thead><tbody>{bookings.map((booking) => <tr key={booking.id} className="border-t border-base"><td className="px-3 py-3 text-muted">{new Date(`${booking.date_reservation}T00:00:00`).toLocaleDateString('fr-FR')}</td><td className="px-3 py-3 font-medium text-primary">{booking.salle === 'GRANDE' ? 'Grande salle' : 'Petite salle'}</td><td className="px-3 py-3 text-muted">{booking.duree === 'DEMI_JOURNEE' ? '½ journée' : 'Journée entière'}</td><td className="px-3 py-3 text-muted">{booking.client || '—'}</td><td className="px-3 py-3 text-muted">{payments.find(([value]) => value === booking.moyen_paiement)?.[1] || booking.moyen_paiement}</td><td className="px-3 py-3 text-right font-semibold text-emerald-600">{formatCurrency(booking.montant)}</td></tr>)}</tbody></table></div>}
    </section>
  </div>;
};
