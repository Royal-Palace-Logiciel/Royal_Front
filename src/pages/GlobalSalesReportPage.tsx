import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Download, RefreshCw, Search } from 'lucide-react';
import { getHistoryTotal } from '../services/restaurantService';
import barService from '../services/bar.service';
import { getAlcoholOrders } from '../services/alcohol.service';
import spaService, { SpaMassageReservation, SpaVente } from '../services/spa.service';
import { financeService, FinancialTransaction } from '../services/finance.service';
import { formatCurrency } from '../utils/data';
import type { RestaurantHistoryPayment } from '../types/restaurant';

type GlobalSale = {
  key: string;
  module: string;
  date: string;
  invoice: string;
  pax: string | number;
  room: string;
  client: string;
  boisson: number;
  pesto: number;
  snack: number;
  roomAmount: number;
  details: string;
  orderTotal: number | null;
  paymentDate: string;
  paymentMethod: string;
  paymentReference: string;
  paymentAmount: number;
  cashier: string;
  comment: string;
};

const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const dateOnly = (value?: string | null) => value ? String(value).slice(0, 10) : '';
const inDateRange = (value: string | undefined, from: string, to: string) => {
  const date = dateOnly(value);
  return Boolean(date && date >= from && date <= to);
};
const paymentLabel = (method?: string | null) => method?.replace(/_/g, ' ') || '—';
const csvCell = (value: unknown) => {
  let text = String(value ?? '');
  if (/^[-=+@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};
const formatDate = (value?: string) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? dateOnly(value) : date.toLocaleString('fr-FR');
};

const emptyCategories = () => ({ boisson: 0, pesto: 0, snack: 0, roomAmount: 0 });

const categoryAmounts = (
  items: Array<{ nom?: string; product_nom?: string; quantite?: number; prix?: number; prix_unitaire?: number; category_nom?: string | null }> = [],
  locationType?: string | null,
) => {
  const amounts = emptyCategories();
  for (const item of items) {
    const category = normalize(item.category_nom || item.nom || item.product_nom || '');
    const amount = Number(item.quantite || 0) * Number(item.prix ?? item.prix_unitaire ?? 0);
    if (/boisson|drink|beverage/.test(category)) amounts.boisson += amount;
    else if (category.includes('pesto')) amounts.pesto += amount;
    else if (category.includes('snack')) amounts.snack += amount;
    else if (/room|chambre/.test(category)) amounts.roomAmount += amount;
  }
  if (/room|chambre/.test(normalize(locationType || '')) && amounts.roomAmount === 0) {
    amounts.roomAmount = items.reduce((sum, item) => sum + Number(item.quantite || 0) * Number(item.prix ?? item.prix_unitaire ?? 0), 0);
  }
  return amounts;
};

const getSpaDetails = (sale: SpaVente) => sale.lignes.map((line) => `${line.nom} ×${line.quantite}`).join(', ');

const restaurantRows = (payments: RestaurantHistoryPayment[]): GlobalSale[] => {
  const rows: GlobalSale[] = [];
  const seenOrders = new Set<number>();
  for (const payment of payments) {
    if (payment.origine === 'HEBERGEMENT') continue;
    const orderId = payment.order_id;
    const isFirstOrderPayment = orderId === null || !seenOrders.has(orderId);
    if (orderId !== null) seenOrders.add(orderId);
    const categories = isFirstOrderPayment
      ? categoryAmounts(payment.items, payment.location_type)
      : emptyCategories();
    const client = [payment.client_prenom, payment.client_nom].filter(Boolean).join(' ') || payment.special_person_name || '—';
    rows.push({
      key: `restaurant-${payment.payment_id}`,
      module: 'Restaurant',
      date: payment.order_date || payment.date_paiement,
      invoice: payment.invoice_id ? `#${payment.invoice_id}` : '—',
      pax: payment.nombre_personnes ?? '—',
      room: payment.chambre || payment.room_numero || '—',
      client,
      ...categories,
      details: isFirstOrderPayment ? payment.items.map((item) => `${item.product_nom} ×${item.quantite}`).join(', ') : '—',
      orderTotal: isFirstOrderPayment ? Number(payment.order_total || 0) : null,
      paymentDate: payment.date_paiement,
      paymentMethod: paymentLabel(payment.moyen_paiement),
      paymentReference: `#${payment.payment_id}`,
      paymentAmount: Number(payment.montant || 0),
      cashier: payment.caissier || '—',
      comment: payment.commentaire_comptable || payment.notes || '—',
    });
  }
  return rows;
};

export const GlobalSalesReportPage: React.FC = () => {
  const today = new Date();
  const todayValue = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const [fromDate, setFromDate] = useState(`${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`);
  const [toDate, setToDate] = useState(todayValue);
  const [sales, setSales] = useState<GlobalSale[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!fromDate || !toDate || fromDate > toDate) {
      setError('La date de début doit être antérieure ou égale à la date de fin. Les derniers résultats restent affichés le cas échéant.');
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);
    const loadSource = async <T,>(label: string, request: Promise<T>): Promise<T> => {
      try {
        return await request;
      } catch (cause) {
        const apiMessage = axios.isAxiosError(cause)
          ? cause.response?.data?.message || cause.response?.data?.error?.message
          : undefined;
        const detail = typeof apiMessage === 'string' && apiMessage.trim()
          ? apiMessage
          : cause instanceof Error ? cause.message : 'Erreur inconnue';
        throw new Error(`${label} : ${detail}`);
      }
    };

    Promise.all([
      loadSource('Restaurant', getHistoryTotal(fromDate, toDate)),
      loadSource('Bar', barService.getBarSalesHistory()),
      loadSource('Alcool', getAlcoholOrders()),
      loadSource('SPA', spaService.getVentes()),
      loadSource('Massages SPA', spaService.getMassageReservationHistory()),
      loadSource('Hôtel', financeService.getTransactions({ module: 'HOTEL', type_flux: 'ENTREE', include_closed: true })),
      loadSource('Hébergement', financeService.getTransactions({ module: 'HEBERGEMENT', type_flux: 'ENTREE', include_closed: true })),
    ])
      .then(([restaurantResponse, barOrders, alcoholOrders, spaSales, massageReservations, hotelTransactions, accommodationTransactions]) => {
        if (!restaurantResponse.success) throw new Error(restaurantResponse.message || 'Impossible de charger les paiements du Restaurant.');

        const rows = restaurantRows(restaurantResponse.data?.paid_orders || []);
        const seenBarOrders = new Set<number>();
        for (const order of barOrders) {
          const paymentList = order.paiements?.length
            ? order.paiements
            : [{
              payment_id: 0,
              invoice_id: 0,
              montant: Number(order.total || 0),
              moyen_paiement: order.moyen_paiement || 'ESPECES',
              created_at: order.cloture_at || order.created_at,
            }];
          const orderPayments = paymentList.filter((payment) => inDateRange(payment.created_at || order.cloture_at || order.created_at, fromDate, toDate));
          for (const payment of orderPayments) {
            const firstOrderPayment = !seenBarOrders.has(order.id);
            seenBarOrders.add(order.id);
            const categories = firstOrderPayment
              ? { ...emptyCategories(), boisson: order.items.reduce((sum, item) => sum + Number(item.quantite || 0) * Number(item.prix || 0), 0) }
              : emptyCategories();
            rows.push({
              key: `bar-${order.id}-${payment.payment_id || payment.created_at}`,
              module: 'Bar',
              date: order.created_at || payment.created_at || '',
              invoice: payment.invoice_id ? `#${payment.invoice_id}` : '—',
              pax: order.nombre_personnes ?? '—',
              room: '—',
              client: order.client || order.room_guest_name || '—',
              ...categories,
              details: firstOrderPayment ? order.items.map((item) => `${item.nom} ×${item.quantite}`).join(', ') : '—',
              orderTotal: firstOrderPayment ? Number(order.total || 0) : null,
              paymentDate: payment.created_at || order.cloture_at || order.created_at || '',
              paymentMethod: paymentLabel(payment.moyen_paiement),
              paymentReference: payment.payment_id ? `#${payment.payment_id}` : '—',
              paymentAmount: Number(payment.montant || 0),
              cashier: '—',
              comment: order.observation || '—',
            });
          }
        }

        for (const order of alcoholOrders) {
          if (String(order.statut).toUpperCase() !== 'ENCAISSEE' || !inDateRange(order.created_at, fromDate, toDate)) continue;
          const amount = Number(order.total || 0);
          rows.push({
            key: `alcool-${order.id}`,
            module: 'Alcool',
            date: order.created_at || '',
            invoice: '—',
            pax: order.nombre_personnes ?? '—',
            room: '—',
            client: order.client || '—',
            ...{ ...emptyCategories(), boisson: order.items.reduce((sum, item) => sum + Number(item.quantite || 0) * Number(item.prix || 0), 0) },
            details: order.items.map((item) => `${item.nom} ×${item.quantite}`).join(', '),
            orderTotal: amount,
            paymentDate: '—',
            paymentMethod: paymentLabel(order.moyen_paiement),
            paymentReference: '—',
            paymentAmount: amount,
            cashier: '—',
            comment: '—',
          });
        }

        for (const sale of spaSales as SpaVente[]) {
          if (!inDateRange(sale.date, fromDate, toDate)) continue;
          const amount = Number(sale.montant || 0);
          const roomCharged = sale.moyenPaiement === 'CHAMBRE';
          rows.push({
            key: `spa-${sale.id}`,
            module: 'SPA',
            date: sale.date,
            invoice: '—',
            pax: '—',
            room: sale.chambre || '—',
            client: sale.clientNom || '—',
            ...{ ...emptyCategories(), roomAmount: roomCharged ? amount : 0 },
            details: getSpaDetails(sale),
            orderTotal: amount,
            paymentDate: sale.date,
            paymentMethod: paymentLabel(sale.moyenPaiement),
            paymentReference: `SPA-VENTE-${sale.id}`,
            paymentAmount: sale.moyenPaiement === 'OFFERT' ? 0 : amount,
            cashier: '—',
            comment: '—',
          });
        }

        for (const reservation of massageReservations as SpaMassageReservation[]) {
          if (reservation.status !== 'EFFECTUEE' || !inDateRange(reservation.startsAt, fromDate, toDate)) continue;
          const amount = Number(reservation.price || 0);
          const roomCharged = reservation.moyenPaiement === 'CHAMBRE';
          rows.push({
            key: `spa-massage-${reservation.id}`,
            module: 'SPA — Massage',
            date: reservation.startsAt,
            invoice: '—',
            pax: '—',
            room: '—',
            client: reservation.clientName || '—',
            ...{ ...emptyCategories(), roomAmount: roomCharged ? amount : 0 },
            details: `${reservation.serviceName} · ${reservation.duration} min`,
            orderTotal: amount,
            paymentDate: '—',
            paymentMethod: paymentLabel(reservation.moyenPaiement),
            paymentReference: '—',
            paymentAmount: reservation.moyenPaiement === 'OFFERT' ? 0 : amount,
            cashier: reservation.masseurName || '—',
            comment: '—',
          });
        }

        const addFinanceRows = (transactions: FinancialTransaction[], moduleLabel: string) => {
          for (const transaction of transactions) {
            if (!inDateRange(transaction.created_at, fromDate, toDate)) continue;
            if (['CREDIT', 'GRATUIT'].includes(String(transaction.moyen_paiement || '').toUpperCase())) continue;
            const description = transaction.description || '';
            const isMinibar = /mini[\s-]?bar/i.test(description) || /MINIBAR/i.test(transaction.ref_flux_global || '');
            const amount = Number(transaction.montant || 0);
            rows.push({
              key: `${moduleLabel.toLowerCase()}-${transaction.id}`,
              module: isMinibar ? 'Hôtel — Mini-bar' : moduleLabel,
              date: transaction.created_at,
              invoice: '—',
              pax: '—',
              room: transaction.reservation_room_numero || '—',
              client: [transaction.reservation_client_prenom, transaction.reservation_client_nom].filter(Boolean).join(' ') || '—',
              ...{ ...emptyCategories(), [isMinibar ? 'boisson' : 'roomAmount']: amount },
              details: description || '—',
              orderTotal: amount,
              paymentDate: transaction.created_at,
              paymentMethod: paymentLabel(transaction.reservation_moyen_paiement || transaction.moyen_paiement),
              paymentReference: transaction.ref_flux_global || '—',
              paymentAmount: amount,
              cashier: '—',
              comment: '—',
            });
          }
        };
        addFinanceRows(hotelTransactions, 'Hôtel');
        addFinanceRows(accommodationTransactions, 'Hébergement');

        rows.sort((left, right) => normalize(left.module).localeCompare(normalize(right.module), 'fr-FR')
          || dateOnly(right.paymentDate).localeCompare(dateOnly(left.paymentDate))
          || right.key.localeCompare(left.key));
        if (active) setSales(rows);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        console.error('Erreur chargement rapport global des ventes:', cause);
        const detail = cause instanceof Error ? cause.message : 'Impossible de charger le rapport global des ventes.';
        setError(`${detail} Les derniers résultats chargés restent affichés s’il y en a.`);
      })
      .finally(() => { if (active) setLoading(false); });

    return () => { active = false; };
  }, [fromDate, toDate, reloadKey]);

  const visibleSales = useMemo(() => {
    const query = normalize(search.trim());
    if (!query) return sales;
    return sales.filter((row) => [
      row.module, row.invoice, row.pax, row.room, row.client, row.details, row.paymentMethod,
      row.paymentReference, row.cashier, row.comment,
    ].some((value) => normalize(String(value ?? '')).includes(query)));
  }, [sales, search]);

  const totalCollected = useMemo(
    () => visibleSales.reduce((sum, row) => sum + row.paymentAmount, 0),
    [visibleSales],
  );

  const visibleSaleGroups = useMemo(() => {
    const groups: Array<{ module: string; sales: GlobalSale[] }> = [];
    for (const sale of visibleSales) {
      let group = groups[groups.length - 1];
      if (!group || group.module !== sale.module) {
        group = { module: sale.module, sales: [] };
        groups.push(group);
      }
      group.sales.push(sale);
    }
    return groups;
  }, [visibleSales]);

  const exportCsv = () => {
    const headers = [
      'Module', 'N°', 'Date', 'N° facture', 'Nb Pax', 'N° chambre', 'Nom du client',
      'Boisson', 'Pesto', 'Snack', 'Room', 'Détails de vente', 'Montant',
      'Date de paiement', 'Mode de paiement', 'REF Paiement', 'Montant du paiement',
      'Caissier / Service', 'Commentaire pour le comptable',
    ];
    const rows = visibleSales.map((sale) => [
      sale.module, sale.key, sale.date, sale.invoice, sale.pax, sale.room, sale.client,
      sale.boisson || '', sale.pesto || '', sale.snack || '', sale.roomAmount || '',
      sale.details, sale.orderTotal ?? '', sale.paymentDate, sale.paymentMethod,
      sale.paymentReference, sale.paymentAmount, sale.cashier, sale.comment,
    ]);
    const content = `\uFEFF${[headers, ...rows].map((row) => row.map(csvCell).join(';')).join('\r\n')}`;
    const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `rapport-global-ventes-${fromDate}-${toDate}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-4 rounded-2xl border border-base bg-surface p-4 shadow-sm sm:p-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">Rapports</p>
          <h1 className="text-xl font-bold text-primary sm:text-2xl">Rapport global des ventes</h1>
          <p className="mt-1 text-xs text-muted">Ventes encaissées du Restaurant, Bar, Alcool, SPA, Hôtel et Hébergement.</p>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:grid-cols-[minmax(135px,1fr)_minmax(135px,1fr)_auto_auto]">
          <label className="text-xs text-secondary"><span className="mb-1 block font-semibold">Du</span><input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} className="min-h-11 w-full rounded-xl border border-base bg-surface-2 px-3 py-2 text-sm text-primary" /></label>
          <label className="text-xs text-secondary"><span className="mb-1 block font-semibold">Au</span><input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} className="min-h-11 w-full rounded-xl border border-base bg-surface-2 px-3 py-2 text-sm text-primary" /></label>
          <button type="button" onClick={() => setReloadKey((key) => key + 1)} disabled={loading} className="inline-flex min-h-11 items-center justify-center gap-2 self-end rounded-xl border border-base bg-surface-2 px-3 text-sm text-primary disabled:opacity-50"><RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Actualiser</button>
          <button type="button" onClick={exportCsv} disabled={loading || Boolean(error) || !visibleSales.length} className="inline-flex min-h-11 items-center justify-center gap-2 self-end rounded-xl bg-accent px-3 text-sm font-semibold text-black disabled:opacity-50"><Download size={15} /> Exporter Excel</button>
        </div>
      </header>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-base bg-surface p-4"><p className="text-xs text-muted">Lignes de vente</p><p className="mt-1 text-xl font-bold text-primary">{loading ? '…' : visibleSales.length}</p></div>
        <div className="rounded-xl border border-accent/30 bg-accent/5 p-4"><p className="text-xs text-muted">Total des paiements affichés</p><p className="mt-1 text-xl font-bold text-accent">{loading ? '…' : formatCurrency(totalCollected)}</p></div>
      </div>

      <label className="relative block w-full text-xs font-medium text-secondary sm:max-w-sm">
        Rechercher dans le rapport global
        <span className="relative mt-1 block">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Client, module, facture, paiement…" className="h-10 w-full rounded-lg border border-base bg-surface-2 pl-9 pr-3 text-sm text-primary" />
        </span>
      </label>

      {error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-400">Rapport incomplet — {error}</p>}
      {loading && <p role="status" className="text-sm text-muted">Chargement des ventes de tous les modules…</p>}

      <div className="relative w-full min-w-0 max-w-full overflow-x-auto rounded-xl border border-base">
        <table className="w-full min-w-[2100px] border-separate border-spacing-0 text-sm">
          <thead className="bg-surface-2 text-xs font-semibold uppercase text-secondary">
            <tr>{['Module', 'N°', 'Date', 'N° facture', 'Nb Pax', 'N° chambre', 'Nom du client', 'Boisson', 'Pesto', 'Snack', 'Room', 'Détails de vente', 'Montant', 'Date de paiement', 'Mode de paiement', 'REF Paiement', 'Montant du paiement', 'Caissier / Service', 'Commentaire pour le comptable'].map((heading, index) => <th key={heading} className={`border border-base px-3 py-3 text-left ${index === 0 ? 'sticky left-0 z-20 min-w-[145px] bg-surface-2 shadow-[2px_0_4px_rgba(0,0,0,0.2)]' : ''}`}>{heading}</th>)}</tr>
          </thead>
          <tbody>
            {visibleSaleGroups.map((group) => group.sales.map((sale, index) => (
              <tr key={sale.key} className="text-primary even:bg-surface-2/40">
                {index === 0 && <td rowSpan={group.sales.length} className="sticky left-0 z-10 min-w-[145px] border border-base bg-surface px-3 py-2 align-top font-semibold shadow-[2px_0_4px_rgba(0,0,0,0.2)]">{group.module}</td>}
                <td className="border border-base px-3 py-2">{sale.key}</td>
                <td className="whitespace-nowrap border border-base px-3 py-2">{formatDate(sale.date)}</td>
                <td className="border border-base px-3 py-2">{sale.invoice}</td>
                <td className="border border-base px-3 py-2 text-right">{sale.pax}</td>
                <td className="border border-base px-3 py-2">{sale.room}</td>
                <td className="border border-base px-3 py-2">{sale.client}</td>
                <td className="border border-base px-3 py-2 text-right">{sale.boisson ? formatCurrency(sale.boisson) : '—'}</td>
                <td className="border border-base px-3 py-2 text-right">{sale.pesto ? formatCurrency(sale.pesto) : '—'}</td>
                <td className="border border-base px-3 py-2 text-right">{sale.snack ? formatCurrency(sale.snack) : '—'}</td>
                <td className="border border-base px-3 py-2 text-right">{sale.roomAmount ? formatCurrency(sale.roomAmount) : '—'}</td>
                <td className="border border-base px-3 py-2">{sale.details || '—'}</td>
                <td className="border border-base px-3 py-2 text-right font-semibold">{sale.orderTotal === null ? '—' : formatCurrency(sale.orderTotal)}</td>
                <td className="whitespace-nowrap border border-base px-3 py-2">{formatDate(sale.paymentDate)}</td>
                <td className="border border-base px-3 py-2">{sale.paymentMethod}</td>
                <td className="border border-base px-3 py-2">{sale.paymentReference}</td>
                <td className="border border-base px-3 py-2 text-right font-semibold">{formatCurrency(sale.paymentAmount)}</td>
                <td className="border border-base px-3 py-2">{sale.cashier}</td>
                <td className="border border-base px-3 py-2">{sale.comment}</td>
              </tr>
            )))}
            {!loading && !error && visibleSales.length === 0 && <tr><td colSpan={19} className="border border-base px-4 py-10 text-center text-muted">Aucune vente trouvée sur cette période.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted">Les ventes sont regroupées par module ; chaque paiement et facture conserve sa propre ligne. Le montant total de la commande n’est affiché qu’une fois. Les informations non enregistrées par un module sont indiquées par un tiret.</p>
    </div>
  );
};
