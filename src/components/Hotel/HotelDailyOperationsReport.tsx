import React, { useEffect, useMemo, useState } from 'react';
import { Download, FileText, RefreshCw } from 'lucide-react';
import { formatCurrency } from '../../utils/data';
import { reservationService, type Stay } from '../../services/reservation.service';
import { clientService, type Client as HotelClient } from '../../services/client.service';
import { financeService, type FinancialTransaction } from '../../services/finance.service';
import { consumptionService } from '../../services/consumption.service';
import spaService, { SPA_PAYMENT_LABELS, type SpaVente } from '../../services/spa.service';
import type { Reservation, Room } from '../../types/hotel.types';

interface Props {
  reservations: Reservation[];
  rooms: Room[];
  refreshTrigger: number;
}

const localDate = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

const displayDate = (value: string) => {
  if (!value) return '—';
  const [year, month, day] = value.slice(0, 10).split('-');
  return year && month && day ? `${day}/${month}/${year}` : value;
};

const paymentSummaryRows = (totals: Map<string, number>) => {
  const rows: Array<[string, number]> = [
    ['Espèces', totals.get('ESPECES') || 0],
    ['Carte / TPE', (totals.get('CARTE') || 0) + (totals.get('TPE') || 0)],
    ['Virement', totals.get('VIREMENT') || 0],
    ['Crédit', totals.get('CREDIT') || 0],
    ['Chèque', totals.get('CHEQUE') || 0],
    ['Mvola', totals.get('MVOLA') || 0],
    ['Orange Money', totals.get('ORANGE_MONEY') || 0],
    ['Gratuit', totals.get('GRATUIT') || 0],
  ];
  const knownModes = new Set(['ESPECES', 'CARTE', 'TPE', 'VIREMENT', 'CREDIT', 'CHEQUE', 'MVOLA', 'ORANGE_MONEY', 'GRATUIT']);
  totals.forEach((amount, mode) => {
    if (!knownModes.has(mode)) rows.push([mode.replaceAll('_', ' '), amount]);
  });
  return rows;
};

const withReservationCredit = (totals: Map<string, number>, reservations: Reservation[]) => {
  const result = new Map(totals);
  const outstandingCredit = reservations.reduce((sum, reservation) => {
    if (reservation.statut_paiement === 'GRATUIT') return sum;
    const remaining = Number(reservation.montant_restant ?? Math.max(
      0,
      Number(reservation.montant_total || 0) - Number(reservation.montant_paye ?? reservation.montant_encaisse ?? 0),
    ));
    return sum + Math.max(Number(reservation.montant_credit || 0), remaining);
  }, 0);
  const credit = Math.max(result.get('CREDIT') || 0, outstandingCredit);
  if (credit > 0) result.set('CREDIT', credit);
  return result;
};

const compareRoomNumbers = (left: Reservation, right: Reservation, roomById: Map<number, Room>) => {
  const leftNumber = roomById.get(left.room_id)?.numero || left.room?.numero || `#${left.room_id}`;
  const rightNumber = roomById.get(right.room_id)?.numero || right.room?.numero || `#${right.room_id}`;
  return String(leftNumber).localeCompare(String(rightNumber), undefined, { numeric: true, sensitivity: 'base' });
};

const minibarConsumedOn = async (reservation: Reservation, date: string) => {
  const response = await consumptionService.getByRoom(reservation.room_id).catch(() => []);
  const rows = Array.isArray(response) ? response : response?.data || [];
  return rows.filter((item: any) => Number(item.client_id) === Number(reservation.client_id)
    && String(item.consumed_at || item.created_at || '').slice(0, 10) === date)
    .reduce((sum: number, item: any) => sum + Number(item.montant ?? Number(item.quantite || 0) * Number(item.prix_unitaire || 0)), 0);
};

const minibarInvoiceTotal = (invoice: any) => (invoice?.items || [])
  .filter((item: any) => /mini[\s-]?bar/i.test(String(item.description || '')))
  .reduce((sum: number, item: any) => sum + Number(item.montant ?? Number(item.quantite || 0) * Number(item.prix_unitaire || 0)), 0);

const reservationPoolTotal = (reservation: Reservation) => {
  let extras: any = reservation.services_extras;
  if (typeof extras === 'string') {
    try { extras = JSON.parse(extras); } catch { extras = []; }
  }
  return (Array.isArray(extras) ? extras : [])
    .filter((item) => String(item.type || '').toUpperCase() === 'PISCINE_SPA')
    .reduce((sum, item) => sum + Math.max(0, Number(item.prix) || 0), 0);
};

const reservationInvoiceTotal = (reservation: Reservation, invoiceAmount?: number | null) =>
  Math.max(Number(invoiceAmount) || 0, Number(reservation.montant_total) || 0);
