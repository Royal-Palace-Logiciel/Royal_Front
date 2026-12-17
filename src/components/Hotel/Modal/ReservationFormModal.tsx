// hotel/modals/ReservationFormModal.tsx
import React, { useState, useEffect, useMemo } from 'react';
import { Reservation, Room, Client, ReservationExtraService, ReservationPayment } from '../../../types/hotel.types';
import { reservationService } from '../../../services/reservation.service';
import api from '../../../lib/api';
import { 
  X,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Users, 
  DollarSign, 
  User, 
  DoorOpen,
  CreditCard,
  Clock,
  CheckCircle,
  AlertCircle,
  UserCheck,
  Loader,
  Plus,
  UserPlus,
  Car,
  MapPin,
  Trash2,
  Printer
} from 'lucide-react';
import { HotelReceiptData, printPaymentHistoryTicket, printReservationTicket } from '../../../utils/hotelReceipt';
import { formatCurrency, formatDate } from '../../../utils/data';
import { Modal } from '../../Modal';
import { useRooms } from '../../../hooks/useRooms';
import { useClients } from '../../../hooks/useClients';
import { useReservations } from '../../../hooks/useReservations';
import { clientService, ClientFormData } from '../../../services/client.service';
import { signatureService } from '../../../services/signature.service';
import { toast } from 'react-hot-toast';
import { ClientCoreFormFields } from '../../Clients/ClientCoreFormFields';

interface OccupantForm {
  nom: string;
  prenom: string;
  room_id: number | '';
  telephone: string;
  email: string;
}

