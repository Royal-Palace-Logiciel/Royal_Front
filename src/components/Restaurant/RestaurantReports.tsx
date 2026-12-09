import { RestaurantActionButton } from './RestaurantActionButton';
import React, { useEffect, useMemo, useState } from 'react';
import { Download, FileText, RefreshCw, Save } from 'lucide-react';
import { formatCurrency } from '../../utils/data';
import * as restaurantService from '../../services/restaurantService';
import type { Order } from './types';

type ReportStock = { quantite: number; unite?: string };
type Props = { orders: Order[]; stock: ReportStock[] };
type PaymentRow = { moyen_paiement: string; montant: number };

const localDate = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

const paymentLabel = (value: string) => ({
  ESPECES: 'Espèces', TPE: 'Carte / TPE', CARTE: 'Carte / TPE', MVOLA: 'MVola',
  ORANGE_MONEY: 'Orange Money', CHEQUE: 'Chèque', VIREMENT: 'Virement',
  CREDIT: 'Crédit', GRATUIT: 'Gratuit',
} as Record<string, string>)[value] || value.replaceAll('_', ' ');

const csvCell = (value: unknown) => {
  let text = String(value ?? '');
  if (/^[=+@\-\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};

export const RestaurantReports: React.FC<Props> = ({ orders, stock }) => {
  const [reportDate, setReportDate] = useState(localDate);
  const [personnel, setPersonnel] = useState({ gerante: 'Mme Malala', hotesse: '', cuisine: '', accueil: '', securite: '' });
  const [manual, setManual] = useState({ gratuit: '', depense: '', bouteille: '', pourboire: '' });
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [reportOrders, setReportOrders] = useState<Order[]>([]);
  const [hotelBreakfast, setHotelBreakfast] = useState<{ total: number; items: Array<{ article: string; quantite: number; montant: number }> }>({ total: 0, items: [] });
  const [loading, setLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isLoadingReport, setIsLoadingReport] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    const dayOrders = orders.filter((order) => String(order.created_at || '').slice(0, 10) === reportDate);
    setReportOrders(dayOrders);
    void Promise.all(dayOrders.map((order) => restaurantService.getOrderById(order.id).catch(() => null)))
      .then((details) => {
        if (!active) return;
        setReportOrders(dayOrders.map((order, index) => {
          const detail = details[index]?.data;
          return detail ? { ...order, ...detail } as Order : order;
        }));
      });
    return () => { active = false; };
  }, [orders, reportDate, reloadKey]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setIsLoadingReport(true);
    Promise.all([
      restaurantService.getHistoryTotal(reportDate, reportDate),
      restaurantService.getHotelBreakfast(reportDate),
      restaurantService.getRestaurantDailyReport(reportDate),
    ]).then(([history, breakfast, saved]) => {
      if (!active) return;
      const rows = (history.data?.paid_orders || []).filter((row: any) => row.order_id !== null && row.order_id !== undefined);
      setPayments(rows.map((row: any) => ({ moyen_paiement: String(row.moyen_paiement || 'AUTRE').toUpperCase(), montant: Number(row.montant || row.montant_total || 0) })));
      setHotelBreakfast(breakfast.data || { total: 0, items: [] });
      if (saved) {
        setPersonnel((current) => ({ ...current, ...(saved.personnel || {}) }));
        setManual((current) => ({ ...current, ...(saved.manual || {}) }));
      }
    }).catch((cause) => {
      console.error('Erreur chargement rapport restaurant:', cause);
      if (active) setError('Impossible de charger les paiements et le petit-déjeuner. Réessayez.');
    }).finally(() => { if (active) { setLoading(false); setIsLoadingReport(false); } });
    return () => { active = false; };
  }, [reportDate, reloadKey]);

  const ordersForDate = reportOrders;
  const paidOrders = useMemo(() => ordersForDate.filter((order) => ['PAYE', 'PAYEE'].includes(String(order.statut).toUpperCase())), [ordersForDate]);
  const paymentTotals = useMemo(() => {
    const result = new Map<string, number>();
    payments.forEach(({ moyen_paiement, montant }) => result.set(moyen_paiement, (result.get(moyen_paiement) || 0) + montant));
    return result;
  }, [payments]);
  const paymentSummaryRows = useMemo(() => {
    const knownModes = new Set(['ESPECES', 'CARTE', 'TPE', 'VIREMENT', 'CREDIT', 'CHEQUE', 'MVOLA', 'ORANGE_MONEY', 'GRATUIT']);
    const rows: Array<[string, number]> = [
      ['Espèces', paymentTotals.get('ESPECES') || 0],
      ['Carte / TPE', (paymentTotals.get('CARTE') || 0) + (paymentTotals.get('TPE') || 0)],
      ['Virement', paymentTotals.get('VIREMENT') || 0],
      ['Crédit', paymentTotals.get('CREDIT') || 0],
      ['Chèque', paymentTotals.get('CHEQUE') || 0],
      ['Mvola', paymentTotals.get('MVOLA') || 0],
      ['Orange Money', paymentTotals.get('ORANGE_MONEY') || 0],
      ['Gratuit', paymentTotals.get('GRATUIT') || 0],
    ];
    paymentTotals.forEach((amount, method) => { if (!knownModes.has(method)) rows.push([paymentLabel(method), amount]); });
    return rows;
  }, [paymentTotals]);
  const metrics = useMemo(() => {
    const amount = (method: string) => paymentTotals.get(method) || 0;
    const free = ordersForDate.filter((order) => String(order.moyen_paiement || '').toUpperCase() === 'GRATUIT');
    const unpaid = ordersForDate.filter((order) => !['PAYE', 'PAYEE', 'ANNULEE'].includes(String(order.statut).toUpperCase()));
    return {
      c1: amount('ESPECES'), mvola: amount('MVOLA'), tpe: amount('TPE') + amount('CARTE'), cheque: amount('CHEQUE'),
      gratuit: free.reduce((sum, order) => sum + Number(order.montant_total || 0), 0),
      tableOccupee: new Set(paidOrders.map((order) => order.table_id).filter((table) => Number(table) > 0)).size,
      np: unpaid.reduce((sum, order) => sum + Number(order.montant_total || 0), 0), credit: amount('CREDIT'),
      bouteilles: stock.filter((item) => /bouteille/i.test(item.unite || '')).reduce((sum, item) => sum + Number(item.quantite || 0), 0),
    };
  }, [ordersForDate, paidOrders, paymentTotals, stock]);

  const buildReportText = () => [
    'RAPPORT JOURNALIER - RESTAURANT',
    `Date : ${new Date(`${reportDate}T00:00:00`).toLocaleDateString('fr-FR')}`,
    '', 'PERSONNEL PRÉSENT',
    `Gérante : ${personnel.gerante || '-'}`, `Hôtesses : ${personnel.hotesse || '-'}`, `Cuisine : ${personnel.cuisine || '-'}`, `Accueil : ${personnel.accueil || '-'}`, `Sécurité : ${personnel.securite || '-'}`,
    '', 'RECETTES ENCAISSÉES', ...Array.from(paymentTotals.entries()).map(([method, amount]) => `${paymentLabel(method)} : ${formatCurrency(amount)}`),
    `Total encaissé : ${formatCurrency([...paymentTotals.values()].reduce((sum, value) => sum + value, 0))}`,
    '', 'INDICATEURS', `Commandes payées : ${paidOrders.length}`, `Tables servies : ${metrics.tableOccupee}`,
    `Commandes non payées : ${formatCurrency(metrics.np)}`, `Gratuit : ${formatCurrency(metrics.gratuit)}`,
    `Dépenses : ${manual.depense || '0'}`, `Pourboires : ${manual.pourboire || '0'}`, `Bouteilles : ${manual.bouteille || metrics.bouteilles}`,
    '', 'PETIT-DÉJEUNER HÔTEL (INCLUS AUX RÉSERVATIONS)',
    ...hotelBreakfast.items.map((item) => `${item.article} - ${item.quantite} chambre(s) - ${formatCurrency(item.montant)}`),
    `Total petit-déjeuner hôtel : ${formatCurrency(hotelBreakfast.total)}`,
  ].join('\n');

  const saveReport = async () => {
    setIsSaving(true); setSaveMessage(null);
    try {
      await restaurantService.saveRestaurantDailyReport({ reportDate, personnel, manual, metrics });
      setSaveMessage('Rapport enregistré dans la base de données.');
    } catch (cause) {
      console.error('Erreur enregistrement rapport restaurant:', cause);
      setSaveMessage('Impossible d’enregistrer le rapport.');
    } finally { setIsSaving(false); }
  };

  const exportExcel = () => {
    const rows: unknown[][] = [
      ['ROYAL PALACE'], ['RAPPORT JOURNALIER RESTAURANT', reportDate], [],
      ['Commande', 'Heure', 'Table', 'Lieu', 'Statut', 'Mode de paiement', 'Montant (MGA)'],
      ...ordersForDate.map((order) => [order.id, new Date(order.created_at).toLocaleTimeString('fr-FR'), order.table_numero || order.table?.numero || '', order.location_type || '', order.statut, order.moyen_paiement || '', Number(order.montant_total || 0)]),
      [], ['Mode de paiement', 'Montant (MGA)'], ...paymentSummaryRows,
      ['Total encaissé', [...paymentTotals.values()].reduce((sum, value) => sum + value, 0)],
    ];
    const blob = new Blob([`\uFEFF${rows.map((row) => row.map(csvCell).join(';')).join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob); const link = document.createElement('a');
    link.href = url; link.download = `restaurant-rapport-${reportDate}.csv`; document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
  };

  const downloadPdf = async () => {
    try {
      const { jsPDF } = await import('jspdf');
      const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const margin = 12;
      const pageWidth = pdf.internal.pageSize.getWidth();
      const columns = [19, 20, 18, 42, 25, 38, 29];
      const headings = ['Commande', 'Heure', 'Table', 'Lieu / client', 'Statut', 'Paiement', 'Montant'];
      const drawHeader = (continued = false) => {
        pdf.setFont('helvetica', 'bold'); pdf.setFontSize(14);
        pdf.text('ROYAL PALACE', pageWidth / 2, 14, { align: 'center' });
        pdf.setFontSize(12); pdf.text(`RAPPORT JOURNALIER RESTAURANT — ${reportDate}${continued ? ' (suite)' : ''}`, pageWidth / 2, 22, { align: 'center' });
        let x = margin; let y = 30;
        pdf.setFontSize(8);
        headings.forEach((heading, index) => {
          pdf.setDrawColor(100); pdf.rect(x, y, columns[index], 8);
          pdf.text(heading, x + columns[index] / 2, y + 5.2, { align: 'center' }); x += columns[index];
        });
        return y + 8;
      };
      let y = drawHeader();
      pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8);
      ordersForDate.forEach((order) => {
        if (y > 178) { pdf.addPage(); y = drawHeader(true); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8); }
        const values = [
          `#${order.id}`,
          new Date(order.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
          order.table_numero || order.table?.numero || '—',
          order.special_person_name || order.location_type || 'Sur place',
          order.statut,
          paymentLabel(String(order.moyen_paiement || '—').toUpperCase()),
          `${Number(order.montant_total || 0).toLocaleString('fr-FR')} MGA`,
        ];
        let x = margin;
        values.forEach((value, index) => {
          pdf.setDrawColor(210); pdf.rect(x, y, columns[index], 8);
          const lines = pdf.splitTextToSize(String(value), columns[index] - 2);
          pdf.text(lines[0] || '', x + 1, y + 5.2); x += columns[index];
        });
        y += 8;
      });
      y += 6;
      if (y > 185) { pdf.addPage(); y = 18; }
      pdf.setFont('helvetica', 'bold'); pdf.setFontSize(10); pdf.text('Recettes encaissées par mode de paiement', margin, y); y += 7;
      pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9);
      paymentSummaryRows.forEach(([label, amount]) => { if (y > 195) { pdf.addPage(); y = 18; } pdf.text(`${label} : ${Number(amount).toLocaleString('fr-FR')} MGA`, margin, y); y += 6; });
      pdf.setFont('helvetica', 'bold'); pdf.text(`Total encaissé : ${totalCollected.toLocaleString('fr-FR')} MGA`, margin, y + 2);
      pdf.setProperties({ title: 'Rapport journalier du restaurant', creator: 'Royal Palace' });
      pdf.save(`restaurant-rapport-${reportDate}.pdf`);
    } catch (cause) { console.error('Erreur export PDF rapport restaurant:', cause); setError('Impossible de créer le PDF. Réessayez.'); }
  };

  const totalCollected = [...paymentTotals.values()].reduce((sum, value) => sum + value, 0);
  const updatePersonnel = (key: keyof typeof personnel, value: string) => setPersonnel((current) => ({ ...current, [key]: value }));
  const updateManual = (key: keyof typeof manual, value: string) => setManual((current) => ({ ...current, [key]: value }));

  return (
    <section className="min-w-0 space-y-5 rounded-2xl border border-base bg-surface p-3 shadow-sm sm:p-5 lg:p-6">
      <div className="flex flex-col gap-4 rounded-2xl bg-gradient-to-br from-surface-2/80 to-transparent p-4 sm:p-5 lg:flex-row lg:items-end lg:justify-between">
        <div><p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">Restaurant</p><h2 className="text-xl font-bold text-primary">Rapport journalier des opérations</h2><p className="text-xs text-muted">Commandes et recettes encaissées pour la journée sélectionnée.</p></div>
        <div className="grid w-full grid-cols-2 gap-2 sm:grid-cols-[minmax(140px,1fr)_auto_auto_auto] lg:w-auto lg:min-w-[600px]">
          <label className="text-xs text-secondary"><span className="mb-1 block font-semibold">Journée</span><input type="date" value={reportDate} onChange={(event) => setReportDate(event.target.value)} className="min-h-11 w-full rounded-xl border border-base bg-surface-2 px-3 py-2 text-sm text-primary" /></label>
          <RestaurantActionButton type="button" onClick={exportExcel} disabled={loading || Boolean(error)} className="inline-flex min-h-11 w-full items-center justify-center gap-2 self-end rounded-xl border border-base bg-surface-2 px-3 py-2 text-xs font-semibold text-primary transition hover:bg-surface disabled:opacity-50 sm:w-auto sm:px-4 sm:text-sm"><Download size={16} /> Exporter Excel</RestaurantActionButton>
          <RestaurantActionButton type="button" onClick={downloadPdf} disabled={loading || Boolean(error)} className="inline-flex min-h-11 w-full items-center justify-center gap-2 self-end rounded-xl bg-accent px-3 py-2 text-xs font-semibold text-black shadow-sm transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:px-4 sm:text-sm"><FileText size={16} /> Télécharger PDF</RestaurantActionButton>
          <RestaurantActionButton type="button" onClick={() => setReloadKey((value) => value + 1)} aria-label="Actualiser le rapport" className="inline-flex min-h-11 w-full items-center justify-center gap-2 self-end rounded-xl border border-base bg-surface-2 px-3 py-2 text-sm text-primary sm:w-auto"><RefreshCw size={15} /> <span className="sm:hidden lg:inline">Actualiser</span></RestaurantActionButton>
        </div>
      </div>
      {error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-400">{error}</p>}
      {loading && <p className="text-sm text-muted">Chargement du rapport…</p>}
      <div className="overflow-x-auto rounded-xl border border-base">
        <table className="w-full min-w-[850px] border-collapse text-center text-sm">
          <thead className="bg-surface-2 text-xs font-semibold uppercase text-secondary"><tr><th className="border border-base px-3 py-3">Commande</th><th className="border border-base px-3 py-3">Heure</th><th className="border border-base px-3 py-3">Table</th><th className="border border-base px-3 py-3">Lieu / client</th><th className="border border-base px-3 py-3">Articles</th><th className="border border-base px-3 py-3">Statut</th><th className="border border-base px-3 py-3">Paiement</th><th className="border border-base px-3 py-3">Montant</th></tr></thead>
          <tbody>{ordersForDate.map((order) => <tr key={order.id} className="text-primary"><td className="border border-base px-3 py-3 font-semibold">#{order.id}</td><td className="border border-base px-3 py-3">{new Date(order.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</td><td className="border border-base px-3 py-3">{order.table_numero || order.table?.numero || '—'}</td><td className="border border-base px-3 py-3">{order.special_person_name || order.location_type || 'Sur place'}</td><td className="border border-base px-3 py-3">{order.items?.map((item) => `${item.product_nom || item.product?.nom || 'Article'} ×${item.quantite}`).join(', ') || '—'}</td><td className="border border-base px-3 py-3">{order.statut}</td><td className="border border-base px-3 py-3">{paymentLabel(String(order.moyen_paiement || '—').toUpperCase())}</td><td className="border border-base px-3 py-3 font-semibold">{formatCurrency(order.montant_total || 0)}</td></tr>)}
            {!ordersForDate.length && !loading && <tr><td colSpan={8} className="border border-base px-3 py-8 text-muted">Aucune commande enregistrée pour cette journée.</td></tr>}</tbody>
        </table>
      </div>
      <div className="grid gap-4 lg:grid-cols-1">
        <div className="hidden"><h3 className="mb-3 font-semibold text-primary">Personnel présent</h3><div className="grid gap-3 sm:grid-cols-2">{([['gerante', 'Gérante'], ['hotesse', 'Hôtesses'], ['cuisine', 'Cuisine'], ['accueil', 'Accueil'], ['securite', 'Sécurité']] as const).map(([key, label]) => <label key={key} className="text-xs text-secondary"><span className="mb-1 block font-semibold">{label}</span><input value={personnel[key]} onChange={(event) => updatePersonnel(key, event.target.value)} placeholder="Noms séparés par des virgules" className="w-full rounded-lg border border-base bg-surface-2 px-3 py-2 text-sm text-primary" /></label>)}</div>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">{([['depense', 'Dépenses'], ['bouteille', 'Bouteilles ajoutées'], ['pourboire', 'Pourboires']] as const).map(([key, label]) => <label key={key} className="text-xs text-secondary"><span className="mb-1 block font-semibold">{label}</span><input value={manual[key]} onChange={(event) => updateManual(key, event.target.value)} className="w-full rounded-lg border border-base bg-surface-2 px-3 py-2 text-sm text-primary" /></label>)}</div>
        </div>
        <div className="rounded-xl border border-base p-4"><h3 className="mb-3 font-semibold text-primary">Recettes encaissées par mode de paiement</h3>{paymentSummaryRows.map(([label, amount]) => <div key={label} className="flex justify-between border-b border-base py-2 text-sm text-primary"><span>{label}</span><span>{formatCurrency(amount)}</span></div>)}<div className="flex justify-between border-t-2 border-base pt-3 font-bold text-primary"><span>Total encaissé</span><span>{formatCurrency(totalCollected)}</span></div><div className="mt-3 space-y-1 text-xs text-muted"><p>Commandes payées : {paidOrders.length} · Tables servies : {metrics.tableOccupee}</p><p>Commandes en attente / non payées : {formatCurrency(metrics.np)}</p><p>Petit-déjeuner hôtel : {formatCurrency(hotelBreakfast.total)}</p></div></div>
      </div>
      <div className="flex flex-col gap-3 border-t border-base pt-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-sm font-semibold text-primary">Enregistrer les informations du rapport</p><p className="text-xs text-muted">Les recettes et commandes proviennent des données du jour.</p>{saveMessage && <p className="mt-1 text-sm text-emerald-400">{saveMessage}</p>}</div><RestaurantActionButton type="button" onClick={saveReport} disabled={isSaving || isLoadingReport} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-black disabled:opacity-60"><Save size={17} /> {isSaving ? 'Enregistrement…' : 'Enregistrer le rapport'}</RestaurantActionButton></div>
    </section>
  );
};
