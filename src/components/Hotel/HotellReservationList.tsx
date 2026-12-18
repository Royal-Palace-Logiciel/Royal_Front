// components/Hotel/ReservationList.tsx
import React, { useState, useEffect, useCallback } from 'react';
import { Reservation, ReservationPayment } from '../../types/hotel.types';
import { formatCurrency, formatDate, formatDateTime } from '../../utils/data';
import {
  Calendar,
  Edit,
  X,
  Loader,
  AlertCircle,
  Trash2,
  Phone,
  Mail,
  ChevronDown,
  ChevronUp,
  User,
  UserCheck,
  DoorOpen,
  CreditCard,
  Printer,
  FileText,
  Plus,
  Save
} from 'lucide-react';
import { printReservationTicket, receiptDataFromReservation } from '../../utils/hotelReceipt';
import { NumericInput } from '../ui/NumericInput';
import { useReservations } from '../../hooks/useReservations';
import { useClients } from '../../hooks/useClients';
import { useRooms } from '../../hooks/useRooms';
import { toast } from 'react-hot-toast';
import AuthService from '../../services/authService';
import { HOTEL_BANK_ACCOUNTS, reservationService } from '../../services/reservation.service';
import { consumptionService } from '../../services/consumption.service';
import api from '../../lib/api';
import spaService from '../../services/spa.service';
import { escapeHtml } from '../../utils/thermalPrint';

interface ReservationListProps {
  reservations?: Reservation[];
  onEdit?: (reservation: Reservation) => void;
  onEncaisser?: (reservation: Reservation) => void;
  onCheckIn?: (reservation: Reservation) => void;
  onCancel?: (reservationId: number) => void;
  onDelete?: (reservationId: number) => void;
  onDataChange?: () => void;
  refreshTrigger?: number;
  paymentCancelledTrigger?: number;
  view?: 'active' | 'history';
}