export const HotelDailyOperationsReport: React.FC<Props> = ({ reservations, rooms, refreshTrigger }) => {
  const [reportDate, setReportDate] = useState(localDate);
  const [stays, setStays] = useState<Stay[]>([]);
  const [clients, setClients] = useState<HotelClient[]>([]);
  const [dailyPaymentTotals, setDailyPaymentTotals] = useState<Map<string, number>>(new Map());
  const [dailyPaymentModes, setDailyPaymentModes] = useState<Map<number, string[]>>(new Map());
  const [minibarSales, setMinibarSales] = useState<FinancialTransaction[]>([]);
  const [poolSales, setPoolSales] = useState<SpaVente[]>([]);
  const [invoiceDetails, setInvoiceDetails] = useState<Map<number, { numero: string; montant: number; minibar: number }>>(new Map());
  const [roomMinibarTotals, setRoomMinibarTotals] = useState<Map<number, number>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    reservationService.getStays()
      .then((rows) => { if (active) setStays(rows); })
      .catch((cause) => {
        console.error('Erreur lors du chargement des séjours pour le rapport journalier:', cause);
        if (active) setError('Impossible de charger les arrivées et départs. Réessayez.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refreshTrigger, reloadKey]);

  useEffect(() => {
    let active = true;
    clientService.getClients()
      .then((rows) => { if (active) setClients(rows); })
      .catch((cause) => console.error('Erreur lors du chargement des clients du rapport hôtelier:', cause));
    return () => { active = false; };
  }, [refreshTrigger, reloadKey]);

  const reservationById = useMemo(() => new Map(reservations.map((reservation) => [reservation.id, reservation])), [reservations]);
  const clientById = useMemo(() => new Map(clients.map((client) => [client.id, client])), [clients]);
  const roomById = useMemo(() => new Map(rooms.map((room) => [room.id, room])), [rooms]);
  const dailyCheckOuts = useMemo(() => stays
    .filter((stay) => String(stay.checkout_at || '').slice(0, 10) === reportDate)
    .sort((left, right) => String(left.checkout_at || '').localeCompare(String(right.checkout_at || ''))), [stays, reportDate]);
  const dailyReportReservations = useMemo(() => {
    const rows = new Map<number, Reservation>();
    dailyCheckOuts.forEach((stay) => {
      const reservation = stay.reservation_id ? reservationById.get(stay.reservation_id) : undefined;
      if (reservation) rows.set(reservation.id, reservation);
    });
    dailyPaymentModes.forEach((_, reservationId) => {
      const reservation = reservationById.get(reservationId);
      if (reservation) rows.set(reservation.id, reservation);
    });
    reservations.forEach((reservation) => {
      const status = String(reservation.statut || '').toUpperCase();
      if (String(reservation.date_arrivee || '').slice(0, 10) === reportDate && !['ANNULEE', 'NO_SHOW'].includes(status)) {
        rows.set(reservation.id, reservation);
      }
    });
    return [...rows.values()].sort((left, right) => compareRoomNumbers(left, right, roomById));
  }, [dailyCheckOuts, dailyPaymentModes, reservationById, reservations, reportDate, roomById]);

  useEffect(() => {
    let active = true;
    const reservationsForDay = reservations;
    setDailyPaymentTotals(new Map());
    setDailyPaymentModes(new Map());
    Promise.all([
      Promise.all(reservationsForDay.map((reservation) => reservationService.getReservationPayments(reservation.id).catch(() => []))),
      financeService.getTransactions({ module: 'HOTEL', include_closed: true }).catch(() => []),
      spaService.getVentes().catch(() => []),
    ])
      .then(([paymentLists, transactions, spaVentes]) => {
        const totals = new Map<string, number>();
        const modesByReservation = new Map<number, string[]>();
        paymentLists.forEach((payments, index) => payments.filter((payment) => String(payment.created_at || '').slice(0, 10) === reportDate && payment.statut !== 'ANNULE')
          .forEach((payment) => {
            const allocations = payment.details?.modes_paiement;
            const reservationId = reservationsForDay[index].id;
            if (allocations?.length) allocations.forEach(({ moyen_paiement, montant }) => {
              totals.set(moyen_paiement, (totals.get(moyen_paiement) || 0) + Number(montant || 0));
              modesByReservation.set(reservationId, [...(modesByReservation.get(reservationId) || []), moyen_paiement]);
            });
            else if (payment.moyen_paiement) {
              totals.set(payment.moyen_paiement, (totals.get(payment.moyen_paiement) || 0) + Number(payment.montant_encaisse ?? payment.montant ?? 0));
              modesByReservation.set(reservationId, [...(modesByReservation.get(reservationId) || []), payment.moyen_paiement]);
            }
          }));
        const sales = transactions.filter((transaction) => String(transaction.type_flux).toUpperCase() === 'ENTREE'
          && /^Mini-bar(?:\s|:)/i.test(String(transaction.description || ''))
          && String(transaction.created_at || '').slice(0, 10) === reportDate);
        sales.forEach((sale) => {
          const method = String(sale.moyen_paiement || 'AUTRE').toUpperCase();
          totals.set(method, (totals.get(method) || 0) + Number(sale.montant || 0));
        });
        const poolSalesForDay = spaVentes.filter((sale) => String(sale.date || '').slice(0, 10) === reportDate);
        poolSalesForDay.forEach((sale) => {
          const method = String(sale.moyenPaiement || 'AUTRE').toUpperCase();
          totals.set(method, (totals.get(method) || 0) + Number(sale.montant || 0));
        });
        if (active) { setDailyPaymentTotals(totals); setDailyPaymentModes(modesByReservation); setMinibarSales(sales); setPoolSales(poolSalesForDay); }
      });
    return () => { active = false; };
  }, [reservations, reportDate, refreshTrigger, reloadKey]);

  useEffect(() => {
    let active = true;
    setInvoiceDetails(new Map());
    Promise.all(dailyReportReservations.map((reservation) => reservationService.getHotelInvoices(reservation.id).catch(() => [])))
      .then((invoiceLists) => {
        const details = new Map<number, { numero: string; montant: number; minibar: number }>();
        invoiceLists.forEach((invoices, index) => {
          const invoice = Array.isArray(invoices) ? invoices.find((item: any) => item.invoice_type === 'FINALE') || invoices[0] : invoices;
          if (invoice) details.set(dailyReportReservations[index].id, {
            numero: invoice.numero || `#${dailyReportReservations[index].id}`,
            montant: Number(invoice.montant_total || 0),
            minibar: minibarInvoiceTotal(invoice),
          });
        });
        if (active) setInvoiceDetails(details);
      });
    return () => { active = false; };
  }, [dailyReportReservations]);

  useEffect(() => {
    let active = true;
    Promise.all(dailyReportReservations.map(async (reservation) => [reservation.id, await minibarConsumedOn(reservation, reportDate)] as const))
      .then((rows) => { if (active) setRoomMinibarTotals(new Map(rows)); });
    return () => { active = false; };
  }, [dailyReportReservations, reportDate, refreshTrigger, reloadKey]);

  const guestName = (reservation?: Reservation) => reservation
    ? [reservation.client?.prenom || clientById.get(reservation.client_id)?.prenom, reservation.client?.nom || clientById.get(reservation.client_id)?.nom].filter(Boolean).join(' ') || `Client #${reservation.client_id}`
    : 'Réservation introuvable';
  const roomNumber = (reservation?: Reservation) => reservation
    ? roomById.get(reservation.room_id)?.numero || reservation.room?.numero || `#${reservation.room_id}`
    : '—';

  const downloadPdf = async () => {
    try {
      const { jsPDF } = await import('jspdf');
      const [pdfReservations, pdfStays, pdfClients, pdfTransactions, allSpaVentes] = await Promise.all([
        reservationService.getReservations(),
        reservationService.getStays(),
        clientService.getClients(),
        financeService.getTransactions({ module: 'HOTEL', include_closed: true }).catch(() => []),
        spaService.getVentes().catch(() => []),
      ]);
      const pdfPoolSales = allSpaVentes.filter((sale) => String(sale.date || '').slice(0, 10) === reportDate);
      const pdfMiniBarSales = pdfTransactions.filter((transaction) => String(transaction.type_flux).toUpperCase() === 'ENTREE'
        && /^Mini-bar(?:\s|:)/i.test(String(transaction.description || ''))
        && String(transaction.created_at || '').slice(0, 10) === reportDate);
      {
        const report = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
        const width = report.internal.pageSize.getWidth();
        const height = report.internal.pageSize.getHeight();
        const margin = 12;
        const columns = [23, 34, 17, 12, 8, 19, 15, 21, 23];
        const headings = ['Arriv./Dép.', 'Nom du client', 'N° Fact.', 'Ch.', 'AD', 'Montant facture', 'Piscine', 'Montant minibar', 'Paiement'];
        const dailyStayEvents = pdfStays.filter((stay) => String(stay.checkout_at || '').slice(0, 10) === reportDate);
        const reportReservations = new Map<number, Reservation>();
        dailyStayEvents.forEach((stay) => {
          const reservation = stay.reservation_id ? pdfReservations.find((row) => row.id === stay.reservation_id) : undefined;
          if (reservation) reportReservations.set(reservation.id, reservation);
        });
        const allPaymentLists = await Promise.all(pdfReservations.map((reservation) => reservationService.getReservationPayments(reservation.id).catch(() => [])));
        const paymentsByReservation = new Map(pdfReservations.map((reservation, index) => [reservation.id, allPaymentLists[index]]));
        pdfReservations.forEach((reservation) => {
          const status = String(reservation.statut || '').toUpperCase();
          const bookedForDay = String(reservation.date_arrivee || '').slice(0, 10) === reportDate && !['ANNULEE', 'NO_SHOW'].includes(status);
          const paidToday = (paymentsByReservation.get(reservation.id) || []).some((payment) => String(payment.created_at || '').slice(0, 10) === reportDate && payment.statut !== 'ANNULE');
          if (bookedForDay || paidToday) reportReservations.set(reservation.id, reservation);
        });
        const sortedReportReservations = [...reportReservations.values()].sort((left, right) => compareRoomNumbers(left, right, roomById));
        const departed = await Promise.all(sortedReportReservations.map(async (reservation) => {
          const stay = dailyStayEvents.find((event) => event.reservation_id === reservation.id);
          const guests = reservation.occupants?.map((guest) => [guest.prenom, guest.nom].filter(Boolean).join(' ')).filter(Boolean) || [];
          const assignedGuests = reservation.occupants?.filter((guest) => Number(guest.room_id) === Number(reservation.room_id)) || [];
          const roomPax = assignedGuests.length ? assignedGuests.length : guests.length;
          const isCompany = ['SOCIETE', 'TOUR_OPERATEUR', 'ONG', 'PNUD', 'OMS', 'OIT'].includes(String(reservation.client?.type_client || reservation.client_type_client || '').toUpperCase());
          const pax = roomPax || (isCompany ? 0 : 1);
          const clientRecord = reservation.client || pdfClients.find((row) => row.id === reservation.client_id);
          const clientName = [clientRecord?.prenom, clientRecord?.nom].filter(Boolean).join(' ') || `Client #${reservation.client_id}`;
          const client = guests.join('\n') || (isCompany ? 'Occupant non renseigné' : clientName);
          const paymentLabels: Record<string, string> = {
            ESPECES: 'ESPÈCES', TPE: 'TPE', MVOLA: 'MVola', ORANGE_MONEY: 'Orange Money',
            CARTE: 'Carte bancaire', VIREMENT: 'Virement', CHEQUE: 'Chèque', CREDIT: 'Crédit', GRATUIT: 'Gratuit',
          };
          let dayModes: Array<{ mode: string; amount: number }> = [];
          try {
            const payments = paymentsByReservation.get(reservation.id) || [];
            payments.filter((payment) => String(payment.created_at || '').slice(0, 10) === reportDate && payment.statut !== 'ANNULE')
              .forEach((payment) => {
                const allocations = payment.details?.modes_paiement;
                if (allocations?.length) {
                  allocations.forEach((allocation) => dayModes.push({ mode: allocation.moyen_paiement, amount: Number(allocation.montant || 0) }));
                } else if (payment.moyen_paiement) {
                  dayModes.push({ mode: payment.moyen_paiement, amount: Number(payment.montant_encaisse ?? payment.montant ?? 0) });
                }
              });
          } catch (cause) {
            console.warn(`Paiements détaillés indisponibles pour la réservation #${reservation.id}`, cause);
          }
          const modesForDisplay = dayModes.length ? dayModes : reservation.moyen_paiement ? [{ mode: reservation.moyen_paiement, amount: 0 }] : [];
          const remaining = Number(reservation.montant_restant ?? Math.max(0, Number(reservation.montant_total || 0) - Number(reservation.montant_paye ?? reservation.montant_encaisse ?? 0)));
          let labelModes = [...new Set(modesForDisplay.map(({ mode }) => paymentLabels[mode] || mode.replaceAll('_', ' ')))].join(' + ') || '—';
          if (remaining > 0 && reservation.statut_paiement !== 'GRATUIT') labelModes = [labelModes === '—' ? '' : labelModes, 'Crédit'].filter(Boolean).join(' + ');
          const invoices = await reservationService.getHotelInvoices(reservation.id).catch(() => []);
          const invoice = Array.isArray(invoices) ? invoices.find((item: any) => item.invoice_type === 'FINALE') || invoices[0] : invoices;
          const minibarTotal = Math.max(await minibarConsumedOn(reservation, reportDate), minibarInvoiceTotal(invoice));
          return { stay, reservation, pax, client, dayModes, labelModes, minibarTotal, poolTotal: reservationPoolTotal(reservation), invoiceNumber: invoice?.numero || `#${reservation.id}`, amount: Number(invoice?.montant_total ?? reservation.montant_total ?? 0) };
        }));
        const drawHeading = (continued = false) => {
          report.setFont('times', 'bold'); report.setFontSize(13); report.setTextColor(20, 20, 20);
          report.text('ROYAL PALACE', width / 2, 15, { align: 'center' });
          report.setFontSize(15); report.setTextColor(20, 20, 20);
          report.text(`RÉSERVATIONS ET DÉPARTS DU ${displayDate(reportDate)}${continued ? ' (suite)' : ''}`, width / 2, 23, { align: 'center' });
          report.setFont('helvetica', 'normal'); report.setFontSize(7); report.setTextColor(40, 40, 40);
          report.text('Factures sur séjour', width / 2, 29, { align: 'center' });
          report.setDrawColor(70, 70, 70); report.setLineWidth(0.4); report.line(margin, 34, width - margin, 34);
        };
        const drawColumns = (top: number) => {
          let x = margin;
          report.setFont('helvetica', 'bold'); report.setFontSize(7);
          headings.forEach((heading, index) => {
            report.setFillColor(255, 255, 255); report.setDrawColor(90, 90, 90);
            report.rect(x, top, columns[index], 9, 'FD'); report.setTextColor(20, 20, 20);
            report.text(heading, x + columns[index] / 2, top + 5.7, { align: 'center' }); x += columns[index];
          });
          return top + 9;
        };
        drawHeading();
        let y = drawColumns(47);
        departed.forEach((item, rowIndex) => {
          const cells = [
            `${displayDate(item.reservation?.date_arrivee || '')}\nAU\n${displayDate(item.stay?.checkout_at || item.reservation?.date_depart || reportDate)}`,
            item.client,
            item.invoiceNumber,
            String(roomById.get(item.reservation.room_id)?.numero || item.reservation.room?.numero || `#${item.reservation.room_id}`), String(item.pax),
            formatCurrency(item.amount), formatCurrency(item.poolTotal), formatCurrency(item.minibarTotal), item.labelModes,
          ].map((value, index) => report.splitTextToSize(value, columns[index] - 3) as string[]);
          const rowHeight = Math.max(10, ...cells.map((lines) => lines.length * 4 + 4));
          if (y + rowHeight > height - 42) { report.addPage(); drawHeading(true); y = drawColumns(47); }
          let x = margin;
          cells.forEach((lines, index) => {
            report.setFillColor(255, 255, 255); report.setDrawColor(90, 90, 90); report.setLineWidth(0.25); report.rect(x, y, columns[index], rowHeight, 'FD');
            report.setFont('helvetica', index === 1 ? 'bold' : 'normal'); report.setFontSize(8); report.setTextColor(20, 20, 20);
            report.text(lines, x + columns[index] / 2, y + 5, { align: 'center' }); x += columns[index];
          });
          y += rowHeight;
        });
        pdfMiniBarSales.forEach((sale) => {
          const values = ['Frigo réception', String(sale.description || '').replace(/^Mini-bar\s*[:-]?\s*/i, ''), `FR-${sale.id}`, '—', '—', formatCurrency(Number(sale.montant || 0)), '—', sale.moyen_paiement || '—'];
          const cells = values.map((value, index) => report.splitTextToSize(value, columns[index] - 3) as string[]);
          const rowHeight = Math.max(10, ...cells.map((lines) => lines.length * 4 + 4));
          if (y + rowHeight > height - 42) { report.addPage(); drawHeading(true); y = drawColumns(47); }
          let x = margin;
          cells.forEach((lines, index) => {
            report.setFillColor(255, 255, 255); report.setDrawColor(90, 90, 90); report.setLineWidth(0.25); report.rect(x, y, columns[index], rowHeight, 'FD');
            report.setFont('helvetica', index === 1 ? 'bold' : 'normal'); report.setFontSize(8); report.setTextColor(20, 20, 20);
            report.text(lines, x + columns[index] / 2, y + 5, { align: 'center' }); x += columns[index];
          });
          y += rowHeight;
        });
        pdfPoolSales.forEach((sale) => {
          const values = ['Piscine', sale.lignes.map((line) => `${line.quantite} x ${line.nom}`).join(', '), `PISC-${sale.id}`, sale.chambre || '—', '—', formatCurrency(sale.montant), formatCurrency(sale.montant), '—', SPA_PAYMENT_LABELS[sale.moyenPaiement] || sale.moyenPaiement];
          const cells = values.map((value, index) => report.splitTextToSize(value, columns[index] - 3) as string[]);
          const rowHeight = Math.max(10, ...cells.map((lines) => lines.length * 4 + 4));
          if (y + rowHeight > height - 42) { report.addPage(); drawHeading(true); y = drawColumns(47); }
          let x = margin;
          cells.forEach((lines, index) => {
            report.setFillColor(255, 255, 255); report.setDrawColor(90, 90, 90); report.setLineWidth(0.25); report.rect(x, y, columns[index], rowHeight, 'FD');
            report.setFont('helvetica', index === 1 ? 'bold' : 'normal'); report.setFontSize(8); report.setTextColor(20, 20, 20);
            report.text(lines, x + columns[index] / 2, y + 5, { align: 'center' }); x += columns[index];
          });
          y += rowHeight;
        });
        if (!departed.length && !pdfMiniBarSales.length && !pdfPoolSales.length) {
          report.setFont('times', 'italic'); report.setFontSize(10);
          report.text('Aucune réservation ni départ pour cette journée.', width / 2, y + 10, { align: 'center' }); y += 18;
        }
        y += 8;
        const totals = new Map<string, number>();
        allPaymentLists.forEach((payments) => payments
          .filter((payment) => String(payment.created_at || '').slice(0, 10) === reportDate && payment.statut !== 'ANNULE')
          .forEach((payment) => {
            const allocations = payment.details?.modes_paiement;
            if (allocations?.length) allocations.forEach(({ moyen_paiement, montant }) => totals.set(moyen_paiement, (totals.get(moyen_paiement) || 0) + Number(montant || 0)));
            else if (payment.moyen_paiement) totals.set(payment.moyen_paiement, (totals.get(payment.moyen_paiement) || 0) + Number(payment.montant_encaisse ?? payment.montant ?? 0));
          }));
        pdfMiniBarSales.forEach((sale) => {
          const method = String(sale.moyen_paiement || 'AUTRE').toUpperCase();
          totals.set(method, (totals.get(method) || 0) + Number(sale.montant || 0));
        });
        pdfPoolSales.forEach((sale) => {
          const method = String(sale.moyenPaiement || 'AUTRE').toUpperCase();
          totals.set(method, (totals.get(method) || 0) + Number(sale.montant || 0));
        });
        const addTotal = (label: string, amount: number, prominent = false) => {
          if (y > height - 16) { report.addPage(); drawHeading(true); y = 35; }
          report.setFont('helvetica', 'bold'); report.setFontSize(prominent ? 8 : 7);
          report.setTextColor(20, 20, 20);
          report.text(label.toUpperCase(), margin + (prominent ? 4 : 0), y);
          const value = formatCurrency(amount);
          report.setFontSize(prominent ? 13 : 9); report.setTextColor(20, 20, 20);
          report.text(value, width - margin - (prominent ? 4 : 0), y, { align: 'right' });
          if (!prominent) { report.setDrawColor(220, 224, 229); report.setLineWidth(0.2); report.line(margin, y + 3, width - margin, y + 3); }
          y += prominent ? 19 : 12;
        };
        const reportTotals = withReservationCredit(totals, [...reportReservations.values()]);
        addTotal(`Total recettes espèces du ${displayDate(reportDate)}`, reportTotals.get('ESPECES') || 0, true);
        paymentSummaryRows(reportTotals).filter(([label]) => label !== 'Espèces').forEach(([label, amount]) => addTotal(label, amount, label === 'Carte / TPE' || label === 'Crédit'));
        addTotal('Total général encaissé + crédit', [...reportTotals.values()].reduce((sum, amount) => sum + amount, 0));
        report.setProperties({ title: 'Réservations et départs - rapport journalier hôtel', creator: 'Royal Palace' });
        report.save(`hotel-operations-journalieres-${reportDate}.pdf`);
        return;
      }
    } catch (cause) {
      console.error('Erreur génération du PDF journalier des opérations:', cause);
      setError('Impossible de générer le PDF. Réessayez.');
    }
  };

  const exportExcel = async () => {
    try {
      const [allReservations, allStays, allFinancialTransactions, allSpaVentes] = await Promise.all([
        reservationService.getReservations(),
        reservationService.getStays(),
        financeService.getTransactions({ module: 'HOTEL', include_closed: true }).catch(() => []),
        spaService.getVentes().catch(() => []),
      ]);
      const poolSalesForDay = allSpaVentes.filter((sale) => String(sale.date || '').slice(0, 10) === reportDate);
      const sales = allFinancialTransactions.filter((transaction) => String(transaction.type_flux).toUpperCase() === 'ENTREE'
        && /^Mini-bar(?:\s|:)/i.test(String(transaction.description || ''))
        && String(transaction.created_at || '').slice(0, 10) === reportDate);
      const departures = allStays.filter((stay) => String(stay.checkout_at || '').slice(0, 10) === reportDate);
      const allPaymentLists = await Promise.all(allReservations.map((reservation) => reservationService.getReservationPayments(reservation.id).catch(() => [])));
      const paymentsByReservation = new Map(allReservations.map((reservation, index) => [reservation.id, allPaymentLists[index]]));
      const reportReservations = new Map<number, Reservation>();
      departures.forEach((stay) => {
        const reservation = allReservations.find((item) => item.id === stay.reservation_id);
        if (reservation) reportReservations.set(reservation.id, reservation);
      });
      allReservations.forEach((reservation) => {
        const status = String(reservation.statut || '').toUpperCase();
        const bookedForDay = String(reservation.date_arrivee || '').slice(0, 10) === reportDate && !['ANNULEE', 'NO_SHOW'].includes(status);
        const paidToday = (paymentsByReservation.get(reservation.id) || []).some((payment) => String(payment.created_at || '').slice(0, 10) === reportDate && payment.statut !== 'ANNULE');
        if (bookedForDay || paidToday) reportReservations.set(reservation.id, reservation);
      });
      const labels: Record<string, string> = {
        ESPECES: 'Espèces', TPE: 'TPE', MVOLA: 'MVola', ORANGE_MONEY: 'Orange Money',
        CARTE: 'Carte bancaire', VIREMENT: 'Virement', CHEQUE: 'Chèque', CREDIT: 'Crédit', GRATUIT: 'Gratuit',
      };
      const totals = new Map<string, number>();
      const sortedReportReservations = [...reportReservations.values()].sort((left, right) => compareRoomNumbers(left, right, roomById));
      const detailRows = await Promise.all(sortedReportReservations.map(async (reservation) => {
        const stay = departures.find((item) => item.reservation_id === reservation.id);
        const occupants = reservation.occupants || [];
        const roomOccupants = occupants.filter((occupant) => Number(occupant.room_id) === Number(reservation.room_id));
        const occupantsForRoom = roomOccupants.length ? roomOccupants : occupants;
        const client = reservation.client || clientById.get(reservation.client_id);
        const clientName = [client?.prenom, client?.nom].filter(Boolean).join(' ') || `Client #${reservation.client_id}`;
        const occupantNames = occupantsForRoom.map((guest) => [guest.prenom, guest.nom].filter(Boolean).join(' ')).filter(Boolean);
        const [payments, invoices] = await Promise.all([
          Promise.resolve(paymentsByReservation.get(reservation.id) || []),
          reservationService.getHotelInvoices(reservation.id).catch(() => []),
        ]);
        const dayPayments = payments.filter((payment) => String(payment.created_at || '').slice(0, 10) === reportDate && payment.statut !== 'ANNULE');
        const modes = dayPayments.flatMap((payment) => payment.details?.modes_paiement?.length
          ? payment.details.modes_paiement.map((allocation) => ({ mode: allocation.moyen_paiement, amount: Number(allocation.montant || 0) }))
          : payment.moyen_paiement ? [{ mode: payment.moyen_paiement, amount: Number(payment.montant_encaisse ?? payment.montant ?? 0) }] : []);
        modes.forEach(({ mode, amount }) => totals.set(mode, (totals.get(mode) || 0) + amount));
        const invoice = Array.isArray(invoices) ? invoices.find((item: any) => item.invoice_type === 'FINALE') || invoices[0] : invoices;
        const room = roomById.get(reservation.room_id)?.numero || reservation.room?.numero || `#${reservation.room_id}`;
        const roomMinibarTotal = Math.max(await minibarConsumedOn(reservation, reportDate), minibarInvoiceTotal(invoice));
        const occupantDisplay = occupantNames.join(', ') || (['SOCIETE', 'TOUR_OPERATEUR', 'ONG', 'PNUD', 'OMS', 'OIT'].includes(String(client?.type_client || '').toUpperCase()) ? 'Occupant non renseigné' : clientName);
        const remaining = Number(reservation.montant_restant ?? Math.max(0, Number(reservation.montant_total || 0) - Number(reservation.montant_paye ?? reservation.montant_encaisse ?? 0)));
        const modesLabel = [...new Set((modes.length ? modes : reservation.moyen_paiement ? [{ mode: reservation.moyen_paiement, amount: 0 }] : [])
          .map(({ mode }) => labels[mode] || mode.replaceAll('_', ' ')))].join(' + ') || '—';
        const paymentLabel = remaining > 0 && reservation.statut_paiement !== 'GRATUIT'
          ? [modesLabel === '—' ? '' : modesLabel, 'Crédit'].filter(Boolean).join(' + ')
          : modesLabel;
        return [
          `${displayDate(reservation.date_arrivee || '')} au ${displayDate(stay?.checkout_at || reservation.date_depart || reportDate)}`,
          occupantDisplay, invoice?.numero || `#${reservation.id}`, room,
          occupantNames.length || (['SOCIETE', 'TOUR_OPERATEUR', 'ONG', 'PNUD', 'OMS', 'OIT'].includes(String(client?.type_client || '').toUpperCase()) ? 0 : 1),
          reservationInvoiceTotal(reservation, invoice?.montant_total),
          reservationPoolTotal(reservation),
          roomMinibarTotal,
          paymentLabel,
        ];
      }));
      totals.clear();
      allPaymentLists.forEach((payments) => payments
        .filter((payment) => String(payment.created_at || '').slice(0, 10) === reportDate && payment.statut !== 'ANNULE')
        .forEach((payment) => {
          const allocations = payment.details?.modes_paiement;
          if (allocations?.length) allocations.forEach(({ moyen_paiement, montant }) => totals.set(moyen_paiement, (totals.get(moyen_paiement) || 0) + Number(montant || 0)));
          else if (payment.moyen_paiement) totals.set(payment.moyen_paiement, (totals.get(payment.moyen_paiement) || 0) + Number(payment.montant_encaisse ?? payment.montant ?? 0));
        }));
      sales.forEach((sale) => {
        const method = String(sale.moyen_paiement || 'AUTRE').toUpperCase();
        totals.set(method, (totals.get(method) || 0) + Number(sale.montant || 0));
      });
      poolSalesForDay.forEach((sale) => {
        const method = String(sale.moyenPaiement || 'AUTRE').toUpperCase();
        totals.set(method, (totals.get(method) || 0) + Number(sale.montant || 0));
      });
      const reportTotals = withReservationCredit(totals, [...reportReservations.values()]);
      const csvCell = (value: unknown) => {
        let text = String(value ?? '');
        if (/^[=+@\-\t\r]/.test(text)) text = `'${text}`;
        return `"${text.replace(/"/g, '""')}"`;
      };
      const rows: unknown[][] = [
        ['ROYAL PALACE'], ['RÉSERVATIONS ET DÉPARTS DU', displayDate(reportDate)], [],
        ['Arrivée / Départ', 'Nom du client / occupant', 'N° Facture', 'Chambre', 'AD', 'Montant facture (MGA)', 'Piscine (MGA)', 'Montant minibar (MGA)', 'Paiement'],
        ...detailRows.filter((row): row is Array<string | number> => row !== null),
        ...sales.map((sale) => ['Frigo réception', String(sale.description || '').replace(/^Mini-bar\s*[:-]?\s*/i, ''), `FR-${sale.id}`, '', '', Number(sale.montant || 0), '', '', sale.moyen_paiement || '']),
        ...poolSalesForDay.map((sale) => ['Piscine', sale.lignes.map((line) => `${line.quantite} x ${line.nom}`).join(', '), `PISC-${sale.id}`, sale.chambre || '', '', Number(sale.montant || 0), sale.moyenPaiement === 'CHAMBRE' ? Number(sale.montant || 0) : '', '', SPA_PAYMENT_LABELS[sale.moyenPaiement] || sale.moyenPaiement]),
        [], ['TOTAL RECETTES ESPÈCES DU', displayDate(reportDate), reportTotals.get('ESPECES') || 0],
        ...paymentSummaryRows(reportTotals).filter(([label]) => label !== 'Espèces'),
        ['Total général encaissé + crédit', [...reportTotals.values()].reduce((sum, amount) => sum + amount, 0)],
      ];
      const blob = new Blob([`\uFEFF${rows.map((row) => row.map(csvCell).join(';')).join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a'); link.href = url; link.download = `hotel-rapport-${reportDate}.csv`;
      document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
    } catch (cause) {
      console.error('Erreur lors de l’export Excel du rapport hôtelier:', cause);
      setError('Impossible d’exporter le rapport. Réessayez.');
    }
  };

  return (
    <section className="min-w-0 space-y-5 rounded-2xl border border-base bg-surface p-3 shadow-sm sm:p-5 lg:p-6">
      <div className="flex min-w-0 flex-col gap-4 rounded-2xl bg-gradient-to-br from-surface-2/80 to-transparent p-4 sm:p-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">Hôtel</p>
          <h2 className="text-xl font-bold text-primary">Rapport journalier des opérations</h2>
        <p className="text-xs text-muted">Départs effectués et recettes encaissées pour cette journée.</p>
        </div>
        <div className="grid w-full grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto] lg:w-auto lg:min-w-[600px]">
          <label className="min-w-0 text-xs text-secondary">
            <span className="mb-1 block font-semibold">Journée</span>
            <input type="date" value={reportDate} onChange={(event) => setReportDate(event.target.value)} className="min-h-11 w-full rounded-xl border border-base bg-surface-2 px-3 py-2 text-sm text-primary outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20" />
          </label>
          <button type="button" onClick={() => void exportExcel()} disabled={loading || Boolean(error)} className="inline-flex min-h-11 w-full items-center justify-center gap-2 self-end rounded-xl border border-base bg-surface-2 px-4 py-2 text-sm font-semibold text-primary transition hover:bg-surface disabled:opacity-50 sm:w-auto">
            <Download size={16} /> Exporter Excel
          </button>
          <button type="button" onClick={() => void downloadPdf()} disabled={loading || Boolean(error)} className="inline-flex min-h-11 w-full items-center justify-center gap-2 self-end rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-black shadow-sm transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto">
            <FileText size={16} /> Télécharger PDF
          </button>
          <button type="button" onClick={() => setReloadKey((current) => current + 1)} aria-label="Actualiser le rapport" className="inline-flex min-h-11 w-full items-center justify-center gap-2 self-end rounded-xl border border-base bg-surface-2 px-3 py-2 text-sm text-primary transition hover:bg-surface sm:w-auto">
            <RefreshCw size={15} /> <span className="sm:hidden lg:inline">Actualiser</span>
          </button>
        </div>
      </div>

      {error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-400">{error}</p>}
      <div className="overflow-x-auto rounded-xl border border-base">
        <table className="w-full min-w-[1000px] border-collapse text-center text-sm">
          <thead className="bg-surface-2 text-xs font-semibold uppercase text-secondary">
            <tr>
              <th className="border border-base px-3 py-3">Arrivée / Départ</th>
              <th className="border border-base px-3 py-3">Nom du client / occupant</th>
              <th className="border border-base px-3 py-3">N° Facture</th>
              <th className="border border-base px-3 py-3">Ch.</th>
              <th className="border border-base px-3 py-3">Pax</th>
              <th className="border border-base px-3 py-3">Montant facture</th>
              <th className="border border-base px-3 py-3">Piscine</th>
              <th className="border border-base px-3 py-3">Montant minibar</th>
              <th className="border border-base px-3 py-3">Paiement</th>
            </tr>
          </thead>
          <tbody>
            {dailyReportReservations.map((reservation) => {
              const stay = dailyCheckOuts.find((checkout) => checkout.reservation_id === reservation.id);
              const occupants = reservation.occupants || [];
              const assigned = occupants.filter((occupant) => Number(occupant.room_id) === Number(reservation.room_id));
              const roomOccupants = assigned.length ? assigned : occupants;
              const isCompany = ['SOCIETE', 'TOUR_OPERATEUR', 'ONG', 'PNUD', 'OMS', 'OIT'].includes(String(reservation.client?.type_client || reservation.client_type_client || '').toUpperCase());
              const names = roomOccupants.map((occupant) => [occupant.prenom, occupant.nom].filter(Boolean).join(' ')).filter(Boolean);
              const paymentNames: Record<string, string> = { ESPECES: 'ESPÈCES', TPE: 'TPE', MVOLA: 'MVola', ORANGE_MONEY: 'Orange Money', CARTE: 'Carte bancaire', VIREMENT: 'Virement', CHEQUE: 'Chèque', CREDIT: 'Crédit', GRATUIT: 'Gratuit' };
              const reservationModes = dailyPaymentModes.get(reservation.id) || [];
              const remainingAmount = Number(reservation.montant_restant ?? Math.max(0, Number(reservation.montant_total || 0) - Number(reservation.montant_paye ?? reservation.montant_encaisse ?? 0)));
              const paymentLabels = reservationModes.length
                ? [...new Set(reservationModes)].map((mode) => paymentNames[mode] || mode.replaceAll('_', ' ')).join(' + ')
                : paymentNames[reservation.moyen_paiement || ''] || reservation.moyen_paiement || '—';
              const paymentLabel = remainingAmount > 0 && reservation.statut_paiement !== 'GRATUIT'
                ? [paymentLabels === '—' ? '' : paymentLabels, 'Crédit'].filter(Boolean).join(' + ')
                : paymentLabels;
              return (
                <tr key={reservation.id} className="text-primary">
                  <td className="border border-base px-3 py-3">{displayDate(reservation.date_arrivee)}<br />AU<br />{displayDate(stay?.checkout_at || reservation.date_depart)}</td>
                  <td className="border border-base px-3 py-3 font-semibold">{names.join(', ') || (isCompany ? 'Occupant non renseigné' : guestName(reservation))}</td>
                  <td className="border border-base px-3 py-3">{invoiceDetails.get(reservation.id)?.numero || `#${reservation.id}`}</td>
                  <td className="border border-base px-3 py-3">{roomNumber(reservation)}</td>
                  <td className="border border-base px-3 py-3">{roomOccupants.length || (isCompany ? 0 : 1)}</td>
                  <td className="border border-base px-3 py-3 font-semibold">{formatCurrency(reservationInvoiceTotal(reservation, invoiceDetails.get(reservation.id)?.montant))}</td>
                  <td className="border border-base px-3 py-3">{formatCurrency(reservationPoolTotal(reservation))}</td>
                  <td className="border border-base px-3 py-3">{formatCurrency(Math.max(roomMinibarTotals.get(reservation.id) || 0, invoiceDetails.get(reservation.id)?.minibar || 0))}</td>
                  <td className="border border-base px-3 py-3">{paymentLabel}</td>
                </tr>
              );
            })}
            {minibarSales.map((sale) => (
              <tr key={`minibar-${sale.id}`} className="bg-accent/5 text-primary">
                <td className="border border-base px-3 py-3">Frigo réception</td>
                <td className="border border-base px-3 py-3">{String(sale.description || '').replace(/^Mini-bar\s*[:-]?\s*/i, '')}</td>
                <td className="border border-base px-3 py-3">FR-{sale.id}</td>
                <td className="border border-base px-3 py-3">—</td>
                <td className="border border-base px-3 py-3">—</td>
                <td className="border border-base px-3 py-3 font-semibold">{formatCurrency(Number(sale.montant || 0))}</td>
                <td className="border border-base px-3 py-3">—</td>
                <td className="border border-base px-3 py-3">—</td>
                <td className="border border-base px-3 py-3">{sale.moyen_paiement || '—'}</td>
              </tr>
            ))}
            {poolSales.map((sale) => (
              <tr key={`pool-${sale.id}`} className="bg-cyan-500/5 text-primary">
                <td className="border border-base px-3 py-3">Piscine</td>
                <td className="border border-base px-3 py-3">{sale.lignes.map((line) => `${line.quantite} × ${line.nom}`).join(', ')}</td>
                <td className="border border-base px-3 py-3">PISC-{sale.id}</td>
                <td className="border border-base px-3 py-3">{sale.chambre || '—'}</td>
                <td className="border border-base px-3 py-3">—</td>
                <td className="border border-base px-3 py-3 font-semibold">{formatCurrency(sale.montant)}</td>
                <td className="border border-base px-3 py-3">{formatCurrency(sale.montant)}</td>
                <td className="border border-base px-3 py-3">—</td>
                <td className="border border-base px-3 py-3">{SPA_PAYMENT_LABELS[sale.moyenPaiement] || sale.moyenPaiement}</td>
              </tr>
            ))}
            {!loading && dailyReportReservations.length === 0 && minibarSales.length === 0 && poolSales.length === 0 && <tr><td colSpan={9} className="border border-base px-3 py-8 text-muted">Aucun départ, paiement ou commande enregistrée pour cette journée.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="ml-auto w-full max-w-md border-t border-base pt-3">
        <p className="mb-2 text-right text-xs font-semibold uppercase text-muted">Recettes encaissées et crédits du {displayDate(reportDate)}</p>
        {(() => {
          const reportTotals = withReservationCredit(dailyPaymentTotals, dailyReportReservations);
          return <>
        <div className="mb-2 flex justify-between border-b-2 border-base py-2 text-base font-bold text-primary"><span>Total recettes espèces</span><span>{formatCurrency(reportTotals.get('ESPECES') || 0)}</span></div>
        {paymentSummaryRows(reportTotals).filter(([label]) => label !== 'Espèces').map(([label, amount]) => (
          <div key={label} className="flex justify-between border-b border-base py-1.5 text-sm font-semibold text-primary">
            <span>{label}</span>
            <span>{formatCurrency(amount)}</span>
          </div>
        ))}
        <div className="flex justify-between pt-2 text-base font-bold text-primary"><span>Total encaissé + crédit</span><span>{formatCurrency([...reportTotals.values()].reduce((sum, amount) => sum + amount, 0))}</span></div>
          </>;
        })()}
      </div>
    </section>
  );
};
