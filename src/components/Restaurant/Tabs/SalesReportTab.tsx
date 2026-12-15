import React, { useEffect, useMemo, useState } from 'react';
import { Download, RefreshCw, Search } from 'lucide-react';
import { Input } from '../../UI';
import { RestaurantActionButton } from '../RestaurantActionButton';
import { formatCurrency } from '../../../utils/data';
import * as restaurantService from '../../../services/restaurantService';
import type { RestaurantHistoryPayment } from '../../../types/restaurant';

const dateInputValue = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const csvCell = (value: unknown) => {
  let text = String(value ?? '');
  if (/^[-=+@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};

const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const categoryTotals = (payment: RestaurantHistoryPayment) => {
  const totals = { boisson: 0, pesto: 0, snack: 0, room: 0 };
  for (const item of payment.items || []) {
    const category = normalize(`${item.category_nom || ''} ${item.product_nom || ''}`);
    const amount = Number(item.quantite || 0) * Number(item.prix_unitaire || 0);
    if (/boisson|drink|beverage/.test(category)) totals.boisson += amount;
    else if (category.includes('pesto')) totals.pesto += amount;
    else if (category.includes('snack')) totals.snack += amount;
    else if (/room|chambre/.test(category)) totals.room += amount;
  }
  if (totals.room === 0 && /room|chambre/.test(normalize(payment.location_type || ''))) {
    totals.room = (payment.items || []).reduce((sum, item) => sum + Number(item.quantite || 0) * Number(item.prix_unitaire || 0), 0);
  }
  return totals;
};

const paymentLabel = (method: string | null) => {
  if (!method) return '—';
  return method.replace(/_/g, ' ');
};

export const SalesReportTab: React.FC = () => {
  const today = dateInputValue(new Date());
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [payments, setPayments] = useState<RestaurantHistoryPayment[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!fromDate || !toDate || fromDate > toDate) {
      setError('La date de début doit être antérieure ou égale à la date de fin.');
      setPayments([]);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);
    restaurantService.getHistoryTotal(fromDate, toDate)
      .then((response) => {
        if (!response.success) throw new Error(response.message || 'Impossible de charger le rapport de vente.');
        if (active) setPayments((response.data?.paid_orders || []).filter((row) => row.origine !== 'HEBERGEMENT'));
      })
      .catch((cause) => {
        if (!active) return;
        console.error('Erreur chargement rapport de vente restaurant:', cause);
        setError(cause instanceof Error ? cause.message : 'Impossible de charger le rapport de vente.');
        setPayments([]);
      })
      .finally(() => { if (active) setLoading(false); });

    return () => { active = false; };
  }, [fromDate, toDate, reloadKey]);

  const visiblePayments = useMemo(() => {
    const query = normalize(search.trim());
    if (!query) return payments;
    return payments.filter((payment) => {
      const client = `${payment.client_prenom || ''} ${payment.client_nom || ''}`;
      const fields = [client, payment.order_id, payment.invoice_id, payment.payment_id, payment.table_numero, payment.moyen_paiement, payment.special_person_name];
      return fields.some((field) => normalize(String(field ?? '')).includes(query));
    });
  }, [payments, search]);

  const totals = useMemo(() => {
    const orderIds = new Set(visiblePayments.map((payment) => payment.order_id).filter((id): id is number => id !== null));
    return {
      paymentCount: visiblePayments.length,
      orderCount: orderIds.size,
      collected: visiblePayments.reduce((sum, payment) => sum + Number(payment.montant || 0), 0),
    };
  }, [visiblePayments]);

  const exportCsv = () => {
    const seenOrders = new Set<number>();
    const headers = [
      'Date', 'N° facture', 'Nb Pax', 'N° chambre', 'Nom du client',
      'Boisson', 'Pesto', 'Snack', 'Room', 'Montant commande',
      'Date de paiement', 'Mode de paiement', 'REF Paiement',
      'Montant du paiement', 'Caissier', 'Commentaire comptable',
    ];
    const rows = visiblePayments.map((payment) => {
      const orderId = payment.order_id;
      const isFirstOrderPayment = orderId === null || !seenOrders.has(orderId);
      if (orderId !== null) seenOrders.add(orderId);
      const categories = isFirstOrderPayment ? categoryTotals(payment) : { boisson: 0, pesto: 0, snack: 0, room: 0 };
      const client = [payment.client_prenom, payment.client_nom].filter(Boolean).join(' ') || payment.special_person_name || '—';
      return [
        payment.order_date || payment.date_paiement,
        payment.invoice_id || '—',
        payment.nombre_personnes ?? '—',
        payment.chambre || payment.room_numero || '—',
        client,
        categories.boisson || '',
        categories.pesto || '',
        categories.snack || '',
        categories.room || '',
        isFirstOrderPayment ? Number(payment.order_total || 0) : '',
        payment.date_paiement,
        paymentLabel(payment.moyen_paiement),
        payment.payment_id,
        Number(payment.montant || 0),
        payment.caissier || '—',
        payment.commentaire_comptable || payment.notes || '',
      ];
    });
    const content = `\uFEFF${[headers, ...rows].map((row) => row.map(csvCell).join(';')).join('\r\n')}`;
    const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `restaurant-rapport-ventes-${fromDate}-${toDate}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const seenOrders = new Set<number>();

  return (
    <section className="min-w-0 space-y-5 rounded-2xl border border-base bg-surface p-3 shadow-sm sm:p-5 lg:p-6">
      <header className="flex flex-col gap-4 rounded-2xl bg-gradient-to-br from-surface-2/80 to-transparent p-4 sm:p-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">Restaurant</p>
          <h2 className="text-xl font-bold text-primary">Rapport de vente</h2>
          <p className="mt-1 text-xs text-muted">Détail des factures, paiements et ventes par catégorie.</p>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:grid-cols-[minmax(135px,1fr)_minmax(135px,1fr)_auto_auto] lg:w-auto">
          <Input label="Du" type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} />
          <Input label="Au" type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} />
          <RestaurantActionButton
            type="button"
            onClick={() => setReloadKey((key) => key + 1)}
            disabled={loading}
            className="inline-flex min-h-11 items-center justify-center gap-2 self-end rounded-xl border border-base bg-surface-2 px-3 text-sm text-primary disabled:opacity-50"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Actualiser
          </RestaurantActionButton>
          <RestaurantActionButton
            type="button"
            onClick={exportCsv}
            disabled={loading || Boolean(error) || visiblePayments.length === 0}
            className="inline-flex min-h-11 items-center justify-center gap-2 self-end rounded-xl bg-accent px-3 text-sm font-semibold text-black disabled:opacity-50"
          >
            <Download size={15} /> Exporter Excel
          </RestaurantActionButton>
        </div>
      </header>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-base bg-surface-2 p-4">
          <p className="text-xs text-muted">Commandes concernées</p>
          <p className="mt-1 text-xl font-bold text-primary">{loading ? '…' : totals.orderCount}</p>
        </div>
        <div className="rounded-xl border border-base bg-surface-2 p-4">
          <p className="text-xs text-muted">Factures / paiements</p>
          <p className="mt-1 text-xl font-bold text-primary">{loading ? '…' : totals.paymentCount}</p>
        </div>
        <div className="rounded-xl border border-accent/30 bg-accent/5 p-4">
          <p className="text-xs text-muted">Total encaissé sur la période</p>
          <p className="mt-1 text-xl font-bold text-accent">{loading ? '…' : formatCurrency(totals.collected)}</p>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <p className="max-w-3xl text-xs leading-relaxed text-muted">
          Chaque ligne correspond à un paiement et à sa facture. Les catégories et le montant de commande ne sont affichés qu’une fois par commande pour éviter les doublons en cas de paiements multiples. Les informations non enregistrées apparaissent sous forme de tiret.
        </p>
        <label className="relative w-full sm:max-w-xs">
          <span className="sr-only">Rechercher dans le rapport</span>
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Client, facture, paiement…" className="h-10 w-full rounded-lg border border-base bg-surface-2 pl-9 pr-3 text-sm text-primary" />
        </label>
      </div>

      {error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-400">{error}</p>}
      {loading && <p role="status" className="text-sm text-muted">Chargement du rapport de vente…</p>}

      <div className="overflow-x-auto rounded-xl border border-base">
        <table className="w-full min-w-[1700px] border-collapse text-sm">
          <thead className="bg-surface-2 text-xs font-semibold uppercase text-secondary">
            <tr>
              {['Date', 'N° facture', 'Nb Pax', 'N° chambre', 'Nom du client', 'Boisson', 'Pesto', 'Snack', 'Room', 'Montant commande', 'Date de paiement', 'Mode de paiement', 'REF Paiement', 'Montant du paiement', 'Caissier', 'Commentaire comptable'].map((heading) => (
                <th key={heading} className="border border-base px-3 py-3 text-left">{heading}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visiblePayments.map((payment) => {
              const isFirstOrderPayment = payment.order_id === null || !seenOrders.has(payment.order_id);
              if (payment.order_id !== null) seenOrders.add(payment.order_id);
              const categories = isFirstOrderPayment ? categoryTotals(payment) : { boisson: 0, pesto: 0, snack: 0, room: 0 };
              const client = [payment.client_prenom, payment.client_nom].filter(Boolean).join(' ') || payment.special_person_name || '—';
              const date = payment.order_date || payment.date_paiement;
              return (
                <tr key={`${payment.payment_id}-${payment.invoice_id || ''}`} className="text-primary even:bg-surface-2/40">
                  <td className="whitespace-nowrap border border-base px-3 py-2">{new Date(date).toLocaleDateString('fr-FR')}</td>
                  <td className="border border-base px-3 py-2">{payment.invoice_id ? `#${payment.invoice_id}` : '—'}</td>
                  <td className="border border-base px-3 py-2">{payment.nombre_personnes ?? '—'}</td>
                  <td className="border border-base px-3 py-2">{payment.chambre || payment.room_numero || '—'}</td>
                  <td className="border border-base px-3 py-2">{client}</td>
                  <td className="border border-base px-3 py-2 text-right">{categories.boisson ? formatCurrency(categories.boisson) : '—'}</td>
                  <td className="border border-base px-3 py-2 text-right">{categories.pesto ? formatCurrency(categories.pesto) : '—'}</td>
                  <td className="border border-base px-3 py-2 text-right">{categories.snack ? formatCurrency(categories.snack) : '—'}</td>
                  <td className="border border-base px-3 py-2 text-right">{categories.room ? formatCurrency(categories.room) : '—'}</td>
                  <td className="border border-base px-3 py-2 text-right font-semibold">{isFirstOrderPayment ? formatCurrency(payment.order_total || 0) : '—'}</td>
                  <td className="whitespace-nowrap border border-base px-3 py-2">{new Date(payment.date_paiement).toLocaleString('fr-FR')}</td>
                  <td className="border border-base px-3 py-2">{paymentLabel(payment.moyen_paiement)}</td>
                  <td className="border border-base px-3 py-2">#{payment.payment_id}</td>
                  <td className="border border-base px-3 py-2 text-right font-semibold">{formatCurrency(payment.montant || 0)}</td>
                  <td className="border border-base px-3 py-2">{payment.caissier || '—'}</td>
                  <td className="border border-base px-3 py-2">{payment.commentaire_comptable || payment.notes || '—'}</td>
                </tr>
              );
            })}
            {!loading && !error && visiblePayments.length === 0 && (
              <tr><td colSpan={16} className="border border-base px-4 py-10 text-center text-muted">Aucun paiement restaurant sur cette période.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