const mealPlanLabels: Record<NonNullable<Reservation['formule_repas']>, string> = {
  SANS_PENSION: 'Petit-déjeuner non inclus',
  PETIT_DEJEUNER: 'Petit-déjeuner',
  BED_AND_BREAKFAST: 'Bed & Breakfast',
  BED_EN_LIT: 'Bed en lit',
  DEMI_PENSION: 'Demi-pension',
  PENSION_COMPLETE: 'Pension complète',
};
const decorationLabels: Record<NonNullable<Reservation['decoration_type']>, string> = {
  NUIT_DE_NOCES: 'Nuit de noces',
  ANNIVERSAIRE_MARIAGE: 'Anniversaire de mariage',
  SAINT_VALENTIN: 'Saint-Valentin',
  ANNIVERSAIRE: 'Anniversaire',
};
const HOTEL_STAY_TAX_PER_NIGHT = 5000;
const HOTEL_VAT_RATE = 0.2;
const localDateInputValue = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const reservationDateBounds = (reservations: Reservation[]) => {
  const arrivals = reservations.map((reservation) => String(reservation.date_arrivee).slice(0, 10)).filter(Boolean).sort();
  const departures = reservations.map((reservation) => String(reservation.date_depart).slice(0, 10)).filter(Boolean).sort();
  return { min: arrivals[arrivals.length - 1] || '', max: departures[0] || '' };
};
const isLetterDateInReservations = (date: string, reservations: Reservation[]) => Boolean(date) && reservations.every((reservation) => {
  const arrival = String(reservation.date_arrivee).slice(0, 10);
  const departure = String(reservation.date_depart).slice(0, 10);
  return date >= arrival && date <= departure;
});
const nightsBetween = (start: string, end: string) => {
  const startTime = Date.parse(`${String(start).slice(0, 10)}T00:00:00Z`);
  const endTime = Date.parse(`${String(end).slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(startTime) && Number.isFinite(endTime) ? Math.max(0, Math.round((endTime - startTime) / 86400000)) : 0;
};
const nextDateInputValue = (date: string) => {
  const value = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(value.getTime())) return '';
  value.setUTCDate(value.getUTCDate() + 1);
  return value.toISOString().slice(0, 10);
};
const previousDateInputValue = (date: string) => {
  const value = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(value.getTime())) return '';
  value.setUTCDate(value.getUTCDate() - 1);
  return value.toISOString().slice(0, 10);
};
const selectedStayNights = (reservation: Reservation, startDate: string, endDate: string) =>
  nightsBetween(
    startDate > String(reservation.date_arrivee).slice(0, 10) ? startDate : String(reservation.date_arrivee).slice(0, 10),
    endDate < String(reservation.date_depart).slice(0, 10) ? endDate : String(reservation.date_depart).slice(0, 10),
  );
const isLetterPeriodInReservations = (startDate: string, endDate: string, reservations: Reservation[]) =>
  Boolean(startDate && endDate && startDate < endDate) && reservations.every((reservation) =>
    startDate >= String(reservation.date_arrivee).slice(0, 10) && endDate <= String(reservation.date_depart).slice(0, 10),
  );

const numberBelowThousandInFrench = (value: number): string => {
  const units = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf'];
  const teens = ['dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf'];
  const tens = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante'];
  const underHundred = (n: number): string => {
    if (n < 10) return units[n];
    if (n < 20) return teens[n - 10];
    if (n < 70) {
      const ten = Math.floor(n / 10);
      const unit = n % 10;
      if (unit === 0) return tens[ten];
      if (unit === 1) return `${tens[ten]} et un`;
      return `${tens[ten]}-${units[unit]}`;
    }
    if (n < 80) return n === 71 ? 'soixante et onze' : `soixante-${teens[n - 70]}`;
    if (n === 80) return 'quatre-vingts';
    return `quatre-vingt-${n < 90 ? units[n - 80] : teens[n - 90]}`;
  };
  const hundreds = Math.floor(value / 100);
  const remainder = value % 100;
  const prefix = hundreds === 0 ? '' : hundreds === 1 ? 'cent' : `${units[hundreds]} cent${remainder === 0 ? 's' : ''}`;
  return [prefix, remainder ? underHundred(remainder) : ''].filter(Boolean).join(' ');
};

const amountInFrenchWords = (amount: number): string => {
  let value = Math.max(0, Math.round(Number(amount) || 0));
  if (value === 0) return 'zéro';
  const parts: string[] = [];
  const billions = Math.floor(value / 1_000_000_000);
  if (billions) { parts.push(`${numberBelowThousandInFrench(billions)} milliard${billions > 1 ? 's' : ''}`); value %= 1_000_000_000; }
  const millions = Math.floor(value / 1_000_000);
  if (millions) { parts.push(`${numberBelowThousandInFrench(millions)} million${millions > 1 ? 's' : ''}`); value %= 1_000_000; }
  const thousands = Math.floor(value / 1000);
  if (thousands) { parts.push(`${thousands === 1 ? '' : `${numberBelowThousandInFrench(thousands)} `}mille`); value %= 1000; }
  if (value) parts.push(numberBelowThousandInFrench(value));
  return parts.join(' ');
};

export const ReservationList: React.FC<ReservationListProps> = ({ onEdit, onEncaisser, onCheckIn, onDataChange, refreshTrigger, paymentCancelledTrigger, view = 'active' }) => {
  const {
    reservations,
    loading: reservationsLoading,
    error: reservationsError,
    stats,
    loadReservations,
    cancelReservation,
    deleteReservation
  } = useReservations();

  const { clients, loading: clientsLoading, loadClients } = useClients();
  const { rooms, loading: roomsLoading, loadRooms } = useRooms();
  const [users, setUsers] = useState<any[]>([]);
  const [historyReservations, setHistoryReservations] = useState<Reservation[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const [selectedStatus, setSelectedStatus] = useState<string>('TOUS');
  const [dateScope, setDateScope] = useState<'TODAY' | 'ALL'>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterFromDate, setFilterFromDate] = useState('');
  const [filterToDate, setFilterToDate] = useState('');
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [reservationToDelete, setReservationToDelete] = useState<Reservation | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [expandedGroupId, setExpandedGroupId] = useState<string | null>(null);
  const [groupEditDraft, setGroupEditDraft] = useState<Array<{ reservation: Reservation; room_id: number; date_arrivee: string; date_depart: string }> | null>(null);
  const [isSavingGroup, setIsSavingGroup] = useState(false);
  const [expandedPayments, setExpandedPayments] = useState<ReservationPayment[]>([]);
  const [paymentsLoading, setPaymentsLoading] = useState(false);
  const [enrichedReservations, setEnrichedReservations] = useState<Reservation[]>([]);
  const [checkedOutReservationIds, setCheckedOutReservationIds] = useState<Set<number>>(new Set());
  const [staysLoading, setStaysLoading] = useState(true);
  const [barSpendByReservation, setBarSpendByReservation] = useState<Record<number, number>>({});
  const [invoiceBeingEdited, setInvoiceBeingEdited] = useState<{ reservation: Reservation; invoice: any } | null>(null);
  const [invoiceEditPaymentModes, setInvoiceEditPaymentModes] = useState<Array<{ name: string; amount: number }>>([]);
  const [invoiceDraftItems, setInvoiceDraftItems] = useState<Array<{ description: string; quantite: number; prix_unitaire: number; is_minibar?: boolean }>>([]);
  const [invoiceMinibarConsumptions, setInvoiceMinibarConsumptions] = useState<Array<{ id: number; description: string }>>([]);
  const [invoiceLoading, setInvoiceLoading] = useState(false);
  const [invoiceSaving, setInvoiceSaving] = useState(false);
  const [printChoice, setPrintChoice] = useState<{ type: 'single'; reservation: Reservation } | { type: 'group'; reservations: Reservation[] } | null>(null);
  const [letterDateChoice, setLetterDateChoice] = useState<{ reservations: Reservation[]; date: string; periodMode: 'single' | 'range'; startDate: string; endDate: string; copies: number } | null>(null);
  const [mailTemplateChoice, setMailTemplateChoice] = useState<Reservation[] | null>(null);
  const [showVatTable, setShowVatTable] = useState(false);

  const openPrintChoice = (choice: NonNullable<typeof printChoice>) => {
    setShowVatTable(false);
    setPrintChoice(choice);
  };

  const confirmPrintChoice = () => {
    const choice = printChoice;
    if (!choice) return;
    setPrintChoice(null);
    if (choice.type === 'single') void handlePrintInvoice(choice.reservation, showVatTable);
    else handlePrintGroupInvoice(choice.reservations, showVatTable);
  };

  const handlePrintGroupInvoice = (visibleMembers: Reservation[], includeVatTable = false) => {
    const groupId = visibleMembers[0]?.reservation_group_id;
    const members = (groupId
      ? enrichedReservations.filter((reservation) => reservation.reservation_group_id === groupId)
      : visibleMembers).slice().sort((left, right) =>
      String(left.date_arrivee).localeCompare(String(right.date_arrivee))
      || String(left.room?.numero || '').localeCompare(String(right.room?.numero || ''), undefined, { numeric: true })
    );
    if (!members.length) return;

    const popup = window.open('', '_blank');
    if (!popup) {
      toast.error('Autorisez les fenêtres contextuelles pour imprimer la facture.');
      return;
    }
    const first = members[0];
    const companyName = first.client?.nom || (first as any).client_nom || `Client #${first.client_id}`;
    const address = first.client?.adresse || '';
    const total = members.reduce((sum, member) => sum + Number(member.montant_total || 0), 0);
    const totalNights = members.reduce((sum, member) => sum + Math.max(0, Math.ceil((new Date(member.date_depart).getTime() - new Date(member.date_arrivee).getTime()) / 86400000)), 0);
    const stayTax = Math.min(total, totalNights * HOTEL_STAY_TAX_PER_NIGHT);
    const taxableGross = Math.max(0, total - stayTax);
    const totalHt = Math.round(taxableGross / (1 + HOTEL_VAT_RATE));
    const vat = taxableGross - totalHt;
    const paid = members.reduce((sum, member) => sum + Number(member.montant_paye || 0), 0);
    const remaining = Math.max(0, total - paid);
    const lines = members.map((member) => {
      const roomNumber = member.room?.numero || (member as any).room_numero || String(member.room_id);
      const nights = Math.max(0, Math.ceil((new Date(member.date_depart).getTime() - new Date(member.date_arrivee).getTime()) / 86400000));
      return `<tr><td>Chambre ${escapeHtml(roomNumber)}</td><td>${escapeHtml(formatDate(member.date_arrivee))} – ${escapeHtml(formatDate(member.date_depart))}</td><td class="qty">${nights}</td><td class="amount">${Number(member.montant_total || 0).toLocaleString('fr-FR')} Ar</td></tr>`;
    }).join('');
    const reference = groupId ? `Groupe ${escapeHtml(groupId)}` : `Réservations ${members.map((member) => `#${member.id}`).join(', ')}`;

    popup.opener = null;
    popup.document.open();
    popup.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Facture d'ensemble</title>
      <style>@page{size:A4;margin:14mm}*{box-sizing:border-box}body{font:12px/1.5 Arial,sans-serif;color:#202833;margin:0}.top{height:4px;background:#b58a36;margin-bottom:20px}.head{display:flex;justify-content:space-between;border-bottom:1px solid #bbb;padding-bottom:14px}.brand{font-size:20px;font-weight:bold;color:#243447}.muted{color:#687483}.title{margin:24px 0 8px;color:#243447;font-size:22px}.client{padding:14px;background:#f2f4f6;border:1px solid #ccd2d8;margin:18px 0}.client strong{display:block;font-size:15px}.ref{font-size:11px;color:#687483;margin-top:4px}table{width:100%;border-collapse:collapse;margin-top:20px}th{background:#243447;color:white;text-align:left;font-size:10px;text-transform:uppercase;padding:10px}td{padding:11px 10px;border-bottom:1px solid #d9dee4}.qty{text-align:center}.amount{text-align:right;white-space:nowrap}.summary{margin:18px 0 0 auto;width:280px}.summary div{display:flex;justify-content:space-between;padding:6px 0}.total{border-top:2px solid #b58a36;font-size:16px;font-weight:bold;padding-top:10px!important}.footer{margin-top:40px;border-top:1px solid #bbb;padding-top:10px;text-align:center;color:#687483;font-size:10px}@media screen{body{max-width:210mm;margin:20px auto;padding:14mm;box-shadow:0 4px 24px #17212b22}}</style></head><body>
      <div class="top"></div><header class="head"><div><div class="brand">ROYAL PALACE · ANTSIRABE</div><div class="muted">Hébergement</div></div><div style="text-align:right">${escapeHtml(formatDate(new Date().toISOString()))}<div class="ref">${reference}</div></div></header>
      <h1 class="title">FACTURE D’ENSEMBLE</h1><section class="client"><span class="muted">Client / Société</span><strong>${escapeHtml(companyName)}</strong>${address ? `<span>${escapeHtml(address)}</span>` : ''}<div class="ref">${members.length} chambre(s)</div></section>
      <table><thead><tr><th>Chambre</th><th>Séjour</th><th class="qty">Nuits</th><th style="text-align:right">Montant</th></tr></thead><tbody>${lines}</tbody></table>
      <section class="summary">${includeVatTable ? `<div><span>TOTAL HT</span><strong>${totalHt.toLocaleString('fr-FR')} Ar</strong></div><div><span>TAXE DE SÉJOUR (TH)</span><strong>${stayTax.toLocaleString('fr-FR')} Ar</strong></div><div><span>TVA 20 %</span><strong>${vat.toLocaleString('fr-FR')} Ar</strong></div><div><span>TOTAL TTC</span><strong>${total.toLocaleString('fr-FR')} Ar</strong></div>` : `<div><span>Total</span><strong>${total.toLocaleString('fr-FR')} Ar</strong></div>`}<div><span>Déjà payé</span><strong>${paid.toLocaleString('fr-FR')} Ar</strong></div><div class="total"><span>Reste à payer</span><span>${remaining.toLocaleString('fr-FR')} Ar</span></div></section>
      <footer class="footer">Facture consolidée des réservations du groupe · Royal Palace · Antsirabe</footer></body></html>`);
    popup.document.close();
    popup.focus();
    window.setTimeout(() => popup.print(), 250);
  };

  const handlePrintInvoiceLetter = async (selectedReservations: Reservation[], issueDate?: string, periodStart?: string, periodEnd?: string, copies = 1) => {
    const isCompanyClient = selectedReservations.some((reservation) =>
      ['SOCIETE', 'TOUR_OPERATEUR'].includes(String(reservation.client_type_client || reservation.client?.type_client || '').toUpperCase())
    );
    if (isCompanyClient && !issueDate) {
      const { min, max } = reservationDateBounds(selectedReservations);
      const today = localDateInputValue(new Date());
      const defaultDate = min && max && min <= max ? (today < min ? min : today > max ? max : today) : today;
      setLetterDateChoice({ reservations: selectedReservations, date: defaultDate, periodMode: 'range', startDate: min, endDate: max, copies: 1 });
      return;
    }
    const popup = window.open('', '_blank');
    if (!popup) {
      toast.error('Autorisez les fenêtres contextuelles pour exporter la lettre en PDF.');
      return;
    }
    popup.opener = null;
    popup.document.write('<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Lettre de factures</title></head><body>Préparation de la lettre…</body></html>');
    try {
      const records = await Promise.all(selectedReservations.map(async (reservation) => {
        const [invoices, detailed] = await Promise.all([
          reservationService.getHotelInvoices(reservation.id).catch(() => []),
          reservationService.getReservationById(reservation.id).catch(() => reservation),
        ]);
        const invoice = Array.isArray(invoices)
          ? invoices.find((item: any) => item.invoice_type === (reservation.statut === 'TERMINEE' ? 'FINALE' : 'PROFORMA')) || invoices[0]
          : invoices;
        const client = (detailed.client || reservation.client) as any;
        const occupants = (detailed.occupants || reservation.occupants || [])
          .map((occupant) => [occupant.prenom, occupant.nom].filter(Boolean).join(' ').trim()).filter(Boolean);
        const name = occupants.join(', ') || [client?.prenom, client?.nom].filter(Boolean).join(' ') || (detailed as any).client_nom || `Client #${reservation.client_id}`;
        const fullAmount = Number(invoice?.montant_total ?? reservation.montant_total ?? 0);
        const totalNights = nightsBetween(reservation.date_arrivee, reservation.date_depart);
        const coveredNights = periodStart && periodEnd ? selectedStayNights(reservation, periodStart, periodEnd) : totalNights;
        const amount = totalNights > 0 ? Math.round((fullAmount * coveredNights / totalNights) * 100) / 100 : fullAmount;
        return { reservation, invoice, client, name, amount };
      }));
      const first = records[0];
      if (!first) throw new Error('Aucune réservation sélectionnée.');
      const companyName = first.client?.nom_societe || first.client?.nom || first.name;
      const address = first.client?.adresse || '';
      const invoiceNumbers = records.map(({ invoice, reservation }) => invoice?.numero || `#${reservation.id}`);
      const invoiceText = invoiceNumbers.map((number) => `N° ${escapeHtml(number)}`).join(', ');
      const selectedTotal = records.reduce((sum, record) => sum + record.amount, 0);
      const today = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).format(issueDate ? new Date(`${issueDate}T12:00:00`) : new Date());
      const rows = records.map(({ name, invoice, reservation, amount }) => `<tr><td>${escapeHtml(name)}</td><td>${escapeHtml(invoice?.numero || `#${reservation.id}`)}</td><td>${periodStart && periodEnd && nightsBetween(periodStart, periodEnd) === 1 ? `${escapeHtml(formatDate(periodStart))} (1 nuitée)` : `${escapeHtml(formatDate(periodStart || reservation.date_arrivee))} – ${escapeHtml(formatDate(periodEnd || reservation.date_depart))}`}</td><td>${amount.toLocaleString('fr-FR')} Ariary</td></tr>`).join('');
      const periodLabel = periodStart && periodEnd && nightsBetween(periodStart, periodEnd) === 1
        ? `${formatDate(periodStart)} (1 nuitée)`
        : `du ${formatDate(periodStart || records[0].reservation.date_arrivee)} au ${formatDate(periodEnd || records[0].reservation.date_depart)}`;
      const copiesHtml = Array.from({ length: Math.max(1, Math.min(3, copies)) }, (_, index) => `<section class="letter"><div class="copy">Exemplaire ${index + 1}/${Math.max(1, Math.min(3, copies))}</div><img class="logo" src="/logo_n.png" alt="Royal Palace"><div class="sender"><strong>LE ROYAL PALACE</strong><br>Lot 512 C 61 Tsarasaotra<br>Route d’Ambositra Tsarasaotra<br>N° Stat : 55101 12 2011 0 00244<br>NIF : 4000133786</div><div class="recipient">Antsirabe, le ${escapeHtml(today)}<br><br><strong>${escapeHtml(companyName)}</strong>${address ? `<br>${escapeHtml(address)}` : ''}</div><p class="subject"><strong>Objet : Factures</strong></p><p>Madame, Monsieur,</p><p>Nous avons le plaisir de vous transmettre, en pièce jointe, ${records.length > 1 ? `les factures ${invoiceText}` : `la facture n° ${escapeHtml(invoiceNumbers[0])}`}, relative${records.length > 1 ? 's' : ''} au séjour${records.length > 1 ? 's' : ''} de ${records.length > 1 ? 'vos missionnaires' : 'votre client'} dans notre établissement.</p><p>Période concernée : ${escapeHtml(periodLabel)}. Le montant indiqué est calculé au prorata des nuitées de cette période.</p><p>Vous trouverez ci-dessous les détails correspondants.</p><table class="details"><thead><tr><th>NOM</th><th>N° Facture</th><th>Période</th><th>Montant de la période</th></tr></thead><tbody>${rows}<tr class="total"><td colspan="3">TOTAL DE LA PÉRIODE</td><td>${selectedTotal.toLocaleString('fr-FR')} Ariary</td></tr></tbody></table><div class="closing"><p>Nous restons à votre disposition pour toute information complémentaire.</p><p>Veuillez agréer, Madame, Monsieur, l’expression de nos salutations distinguées.</p><div class="signature">Candy VOLAMIRANA</div></div></section>`).join('<div class="page-break"></div>');
      popup.document.open();
      popup.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Lettre de factures — ${escapeHtml(companyName)}</title>
        <style>@page{size:A4;margin:22mm 20mm}*{box-sizing:border-box}body{font:12px/1.55 Arial,sans-serif;color:#111;margin:0}.letter{min-height:253mm;display:flex;flex-direction:column;page-break-after:always;break-after:page}.letter:last-child{page-break-after:auto;break-after:auto}.logo{width:135px;height:auto;object-fit:contain;margin:0 0 20px}.sender{margin-bottom:18px}.recipient{text-align:right;margin:0 0 22px}.subject{margin:0 0 20px}.subject strong{color:#12233c}p{margin:0 0 15px}.details{margin:18px 0 28px;width:100%;border-collapse:collapse;font-size:11px}th,td{border:1px solid #222;padding:7px 8px;text-align:left}th{font-weight:normal}td:last-child{white-space:nowrap}.closing{margin-top:auto}.signature{text-align:center;margin:16px 0 0 40%;font-weight:bold}.copy{text-align:right;color:#666;font-size:10px;margin-bottom:8px}.print{position:fixed;right:12px;top:12px;padding:9px 14px;background:#927020;color:white;border:0;border-radius:6px;cursor:pointer}@media print{.print{display:none}.page-break{display:none}}</style></head><body>
        <button class="print" onclick="window.print()">Exporter en PDF</button>${copiesHtml}
        <script>window.addEventListener('load',()=>setTimeout(()=>window.print(),350));</script></body></html>`);
      popup.document.close();
    } catch (error) {
      popup.close();
      toast.error(error instanceof Error ? error.message : 'Impossible de préparer la lettre');
    }
  };

  const handlePrintInvoice = async (reservation: Reservation, includeVatTable = false) => {
    const popup = window.open('', '_blank');
    if (!popup) {
      toast.error('Autorisez les fenêtres contextuelles pour imprimer la facture.');
      return;
    }
    popup.opener = null;
    popup.document.write('<!doctype html><html><head><title>Facture</title></head><body>Chargement de la facture…</body></html>');
    try {
      const [invoices, detailedReservation, reservationPayments] = await Promise.all([
        reservationService.getHotelInvoices(reservation.id),
        reservationService.getReservationById(reservation.id).catch(() => reservation),
        reservationService.getReservationPayments(reservation.id).catch(() => []),
      ]);
      const invoice = Array.isArray(invoices)
        ? invoices.find((item: any) => item.invoice_type === (reservation.statut === 'TERMINEE' ? 'FINALE' : 'PROFORMA')) || invoices[0]
        : invoices;
      if (!invoice) throw new Error('Facture introuvable');
      if (!popup) throw new Error('La fenêtre d’impression a été bloquée');
      const rows = (invoice.items || []).map((item: any) =>
        `<tr><td>${escapeHtml(item.description || '')} × ${Number(item.quantite || 1)}</td><td>${Number(item.montant || 0).toLocaleString('fr-FR')} Ar</td></tr>`
      ).join('');
      popup.document.write(`<html><head><meta charset="utf-8"><title>${escapeHtml(invoice.numero || 'Facture')}</title><style>body{font-family:Arial;padding:24px}table{width:100%;border-collapse:collapse}td{padding:8px;border-bottom:1px solid #ddd}.total{font-weight:bold;font-size:18px}</style></head><body><h1>${invoice.invoice_type === 'FINALE' ? 'Facture finale' : 'Facture proforma'}</h1><p>N° ${escapeHtml(invoice.numero || '')}</p><table>${rows}</table><p class="total">Total : ${Number(invoice.montant_total || 0).toLocaleString('fr-FR')} Ar</p><p>Statut : ${escapeHtml(invoice.statut || '')}</p></body></html>`);
      const reservationClient = (detailedReservation.client || reservation.client) as any;
      const clientName = [reservationClient?.prenom, reservationClient?.nom].filter(Boolean).join(' ')
        || (detailedReservation as any).client_nom || (reservation as any).client_nom || `Client #${reservation.client_id}`;
      const clientDisplayName = reservationClient?.nom_societe || (detailedReservation as any).client_nom_societe || clientName;
      const clientFiscalDetails = [
        ['NIF', reservationClient?.nif || (detailedReservation as any).client_nif],
        ['STAT', reservationClient?.stat || (detailedReservation as any).client_stat],
        ['RCS', reservationClient?.rcs || (detailedReservation as any).client_rcs],
      ].filter(([, value]) => String(value || '').trim());
      const clientFiscalLine = clientFiscalDetails.length
        ? `<br><span class="client-fiscal">${clientFiscalDetails.map(([label, value]) => `<span>${label} : ${escapeHtml(value)}</span>`).join('<br>')}</span>`
        : '';
      const clientAddress = reservationClient?.adresse || '';
      const isCompanyClient = ['SOCIETE', 'TOUR_OPERATEUR', 'ONG', 'PNUD', 'OMS', 'OIT'].includes(String(reservationClient?.type_client || (detailedReservation as any).client_type_client || '').toUpperCase());
      const occupantNames = (detailedReservation.occupants || reservation.occupants || [])
        .map((occupant) => [occupant.prenom, occupant.nom].filter(Boolean).join(' ').trim())
        .filter(Boolean);
      const occupantLine = isCompanyClient && occupantNames.length
        ? `<br><span class="label">Occupant${occupantNames.length > 1 ? 's' : ''}</span><strong>${occupantNames.map(escapeHtml).join('<br>')}</strong>`
        : '';
      const roomTypeName = detailedReservation.room?.room_type?.nom || reservation.room?.room_type?.nom
        || rooms.find((room) => room.id === reservation.room_id)?.room_type?.nom || 'Standard';
      const roomNumber = detailedReservation.room?.numero || reservation.room?.numero || (detailedReservation as any).room_numero || (reservation as any).room_numero
        || rooms.find((room) => room.id === reservation.room_id)?.numero || String(reservation.room_id || '');
      const mealPlan = detailedReservation.formule_repas || (detailedReservation.pdj_inclus ? 'PETIT_DEJEUNER' : 'SANS_PENSION');
      const continentalBreakfast = mealPlan !== 'SANS_PENSION' && (detailedReservation.pdj_inclus || Number(detailedReservation.pdj_tarif || 0) > 0)
        ? `<tr class="included-item"><td>Petit-déjeuner continental${detailedReservation.pdj_article_nom ? ` — ${escapeHtml(detailedReservation.pdj_article_nom)}` : ''} (inclus)</td><td class="qty">1</td><td class="unit">Inclus</td><td>Inclus</td></tr>`
        : '';
      const nights = Math.max(0, Math.ceil((new Date(reservation.date_depart).getTime() - new Date(reservation.date_arrivee).getTime()) / 86400000));
      const paymentModes: Record<string, string> = {
        ESPECES: 'Espèces', TPE: 'TPE', MVOLA: 'MVola', ORANGE_MONEY: 'Orange Money',
        CARTE: 'Carte bancaire', VIREMENT: 'Virement', CREDIT: 'Crédit', GRATUIT: 'Gratuit',
      };
      const paymentTotals = new Map<string, number>();
      reservationPayments.forEach((payment) => {
        const modes = payment.details?.modes_paiement;
        if (modes?.length) {
          modes.forEach((mode) => {
            const key = String(mode.moyen_paiement || '').toUpperCase();
            if (key) paymentTotals.set(key, (paymentTotals.get(key) || 0) + Number(mode.montant || 0));
          });
        } else if (payment.moyen_paiement) {
          const key = payment.moyen_paiement.toUpperCase();
          paymentTotals.set(key, (paymentTotals.get(key) || 0) + Number(payment.montant_encaisse ?? payment.montant ?? 0));
        }
      });
      const paymentMode = paymentTotals.size
        ? [...paymentTotals.entries()].map(([key, amount]) => `${paymentModes[key] || key.replace(/_/g, ' ')} (${amount.toLocaleString('fr-FR')} Ar)`).join(' · ')
        : paymentModes[String(detailedReservation.moyen_paiement || reservation.moyen_paiement || '').toUpperCase()]
          || detailedReservation.moyen_paiement || reservation.moyen_paiement || 'À préciser';
      const totalAmount = Number(invoice.montant_total || 0);
      const stayTax = Math.min(totalAmount, nights * HOTEL_STAY_TAX_PER_NIGHT);
      const taxableGross = Math.max(0, totalAmount - stayTax);
      const totalHt = Math.round(taxableGross / (1 + HOTEL_VAT_RATE));
      const vat = taxableGross - totalHt;
      const vatSummary = includeVatTable
        ? `<table class="vat-table"><tbody><tr><td>TOTAL HT</td><td>${totalHt.toLocaleString('fr-FR')} Ar</td></tr><tr><td>TAXE DE SÉJOUR (TH)</td><td>${stayTax.toLocaleString('fr-FR')} Ar</td></tr><tr><td>TVA 20 %</td><td>${vat.toLocaleString('fr-FR')} Ar</td></tr><tr class="vat-total"><td>TOTAL TTC</td><td>${totalAmount.toLocaleString('fr-FR')} Ar</td></tr></tbody></table>`
        : `<div class="total"><span>TOTAL À PAYER</span><strong>${totalAmount.toLocaleString('fr-FR')} Ar</strong></div>`;
      const issuedDate = formatDate(invoice.issued_at || invoice.created_at || reservation.created_at || new Date().toISOString());
      popup.document.open();
      popup.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${escapeHtml(invoice.numero || 'Facture')}</title>
        <style>
          @page{size:A4;margin:12mm}*{box-sizing:border-box}body{min-height:273mm;margin:0;display:flex;flex-direction:column;color:#202833;font:12px/1.45 Arial,Helvetica,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
          .top-rule{height:4px;background:#b58a36;margin:0 0 18px}.letterhead{display:grid;grid-template-columns:40% 60%;align-items:center;gap:12px;padding-bottom:14px;border-bottom:1px solid #b9c0c8}
          .logo{width:100%;max-width:245px;height:auto;object-fit:contain}.address{font-size:10.5px;line-height:1.55}.address strong{font-size:11px;color:#243447}
          .title-row{display:grid;grid-template-columns:1fr 1.25fr .8fr;align-items:center;gap:12px;margin:20px 0 12px}.title{font-size:20px;letter-spacing:.08em;color:#243447;margin:0}.invoice-no{text-align:right;font-size:12px}.title-client{font-size:11px;line-height:1.4}.title-client strong{display:block;color:#202833;font-size:12px}.title-client .client-fiscal{display:block}
          .meta{display:grid;grid-template-columns:1fr 1fr 1fr;border:1px solid #aab2bc;background:#f2f4f6;margin:12px 0 20px}.meta-cell{padding:10px 12px;border-right:1px solid #c6ccd3;min-height:58px}.meta-cell:last-child{border-right:0}.label{display:block;color:#687483;font-size:9px;text-transform:uppercase;letter-spacing:.08em;margin-bottom:4px}.meta strong{font-size:12px}
          .client-fiscal{display:inline-block;margin-top:3px;color:#536170;font-size:10px;line-height:1.5}
          .stay{display:flex;flex-wrap:wrap;gap:12px 24px;margin:0 0 18px}.stay span{color:#536170}.stay strong{color:#202833}
          table{width:100%;border-collapse:collapse}thead{display:table-header-group}th{padding:9px 8px;text-align:left;background:#243447;color:white;text-transform:uppercase;letter-spacing:.06em;font-size:9px}th:last-child,td:last-child{text-align:right}td{padding:10px 8px;border-bottom:1px solid #d9dee4}tbody tr:nth-child(even){background:#f7f8fa}.qty,.unit{text-align:center!important}.unit{white-space:nowrap}
          .total-wrap{display:flex;justify-content:flex-end;margin:15px 0 28px}.total{min-width:250px;border-top:2px solid #b58a36;padding:10px 0;display:flex;justify-content:space-between;align-items:baseline;font-size:12px}.total strong{font-size:18px;color:#243447}
          .vat-table{width:290px;margin:15px 0 28px auto;border-collapse:collapse;font-size:11px}.vat-table td{padding:5px 8px;border:1px solid #c6ccd3}.vat-table td:last-child{text-align:right;white-space:nowrap}.vat-total{font-weight:bold;background:#f2f4f6}
          .sign{margin-top:24px;text-align:right;color:#65717e;font-size:10px}
          .footer{margin-top:auto;border-top:1px solid #b9c0c8;padding-top:7px;color:#536170;font-size:8.5px;line-height:1.45}.footer-summary{margin-bottom:7px;line-height:1.55}.footer-summary strong{font-style:italic;color:#243447}.footer-legal{text-align:center;border-top:1px solid #d8dde3;padding-top:5px}.footer-legal strong{color:#243447;letter-spacing:.04em}
          @media screen{body{max-width:210mm;min-height:273mm;margin:18px auto;padding:12mm;box-shadow:0 4px 24px #17212b22}}
        </style></head><body><div class="top-rule"></div>
        <header class="letterhead"><img class="logo" src="/logo_n.png" alt="Royal Palace Antsirabe"><div class="address"><strong>Lot 512 C 61 Tsarasaotra, Antsirabe 110</strong><br>CIF 0046292 / DGI-M du 09/05/2025<br>NIF 4000133786<br>STAT 55101 12 2011 0 00244<br>Tél. 034 49 040 40 / 020 44 490 40<br>Mail : royalpalace.resa@moov.mg</div></header>
        <div class="title-row"><h1 class="title">${invoice.invoice_type === 'FINALE' ? 'FACTURE' : 'FACTURE PROFORMA'}</h1><div class="title-client"><span class="label">Client</span><strong>${escapeHtml(clientDisplayName)}</strong>${clientFiscalLine}${occupantLine}${clientAddress ? `<br>${escapeHtml(clientAddress)}` : ''}</div><div class="invoice-no"><strong>N° ${escapeHtml(invoice.numero || '')}</strong><br>${escapeHtml(issuedDate)}</div></div>
        <section class="meta"><div class="meta-cell"><span class="label">Type de chambre</span><strong>${escapeHtml(roomTypeName)}</strong></div><div class="meta-cell"><span class="label">Numéro de chambre</span><strong>${escapeHtml(roomNumber)}</strong></div><div class="meta-cell"><span class="label">Date de facture</span><strong>${escapeHtml(issuedDate)}</strong></div></section>
        <div class="stay"><span>Date arrivée : <strong>${escapeHtml(formatDate(reservation.date_arrivee))}</strong></span><span>Date départ : <strong>${escapeHtml(formatDate(reservation.date_depart))}</strong></span><span>Nuits : <strong>${nights}</strong></span></div>
        <table><thead><tr><th>Désignation</th><th class="qty">Qté</th><th class="unit">Prix unitaire</th><th>Total</th></tr></thead><tbody>${(invoice.items || []).map((item: any) => `<tr><td>${escapeHtml(item.description || '')}</td><td class="qty">${Number(item.quantite || 1)}</td><td class="unit">${Number(item.prix_unitaire || 0).toLocaleString('fr-FR')} Ar</td><td>${Number(item.montant || 0).toLocaleString('fr-FR')} Ar</td></tr>`).join('')}${continentalBreakfast}</tbody></table>
        <div class="total-wrap">${vatSummary}</div>
        <div class="sign">${escapeHtml(issuedDate)}<br>La Direction</div>
        <footer class="footer"><div class="footer-summary">Arrêté la présente facture à la somme de : <strong>${amountInFrenchWords(totalAmount)} Ariary</strong><br>Échéance : 1 mois après réception de la facture<br>Mode de paiement : ${escapeHtml(paymentMode)}</div><div class="footer-legal"><strong>Service et taxes compris · ROYAL PALACE · ANTSIRABE</strong><br>CIF 0046292 / DGI-M du 09/05/2025 · NIF 4000133786 · STAT 55101 12 2011 0 00244</div></footer>
        </body></html>`);
      popup.document.close();
      popup.focus();
      window.setTimeout(() => popup.print(), 250);
    } catch (error) {
      popup.close();
      toast.error(error instanceof Error ? error.message : 'Impossible d’imprimer la facture');
    }
  };

  const handleEditInvoice = async (reservation: Reservation) => {
    setInvoiceLoading(true);
    try {
      const [invoices, payments, minibarResponse] = await Promise.all([
        reservationService.getHotelInvoices(reservation.id),
        reservationService.getReservationPayments(reservation.id).catch(() => []),
        consumptionService.getByRoom(reservation.room_id).catch(() => ({ data: [] })),
      ]);
      const invoice = Array.isArray(invoices)
        ? invoices.find((item: any) => item.invoice_type === 'PROFORMA')
        : invoices?.invoice_type === 'PROFORMA' ? invoices : null;
      if (!invoice || Number(invoice.editable) !== 1) {
        toast.error('Cette facture n’est plus modifiable.');
        return;
      }
      const draftItems = (invoice.items || []).map((item: any) => ({
        description: item.description || '',
        quantite: Number(item.quantite || 1),
        prix_unitaire: Number(item.prix_unitaire || 0),
        is_minibar: /mini[\s-]?bar/i.test(String(item.description || '')),
      }));
      const minibarRows = Array.isArray(minibarResponse) ? minibarResponse : minibarResponse?.data || [];
      const stayStart = String(reservation.date_arrivee || '').slice(0, 10);
      const stayEnd = String(reservation.date_depart || '').slice(0, 10);
      const billableMinibar = minibarRows.filter((item: any) => {
        const consumedDate = String(item.consumed_at || item.created_at || '').slice(0, 10);
        return Number(item.client_id) === Number(reservation.client_id)
          && !item.facturee
          && consumedDate >= stayStart
          && consumedDate <= stayEnd;
      });
      const roomNumber = reservation.room?.numero || rooms.find((room) => room.id === reservation.room_id)?.numero || `#${reservation.room_id}`;
      const minibarInvoiceItems = billableMinibar.map((item: any) => ({
        description: `Mini-bar chambre ${roomNumber} · article #${item.product_id}`,
        quantite: Number(item.quantite || 1),
        prix_unitaire: Number(item.prix_unitaire || 0),
        is_minibar: true,
      }));
      setInvoiceDraftItems([...draftItems, ...minibarInvoiceItems]);
      setInvoiceMinibarConsumptions(billableMinibar.map((item: any) => ({
        id: Number(item.id),
        description: `Mini-bar chambre ${roomNumber} · article #${item.product_id}`,
      })).filter((item: { id: number }) => Number.isFinite(item.id)));
      const paymentLabels: Record<string, string> = {
        ESPECES: 'Espèces', TPE: 'TPE', MVOLA: 'MVola', ORANGE_MONEY: 'Orange Money',
        CARTE: 'Carte bancaire', VIREMENT: 'Virement', CREDIT: 'Crédit', GRATUIT: 'Gratuit',
      };
      const paymentTotals = new Map<string, number>();
      payments.forEach((payment) => {
        const modes = payment.details?.modes_paiement;
        if (modes?.length) {
          modes.forEach((mode) => {
            const key = String(mode.moyen_paiement || '').toUpperCase();
            if (key) paymentTotals.set(key, (paymentTotals.get(key) || 0) + Number(mode.montant || 0));
          });
        } else if (payment.moyen_paiement) {
          const key = payment.moyen_paiement.toUpperCase();
          paymentTotals.set(key, (paymentTotals.get(key) || 0) + Number(payment.montant_encaisse ?? payment.montant ?? 0));
        }
      });
      if (paymentTotals.size === 0 && reservation.moyen_paiement) {
        const key = reservation.moyen_paiement.toUpperCase();
        paymentTotals.set(key, 0);
      }
      setInvoiceEditPaymentModes([...paymentTotals.entries()].map(([key, amount]) => ({
        name: paymentLabels[key] || key.replace(/_/g, ' '),
        amount,
      })));
      setInvoiceBeingEdited({ reservation, invoice });
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Impossible de charger la facture.');
    } finally {
      setInvoiceLoading(false);
    }
  };

  const handleSaveInvoice = async () => {
    if (!invoiceBeingEdited || invoiceSaving) return;
    if (!invoiceDraftItems.length || invoiceDraftItems.some((item) => !item.description.trim() || item.quantite <= 0 || item.prix_unitaire < 0)) {
      toast.error('Vérifiez la description, la quantité et le prix de chaque ligne.');
      return;
    }
    setInvoiceSaving(true);
    try {
      const roomNumber = invoiceBeingEdited.reservation.room?.numero || rooms.find((room) => room.id === invoiceBeingEdited.reservation.room_id)?.numero || `#${invoiceBeingEdited.reservation.room_id}`;
      const itemsToSave = invoiceDraftItems.map((item) => ({
        description: item.is_minibar && !/mini[\s-]?bar/i.test(item.description)
          ? `Mini-bar chambre ${roomNumber} · ${item.description.trim()}`
          : item.description.trim(),
        quantite: item.quantite,
        prix_unitaire: item.prix_unitaire,
      }));
      await reservationService.updateHotelInvoice(invoiceBeingEdited.reservation.id, invoiceBeingEdited.invoice.id, itemsToSave);
      const remainingDescriptions = new Map<string, number>();
      invoiceDraftItems.forEach((item) => remainingDescriptions.set(item.description, (remainingDescriptions.get(item.description) || 0) + 1));
      const consumptionIdsToBill = invoiceMinibarConsumptions.filter(({ description }) => {
        const count = remainingDescriptions.get(description) || 0;
        if (count <= 0) return false;
        remainingDescriptions.set(description, count - 1);
        return true;
      }).map(({ id }) => id);
      await Promise.allSettled(consumptionIdsToBill.map((id) => consumptionService.markAsBilled(id)));
      setInvoiceBeingEdited(null);
      setInvoiceMinibarConsumptions([]);
      await loadReservations();
      toast.success('Facture mise à jour.');
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Impossible de modifier la facture.');
    } finally {
      setInvoiceSaving(false);
    }
  };
  const [spaSpendByReservation, setSpaSpendByReservation] = useState<Record<number, number>>({});
  const [historyFromDate, setHistoryFromDate] = useState('');
  const [historyToDate, setHistoryToDate] = useState('');
  const [userSearchTerm, setUserSearchTerm] = useState('');
  const currentRole = String(AuthService.getCurrentUser()?.role || '').toLowerCase();
  const isAdmin = currentRole === 'admin';
  const isDirection = ['admin', 'manager'].includes(currentRole);

  const loadHistoryReservations = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const response = await api.get('/api/hebergement/reservations/history', { params: { limit: 1000 } });
      const payload = response.data?.data ?? response.data;
      setHistoryReservations(Array.isArray(payload) ? payload : []);
    } catch (error: any) {
      setHistoryReservations([]);
      toast.error(error?.response?.data?.message || "Impossible de charger l'historique des réservations.");
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (expandedId === null) {
      setExpandedPayments([]);
      return;
    }
    let cancelled = false;
    setPaymentsLoading(true);
    reservationService.getReservationPayments(expandedId)
      .then((rows) => { if (!cancelled) setExpandedPayments(rows); })
      .catch(() => { if (!cancelled) setExpandedPayments([]); })
      .finally(() => { if (!cancelled) setPaymentsLoading(false); });
    return () => { cancelled = true; };
  }, [expandedId]);

  // ?? État local pour stocker les IDs des réservations déjà encaissées
  const [encaissedIds, setEncaissedIds] = useState<number[]>([]);

  // Charger toutes les données
  useEffect(() => {
    const loadAllData = async () => {
      await Promise.all([view === 'history' ? loadHistoryReservations() : loadReservations(), loadClients(), loadRooms()]);
      // Load users for history filtering
      try {
        const response = await api.get('/api/hebergement/users');
        setUsers(response.data.data || []);
      } catch (err) {
        console.warn('Failed to load users:', err);
        setUsers([]);
      }
    };
    loadAllData();
  }, [view, loadHistoryReservations, loadReservations, loadClients, loadRooms]);

  useEffect(() => {
    if (refreshTrigger !== undefined) {
      if (view === 'history') void loadHistoryReservations();
      else void loadReservations();
    }
  }, [view, loadHistoryReservations, loadReservations, refreshTrigger]);

  useEffect(() => {
    let cancelled = false;
    setStaysLoading(true);
    reservationService.getStays()
      .then((stays) => {
        if (!cancelled) {
          setCheckedOutReservationIds(new Set(
            stays.filter((stay) => stay.checkout_at).map((stay) => stay.reservation_id)
          ));
        }
      })
      .catch((error) => {
        if (!cancelled) {
          console.error('Erreur lors du chargement des séjours:', error);
          toast.error('Impossible de vérifier les check-out des réservations.');
        }
      })
      .finally(() => {
        if (!cancelled) setStaysLoading(false);
      });
    return () => { cancelled = true; };
  }, [refreshTrigger]);

  // Clear encaissedIds when payment is cancelled
  useEffect(() => {
    if (paymentCancelledTrigger !== undefined) {
      setEncaissedIds([]);
    }
  }, [paymentCancelledTrigger]);

  useEffect(() => {
    let isMounted = true;

    const loadBarSpendByReservation = async () => {
      try {
        const response = await api.get('/api/bar/orders');
        const orders = Array.isArray(response?.data?.data)
          ? response.data.data
          : Array.isArray(response?.data)
            ? response.data
            : [];

        const totals: Record<number, number> = {};

        for (const order of orders) {
          const amount = Number(order?.total ?? 0);
          if (!Number.isFinite(amount) || amount <= 0) continue;

          const reservationId = Number(order?.hotel_reservation_id ?? 0);
          const roomId = Number(order?.room_id ?? 0);

          if (reservationId > 0) {
            totals[reservationId] = (totals[reservationId] || 0) + amount;
          } else if (roomId > 0) {
            totals[roomId] = (totals[roomId] || 0) + amount;
          }
        }

        if (isMounted) {
          setBarSpendByReservation(totals);
        }
      } catch (error) {
        if (isMounted) {
          setBarSpendByReservation({});
        }
      }
    };

    void loadBarSpendByReservation();

    // Ventes piscine (module SPA) portées sur la note de chambre.
    spaService.getRoomCharges()
      .then((rows) => { if (isMounted) setSpaSpendByReservation(Object.fromEntries(rows.map((row) => [row.hotelReservationId, row.total]))); })
      .catch(() => { if (isMounted) setSpaSpendByReservation({}); });

    return () => {
      isMounted = false;
    };
  }, [reservations]);

  // Enrichir les réservations
  const displayedReservations = view === 'history' ? historyReservations : reservations;
  useEffect(() => {
    if (displayedReservations.length > 0 && clients.length > 0 && rooms.length > 0) {
      const enriched = displayedReservations.map(res => ({
        ...res,
        client: clients.find(c => c.id === res.client_id) || { nom: (res as any).client_nom, prenom: (res as any).client_prenom },
        room: rooms.find(r => r.id === res.room_id) || { numero: (res as any).room_numero },
      }));
      setEnrichedReservations(enriched);
    } else {
      setEnrichedReservations(displayedReservations);
    }
  }, [displayedReservations, clients, rooms]);

  // Filtrer
  const filteredReservations = enrichedReservations.filter(res => {
    const searchLower = searchTerm.toLowerCase();
    const matchesSearch =
      res.client?.nom?.toLowerCase().includes(searchLower) ||
      res.client?.prenom?.toLowerCase().includes(searchLower) ||
      res.room?.numero?.includes(searchTerm);

    // Filter by tab (active vs history)
    const matchesTab = view === 'active'
      ? !['ANNULEE', 'NO_SHOW'].includes(res.statut) && !checkedOutReservationIds.has(res.id)
      : true;

    // Custom status filtering based on user's requirements
    let matchesStatus = true;
    if (selectedStatus === 'TOUS') {
      matchesStatus = true;
    } else if (selectedStatus === 'CHECKED_IN') {
      matchesStatus = res.statut === 'CHECKED_IN';
    } else if (selectedStatus === 'ARRIVAL') {
      // Upcoming reservations: date_arrivee >= today, not checked in yet
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const arrivalDate = new Date(res.date_arrivee);
      arrivalDate.setHours(0, 0, 0, 0);
      matchesStatus = res.statut === 'CONFIRMEE' && arrivalDate >= today;
    } else if (selectedStatus === 'DEPARTURE') {
      // Completed reservations: based on checkout date (date_depart)
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const departureDate = new Date(res.date_depart);
      departureDate.setHours(0, 0, 0, 0);
      matchesStatus = res.statut === 'TERMINEE' && departureDate <= today;
    } else {
      matchesStatus = res.statut === selectedStatus;
    }

    // Filter by date range
    let matchesDateRange = true;
    if (filterFromDate) {
      matchesDateRange = matchesDateRange && new Date(res.date_arrivee) >= new Date(filterFromDate);
    }
    if (filterToDate) {
      matchesDateRange = matchesDateRange && new Date(res.date_depart) <= new Date(filterToDate);
    }

    const today = new Date();
    const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const matchesToday = dateScope === 'ALL'
      || (String(res.date_arrivee).slice(0, 10) <= todayKey && String(res.date_depart).slice(0, 10) >= todayKey);

    // Filter by date range in history tab (for user search)
    let matchesHistoryDateRange = true;
    if (view === 'history') {
      if (historyFromDate) {
        matchesHistoryDateRange = matchesHistoryDateRange && new Date(res.date_arrivee) >= new Date(historyFromDate);
      }
      if (historyToDate) {
        matchesHistoryDateRange = matchesHistoryDateRange && new Date(res.date_depart) <= new Date(historyToDate);
      }
    }

    // Filter by user name in history tab
    let matchesUser = true;
    if (view === 'history' && userSearchTerm) {
      const userSearchLower = userSearchTerm.toLowerCase();
      const creatorName = `${res.created_by_prenom || ''} ${res.created_by_nom || ''}`.toLowerCase();
      const modifierName = `${res.modified_by_prenom || ''} ${res.modified_by_nom || ''}`.toLowerCase();
      matchesUser = creatorName.includes(userSearchLower) || modifierName.includes(userSearchLower);
    }

    return matchesSearch && matchesTab && matchesStatus && matchesDateRange && matchesToday && matchesHistoryDateRange && matchesUser;
  });
  const filteredReservationsTotal = filteredReservations.reduce(
    (total, reservation) => total + (Number(reservation.montant_total) || 0),
    0
  );
  const reservationRows = (() => {
    const groups = new Map<string, Reservation[]>();
    filteredReservations.forEach((reservation) => {
      const key = reservation.reservation_group_id
        ? `group:${reservation.reservation_group_id}`
        : `reservation:${reservation.id}`;
      groups.set(key, [...(groups.get(key) || []), reservation]);
    });
    return Array.from(groups.values()).map((members) => ({ reservation: members[0], members }));
  })();

  const isLoading = reservationsLoading || clientsLoading || roomsLoading || staysLoading;

  // Ticket 80 mm de la réservation (prestations + historique des paiements)
  const handlePrintTicket = async (res: Reservation) => {
    try {
      const payments = await reservationService.getReservationPayments(res.id);
      printReservationTicket(receiptDataFromReservation(res, payments));
    } catch {
      toast.error("Impossible de préparer le ticket d'impression");
    }
  };

  const handleExportReservationEmailPdf = async (reservationInput: Reservation | Reservation[], selectedTemplate?: 'RÉSERVATION' | 'CONFIRMATION' | 'MODIFICATION') => {
    try {
      const { jsPDF } = await import('jspdf');
      const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
      const margin = 18;
      const records = Array.isArray(reservationInput) ? reservationInput : [reservationInput];
      if (!records.length) throw new Error('Aucune réservation à exporter.');
      const res = records[0];
      const name = [res.client?.prenom || res.client_prenom, res.client?.nom || res.client_nom].filter(Boolean).join(' ') || 'Client';
      const dateLabel = (value: string) => {
        const [year, month, day] = String(value || '').slice(0, 10).split('-');
        return year && month && day ? `${day}/${month}/${year}` : String(value || '');
      };
      const dateTimeLabel = (value: string) => {
        const date = new Date(value.includes('T') ? value : value.replace(' ', 'T'));
        return Number.isNaN(date.getTime()) ? value : date.toLocaleString('fr-FR');
      };
      const mealLabels: Record<string, string> = {
        SANS_PENSION: 'Sans pension', PETIT_DEJEUNER: 'Petit-déjeuner',
        BED_AND_BREAKFAST: 'Bed & Breakfast', BED_EN_LIT: 'Bed en lit',
        DEMI_PENSION: 'Demi-pension', PENSION_COMPLETE: 'Pension complète',
      };
      const meal = (value?: string | null) => mealLabels[String(value || 'SANS_PENSION')] || String(value);
      const roomType = (record: Reservation) => record.room?.room_type?.nom
        || rooms.find((room) => room.id === record.room_id)?.room_type?.nom || 'Standard';
      const template = selectedTemplate || 'RÉSERVATION';
      const paymentHistory = template === 'RÉSERVATION'
        ? []
        : await Promise.all(records.map((record) => reservationService.getReservationPayments(record.id)));
      const lines: string[] = [];
      const section = (title: string) => lines.push('', title.toUpperCase());
      const addStayDetails = () => {
        records.forEach((record, index) => {
          const roomNumber = record.room?.numero || rooms.find((room) => room.id === record.room_id)?.numero || `#${record.room_id}`;
          const nights = nightsBetween(record.date_arrivee, record.date_depart);
          lines.push(
            `${records.length > 1 ? `Chambre ${roomNumber} — ` : ''}${roomType(record)}`,
            `Arrivée : ${dateLabel(record.date_arrivee)}  |  Départ : ${dateLabel(record.date_depart)}  |  ${nights} nuitée(s)`,
            `Personnes : ${Number(record.pax || 1)}  |  Formule : ${meal(record.formule_repas || (record.pdj_inclus ? 'PETIT_DEJEUNER' : 'SANS_PENSION'))}`,
          );
          if (record.pdj_inclus && record.pdj_article_nom) lines.push(`Petit-déjeuner choisi : ${record.pdj_article_nom}`);
          if (record.lit_bebe) lines.push('Option : lit bébé');
          if (record.lit_supplementaire) lines.push('Option : lit supplémentaire');
          if (record.decoration_type) lines.push(`Décoration : ${decorationLabels[record.decoration_type]}`);
          if (record.observation) lines.push(`Observation : ${record.observation}`);
          if (index < records.length - 1) lines.push('');
        });
      };
      const addPaymentDetails = () => {
        const total = records.reduce((sum, record) => sum + Number(record.montant_total || 0), 0);
        const cashReceived = records.reduce((sum, record, index) => {
          const fromHistory = paymentHistory[index].reduce((paymentSum, payment) => paymentSum + Number(payment.montant_encaisse || 0), 0);
          return sum + Math.max(fromHistory, Number(record.montant_encaisse || 0));
        }, 0);
        const freeAmount = records.reduce((sum, record, index) => {
          const fromHistory = paymentHistory[index].reduce((paymentSum, payment) => paymentSum + Number(payment.montant_gratuit || 0), 0);
          return sum + Math.max(fromHistory, Number(record.montant_gratuit || 0));
        }, 0);
        const balance = Math.max(0, total - cashReceived - freeAmount);
        const paymentStatus = balance <= 0
          ? freeAmount > 0 && cashReceived <= 0 ? 'Pris en charge gratuitement' : 'Réglé intégralement'
          : cashReceived > 0 ? 'Partiellement réglé'
            : records.some((record) => Number(record.montant_credit || 0) > 0) ? 'À crédit'
              : 'En attente de règlement';
        lines.push(
          `État du règlement : ${paymentStatus}`,
          `Montant total : ${formatCurrency(total)}`,
          `Montant effectivement encaissé : ${formatCurrency(cashReceived)}`,
          ...(freeAmount > 0 ? [`Montant couvert gratuitement : ${formatCurrency(freeAmount)}`] : []),
          ...records.some((record) => Number(record.montant_credit || 0) > 0)
            ? [`Montant classé en crédit : ${formatCurrency(records.reduce((sum, record) => sum + Number(record.montant_credit || 0), 0))}`]
            : [],
          `Reste à payer : ${formatCurrency(balance)}`,
        );
        paymentHistory.forEach((payments, index) => {
          payments.forEach((payment) => {
            const methods = payment.details?.modes_paiement || [];
            const hasTransfer = methods.some((method) => method.moyen_paiement === 'VIREMENT');
            lines.push(
              `Versement${records.length > 1 ? ` — Chambre ${records[index].room?.numero || records[index].room_numero || records[index].room_id}` : ''} — ${dateTimeLabel(payment.created_at)}`,
              `Modes : ${methods.length
                ? methods.map((method) => `${method.moyen_paiement.replace(/_/g, ' ')} ${formatCurrency(Number(method.montant || 0))}`).join(' ; ')
                : payment.moyen_paiement || 'Non précisé'}`,
              `Encaissé : ${formatCurrency(Number(payment.montant_encaisse || 0))}`,
            );
            if (hasTransfer) {
              const account = HOTEL_BANK_ACCOUNTS.find((item) => item.id === payment.details?.compte_bancaire);
              lines.push(account
                ? `Compte crédité : ${account.bank} — ${account.number} — ${account.holder}`
                : 'Compte crédité : non renseigné pour ce versement.');
            }
          });
        });
        if (!paymentHistory.some((payments) => payments.length) && cashReceived > 0) {
          lines.push('Le détail du compte crédité n’est pas disponible pour les anciens paiements.');
        }
      };

      const reservationReference = records.length > 1
        ? `Groupe de réservations (${records.length} chambres)`
        : `Réservation n°${res.id}`;
      if (template === 'RÉSERVATION') {
        lines.push('ACCUSÉ DE RÉCEPTION', '', `Bonjour ${name},`, '',
          `Nous accusons bonne réception de votre demande de réservation (${reservationReference}).`,
          'Votre demande est en cours de traitement. Cet accusé de réception ne vaut pas confirmation du séjour.');
        section('Récapitulatif de la demande');
        addStayDetails();
        section('Comptes bancaires pour le règlement');
        lines.push('Veuillez effectuer le paiement sur l’un des comptes ci-dessous :');
        HOTEL_BANK_ACCOUNTS.forEach((account) => {
          lines.push(`${account.bank} : ${account.number} — ${account.holder}`);
        });
        lines.push('', 'Merci de nous transmettre le justificatif de paiement afin de permettre le traitement de votre confirmation.');
      } else if (template === 'CONFIRMATION') {
        lines.push('CONFIRMATION DE RÉSERVATION', '', `Bonjour ${name},`, '',
          `Nous avons le plaisir de vous confirmer ${reservationReference.toLowerCase()}.`);
        section('Détails du séjour');
        addStayDetails();
        section('Détail du règlement');
        addPaymentDetails();
        lines.push('', 'Nous restons à votre disposition pour toute information complémentaire.', '', 'Service Réservation');
      } else {
        lines.push('MODIFICATION DE RÉSERVATION', '', `Bonjour ${name},`, '',
          `Votre demande de modification concernant ${reservationReference.toLowerCase()} a été prise en compte.`);
        section('Changements par rapport à la réservation précédente');
        let changesCount = 0;
        records.forEach((record) => {
          const modification = record.latest_modification;
          if (!modification) return;
          const previous = modification.previous_data;
          const current = modification.new_data;
          const roomLabel = record.room?.numero || record.room_numero || String(record.room_id);
          const prefix = records.length > 1 ? `Pour la chambre ${roomLabel}, ` : '';
          const addChange = (changed: boolean, sentence: string) => {
            if (!changed) return;
            lines.push(`${prefix}${sentence}`);
            changesCount += 1;
          };
          if (previous.room_number && current.room_number && previous.room_number !== current.room_number) {
            addChange(true, `La chambre attribuée a changé : la chambre ${previous.room_number} est remplacée par la chambre ${current.room_number}.`);
          }
          addChange(
            previous.room_type !== current.room_type,
            `Le type de chambre a changé : « ${previous.room_type} » est remplacé par « ${current.room_type} ».`,
          );
          if (previous.date_arrivee !== current.date_arrivee) {
            const movedLater = current.date_arrivee > previous.date_arrivee;
            addChange(
              true,
              `La date d’arrivée a été ${movedLater ? 'reportée' : 'avancée'} : initialement prévue le ${dateLabel(previous.date_arrivee)}, elle est désormais prévue le ${dateLabel(current.date_arrivee)}.`,
            );
          }
          if (previous.date_depart !== current.date_depart) {
            const movedLater = current.date_depart > previous.date_depart;
            addChange(
              true,
              `La date de départ a été ${movedLater ? 'reportée' : 'avancée'} : initialement prévue le ${dateLabel(previous.date_depart)}, elle est désormais prévue le ${dateLabel(current.date_depart)}.`,
            );
          }
          if (previous.pax !== current.pax) {
            addChange(true, `Le nombre de personnes est passé de ${previous.pax} à ${current.pax}.`);
          }
          if (previous.formule_repas !== current.formule_repas) {
            addChange(
              true,
              `La formule de repas a été modifiée : elle passe de « ${meal(previous.formule_repas)} » à « ${meal(current.formule_repas)} ».`,
            );
          }
        });
        if (!changesCount) lines.push('Aucun changement détaillé n’est disponible dans l’historique pour cette réservation.');
        section('Détails actuels du séjour');
        addStayDetails();
        section('Paiements déjà effectués et solde');
        addPaymentDetails();
        lines.push('', 'Nous restons à votre disposition pour toute information complémentaire.', '', 'Service Réservation');
      }

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(12);
      let y = 24;
      lines.forEach((line) => {
        const wrapped = pdf.splitTextToSize(line, 174);
        if (y + wrapped.length * 7 > 280) { pdf.addPage(); y = 24; }
        if (line && line === line.toUpperCase() && line.length < 60) pdf.setFont('helvetica', 'bold');
        else pdf.setFont('helvetica', 'normal');
        pdf.text(wrapped, margin, y);
        y += Math.max(7, wrapped.length * 7);
      });
      pdf.setProperties({ title: `${template} - ${name}`, creator: 'Royal Palace' });
      const filenameTemplate = template.toLowerCase().replace('é', 'e');
      pdf.save(`${filenameTemplate}-${name.trim().replace(/[^a-z0-9]+/gi, '-')}.pdf`);
    } catch (error) {
      console.error('Erreur export PDF du mail de réservation:', error);
      toast.error('Impossible de créer le PDF du mail de réservation.');
    }
  };

  const getStatusBadge = (statut: string) => {
    const colors: Record<string, string> = {
      CONFIRMEE: 'bg-emerald-500/20 text-emerald-400',
      EN_COURS: 'bg-blue-500/20 text-blue-400',
      TERMINEE: 'bg-gray-500/20 text-gray-400',
      ANNULEE: 'bg-red-500/20 text-red-400',
      NO_SHOW: 'bg-orange-500/20 text-orange-400'
    };
    const labels: Record<string, string> = {
      CONFIRMEE: 'Confirmée',
      EN_COURS: 'En cours',
      TERMINEE: 'Terminée',
      ANNULEE: 'Annulée',
      NO_SHOW: 'No Show'
    };
    return (
      <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${colors[statut] || colors.CONFIRMEE}`}>
        {labels[statut] || statut}
      </span>
    );
  };

  // Gestion des actions
  const handleCancel = async (reservation: Reservation) => {
    if (window.confirm(`Annuler la réservation de ${reservation.client?.prenom} ${reservation.client?.nom} ?`)) {
      try {
        setIsProcessing(true);
        await cancelReservation(reservation.id);
        await loadReservations();
        onDataChange?.();
        toast.success('Réservation annulée');
      } catch (error: any) {
        toast.error(error.response?.data?.message || 'Erreur');
      } finally {
        setIsProcessing(false);
      }
    }
  };

  const handleNoShow = async (reservation: Reservation) => {
    if (window.confirm(`Marquer comme No Show la réservation de ${reservation.client?.prenom} ${reservation.client?.nom} ?`)) {
      try {
        setIsProcessing(true);
        await reservationService.updateReservationStatus(reservation.id, 'NO_SHOW');
        await loadReservations();
        onDataChange?.();
        toast.success('Réservation marquée comme No Show');
      } catch (error: any) {
        toast.error(error.response?.data?.message || 'Erreur');
      } finally {
        setIsProcessing(false);
      }
    }
  };

  const handleDeleteClick = (reservation: Reservation) => {
    setReservationToDelete(reservation);
    setIsDeleteModalOpen(true);
  };

  const openGroupEdit = (members: Reservation[]) => {
    const groupId = members[0]?.reservation_group_id;
    const allGroupMembers = groupId
      ? enrichedReservations.filter((reservation) => reservation.reservation_group_id === groupId)
      : members;
    setGroupEditDraft(allGroupMembers.map((reservation) => ({
      reservation,
      room_id: Number(reservation.room_id),
      date_arrivee: String(reservation.date_arrivee).slice(0, 10),
      date_depart: String(reservation.date_depart).slice(0, 10),
    })));
  };

  const saveGroupEdit = async () => {
    if (!groupEditDraft?.length) return;
    if (groupEditDraft.some((item) => !item.room_id || !item.date_arrivee || !item.date_depart || item.date_depart <= item.date_arrivee)) {
      toast.error('Vérifiez les chambres et les dates de chaque ligne.');
      return;
    }
    const scheduleChanged = groupEditDraft.some(({ reservation, room_id, date_arrivee, date_depart }) =>
      Number(room_id) !== Number(reservation.room_id)
      || date_arrivee !== String(reservation.date_arrivee).slice(0, 10)
      || date_depart !== String(reservation.date_depart).slice(0, 10)
    );
    let reason = '';
    if (scheduleChanged) {
      const answer = window.prompt('Motif du déplacement ou du changement de dates des réservations du groupe :');
      if (answer === null) return;
      reason = answer.trim();
      if (!reason) { toast.error('Le motif du déplacement est obligatoire.'); return; }
    }
    setIsSavingGroup(true);
    try {
      for (const item of groupEditDraft) {
        await reservationService.updateReservation(item.reservation.id, {
          room_id: item.room_id,
          date_arrivee: item.date_arrivee,
          date_depart: item.date_depart,
          ...(scheduleChanged ? { reason } : {}),
        });
      }
      await Promise.all([loadReservations(), loadRooms()]);
      onDataChange?.();
      setGroupEditDraft(null);
      toast.success('Réservation groupée mise à jour');
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Une chambre du groupe n’a pas pu être modifiée.');
      await loadReservations();
    } finally {
      setIsSavingGroup(false);
    }
  };

  const handleValidateDiscount = async (reservation: Reservation) => {
    try {
      await reservationService.validateDiscount(reservation.id);
      await loadReservations();
      onDataChange?.();
      toast.success('Remise validée par la direction');
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Impossible de valider la remise');
    }
  };

  const handleConfirmDelete = async () => {
    if (!reservationToDelete) return;
    try {
      setIsProcessing(true);
      await deleteReservation(reservationToDelete.id);
      toast.success('Réservation supprimée');
      setIsDeleteModalOpen(false);
      setReservationToDelete(null);
      await loadReservations();
      onDataChange?.();
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Erreur');
    } finally {
      setIsProcessing(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader size={32} className="animate-spin text-accent" />
        <span className="ml-3 text-gray-400 text-sm">Chargement...</span>
      </div>
    );
  }

  if (reservationsError) {
    return (
      <div className="text-center py-12">
        <AlertCircle size={40} className="mx-auto text-red-400 mb-3" />
        <p className="text-red-400">{reservationsError}</p>
        <button type="button" onClick={() => loadReservations()} className="mt-3 text-accent hover:underline text-sm">
          Réessayer
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Stats compactes */}
      {stats && (
        <div className="grid grid-cols-4 gap-2">
          <div className="bg-gray-900/50 border border-gray-700 rounded-lg p-3 text-center">
            <p className="text-gray-500 text-xs">Total</p>
            <p className="text-white font-bold text-lg">{stats.total || 0}</p>
          </div>
          <div className="bg-emerald-900/20 border border-emerald-800/30 rounded-lg p-3 text-center">
            <p className="text-gray-500 text-xs">Confirmées</p>
            <p className="text-emerald-400 font-bold text-lg">{stats.confirmees || 0}</p>
          </div>
          <div className="bg-blue-900/20 border border-blue-800/30 rounded-lg p-3 text-center">
            <p className="text-gray-500 text-xs">En cours</p>
            <p className="text-blue-400 font-bold text-lg">{stats.en_cours || 0}</p>
          </div>
          <div className="bg-red-900/20 border border-red-800/30 rounded-lg p-3 text-center">
            <p className="text-gray-500 text-xs">Annulées</p>
            <p className="text-red-400 font-bold text-lg">{stats.annulees || 0}</p>
          </div>
        </div>
      )}

      {/* Filtres */}
      <div className="flex flex-wrap gap-2">
        <div className="flex rounded-lg border border-gray-700 bg-gray-900 p-1" role="group" aria-label="Période des réservations">
          <button type="button" onClick={() => setDateScope('TODAY')} aria-pressed={dateScope === 'TODAY'} className={`rounded-md px-3 py-1.5 text-sm transition ${dateScope === 'TODAY' ? 'bg-accent font-semibold text-black' : 'text-gray-300 hover:bg-gray-800'}`}>Aujourd’hui</button>
          <button type="button" onClick={() => setDateScope('ALL')} aria-pressed={dateScope === 'ALL'} className={`rounded-md px-3 py-1.5 text-sm transition ${dateScope === 'ALL' ? 'bg-accent font-semibold text-black' : 'text-gray-300 hover:bg-gray-800'}`}>Toutes</button>
        </div>
        <label className="text-xs font-medium text-gray-400">
          Rechercher une réservation
        <input
          type="text"
          placeholder="Rechercher..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="mt-1 block flex-1 min-w-[200px] px-3 py-2 bg-gray-900 border border-gray-700 rounded-lg text-white text-sm placeholder-gray-500 focus:outline-none focus:border-accent"
        />
        </label>
        <label className="text-xs font-medium text-gray-400">
          À partir du
        <input
          type="date"
          value={filterFromDate}
          onChange={(e) => setFilterFromDate(e.target.value)}
          className="mt-1 block px-3 py-2 bg-gray-900 border border-gray-700 rounded-lg text-white text-sm focus:outline-none focus:border-accent"
        />
        </label>
        <label className="text-xs font-medium text-gray-400">
          Jusqu’au
        <input
          type="date"
          value={filterToDate}
          onChange={(e) => setFilterToDate(e.target.value)}
          className="mt-1 block px-3 py-2 bg-gray-900 border border-gray-700 rounded-lg text-white text-sm focus:outline-none focus:border-accent"
        />
        </label>
        <label className="text-xs font-medium text-gray-400">
          Type d’événement
        <select
          value={selectedStatus}
          onChange={(e) => setSelectedStatus(e.target.value)}
          className="mt-1 block px-3 py-2 bg-gray-900 border border-gray-700 rounded-lg text-white text-sm focus:outline-none focus:border-accent"
        >
          <option value="TOUS">Tous</option>
          <option value="ARRIVAL">Arrivée</option>
          <option value="DEPARTURE">Départ</option>
        </select>
        </label>
        <button
          type="button"
          onClick={() => Promise.all([view === 'history' ? loadHistoryReservations() : loadReservations(), loadClients(), loadRooms()])}
          className="px-3 py-2 bg-accent text-black rounded-lg text-sm hover:bg-accent-2 transition"
        >
          ??
        </button>
      </div>

      {/* History date filters */}
      {view === 'history' && (
        <div className="flex gap-2 flex-wrap">
          <label className="text-xs font-medium text-gray-400">
          Rechercher par utilisateur
          <input
            type="text"
            list="users-list"
            placeholder="Rechercher par utilisateur..."
            value={userSearchTerm}
            onChange={(e) => setUserSearchTerm(e.target.value)}
            className="mt-1 block px-3 py-2 bg-gray-900 border border-gray-700 rounded-lg text-white text-sm focus:outline-none focus:border-accent"
          />
          </label>
          <datalist id="users-list">
            {users.map(user => (
              <option key={user.id_admin} value={`${user.prenom} ${user.nom}`}>
                {user.prenom} {user.nom} ({user.role})
              </option>
            ))}
          </datalist>
          <label className="text-xs font-medium text-gray-400">
          Historique depuis
          <input
            type="date"
            value={historyFromDate}
            onChange={(e) => setHistoryFromDate(e.target.value)}
            className="mt-1 block px-3 py-2 bg-gray-900 border border-gray-700 rounded-lg text-white text-sm focus:outline-none focus:border-accent"
          />
          </label>
          <label className="text-xs font-medium text-gray-400">
          Historique jusqu’au
          <input
            type="date"
            value={historyToDate}
            onChange={(e) => setHistoryToDate(e.target.value)}
            className="mt-1 block px-3 py-2 bg-gray-900 border border-gray-700 rounded-lg text-white text-sm focus:outline-none focus:border-accent"
          />
          </label>
        </div>
      )}

      {/* Liste */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-700 bg-gray-900/60 px-3 py-2">
          <span className="text-xs text-gray-400">
            {reservationRows.length} réservation{reservationRows.length > 1 ? 's' : ''}
            {reservationRows.length !== filteredReservations.length && ` · ${filteredReservations.length} chambres`}
          </span>
          {view === 'history' && (
            <span className="text-sm font-semibold text-accent">
              Valeur totale listée : {formatCurrency(filteredReservationsTotal)}
            </span>
          )}
        </div>

        {view === 'history' && historyLoading ? (
          <div className="text-center py-8 text-gray-500 text-sm">Chargement de l’historique...</div>
        ) : reservationRows.length === 0 ? (
          <div className="text-center py-8 text-gray-500 text-sm">
            <Calendar size={32} className="mx-auto text-gray-600 mb-2" />
            Aucune réservation
          </div>
        ) : (
          reservationRows.map(({ reservation: res, members }) => members.length > 1 ? (
            <div key={`group-${res.reservation_group_id}`} className="overflow-hidden rounded-lg border border-blue-500/30 bg-gray-900">
              <button
                type="button"
                onClick={() => setExpandedGroupId(expandedGroupId === res.reservation_group_id ? null : res.reservation_group_id || null)}
                className="flex w-full flex-wrap items-center justify-between gap-3 p-3 text-left hover:bg-gray-800/60"
              >
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-accent/20 text-xs font-bold text-accent">
                      {res.client?.prenom?.[0] || '?'}{res.client?.nom?.[0] || '?'}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium text-white">{res.client?.prenom} {res.client?.nom || 'Inconnu'}</span>
                        <span className="rounded-full bg-blue-500/20 px-2 py-0.5 text-[11px] text-blue-300">{members.length} chambres</span>
                      </div>
                      <div className="text-xs text-gray-400">Réservation groupée</div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {members.map((member) => (
                      <span key={member.id} className="rounded-md border border-gray-700 bg-gray-800 px-2 py-1 text-xs text-gray-200">
                        Ch. {member.room?.numero || 'N/A'} · {formatDate(member.date_arrivee)} ? {formatDate(member.date_depart)}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-semibold text-accent">{formatCurrency(members.reduce((sum, member) => sum + (Number(member.montant_total) || 0), 0))}</span>
                  {expandedGroupId === res.reservation_group_id ? <ChevronUp size={16} className="text-gray-400" /> : <ChevronDown size={16} className="text-gray-400" />}
                </div>
              </button>
              {expandedGroupId === res.reservation_group_id && (
                <div className="space-y-2 border-t border-gray-800 p-3">
                  <div className="flex justify-end">
                    <div className="flex gap-2">
                      <button type="button" onClick={() => openPrintChoice({ type: 'group', reservations: members })} className="rounded border border-emerald-500/40 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/10">Facture d’ensemble</button>
                      <button type="button" onClick={() => void handlePrintInvoiceLetter(members)} className="inline-flex items-center gap-1.5 rounded border border-blue-500/40 px-3 py-1.5 text-xs font-medium text-blue-300 hover:bg-blue-500/10"><FileText size={13} /> Lettre</button>
                      <button type="button" onClick={() => setMailTemplateChoice(members)} className="inline-flex items-center gap-1.5 rounded border border-emerald-500/30 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/10" title="Choisir le modèle de mail du groupe"><Mail size={13} /> Mail PDF</button>
                      <button type="button" onClick={() => openGroupEdit(members)} className="rounded border border-accent/40 px-3 py-1.5 text-xs font-medium text-accent hover:bg-accent/10">Modifier le groupe</button>
                    </div>
                  </div>
                  {members.map((member) => (
                    <div key={member.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-gray-800 bg-gray-950/50 px-3 py-2">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                        <strong className="text-white">Chambre {member.room?.numero || 'N/A'}</strong>
                        <span className="text-gray-400">{formatDate(member.date_arrivee)} ? {formatDate(member.date_depart)}</span>
                        {getStatusBadge(member.statut)}
                        <span className="font-medium text-accent">{formatCurrency(member.montant_total || 0)}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1">
                        {onCheckIn && member.statut === 'CONFIRMEE' && <button type="button" onClick={() => onCheckIn(member)} className="rounded border border-blue-500/30 px-2 py-1 text-xs text-blue-300">Check-in</button>}
                        {onEncaisser && ['CONFIRMEE', 'CHECKED_IN', 'EN_COURS'].includes(member.statut) && Number(member.montant_total || 0) - Number(member.montant_paye || 0) > 0.01 && <button type="button" onClick={() => onEncaisser(member)} className="rounded border border-emerald-500/30 px-2 py-1 text-xs text-emerald-300">Encaisser</button>}
                        <button type="button" onClick={() => openPrintChoice({ type: 'single', reservation: member })} className="rounded border border-gray-700 px-2 py-1 text-xs text-gray-300">Facture</button>
                        {member.statut !== 'ANNULEE' && member.statut !== 'TERMINEE' && <button type="button" onClick={() => handleCancel(member)} className="rounded p-1.5 text-red-400 hover:bg-red-500/10" title="Annuler cette chambre"><X size={14} /></button>}
                        {isAdmin && <button type="button" onClick={() => handleDeleteClick(member)} className="rounded p-1.5 text-gray-400 hover:bg-red-500/10 hover:text-red-400" title="Supprimer cette chambre" aria-label={`Supprimer la réservation de ${member.client?.prenom || ''} ${member.client?.nom || ''}`}><Trash2 size={16} /></button>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div
              key={res.id}
              className={`bg-gray-900 border rounded-lg overflow-hidden transition-all
                ${res.statut === 'ANNULEE' ? 'border-red-800/30' : 'border-gray-700'}`}
            >
              {/* Ligne principale */}
              <div className="p-3">
                <div className="flex items-center justify-between gap-2">
                  {/* Info client */}
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center text-accent font-bold text-xs flex-shrink-0">
                      {res.client?.prenom?.[0] || '?'}{res.client?.nom?.[0] || '?'}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-white font-medium text-sm truncate">
                          {res.client?.prenom} {res.client?.nom || 'Inconnu'}
                        </span>
                        {getStatusBadge(res.statut)}
                      </div>
                      <div className="flex items-center gap-3 text-xs text-gray-400">
                        <span className="flex items-center gap-0.5">
                          <DoorOpen size={12} />
                          {res.room?.numero || 'N/A'}
                        </span>
                        <span>{formatDate(res.date_arrivee)} ? {formatDate(res.date_depart)}</span>
                        <span className={res.type_reservation === 'BOOKING' ? 'text-blue-400' : 'text-gray-500'}>
                          {res.type_reservation === 'BOOKING' ? 'Booking' : 'Sur place'}
                        </span>
                        {res.laundry_included && (
                          <span className="text-purple-400">Blanchisserie {formatCurrency(res.laundry_price || 0)}</span>
                        )}
                        <span className={res.pdj_inclus ? 'text-emerald-400' : 'text-gray-500'}>
                          {mealPlanLabels[res.formule_repas || (res.pdj_inclus ? 'PETIT_DEJEUNER' : 'SANS_PENSION')]}
                        </span>
                        {res.lit_bebe && <span className="text-cyan-300">Lit bébé</span>}
                        {res.lit_supplementaire && <span className="text-cyan-300">Lit supplémentaire</span>}
                        {res.decoration_type && (
                          <span className="text-pink-300">Décoration : {decorationLabels[res.decoration_type]}</span>
                        )}
                        {(() => {
                          const barSpend = Number(barSpendByReservation[res.id] ?? barSpendByReservation[res.room_id] ?? 0);
                          return barSpend > 0 ? (
                            <span className="text-amber-300">Bar {formatCurrency(barSpend)}</span>
                          ) : null;
                        })()}
                        {Number(spaSpendByReservation[res.id] || 0) > 0 && (
                          <span className="text-cyan-300">Piscine {formatCurrency(spaSpendByReservation[res.id])}</span>
                        )}
                        {res.moyen_paiement && res.statut === 'TERMINEE' && (
                          <span className="text-sky-300">Paiement : {res.moyen_paiement.replace('_', ' ')}</span>
                        )}
                        <span className="text-accent font-medium">{formatCurrency(res.montant_total || 0)}</span>
                        {Number(res.montant_encaisse || 0) > 0 && <span className="text-emerald-300">Encaissé {formatCurrency(res.montant_encaisse || 0)}</span>}
                        {Number(res.montant_gratuit || 0) > 0 && <span className="text-violet-300">Gratuit {formatCurrency(res.montant_gratuit || 0)}</span>}
                        {Number(res.montant_credit || 0) > 0 && <span className="text-orange-300">Crédit {formatCurrency(res.montant_credit || 0)}</span>}
                        {(() => {
                          const paid = Number(res.montant_paye || 0);
                          const due = Number(res.montant_total || 0) - paid;
                          if (paid <= 0 && due <= 0) return null;
                          const statusLabels: Record<string, string> = {
                            IMPAYE: 'Impayé', PARTIELLEMENT_PAYE: 'Partiellement payé', PAYE: 'Payé', CREDIT: 'Crédit', GRATUIT: 'Gratuit',
                          };
                          return <span className={due > 0 ? 'text-orange-300 font-medium' : 'text-emerald-400'}>
                            {statusLabels[res.statut_paiement || ''] || (due > 0 ? 'Solde restant' : 'Payé')} · Couvert {formatCurrency(paid)} · Reste {formatCurrency(Math.max(0, due))}
                          </span>;
                        })()}
                        {Number(res.remise_pourcentage || 0) > 0 && (
                          <span className={res.remise_validee_par ? 'text-emerald-400' : 'text-orange-400'}>
                            Remise {res.remise_pourcentage}% {res.remise_validee_par ? 'validée' : 'à valider'}
                          </span>
                        )}
                        {/* User tracking information */}
                        {view === 'history' && (
                          <>
                            {res.created_by_nom && (
                              <span className="text-green-400">
                                Créé par: {res.created_by_prenom} {res.created_by_nom}
                              </span>
                            )}
                            {res.modified_by_nom && res.modified_by_nom !== res.created_by_nom && (
                              <span className="text-yellow-400">
                                Modifié par: {res.modified_by_prenom} {res.modified_by_nom}
                              </span>
                            )}
                            {res.created_at && (
                              <span className="text-gray-500">
                                {formatDateTime(res.created_at)}
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1 flex-shrink-0">
                    {isDirection && Number(res.remise_pourcentage || 0) > 0 && !res.remise_validee_par && (
                      <button type="button" onClick={() => handleValidateDiscount(res)} className="px-2 py-1 text-xs rounded bg-orange-500/20 text-orange-300">
                        Valider remise
                      </button>
                    )}
                    {/* Bouton Check-in - Only show for confirmed reservations */}
                    {onCheckIn && res.statut === 'CONFIRMEE' && (
                      <button
                        type="button"
                        onClick={() => onCheckIn(res)}
                        className="flex items-center gap-1.5 px-2.5 py-1 bg-blue-600/20 hover:bg-blue-600/30 text-blue-400 border border-blue-500/30 text-xs rounded-lg transition-colors font-medium mr-1"
                        title="Check-in du client"
                      >
                        <UserCheck size={12} />
                        <span className="hidden sm:inline">Check-in</span>
                      </button>
                    )}
                    {/* Bouton Encaisser dynamique - Only show after check-in */}
                    {onEncaisser && ['CONFIRMEE', 'CHECKED_IN', 'EN_COURS'].includes(res.statut) && !encaissedIds.includes(res.id) && Number(res.montant_total || 0) - Number(res.montant_paye || 0) > 0.01 && (
                      <button
                        type="button"
                        onClick={() => onEncaisser(res)}
                        className="flex items-center gap-1.5 px-2.5 py-1 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 border border-emerald-500/30 text-xs rounded-lg transition-colors font-medium mr-1"
                        title="Encaisser cette réservation"
                      >
                        <CreditCard size={12} />
                        <span className="hidden sm:inline">Encaisser</span>
                      </button>
                    )}
                    {/* Réservation déjà payée avec rectification (blanchisserie, transfert...) */}
                    {onEncaisser && res.statut === 'TERMINEE' && Number(res.montant_paye || 0) > 0 && Number(res.montant_total || 0) - Number(res.montant_paye || 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => onEncaisser(res)}
                        className="flex items-center gap-1.5 px-2.5 py-1 bg-orange-600/20 hover:bg-orange-600/30 text-orange-300 border border-orange-500/30 text-xs rounded-lg transition-colors font-medium mr-1"
                        title="Encaisser la rectification"
                      >
                        <CreditCard size={12} />
                        <span className="hidden sm:inline">Encaisser rectification</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => void handlePrintTicket(res)}
                      className="p-1.5 hover:bg-gray-800 rounded"
                      title="Imprimer le ticket (80 mm)"
                    >
                      <Printer size={14} className="text-gray-400" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openPrintChoice({ type: 'single', reservation: res })}
                      className="px-2 py-1 text-xs rounded border border-base text-gray-300 hover:bg-gray-800"
                      title="Imprimer la facture proforma ou finale"
                    >
                      Facture
                    </button>
                    <button
                      type="button"
                      onClick={() => void handlePrintInvoiceLetter([res])}
                      className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded border border-blue-500/30 text-blue-300 hover:bg-blue-500/10"
                      title="Exporter une lettre d’accompagnement de facture en PDF"
                    >
                      <FileText size={12} /> Lettre
                    </button>
                    <button
                      type="button"
                      onClick={() => setMailTemplateChoice([res])}
                      className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/10"
                      title="Exporter le mail de réservation en PDF"
                    >
                      <Mail size={12} /> Mail PDF
                    </button>
                    {res.statut !== 'TERMINEE' && res.statut !== 'ANNULEE' && (
                      <button
                        type="button"
                        onClick={() => void handleEditInvoice(res)}
                        disabled={invoiceLoading}
                        className="px-2 py-1 text-xs rounded border border-amber-500/30 text-amber-300 hover:bg-amber-500/10 disabled:opacity-50"
                        title="Modifier la facture proforma"
                      >
                        Modifier facture
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setExpandedId(expandedId === res.id ? null : res.id)}
                      className="p-1.5 hover:bg-gray-800 rounded"
                    >
                      {expandedId === res.id ?
                        <ChevronUp size={14} className="text-gray-400" /> :
                        <ChevronDown size={14} className="text-gray-400" />
                      }
                    </button>
                    {onEdit && (
                      <button type="button" onClick={() => onEdit(res)} className="p-1.5 hover:bg-gray-800 rounded">
                        <Edit size={14} className="text-gray-400" />
                      </button>
                    )}
                    {res.statut !== 'ANNULEE' && res.statut !== 'TERMINEE' && (
                      <button type="button" onClick={() => handleCancel(res)} className="p-1.5 hover:bg-red-500/10 rounded">
                        <X size={14} className="text-red-400" />
                      </button>
                    )}
                    {res.statut === 'CONFIRMEE' && (
                      <button type="button" onClick={() => handleNoShow(res)} className="p-1.5 hover:bg-orange-500/10 rounded" title="Marquer comme No Show">
                        <User size={14} className="text-orange-400" />
                      </button>
                    )}
                    {isAdmin && <button type="button" onClick={() => handleDeleteClick(res)} className="p-1.5 hover:bg-red-500/10 rounded" title="Supprimer la réservation" aria-label={`Supprimer la réservation de ${res.client?.prenom || ''} ${res.client?.nom || ''}`}>
                      <Trash2 size={16} className="text-gray-300 hover:text-red-400" />
                    </button>}
                  </div>
                </div>

                {/* Détails étendus */}
                {expandedId === res.id && (
                  <div className="mt-2 border-t border-gray-800 pt-2 text-xs">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <p className="text-gray-500">Client</p>
                        <p className="text-gray-300">{res.client?.prenom} {res.client?.nom}</p>
                        {res.client?.telephone && <p className="flex items-center gap-1 text-gray-400"><Phone size={12} /> {res.client.telephone}</p>}
                        {res.client?.email && <p className="flex items-center gap-1 truncate text-gray-400"><Mail size={12} /> {res.client.email}</p>}
                      </div>
                      <div>
                        <p className="text-gray-500">Chambre</p>
                        <p className="text-gray-300">N° {res.room?.numero || 'N/A'}</p>
                        <p className="text-gray-400">{res.room?.room_type?.nom || 'Standard'}</p>
                        <p className="text-gray-400">{res.room?.capacite || 0} pers.</p>
                      </div>
                    </div>
                    <div className="mt-3 border-t border-gray-800 pt-2">
                      <p className="mb-2 font-semibold text-gray-300">Historique des encaissements</p>
                      {paymentsLoading ? <p className="text-gray-500">Chargement…</p> : expandedPayments.length === 0 ? (
                        <p className="text-gray-500">Aucun encaissement enregistré.</p>
                      ) : (
                        <div className="space-y-2">
                          {expandedPayments.map((payment, index) => {
                            const modes = payment.details?.modes_paiement;
                            const hasTransfer = modes?.some((mode) => mode.moyen_paiement === 'VIREMENT');
                            const bankAccount = HOTEL_BANK_ACCOUNTS.find((account) => account.id === payment.details?.compte_bancaire);
                            return (
                              <div key={payment.id} className="rounded-lg bg-gray-900/60 p-2.5">
                                <div className="flex flex-wrap justify-between gap-2 text-gray-300">
                                  <strong>Encaissement {index + 1} · {formatDateTime(payment.created_at)}</strong>
                                  <strong>{formatCurrency(payment.montant)}</strong>
                                </div>
                                <div className="mt-1 space-y-0.5 text-gray-400">
                                  {modes?.length ? modes.map((mode, modeIndex) => (
                                    <div key={`${payment.id}-${modeIndex}`} className="flex justify-between">
                                      <span>{mode.moyen_paiement.replace('_', ' ')}</span><span>{formatCurrency(mode.montant)}</span>
                                    </div>
                                  )) : <div>{payment.moyen_paiement || 'Mode historique'} · {formatCurrency(payment.montant)}</div>}
                                  <div className="flex flex-wrap justify-between gap-2 border-t border-gray-800 pt-1">
                                    <span>Reçu {formatCurrency(payment.montant_encaisse ?? payment.montant)}</span>
                                    {Number(payment.montant_credit || 0) > 0 && <span>Crédit {formatCurrency(payment.montant_credit || 0)}</span>}
                                    {Number(payment.montant_gratuit || 0) > 0 && <span>Gratuit {formatCurrency(payment.montant_gratuit || 0)}</span>}
                                  </div>
                                  {hasTransfer && (
                                    <div>Compte crédité : {bankAccount ? `${bankAccount.bank} · ${bankAccount.number} · ${bankAccount.holder}` : 'Non renseigné'}</div>
                                  )}
                                  <div>Effectué par {`${payment.created_by_prenom || ''} ${payment.created_by_nom || ''}`.trim() || 'Utilisateur inconnu'}</div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {groupEditDraft && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/70 p-4">
          <div className="max-h-[90vh] w-full max-w-5xl overflow-hidden rounded-xl border border-gray-700 bg-gray-900 text-black shadow-2xl">
            <div className="flex items-center justify-between border-b border-gray-700 px-5 py-4">
              <div>
                <h3 className="font-semibold text-black">Modifier la réservation groupée</h3>
                <p className="mt-1 text-xs text-black">Modifiez les chambres et les dates, puis enregistrez le groupe en une seule action.</p>
              </div>
              <button type="button" onClick={() => setGroupEditDraft(null)} disabled={isSavingGroup} className="rounded p-1 text-black hover:bg-gray-800" aria-label="Fermer"><X size={18} /></button>
            </div>
            <div className="max-h-[65vh] space-y-3 overflow-y-auto p-5">
              {groupEditDraft.map((item, index) => {
                const roomOccupants = (item.reservation.occupants || []).filter((occupant) => Number(occupant.room_id) === Number(item.reservation.room_id));
                const occupantNames = roomOccupants.map((occupant) => [occupant.prenom, occupant.nom].filter(Boolean).join(' ').trim()).filter(Boolean);
                const mealPlan = item.reservation.formule_repas || (item.reservation.pdj_inclus ? 'PETIT_DEJEUNER' : 'SANS_PENSION');
                return (
                  <div key={item.reservation.id} className="rounded-lg border border-gray-700 bg-gray-950/50 p-3 text-black">
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(130px,0.8fr)_minmax(180px,1.2fr)_minmax(180px,1.2fr)_minmax(180px,1.2fr)] md:items-end">
                      <div className="pb-2 text-sm font-semibold text-black">Chambre {rooms.find((room) => room.id === item.room_id)?.numero || item.reservation.room?.numero || item.reservation.room_id}</div>
                      <label className="text-xs font-medium text-black">Chambre
                        <select value={item.room_id} onChange={(event) => setGroupEditDraft((draft) => draft?.map((row, rowIndex) => rowIndex === index ? { ...row, room_id: Number(event.target.value) } : row) || null)} className="mt-1 w-full rounded border border-gray-600 bg-gray-800 px-3 py-2 text-sm text-black">
                          {rooms.map((room) => <option key={room.id} value={room.id}>Ch. {room.numero}</option>)}
                        </select>
                      </label>
                      <label className="text-xs font-medium text-black">Arrivée
                        <input type="date" value={item.date_arrivee} onChange={(event) => setGroupEditDraft((draft) => draft?.map((row, rowIndex) => rowIndex === index ? { ...row, date_arrivee: event.target.value } : row) || null)} className="mt-1 w-full rounded border border-gray-600 bg-gray-800 px-3 py-2 text-sm text-black" />
                      </label>
                      <label className="text-xs font-medium text-black">Départ
                        <input type="date" value={item.date_depart} onChange={(event) => setGroupEditDraft((draft) => draft?.map((row, rowIndex) => rowIndex === index ? { ...row, date_depart: event.target.value } : row) || null)} className="mt-1 w-full rounded border border-gray-600 bg-gray-800 px-3 py-2 text-sm text-black" />
                      </label>
                    </div>
                    <div className="mt-3 grid gap-2 border-t border-gray-300 pt-3 text-xs text-black md:grid-cols-2">
                      <p><strong>Occupants :</strong> {occupantNames.length ? occupantNames.join(', ') : (['SOCIETE', 'TOUR_OPERATEUR', 'ONG', 'PNUD', 'OMS', 'OIT'].includes(String(item.reservation.client_type_client || item.reservation.client?.type_client || '').toUpperCase()) ? 'Non renseigné pour cette chambre' : [item.reservation.client?.prenom, item.reservation.client?.nom].filter(Boolean).join(' ') || 'Non renseigné')}</p>
                      <p><strong>Formule :</strong> {mealPlanLabels[mealPlan] || mealPlan}</p>
                      <p><strong>Petit-déjeuner :</strong> {Number(item.reservation.pdj_tarif || 0) > 0 ? `Inclus · ${item.reservation.pdj_article_nom || 'Article non précisé'} · ${formatCurrency(item.reservation.pdj_tarif || 0)}` : (item.reservation.pdj_inclus ? 'Inclus' : 'Non inclus')}</p>
                      <p><strong>Lit bébé :</strong> {item.reservation.lit_bebe ? 'Oui' : 'Non'} · <strong>Tarif chambre :</strong> {formatCurrency(item.reservation.montant_total || 0)}</p>
                      <p><strong>Lit supplémentaire :</strong> {item.reservation.lit_supplementaire ? 'Oui' : 'Non'}</p>
                      {item.reservation.decoration_type && (
                        <p><strong>Décoration :</strong> {decorationLabels[item.reservation.decoration_type]}</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="flex justify-end gap-2 border-t border-gray-700 px-5 py-4">
              <button type="button" onClick={() => setGroupEditDraft(null)} disabled={isSavingGroup} className="rounded border border-gray-600 px-4 py-2 text-sm text-black">Annuler</button>
              <button type="button" onClick={() => void saveGroupEdit()} disabled={isSavingGroup} className="rounded bg-accent px-4 py-2 text-sm font-semibold text-black disabled:opacity-50">{isSavingGroup ? 'Enregistrement…' : 'Enregistrer le groupe'}</button>
            </div>
          </div>
        </div>
      )}

      {invoiceBeingEdited && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4">
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-gray-300 bg-white text-black">
            <div className="flex items-center justify-between border-b border-gray-200 p-5">
              <div>
                <h3 className="font-semibold text-black">Modifier la facture proforma</h3>
                <p className="mt-1 text-sm text-gray-600">Réservation #{invoiceBeingEdited.reservation.id} · {invoiceBeingEdited.invoice.numero}</p>
              </div>
              <button type="button" onClick={() => setInvoiceBeingEdited(null)} className="rounded p-1 text-gray-600 hover:bg-gray-100" aria-label="Fermer"><X size={18} /></button>
            </div>
            <div className="space-y-3 overflow-y-auto p-5">
              <section className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-amber-900">Mode de paiement enregistré</h4>
                {invoiceEditPaymentModes.length ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {invoiceEditPaymentModes.map((mode) => (
                      <span key={mode.name} className="rounded-full bg-white px-3 py-1 text-sm text-gray-800 ring-1 ring-amber-200">
                        {mode.name}{mode.amount > 0 ? ` · ${formatCurrency(mode.amount)}` : ''}
                      </span>
                    ))}
                  </div>
                ) : <p className="mt-1 text-sm text-gray-600">À préciser</p>}
              </section>
              {invoiceMinibarConsumptions.length > 0 && <p className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">{invoiceMinibarConsumptions.length} consommation(s) Mini-bar de cette chambre proposée(s) sur la facture.</p>}
              {invoiceDraftItems.map((item, index) => (
                <div key={index} className="grid grid-cols-1 gap-2 rounded-lg border border-gray-300 bg-white p-3 sm:grid-cols-[minmax(0,1fr)_90px_130px_110px_36px] sm:items-end">
                  <label className="text-xs text-gray-700">Description
                    <input value={item.description} onChange={(event) => setInvoiceDraftItems((rows) => rows.map((row, i) => i === index ? { ...row, description: event.target.value } : row))} className="mt-1 w-full rounded border border-gray-300 bg-white px-3 py-2 text-sm text-black" />
                    <span className="mt-2 flex items-center gap-1.5"><input type="checkbox" checked={Boolean(item.is_minibar)} onChange={(event) => setInvoiceDraftItems((rows) => rows.map((row, i) => i === index ? { ...row, is_minibar: event.target.checked } : row))} /> Mini-bar chambre</span>
                  </label>
                  <label className="text-xs text-gray-700">Quantité
                    <NumericInput min="0.01" step="0.01" value={item.quantite} onChange={(event) => setInvoiceDraftItems((rows) => rows.map((row, i) => i === index ? { ...row, quantite: Number(event.target.value) } : row))} className="mt-1 w-full rounded border border-gray-300 bg-white px-3 py-2 text-sm text-black" />
                  </label>
                  <label className="text-xs text-gray-700">Prix unitaire (Ar)
                    <NumericInput min="0" step="100" value={item.prix_unitaire} onChange={(event) => setInvoiceDraftItems((rows) => rows.map((row, i) => i === index ? { ...row, prix_unitaire: Number(event.target.value) } : row))} className="mt-1 w-full rounded border border-gray-300 bg-white px-3 py-2 text-sm text-black" />
                  </label>
                  <div className="text-sm font-semibold text-black sm:pb-2">{formatCurrency(item.quantite * item.prix_unitaire)}</div>
                  <button type="button" onClick={() => setInvoiceDraftItems((rows) => rows.filter((_, i) => i !== index))} className="rounded p-2 text-red-400 hover:bg-red-500/10" title="Supprimer la ligne"><Trash2 size={16} /></button>
                </div>
              ))}
              <button type="button" onClick={() => setInvoiceDraftItems((rows) => [...rows, { description: '', quantite: 1, prix_unitaire: 0, is_minibar: false }])} className="flex items-center gap-2 rounded-lg border border-dashed border-gray-500 bg-white px-3 py-2 text-sm font-medium text-black hover:border-gray-700 hover:bg-gray-100"><Plus size={16} className="text-gray-800" /> Ajouter une ligne</button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 p-5">
              <strong className="text-black">Total : {formatCurrency(invoiceDraftItems.reduce((sum, item) => sum + item.quantite * item.prix_unitaire, 0))}</strong>
              <div className="flex gap-2">
                <button type="button" onClick={() => setInvoiceBeingEdited(null)} className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-800 hover:bg-gray-100">Annuler</button>
                <button type="button" onClick={() => void handleSaveInvoice()} disabled={invoiceSaving} className="flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-500 disabled:opacity-50">{invoiceSaving ? <Loader size={16} className="animate-spin" /> : <Save size={16} />} Enregistrer</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {printChoice && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-xl border border-gray-700 bg-gray-900 p-6 shadow-2xl">
            <h3 className="text-lg font-semibold text-white">Imprimer la facture</h3>
            <p className="mt-2 text-sm text-gray-400">Souhaitez-vous afficher le tableau récapitulatif HT, TH et TVA sur la facture ?</p>
            <label className="mt-5 flex cursor-pointer items-center gap-3 rounded-lg border border-gray-700 bg-gray-800 p-3 text-sm text-gray-200">
              <input type="checkbox" checked={showVatTable} onChange={(event) => setShowVatTable(event.target.checked)} className="h-4 w-4 accent-amber-500" />
              Afficher le tableau de TVA
            </label>
            <div className="mt-5 flex justify-end gap-3">
              <button type="button" onClick={() => setPrintChoice(null)} className="rounded-lg border border-gray-700 px-4 py-2 text-sm text-gray-300 hover:bg-gray-800">Annuler</button>
              <button type="button" onClick={confirmPrintChoice} className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-black hover:bg-accent-2"><Printer size={16} /> Continuer vers l’impression</button>
            </div>
          </div>
        </div>
      )}

      {mailTemplateChoice && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-labelledby="mail-template-title">
          <div className="w-full max-w-md rounded-xl border border-gray-200 bg-white p-6 text-[#25231f] shadow-2xl">
            <h3 id="mail-template-title" className="text-lg font-semibold text-[#25231f]">Choisir le modèle du mail</h3>
            <p className="mt-2 text-sm text-[#625e56]">Sélectionnez le contenu à exporter en PDF.</p>
            <div className="mt-5 grid gap-3">
              {([
                { value: 'RÉSERVATION', label: 'Accusé de réception', description: 'Confirme la réception de la demande et indique les cinq comptes pour le règlement.' },
                { value: 'CONFIRMATION', label: 'Confirmation', description: 'Détaille le séjour, les paiements reçus, le compte crédité et le solde.' },
                { value: 'MODIFICATION', label: 'Modification', description: 'Présente les changements, le séjour actualisé et les paiements déjà effectués.' },
              ] as const).map((option) => (
                <button key={option.value} type="button" onClick={() => { const records = mailTemplateChoice; if (!records) return; setMailTemplateChoice(null); void handleExportReservationEmailPdf(records, option.value); }} className="rounded-lg border border-[#e5dfd4] bg-white px-4 py-3 text-left text-[#25231f] transition hover:border-[#96701f] hover:bg-[#faf8f4]">
                  <span className="block font-semibold text-[#25231f]">{option.label}</span>
                  <span className="mt-1 block text-xs text-[#625e56]">{option.description}</span>
                </button>
              ))}
            </div>
            <div className="mt-5 flex justify-end">
              <button type="button" onClick={() => setMailTemplateChoice(null)} className="rounded-lg border border-[#e5dfd4] bg-white px-4 py-2 text-sm text-[#625e56] hover:bg-[#faf8f4]">Annuler</button>
            </div>
          </div>
        </div>
      )}

      {letterDateChoice && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-xl border border-gray-700 bg-gray-900 p-6 shadow-2xl">
            <h3 className="text-lg font-semibold text-white">Date d’émission de la lettre</h3>
            <p className="mt-2 text-sm text-gray-400">Choisissez la date d’émission, la période à facturer et le nombre d’exemplaires de la lettre.</p>
            {(() => {
              const bounds = reservationDateBounds(letterDateChoice.reservations);
              const validDate = isLetterDateInReservations(letterDateChoice.date, letterDateChoice.reservations);
              const selectedEndDate = letterDateChoice.periodMode === 'single' ? nextDateInputValue(letterDateChoice.startDate) : letterDateChoice.endDate;
              const validPeriod = isLetterPeriodInReservations(letterDateChoice.startDate, selectedEndDate, letterDateChoice.reservations);
              const valid = validDate && validPeriod;
              return <>
            <label className="mt-5 block text-sm font-medium text-gray-200">Date de la lettre
              <input type="date" min={bounds.min || undefined} max={bounds.max || undefined} value={letterDateChoice.date} onChange={(event) => setLetterDateChoice((current) => current ? { ...current, date: event.target.value } : current)} className="mt-2 w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-black [color-scheme:light]" />
            </label>
            <fieldset className="mt-5">
              <legend className="text-sm font-medium text-gray-200">Dates à facturer</legend>
              <div className="mt-2 grid grid-cols-2 gap-3">
                {([{ value: 'single', label: 'Une seule date' }, { value: 'range', label: 'Période (2 dates)' }] as const).map((option) => (
                  <label key={option.value} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 text-sm ${letterDateChoice.periodMode === option.value ? 'border-accent bg-accent/10 text-white' : 'border-gray-700 text-gray-300'}`}>
                    <input type="radio" name="letter-period-mode" value={option.value} checked={letterDateChoice.periodMode === option.value} onChange={() => setLetterDateChoice((current) => current ? { ...current, periodMode: option.value } : current)} className="accent-yellow-600" />
                    {option.label}
                  </label>
                ))}
              </div>
              {letterDateChoice.periodMode === 'single' ? (
                <label className="mt-3 block text-sm font-medium text-gray-200">Date à facturer
                  <input type="date" min={bounds.min || undefined} max={bounds.max ? previousDateInputValue(bounds.max) : undefined} value={letterDateChoice.startDate} onChange={(event) => setLetterDateChoice((current) => current ? { ...current, startDate: event.target.value } : current)} className="mt-2 w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-black [color-scheme:light]" />
                </label>
              ) : (
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <label className="block text-sm font-medium text-gray-200">Début de la période
                    <input type="date" min={bounds.min || undefined} max={bounds.max || undefined} value={letterDateChoice.startDate} onChange={(event) => setLetterDateChoice((current) => current ? { ...current, startDate: event.target.value } : current)} className="mt-2 w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-black [color-scheme:light]" />
                  </label>
                  <label className="block text-sm font-medium text-gray-200">Fin de la période
                    <input type="date" min={bounds.min || undefined} max={bounds.max || undefined} value={letterDateChoice.endDate} onChange={(event) => setLetterDateChoice((current) => current ? { ...current, endDate: event.target.value } : current)} className="mt-2 w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-black [color-scheme:light]" />
                  </label>
                </div>
              )}
            </fieldset>
            <label className="mt-4 block text-sm font-medium text-gray-200">Nombre d’exemplaires
              <span className="mt-2 grid grid-cols-3 gap-2">
                {([1, 2, 3] as const).map((count) => <button key={count} type="button" aria-pressed={letterDateChoice.copies === count} onClick={() => setLetterDateChoice((current) => current ? { ...current, copies: count } : current)} className={`rounded-lg border px-3 py-2.5 text-sm ${letterDateChoice.copies === count ? 'border-accent bg-accent text-black' : 'border-gray-700 bg-gray-800 text-gray-200 hover:bg-gray-700'}`}>{count === 1 ? 'Simple' : count === 2 ? 'Double' : 'Triple'}</button>)}
              </span>
            </label>
            {!validDate && <p role="alert" className="mt-2 text-sm font-medium text-red-400">La date de la lettre doit être comprise dans le séjour de toutes les réservations sélectionnées.</p>}
            {validDate && !validPeriod && <p role="alert" className="mt-2 text-sm font-medium text-red-400">{letterDateChoice.periodMode === 'single' ? 'La date choisie doit correspondre à une nuitée du séjour.' : 'La période doit être comprise dans le séjour et sa date de fin doit être après sa date de début.'}</p>}
            {validPeriod && <p className="mt-2 text-xs text-gray-400">{letterDateChoice.periodMode === 'single' ? 'Le montant correspondra à une nuitée.' : 'Le montant sera calculé selon les nuitées comprises entre ces deux dates (date de fin exclue).'}</p>}
            <div className="mt-5 flex justify-end gap-3">
              <button type="button" onClick={() => setLetterDateChoice(null)} className="rounded-lg border border-gray-700 px-4 py-2 text-sm text-gray-300 hover:bg-gray-800">Annuler</button>
              <button type="button" disabled={!valid} onClick={() => { const choice = letterDateChoice; setLetterDateChoice(null); void handlePrintInvoiceLetter(choice.reservations, choice.date, choice.startDate, selectedEndDate, choice.copies); }} className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-black hover:bg-accent-2 disabled:opacity-50"><FileText size={16} /> Continuer vers la lettre</button>
            </div>
              </>;
            })()}
          </div>
        </div>
      )}

      {/* Modal de suppression */}
      {isDeleteModalOpen && reservationToDelete && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50">
          <div className="bg-gray-900 border border-gray-700 rounded-xl p-6 max-w-sm w-full">
            <div className="text-center">
              <AlertCircle size={32} className="mx-auto text-red-400 mb-3" />
              <h3 className="text-white font-bold mb-2">Confirmer la suppression</h3>
              <p className="text-gray-400 text-sm">
                Supprimer la réservation de <br />
                <strong className="text-white">
                  {reservationToDelete.client?.prenom} {reservationToDelete.client?.nom}
                </strong>
              </p>
              <div className="flex gap-3 mt-4">
                <button
                  type="button"
                  onClick={() => setIsDeleteModalOpen(false)}
                  className="flex-1 px-4 py-2 border border-gray-700 rounded-lg text-gray-300 hover:bg-gray-800 transition text-sm"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDelete}
                  className="flex-1 px-4 py-2 bg-red-500 text-white rounded-lg hover:bg-red-600 transition text-sm flex items-center justify-center gap-2"
                  disabled={isProcessing}
                >
                  {isProcessing ? <Loader size={16} className="animate-spin" /> : 'Supprimer'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