const parseExtraServices = (raw: Reservation['services_extras']): ReservationExtraService[] => {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const newExtraService = (type: ReservationExtraService['type'], date = ''): ReservationExtraService => ({
  type,
  description: '',
  date,
  heure: '',
  personnes: 1,
  prix: 0,
});

// Clé de comparaison d'un transfert/excursion entre l'état payé et l'état actuel.
const extraServiceKey = (item: ReservationExtraService) =>
  `${item.type}|${String(item.description || '').trim().toLowerCase()}|${item.date || ''}|${Number(item.prix) || 0}`;
const extraServiceLabel = (item: ReservationExtraService) =>
  `${item.type === 'TRANSFERT' ? 'Transfert' : item.type === 'EXCURSION' ? 'Excursion' : 'Piscine SPA'}${item.description ? ` : ${item.description}` : ''}`;
const paymentMethodLabels: Record<string, string> = {
  ESPECES: 'Espèces', TPE: 'TPE', MVOLA: 'MVola', ORANGE_MONEY: 'Orange Money',
  CARTE: 'Carte bancaire', VIREMENT: 'Virement', CREDIT: 'Crédit', GRATUIT: 'Gratuit',
};
const cleanNamePart = (value: unknown) => {
  const part = String(value ?? '').trim();
  return ['null', 'undefined'].includes(part.toLowerCase()) ? '' : part;
};
const clientDisplayName = (client?: Pick<Client, 'prenom' | 'nom'> | null) =>
  [cleanNamePart(client?.prenom), cleanNamePart(client?.nom)].filter(Boolean).join(' ');
const dateKey = (value: string | Date) => {
  if (value instanceof Date) {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  return value.slice(0, 10);
};
const dateFromKey = (value: string) => {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
};
const addDays = (value: string, days: number) => {
  const date = dateFromKey(value);
  date.setDate(date.getDate() + days);
  return dateKey(date);
};
const getMonthDays = (month: Date) => {
  const firstDay = new Date(month.getFullYear(), month.getMonth(), 1);
  const offset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  return [
    ...Array.from({ length: offset }, () => null),
    ...Array.from({ length: daysInMonth }, (_, index) => dateKey(new Date(month.getFullYear(), month.getMonth(), index + 1))),
  ];
};

interface ReservationFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialData: Reservation | null;
  prefill?: Partial<Reservation>;
  scheduleLocked?: boolean;
  batchSelections?: Partial<Reservation>[];
  batchCurrentIndex?: number;
  onSuccess?: () => void;
}

export const ReservationFormModal: React.FC<ReservationFormModalProps> = ({
  isOpen,
  onClose,
  initialData,
  prefill,
  scheduleLocked = false,
  batchSelections = [],
  batchCurrentIndex = 0,
  onSuccess,
}) => {
  // Récupération des données
  const { rooms, loading: roomsLoading, error: roomsError, loadRooms } = useRooms();
  const { clients, loading: clientsLoading, error: clientsError, loadClients } = useClients();
  const { createReservation, updateReservation, reservations, loading: reservationsLoading, loadReservations } = useReservations();
  
  const [formData, setFormData] = useState<Partial<Reservation>>({
    client_id: undefined,
    room_id: undefined,
    date_arrivee: '',
    date_depart: '',
    pdj_inclus: false,
    formule_repas: 'SANS_PENSION',
    pdj_article_nom: 'Petit-déjeuner continental',
    pdj_tarif: 22000,
    decoration_type: null,
    lit_bebe: false,
    lit_supplementaire: false,
    montant_total: 0,
    statut: 'CONFIRMEE',
    is_danger: false,
    observation: '',
    type_reservation: 'BOOKING',
    origine_reservation: 'DESK',
    laundry_included: false,
    laundry_price: 0,
    manual_price: 0,
  });

  const [selectedRoom, setSelectedRoom] = useState<Room | null>(null);
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [tarifCategory, setTarifCategory] = useState<'SOCIETE' | 'TOUR_OPERATEUR' | 'PUBLIC'>('PUBLIC');
  const [occupants, setOccupants] = useState<OccupantForm[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [discountMode, setDiscountMode] = useState<'none' | 'discount'>('none');
  const [discountPercent, setDiscountPercent] = useState(0);
  const [clientSearchTerm, setClientSearchTerm] = useState('');
  const [showAllClients, setShowAllClients] = useState(false);
  const [isArrivalCalendarOpen, setIsArrivalCalendarOpen] = useState(false);
  const [arrivalCalendarMonth, setArrivalCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [roomAvailabilityError, setRoomAvailabilityError] = useState<string | null>(null);
  const [showAvailabilityModal, setShowAvailabilityModal] = useState(false);
  const [exchangeRate, setExchangeRate] = useState<string>('');
  const todayKey = dateKey(new Date());
  const isPlanningPrefill = !initialData && Boolean(prefill?.room_id && prefill?.date_arrivee);
  const isScheduleLocked = scheduleLocked && batchSelections.length > 1;
  const roomReservations = reservations.filter(res =>
    res.room_id === formData.room_id &&
    res.id !== initialData?.id &&
    !['ANNULEE', 'NO_SHOW', 'TERMINEE'].includes(String(res.statut || '').toUpperCase())
  );
  const minimumArrivalDate = todayKey;
  const nextArrivalDate = (arrivalDate: string) => roomReservations
    .map(reservation => dateKey(reservation.date_arrivee))
    .filter(date => date > arrivalDate)
    .sort()[0];
  const isArrivalDateUnavailable = (arrivalDate: string) =>
    (arrivalDate < minimumArrivalDate && arrivalDate !== initialData?.date_arrivee.slice(0, 10)) ||
    roomReservations.some(reservation =>
      dateKey(reservation.date_arrivee) <= arrivalDate && dateKey(reservation.date_depart) > arrivalDate
    );
  const maxDepartureDate = formData.date_arrivee ? nextArrivalDate(formData.date_arrivee) : undefined;
  // Transferts & excursions saisis manuellement (hors remise, ajoutés au total)
  const [extraServices, setExtraServices] = useState<ReservationExtraService[]>([]);
  const extrasTotal = extraServices.reduce((sum, item) => sum + (Number(item.prix) || 0), 0);
  const isBatchCreation = !initialData && batchSelections.length > 1;
  const occupantSelectableRooms = isBatchCreation
    ? rooms.filter((room) => batchSelections.some((selection) => Number(selection.room_id) === room.id))
    : rooms;
  const updateExtraService = (index: number, patch: Partial<ReservationExtraService>) => {
    setExtraServices(prev => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  // Paiements déjà encaissés : seule la rectification (reste à payer) compte dans le total.
  const [payments, setPayments] = useState<ReservationPayment[]>([]);
  const montantPaye = Number(initialData?.montant_paye || 0);
  const grandTotal = (formData.montant_total || 0) + extrasTotal;
  const breakfastIncluded = Boolean(formData.formule_repas && formData.formule_repas !== 'SANS_PENSION');
  const allMealPlanOptions = [
    ['SANS_PENSION', 'Petit-déjeuner non inclus'],
    ['PETIT_DEJEUNER', 'Petit-déjeuner inclus'],
    ['BED_AND_BREAKFAST', 'Bed & Breakfast (B&B)'],
    ['BED_EN_LIT', 'Bed en lit'],
    ['DEMI_PENSION', 'Demi-pension'],
    ['PENSION_COMPLETE', 'Pension complète'],
  ] as const;
  const selectedMealPlan = formData.formule_repas || (formData.pdj_inclus ? 'PETIT_DEJEUNER' : 'SANS_PENSION');
  const mealPlanOptions = tarifCategory === 'SOCIETE'
    ? allMealPlanOptions.filter(([formule]) => formule === 'SANS_PENSION' || formule === 'PETIT_DEJEUNER'
      || formule === selectedMealPlan)
    : allMealPlanOptions;
  const breakfastArticleOptions = tarifCategory === 'SOCIETE'
    ? ['Petit-déjeuner classique', 'Viennoiserie', 'Jus naturel', 'Yaourt', 'Déjeuner picnic']
    : ['Petit-déjeuner continental', 'Déjeuner picnic'];
  const batchRoomTotals = isBatchCreation ? batchSelections.map((selection) => {
    const room = rooms.find((item) => item.id === Number(selection.room_id));
    const arrival = String(selection.date_arrivee || '').slice(0, 10);
    const departure = String(selection.date_depart || '').slice(0, 10);
    const nights = arrival && departure ? Math.max(0, Math.ceil((new Date(departure).getTime() - new Date(arrival).getTime()) / 86400000)) : 0;
    let total = formData.type_reservation === 'GRATUIT' ? 0
      : formData.type_reservation === 'BOOKING' && Number(formData.manual_price || 0) > 0
        ? nights * Number(formData.manual_price || 0) * (parseFloat(exchangeRate) || 39.76)
        : nights * Number(room?.prix_nuit || 0);
    if (formData.type_reservation !== 'GRATUIT' && formData.laundry_included) total += Number(formData.laundry_price || 0);
    if (discountMode === 'discount' && discountPercent > 0) total *= 1 - discountPercent / 100;
    return { selection, nights, total };
  }) : [];
  const batchAccommodationTotal = batchRoomTotals.reduce((sum, item) => sum + item.total, 0);
  const batchGrandTotal = batchAccommodationTotal + extrasTotal;
  const resteAPayer = Math.round((grandTotal - montantPaye) * 100) / 100;

  useEffect(() => {
    if (!isOpen || !initialData?.id) {
      setPayments([]);
      return;
    }
    let cancelled = false;
    reservationService.getReservationPayments(initialData.id)
      .then(rows => { if (!cancelled) setPayments(rows); })
      .catch(() => { if (!cancelled) setPayments([]); });
    return () => { cancelled = true; };
  }, [isOpen, initialData?.id, montantPaye]);

  // Détail de la rectification = différence entre l'état actuel et ce qui a été payé
  // lors du dernier encaissement (blanchisserie, transferts/excursions ajoutés ou retirés).
  const rectification = useMemo(() => {
    if (montantPaye <= 0) return null;
    const lines: Array<{ label: string; montant: number }> = [];
    const paidIndexes = new Set<number>();
    const snapshot = payments.length ? payments[payments.length - 1].details : null;
    if (snapshot) {
      const currentLaundry = formData.laundry_included ? Number(formData.laundry_price || 0) : 0;
      const laundryDiff = currentLaundry - Number(snapshot.laundry_price || 0);
      if (laundryDiff !== 0) lines.push({ label: laundryDiff > 0 ? 'Blanchisserie' : 'Blanchisserie retirée', montant: laundryDiff });

      const remaining = [...(snapshot.services_extras || [])];
      extraServices.forEach((item, index) => {
        const matchIndex = remaining.findIndex(paid => extraServiceKey(paid) === extraServiceKey(item));
        if (matchIndex >= 0) {
          remaining.splice(matchIndex, 1);
          paidIndexes.add(index);
        } else {
          lines.push({ label: extraServiceLabel(item), montant: Number(item.prix) || 0 });
        }
      });
      remaining.forEach(paid => lines.push({ label: `${extraServiceLabel(paid)} (retiré)`, montant: -(Number(paid.prix) || 0) }));
    }
    const explained = lines.reduce((sum, line) => sum + line.montant, 0);
    const other = Math.round((resteAPayer - explained) * 100) / 100;
    if (Math.abs(other) >= 1) lines.push({ label: snapshot ? 'Ajustement hébergement' : 'Rectification', montant: other });
    return { lines, paidIndexes };
  }, [montantPaye, payments, formData.laundry_included, formData.laundry_price, extraServices, resteAPayer]);

  // Données du ticket 80 mm, construites depuis l'état actuel du formulaire.
  const buildReceiptData = (): HotelReceiptData => {
    const laundry = formData.laundry_included ? Number(formData.laundry_price || 0) : 0;
    return {
      reservationId: initialData?.id,
      clientName: clientDisplayName(selectedClient),
      roomNumber: selectedRoom ? String(selectedRoom.numero) : '',
      dateArrivee: formData.date_arrivee,
      dateDepart: formData.date_depart,
      typeReservation: formData.type_reservation,
      pdjInclus: Boolean(formData.pdj_inclus),
      hebergement: Math.max(0, (formData.montant_total || 0) - laundry),
      laundry,
      remisePourcentage: discountMode === 'discount' ? discountPercent : 0,
      extras: extraServices,
      total: grandTotal,
      montantPaye,
      montantEncaisse: Number(initialData?.montant_encaisse ?? montantPaye),
      montantCredit: Number(initialData?.montant_credit || 0),
      montantGratuit: Number(initialData?.montant_gratuit || 0),
      payments,
      rectificationLines: rectification?.lines,
    };
  };

  // Blanchisserie : ajuste le total par différence, sans recalculer l'hébergement
  // (une réservation déjà payée garde son prix de chambre / taux Booking d'origine).
  const applyLaundry = (included: boolean, price: number) => {
    setFormData(prev => {
      const factor = discountMode === 'discount' && discountPercent > 0 ? 1 - discountPercent / 100 : 1;
      const oldPart = prev.laundry_included ? Number(prev.laundry_price || 0) : 0;
      const newPart = included ? price : 0;
      return {
        ...prev,
        laundry_included: included,
        laundry_price: price,
        montant_total: Math.max(0, (prev.montant_total || 0) + (newPart - oldPart) * factor),
      };
    });
  };

  // États pour le formulaire de création rapide de client
  // Réutilise les mêmes champs que la page "Clients" (voir ClientCoreFormFields)
  // au lieu d'un formulaire réduit dupliqué.
  const [showClientModal, setShowClientModal] = useState(false);
  const emptyQuickClientData: ClientFormData = {
    type_client: 'INDIVIDUEL',
    nom: '',
    prenom: '',
    telephone: '',
    email: '',
    adresse: '',
    date_naissance: '',
    type_piece: '',
    numero_piece: '',
    code_client: '',
    statut: 'ACTIF',
  };
  const [quickClientData, setQuickClientData] = useState<ClientFormData>(emptyQuickClientData);
  const [quickClientErrors, setQuickClientErrors] = useState<Record<string, string>>({});
  const [isSubmittingClient, setIsSubmittingClient] = useState(false);
  const [quickClientSignature, setQuickClientSignature] = useState<string | null>(null);

  // Charger les données au montage et quand le modal s'ouvre
  useEffect(() => {
    if (isOpen) {
      loadRooms();
      loadClients();
      void loadReservations();
    }
  }, [isOpen, loadRooms, loadClients, loadReservations]);

  // Initialiser le formulaire avec les données de la réservation
  useEffect(() => {
    if (isOpen && initialData) {
      const initialExtras = parseExtraServices(initialData.services_extras);
      const initialExtrasTotal = Number(initialData.services_extras_total)
        || initialExtras.reduce((sum, item) => sum + (Number(item.prix) || 0), 0);
      setExtraServices(initialExtras);
      setFormData({
        client_id: initialData.client_id,
        room_id: initialData.room_id,
        date_arrivee: initialData.date_arrivee?.split('T')[0] || '',
        date_depart: initialData.date_depart?.split('T')[0] || '',
        pdj_inclus: Boolean(initialData.pdj_inclus),
        formule_repas: initialData.formule_repas || (initialData.pdj_inclus ? 'PETIT_DEJEUNER' : 'SANS_PENSION'),
        pdj_article_nom: initialData.pdj_article_nom || 'Petit-déjeuner continental',
        pdj_tarif: Number(initialData.pdj_tarif ?? 22000),
        decoration_type: initialData.decoration_type || null,
        lit_bebe: Boolean(initialData.lit_bebe),
        lit_supplementaire: Boolean(initialData.lit_supplementaire),
        is_danger: Boolean(initialData.is_danger),
        observation: initialData.observation || '',
        // montant_total du formulaire = partie hébergement ; les extras sont ajoutés à l'envoi
        montant_total: Math.max(0, Number(initialData.montant_total || 0) - initialExtrasTotal),
        statut: initialData.statut || 'CONFIRMEE',
        type_reservation: initialData.type_reservation || 'BOOKING',
        origine_reservation: initialData.origine_reservation || 'DESK',
        laundry_included: Boolean(initialData.laundry_included),
        laundry_price: initialData.laundry_price || 0,
        manual_price: initialData.manual_price || 0,
      });
      setDiscountPercent(initialData.remise_pourcentage || 0);
      setDiscountMode(initialData.remise_pourcentage ? 'discount' : 'none');
      
      const room = rooms.find(r => r.id === initialData.room_id);
      setSelectedRoom(room || null);
      
      const client = clients.find(c => c.id === initialData.client_id);
      setSelectedClient(client || null);
      setTarifCategory(client?.type_client === 'TOUR_OPERATEUR' ? 'TOUR_OPERATEUR' : client?.type_client && client.type_client !== 'INDIVIDUEL' ? 'SOCIETE' : 'PUBLIC');
    } else if (isOpen && !initialData) {
      setFormData({
        client_id: undefined,
        room_id: undefined,
        date_arrivee: '',
        date_depart: '',
        pdj_inclus: false,
        formule_repas: 'SANS_PENSION',
        pdj_article_nom: 'Petit-déjeuner continental',
        pdj_tarif: 22000,
        decoration_type: null,
        lit_bebe: false,
        lit_supplementaire: false,
        is_danger: false,
        observation: '',
        montant_total: 0,
        statut: 'CONFIRMEE',
        type_reservation: 'BOOKING',
        origine_reservation: 'DESK',
        laundry_included: false,
        laundry_price: 0,
        manual_price: 0,
        exchange_rate: 0,
        ...prefill,
      });
      setDiscountPercent(0);
      setDiscountMode('none');
      setSelectedRoom(rooms.find(room => room.id === prefill?.room_id) || null);
      setSelectedClient(null);
      setTarifCategory('PUBLIC');
      setOccupants([]);
      setExchangeRate('');
      setExtraServices([]);
      setIsArrivalCalendarOpen(false);
    }
    setErrors({});
    setApiError(null);
    setRoomAvailabilityError(null);
    setShowAvailabilityModal(false);
    setClientSearchTerm('');
    setShowAllClients(false);
  }, [initialData, isOpen, rooms, clients, prefill]);

  const handleRoomChange = async (roomId: number) => {
    const room = rooms.find(r => r.id === roomId);
    setSelectedRoom(room || null);
    setFormData({ ...formData, room_id: roomId });
    setRoomAvailabilityError(null);
    
    // Check room availability if dates are set
    if (formData.date_arrivee && formData.date_depart) {
      try {
        const exclude = initialData ? `&exclude_reservation_id=${initialData.id}` : '';
        const response = await api.get(`/api/hebergement/rooms/availability?room_id=${roomId}&date_arrivee=${formData.date_arrivee}&date_depart=${formData.date_depart}${exclude}`);
        const data = response.data.data;
        if (!data.available) {
          setRoomAvailabilityError('Cette chambre est déjà réservée sur cette période.');
        } else {
          setRoomAvailabilityError(null);
        }
      } catch (error) {
        console.error('Error checking room availability:', error);
      }
    }
    
    calculateTotal(room as any, formData.date_arrivee, formData.date_depart);
  };

  const handleClientChange = (clientId: number) => {
    const client = clients.find(c => c.id === clientId);
    setSelectedClient(client || null);
    setTarifCategory(client?.type_client === 'TOUR_OPERATEUR' ? 'TOUR_OPERATEUR' : client?.type_client && client.type_client !== 'INDIVIDUEL' ? 'SOCIETE' : 'PUBLIC');
    setFormData({ ...formData, client_id: clientId });
  };

  const calculateTotal = (room: Room | null, arrivee?: string, depart?: string) => {
    if (formData.type_reservation === 'GRATUIT') {
      setFormData(prev => ({ ...prev, montant_total: 0 }));
      return;
    }

    if (arrivee && depart && room?.prix_nuit) {
      const days = Math.ceil(
        (new Date(depart).getTime() - new Date(arrivee).getTime()) / 
        (1000 * 60 * 60 * 24)
      );
      if (days > 0) {
        let total = 0;
        
        // For Booking.com, use manual price per night, multiply by nights, then convert to Ariary
        if (formData.type_reservation === 'BOOKING' && (formData.manual_price || 0) > 0) {
          // Price per night × number of nights = total EUR
          const rate = parseFloat(exchangeRate) || 39.76;
          const totalEur = (formData.manual_price || 0) * days;
          // Convert total EUR to Ariary
          total = totalEur * rate;
        } else {
          // For On-site, use room's normal price
          total = days * (room.prix_nuit || 0);
        }
        
        // Add laundry price if included
        if (formData.laundry_included) {
          total += formData.laundry_price || 0;
        }
        
        // Apply discount (only for On-site or if manual price not set for Booking)
        if (discountMode === 'discount' && discountPercent > 0) {
          total = total * (1 - discountPercent / 100);
        }
        
        const newTotal = total;
        setFormData(prev => ({
          ...prev,
          montant_total: newTotal
        }));
      }
    }
  };

  useEffect(() => {
    if (!isOpen || !isPlanningPrefill || initialData) return;
    calculateTotal(selectedRoom, formData.date_arrivee, formData.date_depart);
  }, [
    isOpen,
    isPlanningPrefill,
    initialData,
    selectedRoom,
    formData.date_arrivee,
    formData.date_depart,
    formData.type_reservation,
    formData.manual_price,
    formData.laundry_included,
    formData.laundry_price,
    exchangeRate,
    discountMode,
    discountPercent,
    formData.formule_repas,
    formData.pdj_tarif,
  ]);

  const handleDateChange = async (field: 'date_arrivee' | 'date_depart', value: string) => {
    const arrivee = field === 'date_arrivee' ? value : formData.date_arrivee;
    let depart = field === 'date_depart' ? value : formData.date_depart;

    if (field === 'date_arrivee' && value && isArrivalDateUnavailable(value)) {
      setErrors(prev => ({ ...prev, date_arrivee: 'Cette date est passée ou déjà réservée pour cette chambre.' }));
      return;
    }

    if (field === 'date_depart' && arrivee) {
      const nextArrival = nextArrivalDate(arrivee);
      if (value <= arrivee || (nextArrival && value > nextArrival)) {
        setErrors(prev => ({ ...prev, date_depart: 'La date de départ doit précéder la prochaine réservation.' }));
        return;
      }
    }

    if (field === 'date_arrivee' && arrivee) {
      const nextArrival = nextArrivalDate(arrivee);
      if (!depart || depart <= arrivee || (nextArrival && depart > nextArrival)) {
        depart = nextArrival || addDays(arrivee, 1);
      }
    }

    setErrors(prev => ({ ...prev, [field]: '' }));
    setFormData(prev => ({ ...prev, date_arrivee: arrivee, date_depart: depart }));
    setIsArrivalCalendarOpen(false);
    calculateTotal(selectedRoom, arrivee, depart);

    if (formData.room_id && arrivee && depart) {
      try {
        const exclude = initialData ? `&exclude_reservation_id=${initialData.id}` : '';
        const response = await api.get(`/api/hebergement/rooms/availability?room_id=${formData.room_id}&date_arrivee=${arrivee}&date_depart=${depart}${exclude}`);
        if (!response.data.data.available) {
          setRoomAvailabilityError('Cette chambre est déjà réservée sur cette période.');
        } else {
          setRoomAvailabilityError(null);
        }
      } catch (error) {
        console.error('Error checking room availability:', error);
      }
    }
  };

  // Validation du formulaire client rapide (mêmes règles que la page Clients)
  const validateQuickClient = (): boolean => {
    const errors: Record<string, string> = {};

    const typeClient = quickClientData.type_client || 'INDIVIDUEL';
    if (typeClient === 'INDIVIDUEL' && !quickClientData.nom?.trim()) {
      errors.nom = 'Le nom est requis';
    }
    if (typeClient !== 'INDIVIDUEL' && !quickClientData.nom_societe?.trim()) {
      errors.nom_societe = 'Le nom de société est requis';
    }
    for (const field of ['adresse', 'telephone', 'email'] as const) {
      if (!quickClientData[field]?.trim()) errors[field] = `${field} est requis`;
    }
    if (typeClient === 'TOUR_OPERATEUR' && !quickClientData.reference_client?.trim()) {
      errors.reference_client = 'La référence client est requise';
    }
    if (quickClientData.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(quickClientData.email)) {
      errors.email = 'Email invalide';
    }
    if (quickClientData.telephone && !/^[0-9+\s-]{8,}$/.test(quickClientData.telephone)) {
      errors.telephone = 'Téléphone invalide';
    }

    setQuickClientErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const closeQuickClientModal = () => {
    setShowClientModal(false);
    setQuickClientData(emptyQuickClientData);
    setQuickClientErrors({});
    setQuickClientSignature(null);
  };

  const handleQuickClientChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value, type } = e.target;
    const checked = (e.target as HTMLInputElement).checked;

    setQuickClientData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));

    if (quickClientErrors[name]) {
      setQuickClientErrors(prev => ({ ...prev, [name]: '' }));
    }
  };

  // Création rapide d'un client
  const handleQuickClientSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateQuickClient()) {
      toast.error('Veuillez corriger les erreurs');
      return;
    }

    setIsSubmittingClient(true);

    try {
      const newClient = await clientService.createClient(quickClientData);

      if (quickClientSignature) {
        await signatureService.createSignature('client_kyc', newClient.id, quickClientSignature, newClient.id);
      }

      toast.success(`Client créé avec succès — code ${newClient.code_client}`);

      // Recharger la liste des clients
      await loadClients();

      // Sélectionner automatiquement le nouveau client
      setSelectedClient(newClient);
      setFormData(prev => ({ ...prev, client_id: newClient.id }));
      setClientSearchTerm(`${newClient.prenom || ''} ${newClient.nom}`.trim());
      setShowAllClients(false);

      // Fermer le modal de création
      closeQuickClientModal();
    } catch (error: any) {
      const errorMessage = error.response?.data?.message || 'Erreur lors de la création du client';
      toast.error(errorMessage);
      setQuickClientErrors({ general: errorMessage });
    } finally {
      setIsSubmittingClient(false);
    }
  };

  const validateForm = (): boolean => {
    const newErrors: Record<string, string> = {};
    
    if (!formData.client_id) {
      newErrors.client_id = 'Veuillez sélectionner un client';
    }
    if (!formData.room_id) {
      newErrors.room_id = 'Veuillez sélectionner une chambre';
    }
    if (!formData.date_arrivee) {
      newErrors.date_arrivee = 'Veuillez sélectionner une date d\'arrivée';
    }
    if (!formData.date_depart) {
      newErrors.date_depart = 'Veuillez sélectionner une date de départ';
    }
    if (formData.date_arrivee && formData.date_depart) {
      const arrivee = new Date(formData.date_arrivee);
      const depart = new Date(formData.date_depart);
      if (depart <= arrivee) {
        newErrors.date_depart = 'La date de départ doit être après la date d\'arrivée';
      }
    }
    if (formData.montant_total !== undefined && formData.montant_total !== null && Number(formData.montant_total) < 0) {
      newErrors.montant_total = 'Le montant ne peut pas être négatif';
    }
    extraServices.forEach((item, index) => {
      if (!item.description.trim()) {
        newErrors[`extra_${index}`] = `${item.type === 'TRANSFERT' ? 'Transfert' : 'Excursion'} n°${index + 1} : description obligatoire`;
      } else if (Number(item.prix) < 0) {
        newErrors[`extra_${index}`] = `${item.type === 'TRANSFERT' ? 'Transfert' : 'Excursion'} n°${index + 1} : prix invalide`;
      }
    });

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (breakfastIncluded && tarifCategory === 'SOCIETE'
      && !breakfastArticleOptions.includes(String(formData.pdj_article_nom || ''))) {
      toast.error('Choisissez un seul élément du petit-déjeuner pour le client Société.');
      return;
    }
    
    if (!validateForm()) {
      toast.error('Veuillez corriger les erreurs du formulaire');
      return;
    }

    let scheduleReason = '';
    const scheduleChanged = Boolean(initialData && (
      Number(formData.room_id) !== Number(initialData.room_id)
      || String(formData.date_arrivee).slice(0, 10) !== String(initialData.date_arrivee).slice(0, 10)
      || String(formData.date_depart).slice(0, 10) !== String(initialData.date_depart).slice(0, 10)
    ));
    if (scheduleChanged) {
      const answer = window.prompt('Motif du déplacement ou du changement de dates de cette réservation :');
      if (answer === null) return;
      scheduleReason = answer.trim();
      if (!scheduleReason) { toast.error('Le motif du déplacement est obligatoire.'); return; }
    }

    setIsSubmitting(true);
    setApiError(null);

    try {
      // Recheck every selected room/date before creating the batch.
      const selectionsToCreate = isBatchCreation ? batchSelections : [{
        room_id: formData.room_id,
        date_arrivee: formData.date_arrivee,
        date_depart: formData.date_depart,
      }];
      for (const selection of selectionsToCreate) {
        if (!selection.room_id || !selection.date_arrivee || !selection.date_depart) continue;
        try {
          const exclude = initialData ? `&exclude_reservation_id=${initialData.id}` : '';
          const response = await api.get(`/api/hebergement/rooms/availability?room_id=${selection.room_id}&date_arrivee=${selection.date_arrivee}&date_depart=${selection.date_depart}${exclude}`);
          if (!response.data.data.available) {
            throw new Error(`La chambre ${rooms.find((room) => room.id === Number(selection.room_id))?.numero || selection.room_id} est déjà réservée sur la période sélectionnée.`);
          }
        } catch (error) {
          if (error instanceof Error && error.message.includes('déjà réservée')) throw error;
          console.error('Error checking room availability:', error);
          // Le serveur vérifie aussi la disponibilité lors de la mise à jour.
        }
      }

      const submitData = {
        client_id: formData.client_id!,
        room_id: formData.room_id!,
        date_arrivee: formData.date_arrivee!,
        date_depart: formData.date_depart!,
        pdj_inclus: Boolean(formData.pdj_inclus),
        formule_repas: formData.formule_repas || (formData.pdj_inclus ? 'PETIT_DEJEUNER' : 'SANS_PENSION'),
        pdj_article_nom: breakfastIncluded ? String(formData.pdj_article_nom || 'Petit-déjeuner continental').trim() : '',
        pdj_tarif: breakfastIncluded ? Number(formData.pdj_tarif || 0) : 0,
        decoration_type: formData.decoration_type || null,
        lit_bebe: Boolean(formData.lit_bebe),
        lit_supplementaire: Boolean(formData.lit_supplementaire),
        is_danger: Boolean(formData.is_danger),
        observation: String(formData.observation || '').trim(),
        pax: initialData?.pax == null ? undefined : Math.max(1, Number(initialData.pax)
          + Number(Boolean(formData.lit_supplementaire))
          - Number(Boolean(initialData.lit_supplementaire))),
        montant_total: (formData.montant_total || 0) + extrasTotal,
        services_extras: extraServices.map(item => ({
          ...item,
          description: item.description.trim(),
          personnes: Number(item.personnes) || 0,
          prix: Number(item.prix) || 0,
        })),
        statut: formData.statut || 'CONFIRMEE',
        remise_pourcentage: discountMode === 'discount' ? discountPercent : 0,
        type_reservation: formData.type_reservation || 'BOOKING',
        laundry_included: Boolean(formData.laundry_included),
        laundry_price: formData.laundry_price || 0,
        manual_price: formData.manual_price || 0,
        exchange_rate: parseFloat(exchangeRate) || 39.76,
        tarif_category: tarifCategory,
        occupants: occupants.map((occupant) => ({
          ...occupant,
          room_id: Number(occupant.room_id),
        })),
        ...(scheduleChanged ? { reason: scheduleReason } : {}),
      };

      if (initialData) {
        await updateReservation(initialData.id, submitData);
        toast.success('Réservation mise à jour avec succès');
      } else if (isBatchCreation) {
        const reservationGroupId = `grp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        for (let index = 0; index < batchRoomTotals.length; index += 1) {
          const { selection, total } = batchRoomTotals[index];
          const roomId = Number(selection.room_id);
          const servicesForReservation = index === 0 ? submitData.services_extras : [];
          await createReservation({
            ...submitData,
            room_id: roomId,
            reservation_group_id: reservationGroupId,
            date_arrivee: String(selection.date_arrivee).slice(0, 10),
            date_depart: String(selection.date_depart).slice(0, 10),
            montant_total: total + (index === 0 ? extrasTotal : 0),
            services_extras: servicesForReservation,
            occupants: submitData.occupants.filter((occupant) => Number(occupant.room_id) === roomId),
          });
        }
        toast.success(`${batchRoomTotals.length} réservation(s) créée(s) en une seule opération`);
      } else {
        await createReservation(submitData);
        toast.success('Réservation créée avec succès');
      }

      if (onSuccess) {
        onSuccess();
      } else {
        onClose();
      }
    } catch (error: any) {
      const errorMessage = error.response?.data?.message || 'Erreur lors de la sauvegarde';
      setApiError(errorMessage);
      toast.error(errorMessage);
      console.error('❌ Erreur:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const getNightsCount = (): number => {
    if (formData.date_arrivee && formData.date_depart) {
      return Math.ceil(
        (new Date(formData.date_depart).getTime() - new Date(formData.date_arrivee).getTime()) / 
        (1000 * 60 * 60 * 24)
      );
    }
    return 0;
  };

  const nights = getNightsCount();
  const manualPrice = formData.manual_price ?? 0;
  const normalizedClientSearch = clientSearchTerm.toLowerCase();
  const filteredClients = clients.filter(client =>
    !normalizedClientSearch ||
    client.nom?.toLowerCase().includes(normalizedClientSearch) ||
    client.prenom?.toLowerCase().includes(normalizedClientSearch) ||
    client.telephone?.includes(clientSearchTerm)
  );

  // Affichage du chargement
  if (roomsLoading || clientsLoading) {
    return (
      <Modal isOpen={isOpen} onClose={onClose} size="lg">
        <div className="p-6 flex items-center justify-center min-h-[300px]">
          <div className="text-center">
            <Loader size={40} className="animate-spin text-accent mx-auto mb-4" />
            <p className="text-muted">Chargement des données...</p>
            <p className="text-muted text-sm">Clients et chambres</p>
          </div>
          <label className="block text-sm font-medium text-primary mt-3">Origine de la réservation *</label>
          <select
            value={formData.origine_reservation || 'DESK'}
            onChange={(event) => setFormData(prev => ({ ...prev, origine_reservation: event.target.value as Reservation['origine_reservation'] }))}
            className="w-full p-2 rounded-lg border border-base bg-surface text-primary"
            disabled={isSubmitting}
          >
            <option value="TELEPHONE">Téléphone</option>
            <option value="DESK">Desk / Réception</option>
            <option value="MAIL">Email</option>
          </select>
        </div>
      </Modal>
    );
  }

  return (
    <>
      {/* Modal principal */}
      <Modal isOpen={isOpen} onClose={onClose} size="lg">
        <div className="w-full p-4 sm:p-6">
          {/* Header */}
          <div className="relative mb-6">
            <div className="absolute -top-6 -right-6 w-32 h-32 bg-gradient-to-br from-accent/10 to-transparent rounded-full blur-2xl" />
            <div className="flex items-center justify-between relative z-10">
              <div>
                <h3 className="text-2xl font-bold text-primary" style={{ fontFamily: 'Playfair Display, serif' }}>
                  {initialData ? '✏️ Modifier la réservation' : '📅 Nouvelle réservation'}
                </h3>
                <p className="text-muted text-sm mt-1">
                  {initialData 
                    ? 'Modifiez les détails de la réservation' 
                    : 'Créez une nouvelle réservation pour un client'}
                </p>
              </div>
              <button 
                onClick={onClose} 
                className="p-2 rounded-xl hover:bg-surface-2 transition-all duration-300 hover:rotate-90"
                disabled={isSubmitting}
              >
                <X size={22} className="text-muted" />
              </button>
            </div>
          </div>

          {batchSelections.length > 1 && (
            <div className="mb-5 rounded-xl border border-accent/30 bg-accent/5 p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-primary">Chambres et dates sélectionnées</h4>
                <span className="text-xs text-muted">Réservation {batchCurrentIndex + 1} sur {batchSelections.length}</span>
              </div>
              <div className="max-h-36 space-y-1 overflow-y-auto pr-1">
                {batchSelections.map((selection, index) => {
                  const room = rooms.find((item) => item.id === Number(selection.room_id));
                  const isCurrent = index === batchCurrentIndex;
                  return (
                    <div key={`${selection.room_id}-${selection.date_arrivee}-${index}`} className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg px-2.5 py-1.5 text-xs ${isCurrent ? 'bg-accent/15 text-primary ring-1 ring-accent/40' : 'bg-surface/70 text-muted'}`}>
                      <strong>Chambre {room?.numero || selection.room_id}{isCurrent ? ' · En cours' : ''}</strong>
                      <span>{selection.date_arrivee ? formatDate(String(selection.date_arrivee).slice(0, 10)) : 'Date à définir'} → {selection.date_depart ? formatDate(String(selection.date_depart).slice(0, 10)) : 'Date à définir'}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Erreur API */}
          {apiError && (
            <div className="mb-4 p-3 bg-red-500/10 border border-red-500/20 rounded-lg text-red-400 text-sm flex items-center gap-2">
              <AlertCircle size={16} />
              <span>{apiError}</span>
            </div>
          )}

          {/* Aperçu du client sélectionné */}
          {selectedClient && (
            <div className="mb-4 p-3.5 rounded-xl bg-gradient-to-r from-accent-4 to-accent-5 border border-accent/20">
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-accent to-accent-600 flex items-center justify-center text-white font-bold text-base shadow-soft-sm">
                  {cleanNamePart(selectedClient.prenom)[0]}{cleanNamePart(selectedClient.nom)[0] || 'C'}
                </div>
                <div className="flex-1">
                  <p className="text-primary font-semibold text-sm">
                    {clientDisplayName(selectedClient) || 'Client sans nom'}
                  </p>
                  <div className="flex flex-wrap gap-2 text-xs text-muted">
                    {selectedClient.telephone && (
                      <span>📞 {selectedClient.telephone}</span>
                    )}
                    {selectedClient.email && (
                      <span>✉️ {selectedClient.email}</span>
                    )}
                  </div>
                </div>
                <button 
                  onClick={() => {
                    setSelectedClient(null);
                    setFormData(prev => ({ ...prev, client_id: undefined }));
                  }}
                  className="text-muted hover:text-danger transition-colors p-1"
                  disabled={isSubmitting}
                >
                  <X size={15} />
                </button>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Type de réservation - moved to top */}
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-primary">
                <Calendar size={14} className="inline mr-1.5" />
                Type de réservation *
              </label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setFormData(prev => ({ ...prev, type_reservation: 'GRATUIT' }));
                    calculateTotal(selectedRoom, formData.date_arrivee, formData.date_depart);
                  }}
                  className={`p-2 rounded-lg border ${formData.type_reservation === 'GRATUIT' ? 'border-emerald-500 bg-emerald-500/10 text-emerald-400' : 'border-base text-muted'}`}
                  disabled={isSubmitting}
                >
                  Gratuit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFormData(prev => ({ ...prev, type_reservation: 'BOOKING' }));
                    calculateTotal(selectedRoom, formData.date_arrivee, formData.date_depart);
                  }}
                  className={`p-2 rounded-lg border ${formData.type_reservation === 'BOOKING' ? 'border-accent bg-accent/10 text-accent' : 'border-base text-muted'}`}
                  disabled={isSubmitting}
                >
                  Booking
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFormData(prev => ({ ...prev, type_reservation: 'ON_SITE' }));
                    calculateTotal(selectedRoom, formData.date_arrivee, formData.date_depart);
                  }}
                  className={`p-2 rounded-lg border ${formData.type_reservation === 'ON_SITE' ? 'border-accent bg-accent/10 text-accent' : 'border-base text-muted'}`}
                  disabled={isSubmitting}
                >
                  Sur place
                </button>
              </div>
            </div>

            {/* Client avec bouton Ajouter et recherche */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-sm font-medium text-primary">
                  <User size={14} className="inline mr-1.5" />
                  Client *
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setQuickClientData(emptyQuickClientData);
                    setQuickClientErrors({});
                    setQuickClientSignature(null);
                    setShowClientModal(true);
                    clientService.getNextClientCode()
                      .then((code) => setQuickClientData(prev => (prev.code_client ? prev : { ...prev, code_client: code })))
                      .catch((err) => console.error('Erreur aperçu code client:', err));
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-accent text-black hover:bg-accent-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-all"
                >
                  <UserPlus size={14} />
                  Nouveau client
                </button>
              </div>
              <div className="flex gap-2">
                <div className="flex-1 relative">
                  <input
                    type="text"
                    placeholder="Rechercher un client..."
                    value={clientSearchTerm}
                    onChange={(e) => {
                      setClientSearchTerm(e.target.value);
                      setShowAllClients(true);
                    }}
                    onFocus={() => setShowAllClients(true)}
                    className={`input-field w-full text-sm py-2.5 px-3.5 rounded-lg ${
                      errors.client_id ? 'border-red-500 focus:border-red-500' : ''
                    }`}
                    disabled={isSubmitting}
                    style={{ minHeight: '42px' }}
                  />
                  {showAllClients && (
                    <div className="absolute z-10 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-base bg-surface shadow-soft-lg">
                      {filteredClients.map(client => (
                          <button
                            key={client.id}
                            type="button"
                            onClick={() => {
                              handleClientChange(client.id);
                              setClientSearchTerm(clientDisplayName(client));
                              setShowAllClients(false);
                            }}
                            className="block w-full px-3 py-2 text-left text-sm text-primary transition-colors hover:bg-surface-2 focus:bg-surface-2 focus:outline-none"
                          >
                            {clientDisplayName(client) || 'Client sans nom'} {client.telephone ? `- ${client.telephone}` : ''}
                          </button>
                        ))}
                      {filteredClients.length === 0 && (
                        <p className="px-3 py-2 text-sm text-muted">Aucun client trouvé</p>
                      )}
                    </div>
                  )}
                </div>
              </div>
              {errors.client_id && (
                <p className="text-red-400 text-xs flex items-center gap-1">
                  <AlertCircle size={11} /> {errors.client_id}
                </p>
              )}
            </div>

            <section className={`space-y-3 rounded-xl border p-3 ${formData.is_danger ? 'border-red-500/60 bg-red-500/5' : 'border-base bg-surface'}`}>
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={Boolean(formData.is_danger)}
                  onChange={(event) => setFormData((previous) => ({ ...previous, is_danger: event.target.checked }))}
                  disabled={isSubmitting}
                  className="mt-1 accent-red-600"
                />
                <span>
                  <span className={`flex items-center gap-2 text-sm font-semibold ${formData.is_danger ? 'text-red-500' : 'text-primary'}`}><AlertCircle size={16} /> Signaler un client comme dangereux</span>
                  <span className="mt-1 block text-xs text-muted">Une alerte rouge sera visible sur sa réservation dans le planning.</span>
                </span>
              </label>
              <label className="block text-sm font-medium text-primary">Observation
                <textarea
                  value={formData.observation || ''}
                  onChange={(event) => setFormData((previous) => ({ ...previous, observation: event.target.value }))}
                  className="input-field mt-1.5 min-h-20 w-full resize-y rounded-lg px-3 py-2 text-sm"
                  maxLength={5000}
                  placeholder="Ajouter une observation sur cette réservation…"
                  disabled={isSubmitting}
                />
              </label>
            </section>

            {/* Chambre */}
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-primary">
                <DoorOpen size={14} className="inline mr-1.5" />
                Chambre *
              </label>
              <select
                value={formData.room_id || ''}
                onChange={(e) => handleRoomChange(Number(e.target.value))}
                className={`input-field w-full text-sm py-2.5 px-3.5 rounded-lg ${
                  errors.room_id ? 'border-red-500 focus:border-red-500' : ''
                }`}
                required
                disabled={isSubmitting || isBatchCreation}
                style={{ minHeight: '42px' }}
              >
                <option value="">Sélectionner une chambre</option>
                {rooms.map(room => (
                  <option key={room.id} value={room.id}>
                    Chambre {room.numero} - {room.room_type?.nom || 'Standard'}{formData.type_reservation === 'ON_SITE' ? ` - ${formatCurrency(room.prix_nuit || 0)}/nuit` : ''}{room.statut === 'OCCUPEE' && ' (Occupée)'}{room.statut === 'RESERVEE' && ' (Réservée)'}
                  </option>
                ))}
              </select>
              {roomAvailabilityError && (
                <p className="text-red-400 text-xs flex items-center gap-1">
                  <AlertCircle size={11} /> {roomAvailabilityError}
                </p>
              )}
              {errors.room_id && (
                <p className="text-red-400 text-xs flex items-center gap-1">
                  <AlertCircle size={11} /> {errors.room_id}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-primary">Tarif appliqué *</label>
              <select
                value={tarifCategory}
                onChange={(e) => setTarifCategory(e.target.value as typeof tarifCategory)}
                className="input-field w-full text-sm py-2.5 px-3.5 rounded-lg"
                disabled={isSubmitting}
              >
                <option value="PUBLIC">Public</option>
                <option value="SOCIETE">Société</option>
                <option value="TOUR_OPERATEUR">Tour opérateur (T.O.)</option>
              </select>
              <p className="text-xs text-muted">Le montant utilise la grille tarifaire 2026 correspondante.</p>
            </div>

            <div className="space-y-3 rounded-xl border border-base p-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-semibold text-primary">Occupants</h4>
                  <p className="text-xs text-muted">Chaque occupant peut être affecté à une chambre différente.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setOccupants((current) => [...current, { nom: '', prenom: '', room_id: formData.room_id || '', telephone: '', email: '' }])}
                  className="px-3 py-1.5 rounded-lg bg-accent text-black text-xs font-semibold"
                  disabled={isSubmitting}
                >
                  Ajouter un occupant
                </button>
              </div>
              {occupants.map((occupant, index) => (
                <div key={index} className="grid grid-cols-1 md:grid-cols-5 gap-2 items-end">
                  <input
                    value={occupant.nom}
                    onChange={(e) => setOccupants((current) => current.map((item, i) => i === index ? { ...item, nom: e.target.value } : item))}
                    placeholder="Nom *"
                    className="input-field w-full text-sm py-2 px-3 rounded-lg"
                    disabled={isSubmitting}
                  />
                  <input
                    value={occupant.prenom}
                    onChange={(e) => setOccupants((current) => current.map((item, i) => i === index ? { ...item, prenom: e.target.value } : item))}
                    placeholder="Prénom"
                    className="input-field w-full text-sm py-2 px-3 rounded-lg"
                    disabled={isSubmitting}
                  />
                  <select
                    value={occupant.room_id}
                    onChange={(e) => setOccupants((current) => current.map((item, i) => i === index ? { ...item, room_id: Number(e.target.value) || '' } : item))}
                    className="input-field w-full text-sm py-2 px-3 rounded-lg"
                    disabled={isSubmitting}
                  >
                    <option value="">Chambre *</option>
                    {occupantSelectableRooms.map((room) => <option key={room.id} value={room.id}>Ch. {room.numero}</option>)}
                  </select>
                  <input
                    value={occupant.telephone}
                    onChange={(e) => setOccupants((current) => current.map((item, i) => i === index ? { ...item, telephone: e.target.value } : item))}
                    placeholder="Téléphone"
                    className="input-field w-full text-sm py-2 px-3 rounded-lg"
                    disabled={isSubmitting}
                  />
                  <button
                    type="button"
                    onClick={() => setOccupants((current) => current.filter((_, i) => i !== index))}
                    className="px-3 py-2 rounded-lg border border-red-500/40 text-red-400 text-sm"
                    disabled={isSubmitting}
                  >
                    Retirer
                  </button>
                </div>
              ))}
            </div>

            {/* Dates */}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-primary">
                  <Calendar size={14} className="inline mr-1.5" />
                  Date d'arrivée *
                </label>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      const currentDate = formData.date_arrivee ? dateFromKey(formData.date_arrivee) : dateFromKey(todayKey);
                      setArrivalCalendarMonth(new Date(currentDate.getFullYear(), currentDate.getMonth(), 1));
                      setIsArrivalCalendarOpen(open => !open);
                    }}
                    className={`input-field flex min-h-[42px] w-full items-center justify-between rounded-lg px-3.5 py-2.5 text-left text-sm ${
                      errors.date_arrivee ? 'border-red-500 focus:border-red-500' : ''
                    }`}
                    disabled={isSubmitting || isScheduleLocked || !formData.room_id || reservationsLoading}
                  >
                    <span className={formData.date_arrivee ? 'text-primary' : 'text-muted'}>
                      {formData.date_arrivee
                        ? dateFromKey(formData.date_arrivee).toLocaleDateString('fr-FR')
                        : 'Sélectionner une date'}
                    </span>
                    <Calendar size={16} className="text-muted" />
                  </button>
                  {isArrivalCalendarOpen && (
                    <div className="absolute z-30 mt-1 w-full min-w-[280px] rounded-xl border border-base bg-surface p-3 shadow-soft-lg">
                      <div className="mb-3 flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => setArrivalCalendarMonth(month => new Date(month.getFullYear(), month.getMonth() - 1, 1))}
                          disabled={dateKey(new Date(arrivalCalendarMonth.getFullYear(), arrivalCalendarMonth.getMonth(), 1)) <= dateKey(new Date(Number(minimumArrivalDate.slice(0, 4)), Number(minimumArrivalDate.slice(5, 7)) - 1, 1))}
                          className="rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-primary disabled:opacity-40"
                          aria-label="Mois précédent"
                        >
                          <ChevronLeft size={16} />
                        </button>
                        <span className="text-sm font-semibold capitalize text-primary">
                          {arrivalCalendarMonth.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}
                        </span>
                        <button
                          type="button"
                          onClick={() => setArrivalCalendarMonth(month => new Date(month.getFullYear(), month.getMonth() + 1, 1))}
                          className="rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-primary"
                          aria-label="Mois suivant"
                        >
                          <ChevronRight size={16} />
                        </button>
                      </div>
                      <div className="mb-1 grid grid-cols-7 text-center text-xs text-muted">
                        {['Lu', 'Ma', 'Me', 'Je', 'Ve', 'Sa', 'Di'].map(day => <span key={day} className="py-1">{day}</span>)}
                      </div>
                      <div className="grid grid-cols-7 gap-1">
                        {getMonthDays(arrivalCalendarMonth).map((day, index) => {
                          if (!day) return <span key={`empty-${index}`} />;
                          const unavailable = isArrivalDateUnavailable(day);
                          const selected = day === formData.date_arrivee;
                          return (
                            <button
                              key={day}
                              type="button"
                              onClick={() => void handleDateChange('date_arrivee', day)}
                              disabled={unavailable || isSubmitting}
                              className={`h-9 rounded-lg text-sm transition-colors ${
                                selected ? 'bg-accent text-white' :
                                unavailable ? 'cursor-not-allowed text-muted/40 line-through' :
                                'text-primary hover:bg-surface-2'
                              }`}
                              aria-label={`${dateFromKey(day).toLocaleDateString('fr-FR')}${unavailable ? ', indisponible' : ''}`}
                            >
                              {Number(day.slice(8, 10))}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
                {isScheduleLocked && (
                  <p className="text-xs text-muted">La date d'arrivée est fixée par le planning. Vous pouvez toujours choisir une autre chambre.</p>
                )}
                {errors.date_arrivee && (
                  <p className="text-red-400 text-xs flex items-center gap-1">
                    <AlertCircle size={11} /> {errors.date_arrivee}
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-primary">
                  <Calendar size={14} className="inline mr-1.5" />
                  Date de départ *
                </label>
                <input
                  type="date"
                  value={formData.date_depart || ''}
                  onChange={(e) => handleDateChange('date_depart', e.target.value)}
                  className={`input-field w-full text-sm py-2.5 px-3.5 rounded-lg ${
                    errors.date_depart ? 'border-red-500 focus:border-red-500' : ''
                  }`}
                  required
                  min={formData.date_arrivee ? addDays(formData.date_arrivee, 1) : undefined}
                  max={maxDepartureDate}
                  disabled={isSubmitting}
                  style={{ minHeight: '42px' }}
                />
                {errors.date_depart && (
                  <p className="text-red-400 text-xs flex items-center gap-1">
                    <AlertCircle size={11} /> {errors.date_depart}
                  </p>
                )}
              </div>
            </div>

            {/* Manual pricing for Booking */}
            {formData.type_reservation === 'BOOKING' && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label className="block text-sm font-medium text-primary">
                    <DollarSign size={14} className="inline mr-1.5" />
                    Prix en euros (optionnel)
                  </label>
                  <input
                    type="number"
                    step="1"
                    value={formData.manual_price || ''}
                    onChange={(e) => {
                      const newPrice = parseFloat(e.target.value) || 0;
                      setFormData(prev => ({ ...prev, manual_price: newPrice }));
                      // Force calculation with current exchange rate
                      const currentRate = parseFloat(exchangeRate) || 39.76;
                      const currentNights = formData.date_arrivee && formData.date_depart ? 
                        Math.ceil((new Date(formData.date_depart).getTime() - new Date(formData.date_arrivee).getTime()) / (1000 * 60 * 60 * 24)) : 0;
                      if (currentNights > 0 && newPrice > 0) {
                        const totalEur = newPrice * currentNights;
                        const totalAr = totalEur * currentRate;
                        let finalTotal = totalAr;
                        if (formData.laundry_included) {
                          finalTotal += formData.laundry_price || 0;
                        }
                        if (discountMode === 'discount' && discountPercent > 0) {
                          finalTotal = finalTotal * (1 - discountPercent / 100);
                        }
                        setFormData(prev => ({ ...prev, montant_total: finalTotal }));
                      }
                    }}
                    className="input-field w-full text-sm py-2.5 rounded-lg"
                    min="0"
                    placeholder="Laisser vide pour calcul automatique"
                    disabled={isSubmitting}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-sm font-medium text-primary">
                    <DollarSign size={14} className="inline mr-1.5" />
                    Taux de change (EUR → Ariary)
                  </label>
                  <input
                    type="number"
                    step="1"
                    value={exchangeRate}
                    onChange={(e) => {
                      setExchangeRate(e.target.value);
                      // Force recalculation with new exchange rate
                      const newRate = parseFloat(e.target.value) || 39.76;
                      const currentNights = formData.date_arrivee && formData.date_depart ? 
                        Math.ceil((new Date(formData.date_depart).getTime() - new Date(formData.date_arrivee).getTime()) / (1000 * 60 * 60 * 24)) : 0;
                      if (currentNights > 0 && (formData.manual_price || 0) > 0) {
                        const totalEur = (formData.manual_price || 0) * currentNights;
                        const totalAr = totalEur * newRate;
                        let finalTotal = totalAr;
                        if (formData.laundry_included) {
                          finalTotal += formData.laundry_price || 0;
                        }
                        if (discountMode === 'discount' && discountPercent > 0) {
                          finalTotal = finalTotal * (1 - discountPercent / 100);
                        }
                        setFormData(prev => ({ ...prev, montant_total: finalTotal }));
                      }
                    }}
                    className="input-field w-full text-sm py-2.5 rounded-lg"
                    min="0"
                    placeholder="Taux de change"
                    disabled={isSubmitting}
                  />
                </div>
              </div>
            )}

            {/* Laundry option */}
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-primary">
                <CheckCircle size={14} className="inline mr-1.5" />
                Blanchisserie
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => { if (!formData.laundry_included) applyLaundry(true, Number(formData.laundry_price || 0)); }}
                  className={`p-2 rounded-lg border ${formData.laundry_included ? 'border-accent bg-accent/10 text-accent' : 'border-base text-muted'}`}
                  disabled={isSubmitting}
                >
                  Inclure
                </button>
                <button
                  type="button"
                  onClick={() => { if (formData.laundry_included) applyLaundry(false, Number(formData.laundry_price || 0)); }}
                  className={`p-2 rounded-lg border ${!formData.laundry_included ? 'border-accent bg-accent/10 text-accent' : 'border-base text-muted'}`}
                  disabled={isSubmitting}
                >
                  Exclure
                </button>
              </div>
              {formData.laundry_included && (
                <div className="mt-2">
                  <input
                    type="number"
                    value={formData.laundry_price || ''}
                    onChange={(e) => applyLaundry(true, Math.max(0, Number(e.target.value) || 0))}
                    className="input-field w-full text-sm py-2.5 rounded-lg"
                    min="0"
                    placeholder="Prix de la blanchisserie"
                    disabled={isSubmitting}
                  />
                </div>
              )}
            </div>

            <div className="space-y-2 rounded-xl border border-base p-3">
              <label className="block text-sm font-medium text-primary">
                <CheckCircle size={14} className="inline mr-1.5" />
                Petit-déjeuner et pension
              </label>
              <div className="grid gap-2 sm:grid-cols-2">
                {mealPlanOptions.map(([formule, label]) => (
                  <label key={formule} className="flex items-center gap-2 rounded-lg border border-base px-3 py-2 text-sm text-primary">
                    <input
                      type="checkbox"
                      checked={selectedMealPlan === formule}
                      onChange={(event) => {
                        if (!event.target.checked) return;
                        setFormData((previous) => {
                          return { ...previous, formule_repas: formule, pdj_inclus: formule !== 'SANS_PENSION' };
                        });
                      }}
                      disabled={isSubmitting}
                    />
                    {label}
                  </label>
                ))}
              </div>
              {breakfastIncluded && tarifCategory === 'SOCIETE' && (
                <div className="space-y-2 rounded-xl border border-base p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-secondary">Choisissez un seul élément du petit-déjeuner · 22 000 Ar</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {breakfastArticleOptions.map((article) => (
                      <label key={article} className="flex cursor-pointer items-center gap-2 rounded-lg border border-base px-3 py-2.5 text-sm text-primary transition hover:border-accent/60 hover:bg-accent/5">
                        <input
                          type="checkbox"
                          checked={formData.pdj_article_nom === article}
                          onChange={(event) => setFormData((previous) => ({
                            ...previous,
                            pdj_article_nom: event.target.checked ? article : '',
                            pdj_tarif: event.target.checked ? 22000 : 0,
                          }))}
                          disabled={isSubmitting}
                          className="accent-amber-500"
                        />
                        <span>{article}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
              {breakfastIncluded && tarifCategory !== 'SOCIETE' && (
                <label className="block space-y-1 text-sm text-primary">
                  <span className="text-xs font-medium text-secondary">Type de petit-déjeuner</span>
                  <select
                    value={formData.pdj_article_nom || 'Petit-déjeuner continental'}
                    onChange={(event) => setFormData((previous) => ({ ...previous, pdj_article_nom: event.target.value }))}
                    disabled={isSubmitting}
                    className="input-field w-full rounded-lg py-2.5 text-sm"
                  >
                    {breakfastArticleOptions.map((article) => <option key={article} value={article}>{article}</option>)}
                  </select>
                </label>
              )}
            </div>

            <div className="space-y-2 rounded-xl border border-base p-3">
              <p className="text-sm font-medium text-primary">
                <CheckCircle size={14} className="inline mr-1.5" />
                Options de lit
              </p>
              <label className="flex items-center gap-2 rounded-lg border border-base px-3 py-2 text-sm text-primary">
                <input
                  type="checkbox"
                  checked={Boolean(formData.lit_bebe)}
                  onChange={(event) => setFormData((previous) => ({ ...previous, lit_bebe: event.target.checked }))}
                  disabled={isSubmitting}
                />
                Lit bébé
              </label>
              <label className="flex items-center gap-2 rounded-lg border border-base px-3 py-2 text-sm text-primary">
                <input
                  type="checkbox"
                  checked={Boolean(formData.lit_supplementaire)}
                  onChange={(event) => setFormData((previous) => ({ ...previous, lit_supplementaire: event.target.checked }))}
                  disabled={isSubmitting}
                />
                Lit supplémentaire (+1 personne)
              </label>
            </div>

            <div className="space-y-2 rounded-xl border border-base p-3">
              <label htmlFor="reservation-decoration" className="block text-sm font-medium text-primary">
                Chambre à décorer <span className="text-xs font-normal text-muted">(facultatif)</span>
              </label>
              <select
                id="reservation-decoration"
                value={formData.decoration_type || ''}
                onChange={(event) => setFormData((previous) => ({
                  ...previous,
                  decoration_type: (event.target.value || null) as Reservation['decoration_type'],
                }))}
                disabled={isSubmitting}
                className="input-field w-full rounded-lg py-2.5 text-sm"
              >
                <option value="">Aucune décoration</option>
                <option value="NUIT_DE_NOCES">Nuit de noces</option>
                <option value="ANNIVERSAIRE_MARIAGE">Anniversaire de mariage</option>
                <option value="SAINT_VALENTIN">Saint-Valentin</option>
                <option value="ANNIVERSAIRE">Anniversaire</option>
              </select>
            </div>

            {/* Piscine SPA */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-sm font-medium text-primary">
                  Piscine SPA
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setExtraServices(prev => [...prev, { ...newExtraService('PISCINE_SPA'), description: 'Entrées piscine SPA' }])}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-base text-xs font-medium text-primary hover:bg-surface-2 transition-all"
                    disabled={isSubmitting || extraServices.some(item => item.type === 'PISCINE_SPA')}
                  >
                    <Plus size={13} /> Ajouter la piscine
                  </button>
                </div>
              </div>

              {extraServices.length === 0 ? (
                <p className="text-xs text-muted">Aucune entrée piscine ajoutée.</p>
              ) : (
                <div className="space-y-2">
                  {extraServices.map((item, index) => (
                    <div key={index} className="rounded-lg border border-base bg-surface-2 p-3 space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 text-sm font-medium text-primary whitespace-nowrap">{extraServiceLabel(item)}</span>
                        <input
                          type="text"
                          value={item.description}
                          onChange={(e) => updateExtraService(index, { description: e.target.value })}
                          placeholder={item.type === 'TRANSFERT' ? 'Ex. Aéroport → Hôtel' : item.type === 'EXCURSION' ? 'Ex. Visite de Nosy Komba' : 'Entrées piscine SPA'}
                          className={`input-field flex-1 min-w-0 text-sm py-2 px-3 rounded-lg ${errors[`extra_${index}`] ? 'border-red-500' : ''}`}
                          disabled={isSubmitting}
                        />
                        {rectification?.paidIndexes.has(index) ? (
                          <span className="px-2 py-1 rounded-md bg-emerald-500/15 text-emerald-400 text-[11px] font-semibold whitespace-nowrap">✓ Payé</span>
                        ) : montantPaye > 0 ? (
                          <span className="px-2 py-1 rounded-md bg-orange-500/15 text-orange-300 text-[11px] font-semibold whitespace-nowrap">À payer</span>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => setExtraServices(prev => prev.filter((_, i) => i !== index))}
                          className="p-2 rounded-lg text-muted hover:text-danger hover:bg-red-500/10 transition-colors"
                          title="Retirer"
                          disabled={isSubmitting}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                      {item.type === 'PISCINE_SPA' ? (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <label className="text-xs text-muted">Adultes (15 000 Ar)
                            <input type="number" min="0" value={Number(item.description.match(/(\d+) adulte/)?.[1] || 0)}
                              onChange={(e) => { const adults = Math.max(0, Number(e.target.value) || 0); const children = Number(item.description.match(/(\d+) enfant/)?.[1] || 0); const offered = item.description.includes('Offert'); updateExtraService(index, { description: `${offered ? 'Offert — ' : ''}${adults} adulte(s), ${children} enfant(s)`, personnes: adults + children, prix: offered ? 0 : adults * 15000 + children * 10000 }); }}
                              className="input-field w-full text-sm py-2 px-2.5 rounded-lg mt-1" disabled={isSubmitting} />
                          </label>
                          <label className="text-xs text-muted">Enfants (10 000 Ar)
                            <input type="number" min="0" value={Number(item.description.match(/(\d+) enfant/)?.[1] || 0)}
                              onChange={(e) => { const children = Math.max(0, Number(e.target.value) || 0); const adults = Number(item.description.match(/(\d+) adulte/)?.[1] || 0); const offered = item.description.includes('Offert'); updateExtraService(index, { description: `${offered ? 'Offert — ' : ''}${adults} adulte(s), ${children} enfant(s)`, personnes: adults + children, prix: offered ? 0 : adults * 15000 + children * 10000 }); }}
                              className="input-field w-full text-sm py-2 px-2.5 rounded-lg mt-1" disabled={isSubmitting} />
                          </label>
                          <label className="text-xs text-muted">Accès client hébergé
                            <select value={item.description.includes('Offert') ? 'OFFERT' : 'PAYANT'} onChange={(e) => { const offered = e.target.value === 'OFFERT'; const adults = Number(item.description.match(/(\d+) adulte/)?.[1] || 0); const children = Number(item.description.match(/(\d+) enfant/)?.[1] || 0); updateExtraService(index, { description: `${offered ? 'Offert — ' : ''}${adults} adulte(s), ${children} enfant(s)`, personnes: adults + children, prix: offered ? 0 : adults * 15000 + children * 10000 }); }} className="input-field w-full text-sm py-2 px-2.5 rounded-lg mt-1" disabled={isSubmitting}>
                              <option value="PAYANT">Tarif normal</option><option value="OFFERT">Offert (client en chambre)</option>
                            </select>
                          </label>
                          <div className="text-xs text-muted">Total piscine<strong className="block mt-2 text-primary">{formatCurrency(item.prix)}</strong></div>
                        </div>
                      ) : <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <label className="text-xs text-muted">
                          Date
                          <input
                            type="date"
                            value={item.date}
                            onChange={(e) => updateExtraService(index, { date: e.target.value })}
                            className="input-field w-full text-sm py-2 px-2.5 rounded-lg mt-1"
                            disabled={isSubmitting}
                          />
                        </label>
                        <label className="text-xs text-muted">
                          Heure
                          <input
                            type="time"
                            value={item.heure}
                            onChange={(e) => updateExtraService(index, { heure: e.target.value })}
                            className="input-field w-full text-sm py-2 px-2.5 rounded-lg mt-1"
                            disabled={isSubmitting}
                          />
                        </label>
                        <label className="text-xs text-muted">
                          Personnes
                          <input
                            type="number"
                            min="0"
                            value={item.personnes || ''}
                            onChange={(e) => updateExtraService(index, { personnes: Math.max(0, Number(e.target.value) || 0) })}
                            className="input-field w-full text-sm py-2 px-2.5 rounded-lg mt-1"
                            disabled={isSubmitting}
                          />
                        </label>
                        <label className="text-xs text-muted">
                          Prix (Ar)
                          <input
                            type="number"
                            min="0"
                            value={item.prix || ''}
                            onChange={(e) => updateExtraService(index, { prix: Math.max(0, Number(e.target.value) || 0) })}
                            placeholder="0"
                            className="input-field w-full text-sm py-2 px-2.5 rounded-lg mt-1"
                            disabled={isSubmitting}
                          />
                        </label>
                      </div>}
                      {errors[`extra_${index}`] && (
                        <p className="text-red-400 text-xs flex items-center gap-1">
                          <AlertCircle size={11} /> {errors[`extra_${index}`]}
                        </p>
                      )}
                    </div>
                  ))}
                  <p className="text-xs text-muted text-right">
                    Total transferts & excursions : <strong className="text-primary">{formatCurrency(extrasTotal)}</strong> (hors remise)
                  </p>
                </div>
              )}
            </div>

            {/* Historique des paiements + rectification (réservation déjà encaissée) */}
            {montantPaye > 0 && (
              <div className="space-y-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium text-primary flex items-center gap-1.5">
                    <CreditCard size={14} /> Historique des paiements
                  </p>
                  <button
                    type="button"
                    onClick={() => printPaymentHistoryTicket(buildReceiptData())}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-base text-xs font-medium text-primary hover:bg-surface-2 transition-all"
                    title="Imprimer l'historique (ticket 80 mm)"
                  >
                    <Printer size={13} /> Imprimer l'historique
                  </button>
                </div>
                {payments.length === 0 ? (
                  <p className="text-xs text-muted">Déjà payé : {formatCurrency(montantPaye)}</p>
                ) : (
                  <div className="space-y-1.5">
                    {payments.map((payment, index) => (
                      <div key={payment.id} className="flex items-start justify-between gap-3 rounded-md bg-surface-2 px-3 py-2 text-xs">
                        <div className="min-w-0">
                          <p className="text-primary font-medium">
                            {index === 0 ? 'Paiement initial' : `Rectification n°${index}`}
                            <span className="ml-2 text-emerald-400">✓ Payé</span>
                          </p>
                          <p className="text-muted">
                            <Clock size={11} className="inline mr-1" />
                            {new Date(payment.created_at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}
                            {' · '}{paymentMethodLabels[payment.moyen_paiement || ''] || payment.moyen_paiement || '—'}
                            {payment.created_by_nom ? ` · par ${payment.created_by_prenom || ''} ${payment.created_by_nom}` : ''}
                          </p>
                        </div>
                        <strong className="text-emerald-400 whitespace-nowrap">{formatCurrency(payment.montant)}</strong>
                      </div>
                    ))}
                  </div>
                )}

                <div className="pt-2 border-t border-base space-y-1 text-xs">
                  <p className="text-sm font-medium text-primary">Rectification à payer</p>
                  {rectification && rectification.lines.length > 0 ? (
                    rectification.lines.map((line, index) => (
                      <div key={index} className="flex justify-between gap-3">
                        <span className="text-muted">{line.label}</span>
                        <strong className={line.montant < 0 ? 'text-emerald-400' : 'text-orange-300'}>
                          {line.montant > 0 ? '+' : ''}{formatCurrency(line.montant)}
                        </strong>
                      </div>
                    ))
                  ) : (
                    <p className="text-muted">Aucune rectification : la réservation est entièrement payée.</p>
                  )}
                </div>
              </div>
            )}

            {/* Remise */}
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-primary">
                <DollarSign size={14} className="inline mr-1.5" />
                Tarif
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => { setDiscountMode('none'); setDiscountPercent(0); }} className={`p-2 rounded-lg border ${discountMode === 'none' ? 'border-accent bg-accent/10 text-accent' : 'border-base text-muted'}`}>
                  Sans remise
                </button>
                <button type="button" onClick={() => setDiscountMode('discount')} className={`p-2 rounded-lg border ${discountMode === 'discount' ? 'border-accent bg-accent/10 text-accent' : 'border-base text-muted'}`}>
                  Avec remise
                </button>
              </div>
              {discountMode === 'discount' && (
                <input
                  type="number"
                  value={discountPercent}
                  onChange={(e) => setDiscountPercent(Math.min(100, Math.max(0, Number(e.target.value))))}
                  className="input-field w-full text-sm py-2.5 rounded-lg"
                  min="0"
                  max="100"
                  step="1"
                  placeholder="Pourcentage de remise"
                  disabled={isSubmitting}
                />
              )}
              <p className="text-xs text-muted">La remise sera soumise à validation de la direction.</p>
              <div className="rounded-lg bg-surface-2 p-3 text-sm space-y-1">
                {isBatchCreation && (
                  <>
                    <div className="flex justify-between"><span>Hébergement ({batchRoomTotals.length} chambres)</span><strong>{formatCurrency(batchAccommodationTotal)}</strong></div>
                    {extrasTotal > 0 && <div className="flex justify-between"><span>Services supplémentaires</span><strong>{formatCurrency(extrasTotal)}</strong></div>}
                  </>
                )}
                <div className="flex justify-between"><span>Durée</span><strong>{nights} nuit{nights > 1 ? 's' : ''}</strong></div>
                <div className="flex justify-between"><span>Type</span><strong>{formData.type_reservation === 'BOOKING' ? 'Booking.com' : 'Sur place'}</strong></div>
                {!isBatchCreation && formData.type_reservation === 'BOOKING' && manualPrice > 0 && (
                  <>
                    <div className="flex justify-between"><span>Prix/nuit Booking.com (€)</span><strong>{manualPrice.toFixed(2)} €</strong></div>
                    <div className="flex justify-between"><span>Total Booking.com (€)</span><strong>{(manualPrice * nights).toFixed(2)} €</strong></div>
                    <div className="flex justify-between"><span>Taux de change</span><strong>{exchangeRate} Ar/€</strong></div>
                    <div className="flex justify-between"><span>Total converti (Ar)</span><strong>{formatCurrency(manualPrice * nights * parseFloat(exchangeRate))}</strong></div>
                  </>
                )}
                {!isBatchCreation && formData.type_reservation !== 'BOOKING' && selectedRoom && nights > 0 && (
                  <div className="flex justify-between"><span>Prix normal</span><strong>{formatCurrency(selectedRoom.prix_nuit || 0)}/nuit</strong></div>
                )}
                {formData.laundry_included && (
                  <div className="flex justify-between"><span>Blanchisserie</span><strong>{formatCurrency(formData.laundry_price || 0)}</strong></div>
                )}
                {discountMode === 'discount' && discountPercent > 0 && (
                  <div className="flex justify-between"><span>Remise</span><strong>{discountPercent}%</strong></div>
                )}
                {extraServices.length > 0 && (
                  <>
                    <div className="flex justify-between"><span>Hébergement</span><strong>{formatCurrency(formData.montant_total || 0)}</strong></div>
                    <div className="flex justify-between"><span>Prestations supplémentaires ({extraServices.length})</span><strong>{formatCurrency(extrasTotal)}</strong></div>
                  </>
                )}
                {montantPaye > 0 ? (
                  <>
                    <div className="flex justify-between text-muted pt-2 border-t border-base"><span>Total de la réservation</span><span>{formatCurrency(grandTotal)}</span></div>
                    <div className="flex justify-between text-emerald-400"><span>Déjà couvert</span><span>− {formatCurrency(montantPaye)}</span></div>
                    {Number(initialData?.montant_encaisse || 0) > 0 && <div className="flex justify-between text-muted"><span>Argent réellement encaissé</span><span>{formatCurrency(initialData?.montant_encaisse || 0)}</span></div>}
                    {Number(initialData?.montant_gratuit || 0) > 0 && <div className="flex justify-between text-violet-300"><span>Couvert gratuitement</span><span>{formatCurrency(initialData?.montant_gratuit || 0)}</span></div>}
                    {Number(initialData?.montant_credit || 0) > 0 && <div className="flex justify-between text-orange-300"><span>Crédit restant dû</span><span>{formatCurrency(initialData?.montant_credit || 0)}</span></div>}
                    <div className="flex justify-between text-accent pt-2 border-t border-base">
                      <span>{resteAPayer > 0 ? 'Total à payer (rectification)' : resteAPayer < 0 ? 'Trop-perçu à rendre' : 'Total à payer'}</span>
                      <strong>{formatCurrency(Math.abs(resteAPayer))}</strong>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-between text-accent pt-2 border-t border-base"><span>{isBatchCreation ? 'Total des réservations (Ar)' : 'Total (Ar)'}</span><strong>{formatCurrency(isBatchCreation ? batchGrandTotal : grandTotal)}</strong></div>
                )}
              </div>
              {initialData && (
                <button
                  type="button"
                  onClick={() => printReservationTicket(buildReceiptData())}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-base text-sm font-medium text-primary hover:bg-surface-2 transition-all"
                  title="Imprimer le ticket de la réservation (80 mm)"
                >
                  <Printer size={15} /> Imprimer le ticket (80 mm)
                </button>
              )}
              {!isBatchCreation && selectedRoom && nights > 0 && formData.type_reservation !== 'BOOKING' && (
                <p className="text-xs text-muted">
                  💡 Calculé automatiquement : {nights} nuit{nights > 1 ? 's' : ''} × {formatCurrency(selectedRoom.prix_nuit || 0)} = {formatCurrency((selectedRoom.prix_nuit || 0) * nights)}
                </p>
              )}
            </div>

            {/* Statut */}
            {initialData && (
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-primary">
                  <CheckCircle size={14} className="inline mr-1.5" />
                  Statut
                </label>
                <select
                  value={formData.statut || 'CONFIRMEE'}
                  onChange={(e) => setFormData({ ...formData, statut: e.target.value as any })}
                  className="input-field w-full text-sm py-2.5 px-3.5 rounded-lg"
                  disabled={isSubmitting}
                  style={{ minHeight: '42px' }}
                >
                  <option value="CONFIRMEE">Confirmée</option>
                  <option value="EN_COURS">En cours</option>
                  <option value="TERMINEE">Terminée</option>
                  <option value="ANNULEE">Annulée</option>
                </select>
              </div>
            )}

            {/* Boutons */}
            <div className="flex gap-3 pt-3 border-t border-base">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 px-4 py-2.5 rounded-lg border border-base text-primary font-medium text-sm hover:bg-surface-2 transition-all duration-300"
                disabled={isSubmitting}
                style={{ minHeight: '44px' }}
              >
                Annuler
              </button>
              <button
                type="submit"
                className="flex-1 px-4 py-2.5 rounded-lg bg-accent text-black font-medium text-sm transition-all duration-300 hover:bg-accent-2 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                disabled={isSubmitting}
                style={{ minHeight: '44px' }}
              >
                {isSubmitting ? (
                  <>
                    <Loader size={16} className="animate-spin" />
                    Enregistrement...
                  </>
                ) : (
                  <>
                    <UserCheck size={16} />
                    {initialData ? 'Mettre à jour' : 'Créer la réservation'}
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </Modal>

      {/* Room availability warning modal */}
      {showAvailabilityModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-[70]">
          <div className="bg-gray-900 rounded-2xl w-full max-w-md shadow-2xl border border-gray-700 animate-scaleIn">
            <div className="p-6">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-12 h-12 rounded-full bg-red-500/20 flex items-center justify-center">
                  <AlertCircle size={24} className="text-red-400" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-white">Chambre non disponible</h3>
                  <p className="text-sm text-gray-400">Conflit de réservation</p>
                </div>
              </div>
              <p className="text-gray-300 mb-6">
                Cette chambre est déjà réservée pour les dates sélectionnées. Veuillez choisir d'autres dates ou une autre chambre.
              </p>
              <div className="flex gap-3">
                <button
                  onClick={() => setShowAvailabilityModal(false)}
                  className="flex-1 px-4 py-2.5 rounded-lg border border-gray-600 text-gray-300 font-medium text-sm hover:bg-gray-800 transition-all"
                >
                  Fermer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de création rapide de client */}
      {showClientModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-[60]">
          <div className="bg-gray-900 rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto shadow-2xl border border-gray-700 animate-scaleIn">
            <div className="sticky top-0 bg-gray-900 p-6 border-b border-gray-800 flex items-center justify-between z-10">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-accent/20 flex items-center justify-center">
                  <UserPlus size={20} className="text-accent" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-white">Nouveau client</h3>
                  <p className="text-sm text-gray-400">Création rapide</p>
                </div>
              </div>
              <button
                onClick={closeQuickClientModal}
                className="p-2 hover:bg-gray-800 rounded-lg transition-colors text-gray-400 hover:text-gray-300"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleQuickClientSubmit} className="p-6 space-y-4">
              {/* Erreur générale */}
              {quickClientErrors.general && (
                <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-lg text-red-400 text-sm flex items-center gap-2">
                  <AlertCircle size={16} />
                  <span>{quickClientErrors.general}</span>
                </div>
              )}

              <ClientCoreFormFields
                formData={quickClientData}
                formErrors={quickClientErrors}
                onChange={handleQuickClientChange}
                isSubmitting={isSubmittingClient}
                signature={quickClientSignature}
                onSignatureChange={setQuickClientSignature}
              />

              <div className="flex justify-end gap-3 pt-4 border-t border-gray-800">
                <button
                  type="button"
                  onClick={closeQuickClientModal}
                  className="px-5 py-2.5 bg-gray-800 text-gray-300 font-medium rounded-xl hover:bg-gray-700 transition-all"
                  disabled={isSubmittingClient}
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 bg-accent text-white font-medium rounded-xl hover:bg-accent-2 transition-all flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-accent/25"
                  disabled={isSubmittingClient}
                >
                  {isSubmittingClient ? (
                    <>
                      <Loader size={18} className="animate-spin" />
                      Création...
                    </>
                  ) : (
                    <>
                      <UserPlus size={18} />
                      Créer le client
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <style>{`
        @keyframes scaleIn {
          from { 
            opacity: 0;
            transform: scale(0.95) translateY(-10px);
          }
          to { 
            opacity: 1;
            transform: scale(1) translateY(0);
          }
        }
        .animate-scaleIn {
          animation: scaleIn 0.25s ease-out;
        }
      `}</style>
    </>
  );
};


