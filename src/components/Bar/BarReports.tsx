import React, { useEffect, useMemo, useState } from 'react';
import { BarActionButton } from './BarActionButton';
import { Download, FileText, RefreshCw, Save } from 'lucide-react';
import type { BarCommande, BarStockItem } from '../../types/bar.type';
import { formatCurrency } from '../../utils/data';
import barService from '../../services/bar.service';

interface Props { commandes: BarCommande[]; stock: BarStockItem[] }
type PaymentTotal = [string, number];

const defaultPersonnel = { gerante: 'Mme Malala', hotesse: '', cuisine: '', accueil: '', securite: '' };
const defaultManual = { gratuit: '', depense: '', bouteille: '', pourboire: '' };
const localDate = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};
const isSameDay = (dateValue: string | undefined, reportDate: string) => {
  if (!dateValue) return false;
  const direct = dateValue.slice(0, 10);
  if (direct === reportDate) return true;
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return false;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` === reportDate;
};
const paymentLabel = (method: string) => ({
  ESPECES: 'Espèces', CARTE: 'Carte / TPE', TPE: 'Carte / TPE', VIREMENT: 'Virement',
  CREDIT: 'Crédit', CHEQUE: 'Chèque', MVOLA: 'Mvola', ORANGE_MONEY: 'Orange Money', GRATUIT: 'Gratuit', MULTI: 'Paiement multiple',
} as Record<string, string>)[method] || method.replace(/_/g, ' ');
const csvCell = (value: unknown) => {
  let text = String(value ?? '');
  if (/^[=+@\-\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};
const isPaid = (order: BarCommande) => ['encaissée', 'cloturee'].includes(String(order.statut).trim().toLocaleLowerCase('fr-FR'));
const isFree = (order: BarCommande) => {
  const method = String(order.moyen_paiement || '').trim().toUpperCase();
  const observation = String(order.observation || '').trim().toUpperCase();
  return method === 'GRATUIT' || ['GRATUIT', 'POCKER', 'POKER', 'POCKER GRATUIT', 'POKER GRATUIT'].includes(observation);
};
const paymentModes = ['ESPECES', 'CARTE', 'TPE', 'VIREMENT', 'CREDIT', 'CHEQUE', 'MVOLA', 'ORANGE_MONEY', 'GRATUIT'];

export const BarReports: React.FC<Props> = ({ commandes, stock }) => {
  const [reportDate, setReportDate] = useState(localDate);
  const [personnel, setPersonnel] = useState(defaultPersonnel);
  const [manual, setManual] = useState(defaultManual);
  const [isSaving, setIsSaving] = useState(false);
  const [isLoadingReport, setIsLoadingReport] = useState(false);
  const [loading, setLoading] = useState(false);
  const [closedOrders, setClosedOrders] = useState<BarCommande[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setIsLoadingReport(true);
    setSaveMessage(null);
    barService.getBarDailyReport(reportDate)
      .then((saved) => {
        if (!active) return;
        setPersonnel({ ...defaultPersonnel, ...(saved?.personnel || {}) });
        setManual({ ...defaultManual, ...(saved?.manual || {}) });
      })
      .catch((cause) => console.error('Erreur chargement rapport bar:', cause))
      .finally(() => { if (active) setIsLoadingReport(false); });
    return () => { active = false; };
  }, [reportDate, reloadKey]);

  useEffect(() => {
    let active = true;
    barService.getBarHistory()
      .then((history) => { if (active) setClosedOrders(history as BarCommande[]); })
      .catch((cause) => { console.error('Erreur chargement historique des commandes pour le rapport bar:', cause); if (active) setClosedOrders([]); });
    return () => { active = false; };
  }, [reloadKey]);

  const allOrders = useMemo(() => {
    const byId = new Map<number, BarCommande>();
    [...closedOrders, ...commandes].forEach((order) => byId.set(order.id, order));
    return [...byId.values()];
  }, [closedOrders, commandes]);
  const ordersForDate = useMemo(() => allOrders.filter((order) => isSameDay(order.created_at, reportDate)), [allOrders, reportDate]);
  const paidOrders = useMemo(() => ordersForDate.filter(isPaid), [ordersForDate]);
  const freeOrders = useMemo(() => ordersForDate.filter(isFree), [ordersForDate]);
  const paymentTotals = useMemo(() => {
    const totals = new Map<string, number>();
    paidOrders.forEach((order) => {
      if (order.paiements?.length) {
        order.paiements.forEach((payment) => {
          const method = String(payment.moyen_paiement || 'ESPECES').trim().toUpperCase();
          totals.set(method, (totals.get(method) || 0) + Number(payment.montant || 0));
        });
      } else {
        const method = String(order.moyen_paiement || 'ESPECES').trim().toUpperCase();
        totals.set(method, (totals.get(method) || 0) + Number(order.total || 0));
      }
    });
    return totals;
  }, [paidOrders]);
  const paymentRows = useMemo(() => {
    const rows: PaymentTotal[] = [
      ['Espèces', paymentTotals.get('ESPECES') || 0],
      ['Carte / TPE', (paymentTotals.get('CARTE') || 0) + (paymentTotals.get('TPE') || 0)],
      ['Virement', paymentTotals.get('VIREMENT') || 0],
      ['Crédit', paymentTotals.get('CREDIT') || 0],
      ['Chèque', paymentTotals.get('CHEQUE') || 0],
      ['Mvola', paymentTotals.get('MVOLA') || 0],
      ['Orange Money', paymentTotals.get('ORANGE_MONEY') || 0],
      ['Gratuit', paymentTotals.get('GRATUIT') || 0],
    ];
    paymentTotals.forEach((amount, method) => { if (!paymentModes.includes(method)) rows.push([paymentLabel(method), amount]); });
    return rows;
  }, [paymentTotals]);
  const totalCollected = [...paymentTotals.values()].reduce((sum, amount) => sum + amount, 0);
  const metrics = useMemo(() => {
    const amount = (method: string) => paymentTotals.get(method) || 0;
    const unpaid = ordersForDate.filter((order) => !isPaid(order) && String(order.statut).toUpperCase() !== 'ANNULEE');
    const occupiedTables = new Set(paidOrders.map((order) => Number(order.table)).filter((table) => table > 0));
    const totalItems = paidOrders.reduce((sum, order) => sum + order.items.reduce((itemSum, item) => itemSum + Number(item.quantite || 0), 0), 0);
    return {
      c1: amount('ESPECES'), mvola: amount('MVOLA'), tpe: amount('TPE') + amount('CARTE'), cheque: amount('CHEQUE'),
      gratuit: freeOrders.reduce((sum, order) => sum + Number(order.total || 0), 0),
      gratuitDetails: freeOrders.map((order) => ({ name: `${order.client?.trim() || 'Client anonyme'}${/POKER/i.test(order.observation || '') ? ' (Poker)' : ''}`, total: Number(order.total || 0) })),
      tableOccupee: occupiedTables.size,
      np: unpaid.reduce((sum, order) => sum + Number(order.total || 0), 0), credit: amount('CREDIT'),
      bouteilles: stock.filter((item) => /bouteille/i.test(item.unite || '')).reduce((sum, item) => sum + Number(item.quantite || 0), 0),
      commandesPayees: paidOrders.length, articlesVendus: totalItems,
    };
  }, [freeOrders, ordersForDate, paidOrders, paymentTotals, stock]);

  const saveReport = async () => {
    setIsSaving(true); setSaveMessage(null);
    try {
      await barService.saveBarDailyReport({ reportDate, personnel, manual, metrics });
      setSaveMessage('Rapport enregistré dans la base de données.');
    } catch (cause) {
      console.error('Erreur enregistrement rapport bar:', cause);
      setSaveMessage('Impossible d’enregistrer le rapport.');
    } finally { setIsSaving(false); }
  };

  const exportExcel = () => {
    const rows: unknown[][] = [
      ['ROYAL PALACE'], ['RAPPORT JOURNALIER BAR', reportDate], [],
      ['Commande', 'Heure', 'Table', 'Client', 'Observation', 'Articles', 'Statut', 'Mode de paiement', 'Montant (MGA)'],
      ...ordersForDate.map((order) => [
        order.id, order.created_at ? new Date(order.created_at).toLocaleTimeString('fr-FR') : '', order.table || '', order.client || '', order.observation || '',
          order.items.map((item) => `${item.nom} x${item.quantite}`).join(', '), isPaid(order) ? 'Encaissée' : order.statut, paymentLabel(String(order.moyen_paiement || 'ESPECES').toUpperCase()), Number(order.total || 0),
      ]),
      [], ['Mode de paiement', 'Montant (MGA)'], ...paymentRows,
      ['Total encaissé', totalCollected],
      ['Commandes payées', metrics.commandesPayees], ['Articles vendus', metrics.articlesVendus], ['Commandes gratuites', freeOrders.length],
    ];
    const blob = new Blob([`\uFEFF${rows.map((row) => row.map(csvCell).join(';')).join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob); const link = document.createElement('a');
    link.href = url; link.download = `bar-rapport-${reportDate}.csv`; document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
  };

  const downloadPdf = async () => {
    setLoading(true); setError(null);
    try {
      const { jsPDF } = await import('jspdf');
      const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const margin = 10;
      const widths = [17, 17, 16, 34, 39, 37, 25, 29, 28];
      const headers = ['N°', 'Heure', 'Table', 'Client', 'Observation', 'Articles', 'Statut', 'Paiement', 'Montant'];
      const pageWidth = pdf.internal.pageSize.getWidth();
      const drawHeader = (continued = false) => {
        pdf.setFont('helvetica', 'bold'); pdf.setFontSize(14); pdf.text('ROYAL PALACE', pageWidth / 2, 13, { align: 'center' });
        pdf.setFontSize(11); pdf.text(`RAPPORT JOURNALIER BAR — ${reportDate}${continued ? ' (suite)' : ''}`, pageWidth / 2, 21, { align: 'center' });
        let x = margin; const y = 27; pdf.setFontSize(7);
        headers.forEach((header, index) => { pdf.setDrawColor(100); pdf.rect(x, y, widths[index], 8); pdf.text(header, x + widths[index] / 2, y + 5.2, { align: 'center' }); x += widths[index]; });
        return y + 8;
      };
      let y = drawHeader(); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7);
      ordersForDate.forEach((order) => {
        if (y > 178) { pdf.addPage(); y = drawHeader(true); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7); }
        const values = [
          `#${order.id}`, order.created_at ? new Date(order.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '',
          order.table || '—', order.client || 'Client anonyme', order.observation || '—', order.items.map((item) => `${item.nom} x${item.quantite}`).join(', ') || '—',
          isPaid(order) ? 'Encaissée' : order.statut, paymentLabel(String(order.moyen_paiement || 'ESPECES').toUpperCase()), `${Number(order.total || 0).toLocaleString('fr-FR')} MGA`,
        ];
        let x = margin;
        values.forEach((value, index) => { pdf.setDrawColor(210); pdf.rect(x, y, widths[index], 8); const line = pdf.splitTextToSize(String(value), widths[index] - 2)[0] || ''; pdf.text(line, x + 1, y + 5.2); x += widths[index]; });
        y += 8;
      });
      y += 6;
      if (y > 180) { pdf.addPage(); y = 18; }
      pdf.setFont('helvetica', 'bold'); pdf.setFontSize(10); pdf.text('Recettes encaissées par mode de paiement', margin, y); y += 7;
      pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9);
      paymentRows.forEach(([label, amount]) => { if (y > 195) { pdf.addPage(); y = 18; } pdf.text(`${label} : ${Number(amount).toLocaleString('fr-FR')} MGA`, margin, y); y += 6; });
      pdf.setFont('helvetica', 'bold'); pdf.text(`Total encaissé : ${totalCollected.toLocaleString('fr-FR')} MGA`, margin, y + 2);
      pdf.setProperties({ title: 'Rapport journalier du bar', creator: 'Royal Palace' });
      pdf.save(`bar-rapport-${reportDate}.pdf`);
    } catch (cause) {
      console.error('Erreur export PDF rapport bar:', cause);
      setError('Impossible de créer le PDF. Réessayez.');
    } finally { setLoading(false); }
  };

  return (
    <section className="min-w-0 space-y-5 rounded-2xl border border-base bg-surface p-3 shadow-sm sm:p-5 lg:p-6">
      <div className="flex min-w-0 flex-col gap-4 rounded-2xl bg-gradient-to-br from-surface-2/80 to-transparent p-4 sm:p-5 lg:flex-row lg:items-end lg:justify-between">
        <div><p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">Bar & Lounge</p><h2 className="text-xl font-bold text-primary">Rapport journalier des opérations</h2><p className="text-xs text-muted">Commandes et recettes encaissées pour la journée sélectionnée.</p></div>
        <div className="grid w-full grid-cols-2 gap-2 sm:grid-cols-[minmax(140px,1fr)_auto_auto_auto] lg:w-auto lg:min-w-[600px]">
          <label className="min-w-0 text-xs text-secondary"><span className="mb-1 block font-semibold">Journée</span><input type="date" value={reportDate} onChange={(event) => setReportDate(event.target.value)} className="min-h-11 w-full rounded-xl border border-base bg-surface-2 px-3 py-2 text-sm text-primary" /></label>
          <BarActionButton type="button" onClick={exportExcel} disabled={loading || Boolean(error)} className="inline-flex min-h-11 w-full items-center justify-center gap-2 self-end rounded-xl border border-base bg-surface-2 px-3 py-2 text-xs font-semibold text-primary transition hover:bg-surface disabled:opacity-50 sm:w-auto sm:px-4 sm:text-sm"><Download size={16} /> Exporter Excel</BarActionButton>
          <BarActionButton type="button" onClick={() => void downloadPdf()} disabled={loading || Boolean(error)} className="inline-flex min-h-11 w-full items-center justify-center gap-2 self-end rounded-xl bg-accent px-3 py-2 text-xs font-semibold text-black shadow-sm transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:px-4 sm:text-sm"><FileText size={16} /> Télécharger PDF</BarActionButton>
          <BarActionButton type="button" onClick={() => setReloadKey((value) => value + 1)} aria-label="Actualiser le rapport" className="inline-flex min-h-11 w-full items-center justify-center gap-2 self-end rounded-xl border border-base bg-surface-2 px-3 py-2 text-sm text-primary sm:w-auto"><RefreshCw size={15} /> <span className="sm:hidden lg:inline">Actualiser</span></BarActionButton>
        </div>
      </div>
      {error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-400">{error}</p>}
      {loading && <p className="text-sm text-muted">Préparation du rapport…</p>}
      <div className="overflow-x-auto rounded-xl border border-base">
        <table className="w-full min-w-[980px] border-collapse text-center text-sm">
          <thead className="bg-surface-2 text-xs font-semibold uppercase text-secondary"><tr><th className="border border-base px-3 py-3">Commande</th><th className="border border-base px-3 py-3">Heure</th><th className="border border-base px-3 py-3">Table</th><th className="border border-base px-3 py-3">Client</th><th className="border border-base px-3 py-3">Observation</th><th className="border border-base px-3 py-3">Articles</th><th className="border border-base px-3 py-3">Statut</th><th className="border border-base px-3 py-3">Paiement</th><th className="border border-base px-3 py-3">Montant</th></tr></thead>
          <tbody>{ordersForDate.map((order) => <tr key={order.id} className="text-primary"><td className="border border-base px-3 py-3 font-semibold">#{order.id}</td><td className="border border-base px-3 py-3">{order.created_at ? new Date(order.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '—'}</td><td className="border border-base px-3 py-3">{order.table || '—'}</td><td className="border border-base px-3 py-3">{order.client || 'Client anonyme'}</td><td className="border border-base px-3 py-3">{order.observation || '—'}</td><td className="border border-base px-3 py-3 text-left">{order.items.map((item) => `${item.nom} ×${item.quantite}`).join(', ') || '—'}</td><td className="border border-base px-3 py-3">{isPaid(order) ? 'Encaissée' : order.statut}</td><td className="border border-base px-3 py-3">{paymentLabel(String(order.moyen_paiement || 'ESPECES').toUpperCase())}</td><td className="border border-base px-3 py-3 font-semibold">{formatCurrency(order.total || 0)}</td></tr>)}
            {!ordersForDate.length && <tr><td colSpan={9} className="border border-base px-3 py-8 text-muted">Aucune commande enregistrée pour cette journée.</td></tr>}</tbody>
        </table>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-base p-4"><h3 className="mb-3 font-semibold text-primary">Activité du jour</h3><div className="grid grid-cols-2 gap-3"><div className="rounded-lg bg-surface-2 p-3"><p className="text-xs text-muted">Commandes encaissées</p><p className="mt-1 text-lg font-semibold text-accent">{metrics.commandesPayees}</p></div><div className="rounded-lg bg-surface-2 p-3"><p className="text-xs text-muted">Articles vendus</p><p className="mt-1 text-lg font-semibold text-accent">{metrics.articlesVendus}</p></div><div className="rounded-lg bg-surface-2 p-3"><p className="text-xs text-muted">Tables servies</p><p className="mt-1 text-lg font-semibold text-accent">{metrics.tableOccupee}</p></div><div className="rounded-lg bg-surface-2 p-3"><p className="text-xs text-muted">Commandes non payées</p><p className="mt-1 text-lg font-semibold text-accent">{formatCurrency(metrics.np)}</p></div></div>
        </div>
        <div className="rounded-xl border border-base p-4"><h3 className="mb-3 font-semibold text-primary">Recettes encaissées par mode de paiement</h3>{paymentRows.map(([label, amount]) => <div key={label} className="flex justify-between border-b border-base py-2 text-sm text-primary"><span>{label}</span><span>{formatCurrency(amount)}</span></div>)}<div className="flex justify-between border-t-2 border-base pt-3 font-bold text-primary"><span>Total encaissé</span><span>{formatCurrency(totalCollected)}</span></div><div className="mt-3 space-y-1 text-xs text-muted"><p>Crédit : {formatCurrency(metrics.credit)} · Dépenses : {manual.depense || '0'}</p><p>Bouteilles en stock : {metrics.bouteilles} · Pourboires : {manual.pourboire || '0'}</p></div></div>
      </div>
      <div className="flex flex-col gap-3 border-t border-base pt-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-sm font-semibold text-primary">Enregistrer les informations du rapport</p><p className="text-xs text-muted">Les commandes et recettes proviennent des données du jour.</p>{saveMessage && <p className={`mt-1 text-sm ${saveMessage.startsWith('Rapport') ? 'text-emerald-400' : 'text-red-400'}`}>{saveMessage}</p>}</div><BarActionButton type="button" onClick={() => void saveReport()} disabled={isSaving || isLoadingReport} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-black disabled:opacity-60"><Save size={17} /> {isSaving ? 'Enregistrement…' : 'Enregistrer le rapport'}</BarActionButton></div>
    </section>
  );
};
