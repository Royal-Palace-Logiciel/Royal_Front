import { useEffect, useMemo, useState } from 'react';
import { BarActionButton } from './BarActionButton';
import { CalendarDays, History, RefreshCw, Search, Trash2, WalletCards } from 'lucide-react';
import api from '../../lib/api';
import { getBarHistory } from '../../services/bar.service';
import { formatCurrency } from '../../utils/data';
import barService from '../../services/bar.service';
import { escapeHtml, printThermal, thermalHeader } from '../../utils/thermalPrint';
import { Input } from '../UI';

type CashHistoryOrder = {
  id: number;
  client: string;
  table: number;
  total: number;
  observation?: string;
  moyen_paiement?: string;
  paiements?: Array<{ payment_id: number; invoice_id: number; montant: number; moyen_paiement: string; created_at?: string }>;
  nombre_personnes?: number;
  created_at?: string;
  cloture_at?: string;
  items?: Array<{ nom: string; quantite: number; prix: number }>;
};

const printHistoryInvoice = (order: CashHistoryOrder, payment: NonNullable<CashHistoryOrder['paiements']>[number]) => {
  const issuedAt = payment.created_at ? new Date(payment.created_at).toLocaleString('fr-FR') : '—';
  printThermal(`Facture Bar #${payment.invoice_id}`, `
    ${thermalHeader(`Facture #${payment.invoice_id}`, ['Royal Palace — Bar & Lounge'])}
    <p>Commande : #${escapeHtml(order.id)}</p>
    <p>Date : ${escapeHtml(issuedAt)}</p>
    <p>Emplacement : ${escapeHtml(cashLocation(order))}</p>
    ${order.client ? `<p>Client : ${escapeHtml(order.client)}</p>` : ''}
    <div class="sep"></div>
    <div class="row"><span>Total commande</span><span>${escapeHtml(formatCurrency(order.total))}</span></div>
    <div class="row"><span>Mode de paiement</span><span>${escapeHtml(payment.moyen_paiement.replace(/_/g, ' '))}</span></div>
    <div class="row total"><span>Montant payé</span><span>${escapeHtml(formatCurrency(payment.montant))}</span></div>
    <div class="footer"><p>Facture de paiement #${escapeHtml(payment.invoice_id)}</p><p>Merci de votre visite</p></div>
  `);
};

type RoomChargeHistory = {
  id: number;
  roomId: number;
  roomLabel: string;
  client: string;
  reservationId?: number;
  status?: string;
  roomAmount: number;
  barAmount: number;
  total: number;
  date: string;
};

const formatDate = (value?: string) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('fr-FR', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
};

const parseFrenchDate = (value?: string) => {
  if (!value) return null;
  const trimmed = value.trim();
  const match = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (match) {
    const day = Number(match[1]);
    const month = Number(match[2]);
    const year = Number(match[3]);
    const parsed = new Date(year, month - 1, day);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  const direct = new Date(trimmed);
  return Number.isNaN(direct.getTime()) ? null : direct;
};

const dateSearchValue = (value?: string) => {
  const parsed = parseFrenchDate(value);
  return parsed ? parsed.toLocaleDateString('fr-FR') : '';
};

const dateMatchesQuery = (value: string | undefined, query: string) => {
  if (!query) return true;
  const safeQuery = query.trim().toLowerCase();
  if (!safeQuery) return true;

  const candidateValues = [
    value,
    dateSearchValue(value),
    value ? new Date(value).toLocaleDateString('fr-FR') : '',
  ].filter(Boolean) as string[];

  return candidateValues.some((candidate) => candidate.toLowerCase().includes(safeQuery));
};

const cashLocation = (order: CashHistoryOrder) => {
  const kind = order.observation?.trim().toUpperCase();
  if (kind === 'CHAMBRE') return 'Chambre';
  if (kind === 'POKER' || kind === 'POCKER' || kind === 'POKER GRATUIT' || kind === 'POCKER GRATUIT') return 'Table Poker';
  if (kind === 'GRATUIT' || (order.table === 0 && order.moyen_paiement === 'GRATUIT')) return 'Table Gratuit';
  return `Table ${order.table}`;
};

const dateInputValue = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const dateKey = (value?: string) => value ? String(value).slice(0, 10) : '';

export const BarHistory: React.FC = () => {
  const [query, setQuery] = useState('');
  const today = dateInputValue(new Date());
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [cashOrders, setCashOrders] = useState<CashHistoryOrder[]>([]);
  const [roomCharges, setRoomCharges] = useState<RoomChargeHistory[]>([]);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [deletingOrderId, setDeletingOrderId] = useState<number | null>(null);

  const deleteArchivedOrder = async (order: CashHistoryOrder) => {
    if (!window.confirm(`Supprimer définitivement la commande #${order.id} de l’historique ?\nLes articles seront remis en stock et la recette sera annulée.`)) return;
    setDeletingOrderId(order.id);
    setError(null);
    try {
      await barService.deleteBarOrder(order.id);
      setCashOrders((current) => current.filter((item) => item.id !== order.id));
      try {
        setRoomCharges(await loadRoomCharges());
        setRoomError(null);
      } catch {
        setRoomError('La commande a été supprimée, mais l’historique des consommations en chambre n’a pas pu être actualisé.');
      }
    } catch (err: any) {
      setError(err.response?.data?.error?.message || err.response?.data?.message || 'La commande n’a pas pu être supprimée.');
    } finally {
      setDeletingOrderId(null);
    }
  };

  const loadRoomCharges = async (): Promise<RoomChargeHistory[]> => {
    const [reservationsResponse, consumptionsResponse, barOrdersResponse] = await Promise.all([
      api.get('/api/hebergement/reservations'),
      api.get('/api/hebergement/minibar-consumptions'),
      api.get('/api/bar/orders'),
    ]);

    const reservations = Array.isArray(reservationsResponse.data?.data)
      ? reservationsResponse.data.data
      : Array.isArray(reservationsResponse.data)
        ? reservationsResponse.data
        : [];

    const consumptions = Array.isArray(consumptionsResponse.data?.data)
      ? consumptionsResponse.data.data
      : Array.isArray(consumptionsResponse.data)
        ? consumptionsResponse.data
        : [];

    const barOrders = Array.isArray(barOrdersResponse.data?.data)
      ? barOrdersResponse.data.data
      : Array.isArray(barOrdersResponse.data)
        ? barOrdersResponse.data
        : [];

    const roomMap = new Map<number, RoomChargeHistory>();
    const reservationsById = new Map<number, any>();

    for (const reservation of reservations) {
      const reservationId = Number(reservation?.id ?? 0);
      if (reservationId > 0) {
        reservationsById.set(reservationId, reservation);
      }

      const roomId = Number(reservation?.room_id ?? 0);
      if (!roomId) continue;

      const status = String(reservation?.statut || '').toUpperCase();
      if (!['CONFIRMEE', 'EN_COURS', 'TERMINEE'].includes(status)) continue;

      const roomNumber = reservation?.room?.numero ?? reservation?.room_numero ?? `Chambre ${roomId}`;
      const roomAmount = Number(reservation?.montant_total ?? reservation?.montant_brut ?? 0);
      const entry = roomMap.get(roomId) ?? {
        id: Number(reservation?.id ?? roomId),
        roomId,
        roomLabel: `Chambre ${roomNumber}`,
        client: [reservation?.client?.prenom, reservation?.client?.nom].filter(Boolean).join(' ') || 'Client chambre',
        reservationId: reservationId || undefined,
        status,
        roomAmount: 0,
        barAmount: 0,
        total: 0,
        date: reservation?.updated_at || reservation?.date_depart || reservation?.created_at || new Date().toISOString(),
      };

      entry.roomAmount = Math.max(entry.roomAmount, roomAmount);
      entry.total = entry.roomAmount + entry.barAmount;
      entry.date = reservation?.updated_at || reservation?.date_depart || reservation?.created_at || entry.date;
      roomMap.set(roomId, entry);
    }

    for (const item of consumptions) {
      const roomId = Number(item?.room_id ?? 0);
      if (!roomId) continue;

      const amount = Number(item?.montant ?? 0);
      const row = roomMap.get(roomId) ?? {
        id: roomId,
        roomId,
        roomLabel: `Chambre ${roomId}`,
        client: 'Client chambre',
        roomAmount: 0,
        barAmount: 0,
        total: 0,
        date: item?.consumed_at || new Date().toISOString(),
      };

      row.barAmount += Number.isFinite(amount) && amount > 0 ? amount : (Number(item?.quantite || 0) * Number(item?.prix_unitaire || 0));
      row.total = row.roomAmount + row.barAmount;
      row.date = item?.consumed_at || row.date;
      roomMap.set(roomId, row);
    }

    for (const order of barOrders) {
      const roomId = Number(order?.room_id ?? 0);
      const reservationId = Number(order?.hotel_reservation_id ?? 0);
      const linkedReservation = reservationId > 0 ? reservationsById.get(reservationId) : null;
      const resolvedRoomId = roomId || (linkedReservation ? Number(linkedReservation?.room_id ?? 0) : 0);
      if (!resolvedRoomId) continue;

      const roomEntry = roomMap.get(resolvedRoomId) ?? {
        id: resolvedRoomId,
        roomId: resolvedRoomId,
        roomLabel: `Chambre ${resolvedRoomId}`,
        client: order?.room_guest_name || order?.client || 'Client chambre',
        roomAmount: 0,
        barAmount: 0,
        total: 0,
        date: order?.created_at || new Date().toISOString(),
      };

      if (linkedReservation) {
        const linkedRoomAmount = Number(linkedReservation?.montant_total ?? linkedReservation?.montant_brut ?? 0);
        if (linkedRoomAmount > 0) {
          roomEntry.roomAmount = Math.max(roomEntry.roomAmount, linkedRoomAmount);
        }
      }

      roomEntry.barAmount += Number(order?.total || 0);
      roomEntry.total = roomEntry.roomAmount + roomEntry.barAmount;
      roomEntry.date = order?.created_at || roomEntry.date;
      roomEntry.client = order?.room_guest_name || roomEntry.client || 'Client chambre';
      roomMap.set(resolvedRoomId, roomEntry);
    }

    return Array.from(roomMap.values())
      .filter((entry) => entry.total > 0)
      .sort((first, second) => new Date(second.date).getTime() - new Date(first.date).getTime());
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const [caisseResult, roomResult] = await Promise.allSettled([
          getBarHistory(),
          loadRoomCharges(),
        ]);

        if (!active) return;
        if (caisseResult.status === 'fulfilled') {
          setCashOrders(caisseResult.value as CashHistoryOrder[]);
        } else {
          setError("L'historique de caisse n'a pas pu être chargé.");
        }
        if (roomResult.status === 'fulfilled') {
          setRoomCharges(roomResult.value);
          setRoomError(null);
        } else {
          setRoomError("L'historique des consommations en chambre n'a pas pu être chargé.");
        }
      } catch (loadError) {
        if (!active) return;
        console.error('Erreur chargement historique Bar:', loadError);
        setError("L'historique n'a pas pu être chargé.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [reloadKey]);

  const normalizedQuery = query.trim().toLocaleLowerCase('fr-FR');
  const dateRangeValid = Boolean(fromDate && toDate && fromDate <= toDate);
  const filteredCash = useMemo(() => cashOrders.flatMap((order) => {
    const payments = order.paiements?.length
      ? order.paiements
      : [{ payment_id: order.id, invoice_id: 0, montant: order.total, moyen_paiement: order.moyen_paiement || 'ESPECES', created_at: order.cloture_at || order.created_at }];
    const matchingPayments = payments.filter((payment) => {
      const paymentDate = dateKey(payment.created_at || order.cloture_at || order.created_at);
      if (dateRangeValid && (!paymentDate || paymentDate < fromDate || paymentDate > toDate)) return false;
      const searchable = [
        cashLocation(order), order.client, order.id, payment.invoice_id, payment.payment_id,
        payment.moyen_paiement, payment.created_at,
        ...(order.items || []).map((item) => item.nom),
      ].join(' ').toLocaleLowerCase('fr-FR');
      return !normalizedQuery || searchable.includes(normalizedQuery) || dateMatchesQuery(payment.created_at || order.created_at, normalizedQuery);
    });
    return matchingPayments.map((payment) => ({ order, payment }));
  }), [cashOrders, dateRangeValid, fromDate, normalizedQuery, toDate]);
  const filteredRoomCharges = useMemo(() => roomCharges.filter((entry) => {
    const entryDate = dateKey(entry.date);
    if (dateRangeValid && (!entryDate || entryDate < fromDate || entryDate > toDate)) return false;
    const haystack = [entry.roomLabel, entry.client, entry.status, formatDate(entry.date), String(entry.total)].join(' ').toLocaleLowerCase('fr-FR');
    return haystack.includes(normalizedQuery) || dateMatchesQuery(entry.date, normalizedQuery);
  }), [roomCharges, dateRangeValid, fromDate, normalizedQuery, toDate]);
  const paymentTotal = filteredCash.reduce((sum, entry) => sum + Number(entry.payment.montant || 0), 0);
  const uniqueOrderCount = new Set(filteredCash.map(({ order }) => order.id)).size;

  return (
    <section className="space-y-4 rounded-2xl border border-base bg-surface p-4 sm:p-6">
      <div className="flex flex-col gap-4 border-b border-base pb-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex gap-3">
            <History size={18} className="mt-0.5 text-accent" />
            <div><h2 className="font-semibold text-primary">Historique</h2><p className="mt-1 text-sm text-secondary">Encaissements Bar & Lounge et consommations portées en chambre.</p></div>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Input label="Du" type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} />
          <Input label="Au" type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-secondary">{filteredCash.length} ligne{filteredCash.length === 1 ? '' : 's'} de paiement sur la période</p>
        <div className="flex gap-2">
          <BarActionButton styled type="button" variant="secondary" size="sm" onClick={() => { setFromDate(today); setToDate(today); }} disabled={loading}>
            <CalendarDays size={14} /> Aujourd’hui
          </BarActionButton>
          <BarActionButton styled type="button" variant="secondary" size="sm" onClick={() => setReloadKey((key) => key + 1)} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Actualiser
          </BarActionButton>
        </div>
      </div>

      <label className="relative block w-full text-xs font-medium text-secondary sm:max-w-sm">
        Rechercher dans l’historique
        <span className="relative mt-1 block">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" size={16} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} type="search" placeholder="Commande, client, table, article…" className="h-10 w-full rounded-lg border border-base bg-surface-2 pl-9 pr-3 text-sm text-primary outline-none focus:border-accent" />
        </span>
      </label>

      {!dateRangeValid && <p role="alert" className="rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-300">La date de début doit être antérieure ou égale à la date de fin.</p>}
      {loading && <div role="status" className="rounded-xl border border-base bg-surface p-6 text-sm text-muted">Chargement de l’historique…</div>}
      {error && <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">{error}</div>}

      {!loading && dateRangeValid && (
        <div className="space-y-4">
          {!error && (
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-base bg-surface-2 p-4">
                <p className="text-xs text-muted">Commandes encaissées</p>
                <p className="mt-1 text-xl font-bold text-primary">{uniqueOrderCount}</p>
              </div>
              <div className="rounded-xl border border-base bg-surface-2 p-4">
                <p className="text-xs text-muted">Paiements / factures</p>
                <p className="mt-1 text-xl font-bold text-primary">{filteredCash.length}</p>
              </div>
              <div className="rounded-xl border border-accent/30 bg-accent/5 p-4">
                <p className="text-xs text-muted">Total encaissé Bar</p>
                <p className="mt-1 text-xl font-bold text-accent">{formatCurrency(paymentTotal)}</p>
              </div>
            </div>
          )}
          <div className="space-y-3">
            {error ? null : filteredCash.length === 0 ? <EmptyHistory label="Aucun paiement Bar ne correspond à cette période ou à cette recherche." /> : filteredCash.map(({ order, payment }, index) => (
              <article key={`${order.id}-${payment.payment_id}`} className="overflow-hidden rounded-xl border border-base bg-surface-2">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base px-4 py-2 text-xs text-muted">
                  <span>{cashLocation(order)} · Commande #{order.id}{order.client ? ` · ${order.client}` : ''}</span>
                  <span>{formatDate(payment.created_at || order.created_at)}</span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base px-4 py-2 text-sm">
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-secondary">
                    <span>{order.nombre_personnes || 1} personne{Number(order.nombre_personnes || 1) === 1 ? '' : 's'}</span>
                    <span>{payment.moyen_paiement.replace(/_/g, ' ')}</span>
                    <span>Réf. paiement #{payment.payment_id}</span>
                  </div>
                  <span className="font-semibold text-primary">Payé : {formatCurrency(payment.montant)}</span>
                  <div className="flex flex-wrap gap-2">
                    {payment.invoice_id > 0 && (
                      <BarActionButton styled type="button" variant="secondary" size="sm" onClick={() => printHistoryInvoice(order, payment)}>
                        Facture #{payment.invoice_id}
                      </BarActionButton>
                    )}
                    {filteredCash.findIndex((entry) => entry.order.id === order.id) === index && (
                      <BarActionButton
                        type="button"
                        onClick={() => void deleteArchivedOrder(order)}
                        disabled={deletingOrderId !== null}
                        aria-label={`Supprimer la commande ${order.id}`}
                        title="Supprimer la commande et corriger le stock et la caisse"
                        className="rounded-lg p-2 text-red-500 transition hover:bg-red-500/10 disabled:opacity-50"
                      >
                        <Trash2 size={16} />
                      </BarActionButton>
                    )}
                  </div>
                </div>
                {order.items?.length ? order.items.map((item, index) => (
                  <div key={`${order.id}-${index}`} className="flex items-center justify-between gap-3 border-b border-base px-4 py-2 last:border-b-0">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="shrink-0 rounded-md bg-surface px-2 py-1 text-xs font-semibold text-secondary">{item.quantite}×</span>
                      <p className="min-w-0 truncate text-sm text-primary">{item.nom}</p>
                    </div>
                    <span className="shrink-0 text-sm font-semibold text-primary">{formatCurrency(item.prix * item.quantite)}</span>
                  </div>
                )) : <p className="px-4 py-3 text-sm text-muted">Aucun article détaillé pour cette commande.</p>}
                <div className="flex justify-between border-t border-base bg-surface px-4 py-2 text-sm">
                  <span className="text-secondary">Total commande</span>
                  <strong className="text-primary">{formatCurrency(order.total)}</strong>
                </div>
              </article>
            ))}
          </div>

          <div className="rounded-xl border border-dashed border-base bg-surface/50 p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <p className="font-medium text-secondary">Historique chambres</p>
                <p className="mt-1 text-xs text-muted">Total de la chambre + achats bar ajoutés au compte hôtel.</p>
              </div>
            </div>

            {roomError && <p role="alert" className="mb-3 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{roomError}</p>}
            {filteredRoomCharges.length === 0 ? (
              <div className="text-sm text-muted">Aucun achat chambre n’a été enregistré pour cette recherche.</div>
            ) : (
              <div className="space-y-3">
                {filteredRoomCharges.map((entry) => (
                  <article key={`${entry.roomId}-${entry.reservationId ?? 'no-res'}`} className="rounded-xl border border-base bg-surface p-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 min-w-10 items-center justify-center rounded-xl bg-accent/15 px-2 text-accent"><WalletCards size={18} /></div>
                        <div>
                          <p className="font-semibold text-primary">{entry.roomLabel}</p>
                          <p className="mt-0.5 text-sm text-secondary">{entry.client || 'Client chambre'}</p>
                          <p className="mt-1 text-xs text-muted">{formatDate(entry.date)} · {entry.status || 'Hébergement'}</p>
                        </div>
                      </div>
                      <div className="text-left sm:text-right">
                        <p className="text-xs text-muted">Chambre {formatCurrency(entry.roomAmount)} · Bar {formatCurrency(entry.barAmount)}</p>
                        <strong className="text-lg text-accent">{formatCurrency(entry.total)}</strong>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};

const EmptyHistory = ({ label }: { label: string }) => <div className="rounded-xl border border-base bg-surface p-6 text-center text-sm text-muted">{label}</div>;
