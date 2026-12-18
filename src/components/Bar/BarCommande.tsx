import React, { useEffect, useState } from 'react';
import { BarActionButton } from './BarActionButton';
import type { BarCommande, BarTable, BarProduct, BarPaymentAllocation, BarPaymentMethod, BarOrderPayment } from '../../types/bar.type';
import { formatCurrency } from '../../utils/data';
import { escapeHtml, printThermal, thermalHeader } from '../../utils/thermalPrint';
import api from '../../lib/api';
import barService from '../../services/bar.service';
import { BAR_COMMANDES_ACTIONS } from '../../data/Bar.data';
import { Badge, Input, Modal, Select } from '../UI';
import { Plus, Printer, XCircle, ChefHat, CheckCircle2, DollarSign, AlertTriangle, Gift, Hotel, MapPin, Search } from 'lucide-react';
import { clientService, type Client } from '../../services/client.service';
import { reservationService } from '../../services/reservation.service';
import AuthService from '../../services/authService';
import { isAdmin, isCashier, isBarman, isHostess, isManager } from '../../utils/permissions';
import { NumericInput } from '../ui/NumericInput';


interface Props {
  commandes: BarCommande[];
  onCreateCommande?: (commande: { client: string; table: number; nombre_personnes: number; moyen_paiement: NonNullable<BarCommande['moyen_paiement']>; observation?: string; items: BarCommande['items']; hotel_reservation_id?: number | null; room_id?: number | null; room_guest_name?: string | null; room_account_paid?: boolean }) => Promise<void> | void;
  onUpdateCommande?: (commande: { id: number; client: string; table: number; nombre_personnes: number; moyen_paiement: NonNullable<BarCommande['moyen_paiement']>; observation?: string; items: BarCommande['items']; hotel_reservation_id?: number | null; room_id?: number | null; room_guest_name?: string | null; room_account_paid?: boolean }) => Promise<void> | void;
  onDeleteCommande?: (id: number) => Promise<void> | void;
  onUpdateStatut?: (id: number, statut: BarCommande['statut'], moyenPaiement?: NonNullable<BarCommande['moyen_paiement']>) => Promise<void> | void;
  onPayment?: (id: number, methods: BarPaymentAllocation[]) => Promise<{ paiements: BarOrderPayment[] }> | { paiements: BarOrderPayment[] };
  cocktails?: BarProduct[];
  stockMap?: Record<number, { quantite: number; unite: string }>;
}

interface BarPaymentDraft {
  moyen_paiement: Exclude<BarPaymentMethod, 'MULTI'>;
  montant: string;
  autoFill?: boolean;
}

const BAR_PAYMENT_OPTIONS: Array<{ value: BarPaymentDraft['moyen_paiement']; label: string }> = [
  { value: 'ESPECES', label: 'Espèces' },
  { value: 'CREDIT', label: 'Crédit' },
  { value: 'TPE', label: 'TPE' },
  { value: 'ORANGE_MONEY', label: 'Orange Money' },
  { value: 'MVOLA', label: 'MVola' },
  { value: 'GRATUIT', label: 'Gratuit' },
];

const amountToCents = (amount: string | number) => Math.round((Number(amount) + Number.EPSILON) * 100);

const getBarOrderTotal = (order: BarCommande) => {
  const total = Number(order.total);
  if (Number.isFinite(total) && total > 0) return total;
  return (order.items || []).reduce((sum, item) => sum + Number(item.prix || 0) * Number(item.quantite || 0), 0);
};

const updateAutoFilledBarAmount = (allocations: BarPaymentDraft[], totalCents: number) => {
  const autoIndex = allocations.findIndex((allocation) => allocation.autoFill);
  if (autoIndex < 0) return allocations;
  const allocatedElsewhere = allocations.reduce((sum, allocation, index) => {
    if (index === autoIndex) return sum;
    const cents = amountToCents(allocation.montant);
    return sum + (Number.isFinite(cents) ? cents : 0);
  }, 0);
  const remainingCents = Math.max(0, totalCents - allocatedElsewhere);
  return allocations.map((allocation, index) => (
    index === autoIndex ? { ...allocation, montant: String(remainingCents / 100) } : allocation
  ));
};

const statusClasses: Record<string, { label: string; variant: string }> = {
  'En attente': { label: 'En attente', variant: 'warning' },
  'En préparation': { label: 'En cours', variant: 'info' },
  'Prête': { label: 'Prête', variant: 'success' },
  'Servie': { label: 'Servie', variant: 'success' },
  'Encaissée': { label: 'Encaissée', variant: 'accent' },
};

type OrderLocationOption = {
  kind: 'table' | 'special';
  label: string;
  tableId: number;
};

const orderLocationOptions: OrderLocationOption[] = [
  ...Array.from({ length: 16 }, (_, index) => ({
    kind: 'table' as const,
    label: `T${index + 1}`,
    tableId: index + 1,
  })),
  { kind: 'special', label: 'Gratuit', tableId: 0 },
  { kind: 'special', label: 'Chambre', tableId: 0 },
];

export const BarCommandeView: React.FC<Props> = ({
  commandes,
  onCreateCommande,
  onUpdateCommande,
  onDeleteCommande,
  onUpdateStatut,
  onPayment,
  cocktails = [],
  stockMap = {}
}) => {
  const currentUser = AuthService.getCurrentUser();
  const canEncaisser = isAdmin(currentUser) || isCashier(currentUser) || isManager(currentUser);
  const userIsHostess = isHostess(currentUser);
  const canModifyCommande = isAdmin(currentUser) || isCashier(currentUser) || isBarman(currentUser) || userIsHostess || isManager(currentUser);
  const canDeleteCommande = isAdmin(currentUser) || isManager(currentUser);
  const canDeleteTicketItem = isAdmin(currentUser) || isManager(currentUser);
  const canAdjustTicketQuantity = isAdmin(currentUser) || isManager(currentUser);
  const [localCommandes, setLocalCommandes] = useState<BarCommande[]>(commandes);

  useEffect(() => {
    setLocalCommandes(commandes);
  }, [commandes]);

  const [client, setClient] = useState('');
  const [clients, setClients] = useState<Client[]>([]);
  const [chamberReservationOptions, setChamberReservationOptions] = useState<Array<{ value: string; label: string; reservationId: number; clientId: number | null; roomLabel: string }>>([]);
  const [chamberReservationSearch, setChamberReservationSearch] = useState('');
  const [selectedChamberRoomLabel, setSelectedChamberRoomLabel] = useState<string>('');
  const [showChamberSuggestions, setShowChamberSuggestions] = useState(false);
  const [isLoadingClients, setIsLoadingClients] = useState(false);
  const [table, setTable] = useState('');
  const [nombrePersonnes, setNombrePersonnes] = useState('1');
  const [moyenPaiement, setMoyenPaiement] = useState<NonNullable<BarCommande['moyen_paiement']>>('ESPECES');
  const [tables, setTables] = useState<BarTable[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isLocationSelectionOpen, setIsLocationSelectionOpen] = useState(false);
  const [selectedLocation, setSelectedLocation] = useState<OrderLocationOption | null>(null);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [paymentOrder, setPaymentOrder] = useState<BarCommande | null>(null);
  const [paymentAllocations, setPaymentAllocations] = useState<BarPaymentDraft[]>([]);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [isEditingOrder, setIsEditingOrder] = useState(false);
  const [editingOrderId, setEditingOrderId] = useState<number | null>(null);
  const [selectedItems, setSelectedItems] = useState<BarCommande['items']>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [menuCategory, setMenuCategory] = useState('Toutes');
  const [menuSubcategory, setMenuSubcategory] = useState('Toutes');
  const [commandeSearchTerm, setCommandeSearchTerm] = useState('');
  const [specialPersonName, setSpecialPersonName] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [pendingDeleteOrder, setPendingDeleteOrder] = useState<BarCommande | null>(null);
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const paymentTotal = paymentOrder ? getBarOrderTotal(paymentOrder) : 0;
  const paymentTotalCents = amountToCents(paymentTotal);
  const paymentAllocatedCents = paymentAllocations.reduce((sum, allocation) => {
    const cents = amountToCents(allocation.montant);
    return sum + (Number.isFinite(cents) ? cents : 0);
  }, 0);
  const paymentRemainingCents = paymentTotalCents - paymentAllocatedCents;
  const getMaxPaymentAllocationCents = (allocationIndex: number) => {
    const allocatedElsewhere = paymentAllocations.reduce((sum, allocation, index) => {
      if (index === allocationIndex) return sum;
      const cents = amountToCents(allocation.montant);
      return sum + (Number.isFinite(cents) ? cents : 0);
    }, 0);
    return Math.max(0, paymentTotalCents - allocatedElsewhere);
  };
  const paymentAllocationsValid = paymentAllocations.length > 0
    && paymentTotalCents > 0
    && paymentAllocatedCents > 0
    && paymentAllocations.every((allocation) => (
      BAR_PAYMENT_OPTIONS.some((option) => option.value === allocation.moyen_paiement)
      && Number.isFinite(Number(allocation.montant))
      && amountToCents(allocation.montant) > 0
    ))
    && new Set(paymentAllocations.map((allocation) => allocation.moyen_paiement)).size === paymentAllocations.length
    && paymentAllocatedCents === paymentTotalCents;

  const resolveReservationClientLabel = (reservation: any) => {
    const firstName = String(reservation?.client?.prenom ?? reservation?.client_prenom ?? reservation?.prenom ?? '').trim();
    const lastName = String(reservation?.client?.nom ?? reservation?.client_nom ?? reservation?.nom ?? '').trim();

    if (firstName || lastName) {
      return [firstName, lastName].filter(Boolean).join(' ');
    }

    const reservationId = Number(reservation?.id ?? reservation?.client_id ?? 0);
    if (reservationId > 0) {
      return `Client #${reservationId}`;
    }

    return 'Client chambre';
  };

  const loadTables = async () => {
    try {
      const data = await barService.getBarTables();
      const tablesList = Array.isArray(data) ? data : (data as { data?: BarTable[] }).data ?? [];
      setTables(tablesList);
    } catch (error) {
      console.error('Erreur chargement tables bar:', error);
    }
  };

  useEffect(() => {
    void loadTables();
  }, []);

  const resetModal = () => {
    setClient('');
    setTable('');
    setNombrePersonnes('1');
    setMoyenPaiement('ESPECES');
    setSelectedItems([]);
    setSearchTerm('');
    setSpecialPersonName('');
    setFeedback(null);
    setIsEditingOrder(false);
    setEditingOrderId(null);
    setSelectedLocation(null);
    setChamberReservationSearch('');
    setSelectedChamberRoomLabel('');
    setShowChamberSuggestions(false);
    setChamberReservationOptions([]);
    setIsLocationSelectionOpen(false);
    setIsModalOpen(false);
  };

  const loadChamberReservationOptions = async () => {
    try {
      const [reservations, reservationGuestsResponse] = await Promise.all([
        reservationService.getReservations(),
        api.get('/api/hebergement/reservation-guests'),
      ]);

      const guestsPayload = reservationGuestsResponse?.data?.data ?? reservationGuestsResponse?.data ?? [];
      const guestsByReservation = new Map<number, string[]>();

      for (const guest of Array.isArray(guestsPayload) ? guestsPayload : []) {
        const reservationId = Number(guest?.reservation_id ?? 0);
        if (!reservationId) continue;
        const fullName = [guest?.prenom, guest?.nom].filter(Boolean).join(' ').trim();
        if (!fullName) continue;
        const existing = guestsByReservation.get(reservationId) ?? [];
        if (!existing.includes(fullName)) existing.push(fullName);
        guestsByReservation.set(reservationId, existing);
      }

      const activeStatuses = ['CONFIRMEE', 'CHECKED_IN', 'EN_COURS'];
      const options = reservations
        .filter((reservation) => reservation && reservation.statut && activeStatuses.includes(reservation.statut))
        .flatMap((reservation) => {
          const roomLabel = reservation.room?.numero ? `Chambre ${reservation.room.numero}` : (reservation.room_id ? `Chambre ${reservation.room_id}` : 'Chambre');
          const primaryClientName = resolveReservationClientLabel(reservation);
          const names = new Set<string>();
          if (primaryClientName && primaryClientName !== 'Client chambre') names.add(primaryClientName);
          for (const guestName of guestsByReservation.get(reservation.id) ?? []) names.add(guestName);

          if (!names.size) {
            const fallbackName = `Client #${reservation.client_id ?? reservation.id}`;
            names.add(fallbackName);
          }

          return Array.from(names).map((name) => ({
            value: name,
            label: `${name} — ${roomLabel}`,
            reservationId: reservation.id,
            clientId: reservation.client_id ?? null,
            roomLabel,
          }));
        })
        .filter((option, index, array) => array.findIndex((item) => item.value === option.value && item.reservationId === option.reservationId) === index)
        .sort((first, second) => first.label.localeCompare(second.label, 'fr'));

      setChamberReservationOptions(options);
    } catch (error) {
      console.error('Erreur chargement réservations hôtel pour chambre:', error);
      setChamberReservationOptions([]);
      setFeedback({ type: 'error', message: 'La liste des clients de réservation n’a pas pu être chargée.' });
    }
  };

  const handleOpenModal = () => {
    setClient('');
    setTable('');
    setNombrePersonnes('1');
    setMoyenPaiement('ESPECES');
    setSelectedItems([]);
    setSearchTerm('');
    setSpecialPersonName('');
    setFeedback(null);
    setIsEditingOrder(false);
    setEditingOrderId(null);
    setChamberReservationSearch('');
    setSelectedChamberRoomLabel('');
    setChamberReservationOptions([]);
    setIsModalOpen(false);
    setIsLocationSelectionOpen(true);
    void loadClients();
  };

  const handleSelectLocation = (location: OrderLocationOption) => {
    setSelectedLocation(location);
    setTable(String(location.tableId));
    setIsLocationSelectionOpen(false);
    setIsModalOpen(true);
    if (location.label === 'Chambre') {
      void loadChamberReservationOptions();
      setMoyenPaiement('CREDIT');
    } else if (location.label === 'Gratuit') {
      setMoyenPaiement('GRATUIT');
      setChamberReservationOptions([]);
      setChamberReservationSearch('');
    } else {
      setMoyenPaiement('ESPECES');
      setChamberReservationOptions([]);
      setChamberReservationSearch('');
    }
  };

  const handleOpenEditModal = (commande: BarCommande) => {
    const specialMode = commande.observation?.trim().toUpperCase();
    const isChambre = specialMode === 'CHAMBRE' || Boolean(commande.hotel_reservation_id) || Boolean(commande.room_id) || (commande.table === 0 && commande.moyen_paiement === 'CREDIT');
    // Les anciennes commandes « Poker gratuit » (POCKER) sont reprises en mode Gratuit.
    const isGratuit = specialMode === 'GRATUIT' || Boolean(specialMode?.includes('POCKER') || specialMode?.includes('POKER')) || (commande.table === 0 && commande.moyen_paiement === 'GRATUIT');

    const location: OrderLocationOption = isChambre
      ? { kind: 'special' as const, label: 'Chambre', tableId: 0 }
      : isGratuit
        ? { kind: 'special' as const, label: 'Gratuit', tableId: 0 }
        : { kind: 'table' as const, label: `T${commande.table}`, tableId: commande.table };
    const chamberGuest = location.label === 'Chambre' ? String(commande.client || '') : '';
    const chamberParts = chamberGuest ? chamberGuest.split(/\s*—\s*/) : ['', ''];
    const chamberName = chamberParts[0]?.trim() || chamberGuest;
    const chamberRoom = chamberParts[1]?.trim() || extractChamberRoomLabel(chamberGuest) || '';
    setClient(commande.client);
    setTable(String(commande.table));
    setNombrePersonnes(String(commande.nombre_personnes || 1));
    setMoyenPaiement(commande.moyen_paiement || (isGratuit ? 'GRATUIT' : isChambre ? 'CREDIT' : 'ESPECES'));
    setSelectedItems(commande.items.map((item) => ({ ...item })));
    setSearchTerm('');
    setSelectedLocation(location);
    setSpecialPersonName(location.kind === 'special' ? chamberName : '');
    setSelectedChamberRoomLabel(location.label === 'Chambre' ? chamberRoom : '');
    setChamberReservationSearch(location.label === 'Chambre' ? chamberName : '');
    setFeedback(null);
    setIsEditingOrder(true);
    setEditingOrderId(commande.id);
    setIsLocationSelectionOpen(false);
    setIsModalOpen(true);
    void loadClients();
  };

  const handleCloseModal = () => {
    resetModal();
  };

  const handleCancelLocationSelection = () => {
    setIsLocationSelectionOpen(false);
    if (selectedLocation || isEditingOrder || selectedItems.length > 0) {
      setIsModalOpen(true);
    } else {
      resetModal();
    }
  };

  const handleAddItem = (cocktail: BarProduct) => {
    setSelectedItems((prev) => {
      const existing = prev.find((item) => item.nom === cocktail.nom);
      if (existing) {
        return prev.map((item) =>
          item.nom === cocktail.nom ? { ...item, quantite: item.quantite + 1, prix: cocktail.prix } : item
        );
      }
      return [...prev, { product_id: cocktail.id, nom: cocktail.nom, quantite: 1, prix: cocktail.prix }];
    });
  };

  const handleUpdateItemQuantity = (index: number, delta: number) => {
    setSelectedItems((prev) =>
      prev.flatMap((item, itemIndex) => {
        if (itemIndex !== index) return [item];
        const nextQuantity = item.quantite + delta;
        return nextQuantity > 0 ? [{ ...item, quantite: nextQuantity }] : [];
      })
    );
  };

  const handleSetItemQuantity = (index: number, value: number) => {
    setSelectedItems((prev) =>
      prev.flatMap((item, itemIndex) => {
        if (itemIndex !== index) return [item];
        const nextQuantity = Number.isFinite(value) ? Math.max(1, Math.floor(value)) : 1;
        return [{ ...item, quantite: nextQuantity }];
      })
    );
  };

  const handleRemoveItem = (index: number) => {
    setSelectedItems((prev) => prev.filter((_, itemIndex) => itemIndex !== index));
  };

  const isNamedLocation = selectedLocation?.kind === 'special';
  const isGratuitLocation = selectedLocation?.label === 'Gratuit' || (selectedLocation?.kind === 'special' && selectedLocation?.label?.toUpperCase().includes('GRATUIT'));
  const isChambreLocation = selectedLocation?.label === 'Chambre' || (selectedLocation?.kind === 'special' && selectedLocation?.label?.toUpperCase().includes('CHAMBRE'));

  const getSelectedLocationInfo = () => {
    const rawLabel = selectedLocation?.label?.trim() || '';
    const upperLabel = rawLabel.toUpperCase();

    const isChambre = isChambreLocation || upperLabel === 'CHAMBRE' || (selectedLocation?.kind === 'special' && upperLabel.includes('CHAMBRE'));
    const isGratuit = isGratuitLocation || upperLabel === 'GRATUIT' || (selectedLocation?.kind === 'special' && upperLabel.includes('GRATUIT'));

    if (isGratuit) {
      return {
        type: 'GRATUIT' as const,
        badgeLabel: 'GRATUIT',
        title: 'GRATUIT',
        subtitle: 'Consommation offerte · Mode Gratuit au Bar (aucun encaissement)',
        badgeBg: 'bg-emerald-500 text-black shadow-[0_0_15px_rgba(16,185,129,0.35)]',
        badgeBorder: 'border-emerald-400',
        cardBorder: 'border-emerald-500/40 bg-emerald-500/10',
        textColor: 'text-emerald-400',
        icon: Gift,
      };
    }

    if (isChambre) {
      const roomSuffix = selectedChamberRoomLabel ? ` — ${selectedChamberRoomLabel}` : '';
      return {
        type: 'CHAMBRE' as const,
        badgeLabel: selectedChamberRoomLabel ? selectedChamberRoomLabel.toUpperCase() : 'CHAMBRE',
        title: `CHAMBRE${roomSuffix}`,
        subtitle: selectedChamberRoomLabel
          ? `Facturation portée au compte de la ${selectedChamberRoomLabel}`
          : 'Commande rattachée à un client hôtel · Ajout sur note de chambre',
        badgeBg: 'bg-sky-500 text-black shadow-[0_0_15px_rgba(14,165,233,0.35)]',
        badgeBorder: 'border-sky-400',
        cardBorder: 'border-sky-500/40 bg-sky-500/10',
        textColor: 'text-sky-300',
        icon: Hotel,
      };
    }

    const tableNumero = selectedLocation?.kind === 'table' ? selectedLocation.label : (table ? `T${table}` : 'T?');
    return {
      type: 'TABLE' as const,
      badgeLabel: tableNumero,
      title: `Emplacement : Table ${tableNumero}`,
      subtitle: 'Commande standard bar servie en salle',
      badgeBg: 'bg-accent text-black shadow-[0_0_15px_rgba(234,179,8,0.3)]',
      badgeBorder: 'border-accent/40',
      cardBorder: 'border-accent/30 bg-accent/5',
      textColor: 'text-accent',
      icon: MapPin,
    };
  };

  const isChambreOrder = (commande: BarCommande) => commande.observation?.trim().toUpperCase() === 'CHAMBRE';
  const filteredChamberReservationOptions = chamberReservationOptions.filter((option) => {
    const searchValue = chamberReservationSearch.trim().toLowerCase();
    if (!searchValue) return true;
    return option.label.toLowerCase().includes(searchValue);
  });

  const visibleChamberSuggestions = showChamberSuggestions ? filteredChamberReservationOptions.slice(0, 6) : [];

  const handleChamberPersonSelect = (name: string) => {
    setSpecialPersonName(name);
    setChamberReservationSearch(name);
    const selectedOption = chamberReservationOptions.find((option) => option.value === name && option.label.startsWith(`${name} — `));
    setSelectedChamberRoomLabel(selectedOption?.roomLabel || '');
    setShowChamberSuggestions(false);
  };

  const handleAjouterCommande = async (event: React.FormEvent) => {
    event.preventDefault();
    const rawPersonName = isNamedLocation ? specialPersonName.trim() : client.trim() || 'Client anonyme';
    const clientNom = selectedLocation?.label === 'Chambre' && rawPersonName
      ? (selectedChamberRoomLabel ? `${rawPersonName} — ${selectedChamberRoomLabel}` : rawPersonName)
      : rawPersonName;
    const linkedReservation = selectedLocation?.label === 'Chambre'
      ? chamberReservationOptions.find((option) => option.value === rawPersonName || option.label.startsWith(`${rawPersonName} — `)) ?? null
      : null;
    const tableNumber = Number(table);
    const guestCount = Number(nombrePersonnes);
    const effectivePaymentMethod = selectedLocation?.label === 'Chambre' ? 'CREDIT' : moyenPaiement;

    const invalidTable = !table || Number.isNaN(tableNumber) || (selectedLocation?.kind !== 'special' && tableNumber <= 0);
    if (invalidTable || !Number.isInteger(guestCount) || guestCount < 1 || selectedItems.length === 0 || (isNamedLocation && !clientNom)) {
      if (isNamedLocation && !clientNom) {
        setFeedback({ type: 'error', message: 'Saisissez le nom de la personne avant de créer la commande.' });
      }
      return;
    }

    const stockIssue = selectedItems.map((item) => {
      const productId = Number(item.product_id ?? 0);
      const stock = productId > 0 ? stockMap[productId] : undefined;
      const available = stock ? Number(stock.quantite) : 0;
      if (!productId || !stock) {
        return `${item.nom} n'a pas de stock configuré. Ajoutez ce produit au stock du bar.`;
      }
      if (!Number.isFinite(available) || Number(item.quantite) > available) {
        return `Stock insuffisant pour ${item.nom}. Disponible : ${Number.isFinite(available) ? available : 0}.`;
      }
      return null;
    }).find(Boolean);
    if (stockIssue) {
      setFeedback({ type: 'error', message: stockIssue });
      return;
    }

    try {
      if (isEditingOrder && editingOrderId !== null) {
        await onUpdateCommande?.({
          id: editingOrderId,
          client: clientNom,
          table: tableNumber,
          nombre_personnes: guestCount,
          moyen_paiement: effectivePaymentMethod,
          items: selectedItems,
          observation: selectedLocation?.kind === 'special' ? selectedLocation.label.toUpperCase() : undefined,
          hotel_reservation_id: linkedReservation?.reservationId ?? null,
          room_id: linkedReservation ? Number(linkedReservation.roomLabel.replace(/\D/g, '')) || null : null,
          room_guest_name: selectedLocation?.label === 'Chambre' ? rawPersonName : null,
          room_account_paid: false,
        });
      } else {
        await onCreateCommande?.({
          client: clientNom,
          table: tableNumber,
          nombre_personnes: guestCount,
          moyen_paiement: effectivePaymentMethod,
          items: selectedItems,
          observation: selectedLocation?.kind === 'special' ? selectedLocation.label.toUpperCase() : undefined,
          hotel_reservation_id: linkedReservation?.reservationId ?? null,
          room_id: linkedReservation ? Number(linkedReservation.roomLabel.replace(/\D/g, '')) || null : null,
          room_guest_name: selectedLocation?.label === 'Chambre' ? rawPersonName : null,
          room_account_paid: false,
        });
      }
      resetModal();
    } catch (error) {
      console.error('Erreur commande bar:', error);
      const apiError = error as { response?: { data?: { error?: { message?: string } } }; message?: string };
      const fallbackMessage = isEditingOrder
        ? "La commande n'a pas pu être modifiée. Vérifiez les données puis réessayez."
        : "La commande n'a pas pu être créée. Vérifiez les données puis réessayez.";
      setFeedback({ type: 'error', message: apiError.response?.data?.error?.message || apiError.message || fallbackMessage });
    }
  };

  const loadClients = async () => {
    try {
      setIsLoadingClients(true);
      const data = await clientService.getClients();
      setClients(data.sort((firstClient, secondClient) => {
        const firstName = `${firstClient.nom} ${firstClient.prenom || ''}`.trim();
        const secondName = `${secondClient.nom} ${secondClient.prenom || ''}`.trim();
        return firstName.localeCompare(secondName, 'fr');
      }));
    } catch (error) {
      console.error('Erreur chargement clients:', error);
      setFeedback({ type: 'error', message: 'La liste des clients n’a pas pu être chargée.' });
    } finally {
      setIsLoadingClients(false);
    }
  };

  const handleDeleteCommande = async (commande: BarCommande) => {
    try {
      setDeletingId(commande.id);
      setPendingDeleteOrder(null);
      await onDeleteCommande?.(commande.id);
      setFeedback({ type: 'success', message: 'Commande supprimée avec succès.' });
    } catch (error) {
      console.error('Erreur suppression commande bar:', error);
      setFeedback({ type: 'error', message: "La commande n'a pas pu être supprimée." });
    } finally {
      setDeletingId(null);
    }
  };

  const handleRequestDeleteCommande = (commande: BarCommande) => {
    setPendingDeleteOrder(commande);
  };

  const handleStatusChange = async (commandeId: number, nouveauStatut: BarCommande['statut']) => {
    try {
      setUpdatingId(commandeId);

      if (onUpdateStatut) {
        await onUpdateStatut(commandeId, nouveauStatut);
      } else {
        const statuses: Record<BarCommande['statut'], 'EN_ATTENTE' | 'EN_PREPARATION' | 'PRETE' | 'SERVIE' | 'ENCAISSEE'> = {
          'En attente': 'EN_ATTENTE',
          'En préparation': 'EN_PREPARATION',
          'Prête': 'PRETE',
          'Servie': 'SERVIE',
          'Encaissée': 'ENCAISSEE',
        };
        await barService.updateBarOrderStatus(commandeId, statuses[nouveauStatut]);
      }

      setLocalCommandes((prev) =>
        prev.map((cmd) => (cmd.id === commandeId ? { ...cmd, statut: nouveauStatut } : cmd))
      );

      setFeedback({ type: 'success', message: 'Statut de la commande mis à jour avec succès.' });
    } catch (error: any) {
      console.error('Erreur mise à jour statut commande bar:', error);
      const errorMsg = error?.response?.data?.message || error?.response?.data?.error || error?.message || "Le statut n'a pas pu être mis à jour.";
      setFeedback({ type: 'error', message: errorMsg });
    } finally {
      setUpdatingId(null);
    }
  };

  const handleOpenPaymentModal = (commande: BarCommande) => {
    if (isChambreOrder(commande)) return;
    setPaymentOrder(commande);
    const totalCents = amountToCents(getBarOrderTotal(commande));
    const initialMethod = BAR_PAYMENT_OPTIONS.some((option) => option.value === commande.moyen_paiement)
      ? commande.moyen_paiement as BarPaymentDraft['moyen_paiement']
      : 'ESPECES';
    setPaymentAllocations([{ moyen_paiement: initialMethod, montant: String(totalCents / 100), autoFill: true }]);
    setPaymentError(null);
    setIsPaymentModalOpen(true);
  };

  const handleConfirmPayment = async () => {
    if (!paymentOrder || isChambreOrder(paymentOrder)) return;

    if (!paymentAllocationsValid) return;
    try {
      setUpdatingId(paymentOrder.id);
      setPaymentError(null);
      const methods = paymentAllocations.map((allocation) => ({
        moyen_paiement: allocation.moyen_paiement,
        montant: Number(allocation.montant),
      }));
      const result = onPayment
        ? await onPayment(paymentOrder.id, methods)
        : await barService.processBarOrderPayment(paymentOrder.id, methods);
      const paymentMethod = methods.length > 1 ? 'MULTI' : methods[0].moyen_paiement;
      setLocalCommandes((prev) => prev.map((cmd) => cmd.id === paymentOrder.id
        ? { ...cmd, statut: 'Encaissée', moyen_paiement: paymentMethod, paiements: result.paiements }
        : cmd));
      setFeedback({ type: 'success', message: 'Commande encaissée avec succès.' });
      setIsPaymentModalOpen(false);
      setPaymentOrder(null);
      setPaymentAllocations([]);
    } catch (error: any) {
      console.error('Erreur encaissement commande bar:', error);
      const errorMsg = error?.response?.data?.error?.message || error?.response?.data?.message || error?.message || "La commande n'a pas pu être encaissée.";
      setPaymentError(errorMsg);
    } finally {
      setUpdatingId(null);
    }
  };

  const handlePrintCommande = (commande: BarCommande) => {
    const tableName = tables.find((tableItem) => tableItem.id === commande.table)?.numero || `Table ${commande.table}`;
    const items = commande.items.map((item) => `
      <div class="line"><div class="row"><span>${item.quantite} x ${escapeHtml(item.nom)}</span><span>${escapeHtml(formatCurrency(item.prix * item.quantite))}</span></div><div class="sub">PU ${escapeHtml(formatCurrency(item.prix))}</div></div>`).join('');

    const printed = printThermal(`Commande #${commande.id}`, `${thermalHeader(`Commande Bar #${commande.id}`)}<p><strong>Client :</strong> ${escapeHtml(commande.client)}</p><p><strong>Table :</strong> ${escapeHtml(tableName)}</p><div class="sep"></div>${items}<div class="row total"><span>TOTAL</span><span>${escapeHtml(formatCurrency(commande.total))}</span></div><div class="footer"><p>Merci de votre visite</p></div>`);
    if (!printed) setFeedback({ type: 'error', message: 'Autorisez les fenetres pop-up pour imprimer la commande.' });
  };

  const handlePrintPaymentInvoice = (commande: BarCommande, payment: BarOrderPayment) => {
    const tableName = tables.find((tableItem) => tableItem.id === commande.table)?.numero || `Table ${commande.table}`;
    const issuedAt = payment.created_at ? new Date(payment.created_at).toLocaleString('fr-FR') : '—';
    const printed = printThermal(`Facture Bar #${payment.invoice_id}`, `
      ${thermalHeader(`Facture #${payment.invoice_id}`, ['Royal Palace — Bar & Lounge'])}
      <p>Commande : #${escapeHtml(commande.id)}</p>
      <p>Date : ${escapeHtml(issuedAt)}</p>
      <p>Table : ${escapeHtml(tableName)}</p>
      ${commande.client ? `<p>Client : ${escapeHtml(commande.client)}</p>` : ''}
      <div class="sep"></div>
      <div class="row"><span>Total commande</span><span>${escapeHtml(formatCurrency(getBarOrderTotal(commande)))}</span></div>
      <div class="row"><span>Mode de paiement</span><span>${escapeHtml(payment.moyen_paiement.replace(/_/g, ' '))}</span></div>
      <div class="row total"><span>Montant payé</span><span>${escapeHtml(formatCurrency(payment.montant))}</span></div>
      <div class="footer"><p>Facture de paiement #${escapeHtml(payment.invoice_id)}</p><p>Merci de votre visite</p></div>
    `);
    if (!printed) setFeedback({ type: 'error', message: 'Autorisez les fenêtres pop-up pour imprimer la facture.' });
  };

  const formatCommandeDate = (value?: string) => {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('fr-FR', {
      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  };

  const getOrderSpecialType = (commande: BarCommande) => {
    const specialLabels: Record<string, string> = {
      POCKER: 'Pocker',
      'POCKER GRATUIT': 'Pocker',
      GRATUIT: 'Gratuit',
      CHAMBRE: 'Chambre',
    };
    const specialLabel = specialLabels[commande.observation?.trim().toUpperCase() || ''];
    return specialLabel || (commande.table === 0 && commande.moyen_paiement === 'GRATUIT' ? 'Gratuit' : undefined);
  };

  const extractChamberRoomLabel = (value: string) => {
    const match = value.match(/\s*—\s*(Chambre\s*[^—]+)$/i);
    return match ? match[1].trim() : '';
  };

  const getOrderLocationLabel = (commande: BarCommande) => {
    if (getOrderSpecialType(commande) === 'Chambre') {
      const roomLabel = extractChamberRoomLabel(String(commande.client || ''));
      return roomLabel || 'Chambre';
    }
    if (getOrderSpecialType(commande)) return getOrderSpecialType(commande);
    if (commande.table === 0) return 'Gratuit';
    return tables.find((tableItem) => tableItem.id === commande.table)?.numero || `Table ${commande.table}`;
  };

  const columns = [
    {
      key: 'table',
      label: 'Table',
      render: (commande: BarCommande) => {
        const specialType = getOrderSpecialType(commande);
        const locationLabel = getOrderLocationLabel(commande);
        return (
          <div className="flex items-center gap-3">
            <div className={`flex min-h-10 items-center justify-center rounded-xl px-2 text-center text-xs font-bold shadow-[0_0_20px_rgba(234,179,8,0.25)] ${specialType ? 'min-w-[88px] bg-accent text-black' : 'min-w-10 bg-accent text-black'}`}>
              <span className="leading-tight">{locationLabel}</span>
            </div>
            <div>
              <p className="font-semibold text-primary">{commande.client}</p>
              <p className="text-xs text-slate-500">{commande.nombre_personnes || 1} pers.</p>
              <p className="text-[11px] text-accent">{commande.moyen_paiement === 'MULTI' ? 'Paiement multiple' : commande.moyen_paiement === 'TPE' ? 'TPE' : commande.moyen_paiement === 'CREDIT' ? 'Crédit' : commande.moyen_paiement === 'ORANGE_MONEY' ? 'Orange Money' : commande.moyen_paiement === 'MVOLA' ? 'MVola' : commande.moyen_paiement === 'GRATUIT' ? 'Gratuit' : 'Espèces'}</p>
            </div>
          </div>
        );
      },
    },
    {
      key: 'items',
      label: 'Articles',
      render: (commande: BarCommande) => (
        <div>
          {commande.items.length === 0 ? (
            <span className="text-sm text-slate-500">—</span>
          ) : (
            <>
              {commande.items.slice(0, 2).map((item, index) => (
                <p key={`${commande.id}-${index}`} className="text-sm text-slate-300">
                  {item.nom} ×{item.quantite}
                </p>
              ))}
              {commande.items.length > 2 && <p className="text-xs text-slate-500">+{commande.items.length - 2} autres</p>}
            </>
          )}
        </div>
      ),
    },
    {
      key: 'date',
      label: 'Date',
      render: (commande: BarCommande) => <span className="text-sm text-slate-300">{formatCommandeDate(commande.created_at)}</span>,
    },
    {
      key: 'montant',
      label: 'Montant',
      render: (commande: BarCommande) => <span className="font-semibold text-accent">{formatCurrency(commande.total)}</span>,
    },
    {
      key: 'statut',
      label: 'Statut',
      render: (commande: BarCommande) => {
        const status = statusClasses[commande.statut] || statusClasses['En attente'];
        return <Badge variant={status.variant as any}>{status.label}</Badge>;
      },
    },
    {
      key: 'actions',
      label: '',
      render: (commande: BarCommande) => {
        const isUpdating = updatingId === commande.id;
        return (
          <>
            {commande.statut === 'En attente' && (
              <BarActionButton styled
                size="sm"
                variant="secondary"
                icon={<ChefHat size={14} />}
                onClick={() => void handleStatusChange(commande.id, 'En préparation')}
                disabled={isUpdating}
              >
                {isUpdating ? '...' : 'Démarrer'}
              </BarActionButton>
            )}
            {commande.statut === 'En préparation' && (
              <BarActionButton styled
                size="sm"
                variant="secondary"
                icon={<CheckCircle2 size={14} />}
                onClick={() => void handleStatusChange(commande.id, 'Prête')}
                disabled={isUpdating}
              >
                {isUpdating ? '...' : 'Marquer prête'}
              </BarActionButton>
            )}
            {commande.statut === 'Prête' && (
              <BarActionButton styled
                size="sm"
                variant="secondary"
                icon={<CheckCircle2 size={14} />}
                onClick={() => void handleStatusChange(commande.id, 'Servie')}
                disabled={isUpdating}
              >
                {isUpdating ? '...' : 'Servir'}
              </BarActionButton>
            )}
            {canModifyCommande && (
              <BarActionButton styled
                size="sm"
                variant="secondary"
                icon={<Plus size={14} />}
                onClick={() => handleOpenEditModal(commande)}
                disabled={isUpdating}
              >
                Modifier
              </BarActionButton>
            )}
            {canEncaisser && commande.statut === 'Servie' && !isChambreOrder(commande) && (
              <BarActionButton styled
                size="sm"
                variant="primary"
                icon={<DollarSign size={14} />}
                onClick={() => handleOpenPaymentModal(commande)}
                disabled={isUpdating}
              >
                {isUpdating ? '...' : 'Encaisser'}
              </BarActionButton>
            )}
            {commande.paiements?.map((payment) => (
              <BarActionButton
                key={payment.payment_id}
                styled
                size="sm"
                variant="secondary"
                icon={<Printer size={14} />}
                onClick={() => handlePrintPaymentInvoice(commande, payment)}
              >
                Facture #{payment.invoice_id}
              </BarActionButton>
            ))}
            <BarActionButton styled size="sm" variant="secondary" icon={<Printer size={14} />} onClick={() => handlePrintCommande(commande)}>Imprimer</BarActionButton>
            {canDeleteCommande && (
              <BarActionButton styled size="sm" variant="danger" icon={<XCircle size={14} />} onClick={() => handleRequestDeleteCommande(commande)} disabled={deletingId === commande.id} title="Supprimer la commande">
                {deletingId === commande.id ? '...' : 'Supprimer'}
              </BarActionButton>
            )}
          </>
        );
      },
    },
  ];

  const activeCommandes = localCommandes.filter((commande) => commande.statut !== 'Encaissée');
  const filteredCommandes = activeCommandes.filter((commande) => {
    const query = commandeSearchTerm.trim().toLocaleLowerCase('fr-FR');
    if (!query) return true;

    const searchableValue = [
      commande.client,
      tables.find((tableItem) => tableItem.id === commande.table)?.numero || String(commande.table),
      formatCommandeDate(commande.created_at),
      ...commande.items.map((item) => item.nom),
    ].join(' ').toLocaleLowerCase('fr-FR');

    return searchableValue.includes(query);
  });

  const data = filteredCommandes;

  const totalCommandes = activeCommandes.reduce((sum, commande) => sum + commande.total, 0);
  const commandesEnAttente = activeCommandes.filter((commande) => commande.statut === 'En attente').length;
  const filteredCocktails = cocktails.filter((cocktail) => {
    const value = searchTerm.trim().toLowerCase();
    if (!value) return true;
    return `${cocktail.nom} ${cocktail.categorie}`.toLowerCase().includes(value);
  });
  const menuParts = (cocktail: BarProduct) => {
    const [category, subcategory] = (cocktail.categorie || 'Autres').split(/\s*(?:>|\/|\|)\s*/).map((part) => part.trim());
    return { category: category || 'Autres', subcategory: subcategory || '' };
  };
  const menuCategories = ['Toutes', ...Array.from(new Set(cocktails.map((cocktail) => menuParts(cocktail).category)))];
  const menuSubcategories = ['Toutes', ...Array.from(new Set(cocktails.filter((cocktail) => menuCategory === 'Toutes' || menuParts(cocktail).category === menuCategory).map((cocktail) => menuParts(cocktail).subcategory).filter(Boolean)))];
  const menuItems = filteredCocktails.filter((cocktail) => {
    const parts = menuParts(cocktail);
    return (menuCategory === 'Toutes' || parts.category === menuCategory) && (menuSubcategory === 'Toutes' || parts.subcategory === menuSubcategory);
  });

  const selectedLocationInfo = getSelectedLocationInfo();

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-base bg-surface p-4 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h3 className="text-primary font-semibold">Commandes Bar</h3>
            <p className="text-sm text-slate-500">Créez une commande avec un client et une table issue de la base</p>
          </div>
          <div className="flex items-center gap-3">
            <div className="rounded-full border border-accent/20 bg-accent/10 px-3 py-1 text-sm text-accent">
              {activeCommandes.length} commande{activeCommandes.length > 1 ? 's' : ''} active{activeCommandes.length > 1 ? 's' : ''}
            </div>
            <BarActionButton styled icon={<Plus size={16} />} onClick={handleOpenModal}>
              {BAR_COMMANDES_ACTIONS.newOrderLabel}
            </BarActionButton>
          </div>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-base bg-surface p-4">
          <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Commandes actives</p>
          <p className="mt-2 text-2xl font-semibold text-primary">{activeCommandes.length}</p>
        </div>
        <div className="rounded-2xl border border-base bg-surface p-4">
          <p className="text-xs uppercase tracking-[0.2em] text-slate-500">En attente</p>
          <p className="mt-2 text-2xl font-semibold text-amber-400">{commandesEnAttente}</p>
        </div>
        <div className="rounded-2xl border border-base bg-surface p-4">
          <p className="text-xs uppercase tracking-[0.2em] text-slate-500">CA en cours</p>
          <p className="mt-2 text-2xl font-semibold text-accent">{formatCurrency(totalCommandes)}</p>
        </div>
      </div>

      <Modal isOpen={isLocationSelectionOpen} onClose={handleCancelLocationSelection} title="Choisir l'emplacement de la commande" size="sm">
        <div className="space-y-4">
          <p className="text-sm text-secondary">Sélectionnez une table ou un type de réservation.</p>
          <div className="grid grid-cols-4 gap-2">
            {orderLocationOptions.map((location) => (
              <BarActionButton
                key={location.kind === 'table' ? location.tableId : location.label}
                type="button"
                onClick={() => handleSelectLocation(location)}
                className={`flex min-h-16 items-center justify-center rounded-lg border px-2 py-2 text-center text-xs font-semibold transition hover:border-accent hover:bg-accent/10 ${location.kind === 'table' ? 'border-base bg-surface-2 text-primary' : 'border-amber-500/40 bg-amber-500/10 text-amber-300'}`}
              >
                {location.label}
              </BarActionButton>
            ))}
          </div>
          <BarActionButton styled variant="danger" size="sm" type="button" onClick={handleCancelLocationSelection} className="w-auto self-end rounded-md px-3 py-1.5">
            Annuler
          </BarActionButton>
        </div>
      </Modal>

      <Modal
        isOpen={isModalOpen}
        onClose={handleCloseModal}
        title={isEditingOrder ? 'Modifier la commande · Bar' : 'Nouvelle commande · Bar'}
        size="full"
      >
        <form onSubmit={handleAjouterCommande} className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">

          {/* Libellé explicite et immédiatement visible en haut du modal selon la table / emplacement sélectionné */}
          <div className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5 sm:p-4 shadow-sm transition-all xl:col-span-2 ${selectedLocationInfo.cardBorder}`}>
            <div className="flex items-center gap-3 sm:gap-4">
              <div className={`flex min-h-12 min-w-[95px] sm:min-w-[120px] items-center justify-center gap-2 rounded-xl border px-3 py-1.5 text-center text-xs sm:text-sm font-black tracking-wider uppercase ${selectedLocationInfo.badgeBg} ${selectedLocationInfo.badgeBorder}`}>
                <selectedLocationInfo.icon size={16} />
                <span className="leading-tight">{selectedLocationInfo.badgeLabel}</span>
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Emplacement sélectionné :</span>
                  <span className={`text-sm sm:text-base font-extrabold ${selectedLocationInfo.textColor}`}>
                    {selectedLocationInfo.title}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-300/80">{selectedLocationInfo.subtitle}</p>
              </div>
            </div>

            <BarActionButton styled
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setIsModalOpen(false);
                setIsLocationSelectionOpen(true);
              }}
              className="text-xs"
            >
              Changer d'emplacement
            </BarActionButton>
          </div>

          {feedback && (
            <div className={`rounded-xl p-3 text-sm flex items-center justify-between border xl:col-span-2 ${feedback.type === 'error' ? 'bg-red-500/10 border-red-500/20 text-red-400' : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'}`}>
              <span>{feedback.message}</span>
              <BarActionButton type="button" onClick={() => setFeedback(null)} className="text-xs opacity-80 hover:opacity-100">✕</BarActionButton>
            </div>
          )}

          {isNamedLocation && (
            <div className="rounded-xl border border-accent/20 bg-accent/5 p-3 xl:col-start-2">
              {selectedLocation?.label === 'Chambre' ? (
                <div className="relative grid gap-2">
                  <Input
                    label="Nom de la personne (Client hôtel)"
                    value={chamberReservationSearch}
                    onChange={(event) => {
                      const nextValue = event.target.value;
                      setChamberReservationSearch(nextValue);
                      setSpecialPersonName(nextValue);
                      setSelectedChamberRoomLabel('');
                      setShowChamberSuggestions(true);
                    }}
                    onFocus={() => setShowChamberSuggestions(true)}
                    placeholder="Nom, prénom ou chambre"
                  />
                  {selectedChamberRoomLabel && (
                    <div className="flex items-center justify-between rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-xs text-sky-300">
                      <span>Chambre liée : <strong className="font-bold text-white">{selectedChamberRoomLabel}</strong></span>
                      <BarActionButton
                        type="button"
                        onClick={() => setSelectedChamberRoomLabel('')}
                        className="text-xs text-slate-400 hover:text-white"
                        title="Détacher la chambre"
                      >
                        ✕
                      </BarActionButton>
                    </div>
                  )}
                  {visibleChamberSuggestions.length > 0 && (
                    <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-10 max-h-52 overflow-y-auto rounded-xl border border-base bg-[#111827] shadow-2xl">
                      {visibleChamberSuggestions.map((option) => (
                        <BarActionButton
                          key={`${option.reservationId}-${option.value}`}
                          type="button"
                          onClick={() => handleChamberPersonSelect(option.value)}
                          className="flex w-full items-center justify-between px-3 py-2 text-left text-sm text-slate-200 transition hover:bg-slate-800"
                        >
                          <span>{option.value}</span>
                          <span className="text-xs text-slate-400">{option.label.split(' — ')[1] || ''}</span>
                        </BarActionButton>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <Input
                  label="Nom du bénéficiaire (Consommation offerte)"
                  value={specialPersonName}
                  onChange={(event) => setSpecialPersonName(event.target.value)}
                  placeholder="Ex. Théophile / Nom de l'invité"
                />
              )}
            </div>
          )}

          <section className="rounded-xl border border-base bg-surface p-4 shadow-inner xl:sticky xl:top-2 xl:col-start-2 xl:row-start-2">
            <div className="mb-4 grid grid-cols-2 gap-3">
            <Input label="Personnes" type="number" min="1" value={nombrePersonnes} onChange={(event) => setNombrePersonnes(event.target.value)} />
            <Select
              label="Paiement prévu"
              value={moyenPaiement}
              onChange={(event) => setMoyenPaiement(event.target.value as NonNullable<BarCommande['moyen_paiement']>)}
              options={[
                { value: 'ESPECES', label: 'Espèces' },
                { value: 'CREDIT', label: 'Crédit' },
                { value: 'TPE', label: 'TPE' },
                { value: 'ORANGE_MONEY', label: 'Orange Money' },
                { value: 'MVOLA', label: 'MVola' },
                { value: 'GRATUIT', label: 'Gratuit' },
              ]}
            />
          </div>

            <div className="mb-3 flex items-center justify-between border-b border-base pb-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-accent">Ticket</p>
                {isEditingOrder && <p className="mt-1 text-lg font-semibold text-primary">{client || specialPersonName || 'Client anonyme'}</p>}
              </div>
              <span className="text-xs text-muted">{selectedItems.length} article{selectedItems.length > 1 ? 's' : ''}</span>
            </div>
            {selectedItems.length === 0 ? (
              <p className="py-4 text-center text-xs text-muted">Sélectionnez un article</p>
            ) : (
              <div className="space-y-2">
                {selectedItems.map((item, index) => (
                  <div key={`${item.nom}-${index}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-base bg-surface-2 px-3 py-2 text-xs">
                    <span className="min-w-0 flex-1 truncate text-secondary">{item.nom}</span>
                    <div className="flex items-center gap-2">
                      {canAdjustTicketQuantity ? (
                        <div className="flex items-center gap-1 rounded-lg border border-base bg-surface px-2 py-1">
                          <BarActionButton type="button" onClick={() => handleUpdateItemQuantity(index, -1)} className="px-1 text-slate-400 transition hover:text-white" aria-label={`Diminuer la quantité de ${item.nom}`}>−</BarActionButton>
                          <NumericInput min="1" step="1" value={item.quantite} onChange={(event) => handleSetItemQuantity(index, Number(event.target.value))} className="w-10 border-0 bg-transparent px-0 text-center text-primary outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" aria-label={`Quantité de ${item.nom}`} />
                          <BarActionButton type="button" onClick={() => handleUpdateItemQuantity(index, 1)} className="px-1 text-slate-400 transition hover:text-white" aria-label={`Augmenter la quantité de ${item.nom}`}>+</BarActionButton>
                        </div>
                      ) : (
                        <span className="min-w-5 text-center text-primary">×{item.quantite}</span>
                      )}
                      <span className="shrink-0 text-accent">{formatCurrency(item.prix * item.quantite)}</span>
                      {canDeleteTicketItem && <BarActionButton type="button" onClick={() => handleRemoveItem(index)} className="text-red-400 transition hover:text-red-300" aria-label={`Supprimer ${item.nom}`}><XCircle size={14} /></BarActionButton>}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-3 flex items-center justify-between border-t border-base pt-3 text-sm font-bold">
              <span>Total</span>
              <span className="text-accent">{formatCurrency(selectedItems.reduce((sum, item) => sum + item.prix * item.quantite, 0))}</span>
            </div>
            <div className="mt-4 flex gap-3">
              <BarActionButton styled variant="secondary" type="button" onClick={handleCloseModal} className="flex-1">Annuler</BarActionButton>
              <BarActionButton styled type="submit" className="flex-1" disabled={selectedItems.length === 0}><Plus size={16} />Créer la commande</BarActionButton>
            </div>
          </section>

          <section className="min-w-0 rounded-xl border border-base bg-surface p-4 sm:p-5 xl:col-start-1 xl:row-start-2">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div><h2 className="text-lg font-semibold text-primary">Menu du bar</h2><p className="text-sm text-muted">Choisissez les articles pour la commande.</p></div>
              <label className="block w-full text-xs font-medium text-muted sm:max-w-xs">
                Rechercher un article
                <span className="mt-1 flex items-center gap-2 rounded-lg border border-base bg-surface-2 px-3">
                  <Search size={16} className="shrink-0 text-muted" />
                  <Input value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} placeholder="Nom de l’article…" aria-label="Rechercher un article" className="w-full border-0 bg-transparent px-0 text-sm" />
                </span>
              </label>
            </div>
            <div className="mb-3 flex gap-2 overflow-x-auto border-b border-base pb-2">
              {menuCategories.map((category) => <BarActionButton key={category} type="button" onClick={() => { setMenuCategory(category); setMenuSubcategory('Toutes'); setSearchTerm(''); }} className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-medium ${menuCategory === category ? 'bg-accent text-black' : 'border border-base text-secondary hover:bg-surface-2'}`}>{category}</BarActionButton>)}
            </div>
            {menuSubcategories.length > 1 && <div className="mb-3 flex gap-2 overflow-x-auto">{menuSubcategories.map((subcategory) => <BarActionButton key={subcategory} type="button" onClick={() => setMenuSubcategory(subcategory)} className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${menuSubcategory === subcategory ? 'bg-sky-500 text-white' : 'border border-base bg-surface-2 text-muted'}`}>{subcategory}</BarActionButton>)}</div>}
            <div className="grid max-h-[min(65dvh,720px)] grid-cols-1 content-start gap-3 overflow-y-auto pr-1 sm:grid-cols-2 2xl:grid-cols-3">
              {menuItems.map((cocktail) => {
                const isSpecialBillardItem = cocktail.id <= 0;
                const stock = stockMap[cocktail.id];
                const unavailable = !isSpecialBillardItem && (!stock || stock.quantite <= 0);
                return <article key={cocktail.id} className="flex min-h-[112px] items-center justify-between gap-3 rounded-lg border border-base bg-surface-2 p-3 transition hover:border-accent/50"><div className="min-w-0"><p className="font-medium text-primary">{cocktail.nom}</p><p className="mt-1 text-xs text-muted">{isSpecialBillardItem ? 'Service' : `Stock : ${stock?.quantite ?? 0}`}</p><p className="mt-1 text-sm font-semibold text-accent">{formatCurrency(cocktail.prix)}</p></div><BarActionButton type="button" disabled={unavailable} onClick={() => handleAddItem(cocktail)} aria-label={`Ajouter ${cocktail.nom}`} className="shrink-0 rounded-lg bg-accent p-2 text-black hover:bg-accent-2 disabled:cursor-not-allowed disabled:opacity-40"><Plus size={18} /></BarActionButton></article>;
              })}
              {menuItems.length === 0 && <p className="col-span-full rounded-lg border border-dashed border-base py-12 text-center text-sm text-muted">Aucun article disponible.</p>}
            </div>
          </section>

          <div className="hidden">
            <BarActionButton styled variant="secondary" type="button" onClick={handleCloseModal} className="flex-1">
              Annuler
            </BarActionButton>
            <BarActionButton styled type="submit" className="flex-1" disabled={selectedItems.length === 0}>
              <Plus size={16} />
              Créer la commande
            </BarActionButton>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={isPaymentModalOpen}
        onClose={() => {
          if (updatingId !== paymentOrder?.id) {
            setIsPaymentModalOpen(false);
            setPaymentOrder(null);
            setPaymentAllocations([]);
            setPaymentError(null);
          }
        }}
        title={`Encaisser la commande #${paymentOrder?.id ?? ''}`}
        size="md"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="rounded-lg border border-base bg-surface-2 px-3 py-2">
              <p className="text-xs text-secondary">Total de la commande</p>
              <p className="mt-1 font-semibold text-primary">{formatCurrency(paymentTotal)}</p>
            </div>
            <div className="rounded-lg border border-base bg-surface-2 px-3 py-2">
              <p className="text-xs text-secondary">Réparti</p>
              <p className="mt-1 font-semibold text-primary">{formatCurrency(paymentAllocatedCents / 100)}</p>
            </div>
            <div className={`rounded-lg border px-3 py-2 ${paymentRemainingCents < 0 ? 'border-red-500/30 bg-red-500/10' : 'border-base bg-surface-2'}`}>
              <p className="text-xs text-secondary">{paymentRemainingCents < 0 ? 'Trop-perçu' : 'Reste à payer'}</p>
              <p className={`mt-1 font-semibold ${paymentRemainingCents < 0 ? 'text-red-400' : 'text-primary'}`}>
                {formatCurrency(Math.abs(paymentRemainingCents) / 100)}
              </p>
            </div>
          </div>
          <p className="text-sm text-secondary">Répartissez le paiement entre un ou plusieurs modes.</p>
          {paymentTotalCents <= 0 && (
            <div className="rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-2 text-sm text-red-300">
              Le total de cette commande est indisponible. L’encaissement est bloqué.
            </div>
          )}
          {paymentError && (
            <div className="rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-2 text-sm text-red-300">{paymentError}</div>
          )}
          <div className="space-y-3">
            {paymentAllocations.map((allocation, index) => (
              <div key={index} className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
                <Select
                  label={`Mode ${index + 1}`}
                  value={allocation.moyen_paiement}
                  onChange={(event) => {
                    const value = event.target.value as BarPaymentDraft['moyen_paiement'];
                    setPaymentAllocations((current) => current.map((item, itemIndex) => (
                      itemIndex === index ? { ...item, moyen_paiement: value } : item
                    )));
                    setPaymentError(null);
                  }}
                  options={BAR_PAYMENT_OPTIONS.filter((option) => (
                    option.value === allocation.moyen_paiement
                    || !paymentAllocations.some((item, itemIndex) => (
                      itemIndex !== index && item.moyen_paiement === option.value
                    ))
                  ))}
                />
                <Input
                  label="Montant"
                  type="number"
                  min="0"
                  max={getMaxPaymentAllocationCents(index) / 100}
                  step="100"
                  value={allocation.montant}
                  onChange={(event) => {
                    const rawValue = event.target.value;
                    const maxAmount = getMaxPaymentAllocationCents(index) / 100;
                    const value = rawValue === ''
                      ? ''
                      : String(Math.min(maxAmount, Math.max(0, Number(rawValue))));
                    setPaymentAllocations((current) => updateAutoFilledBarAmount(
                      current.map((item, itemIndex) => (
                        itemIndex === index ? { ...item, montant: value, autoFill: false } : item
                      )),
                      paymentTotalCents
                    ));
                    setPaymentError(null);
                  }}
                />
                <BarActionButton
                  styled
                  variant="danger"
                  type="button"
                  onClick={() => setPaymentAllocations((current) => updateAutoFilledBarAmount(
                    current.filter((_, itemIndex) => itemIndex !== index),
                    paymentTotalCents
                  ))}
                  disabled={paymentAllocations.length === 1 || updatingId === paymentOrder?.id}
                  aria-label={`Supprimer le mode de paiement ${index + 1}`}
                >
                  <XCircle size={16} />
                </BarActionButton>
              </div>
            ))}
            {BAR_PAYMENT_OPTIONS.some((option) => !paymentAllocations.some((item) => item.moyen_paiement === option.value)) && (
              <BarActionButton
                styled
                variant="secondary"
                type="button"
                onClick={() => {
                  const nextMethod = BAR_PAYMENT_OPTIONS.find((option) => (
                    !paymentAllocations.some((item) => item.moyen_paiement === option.value)
                  ));
                  if (nextMethod) {
                    setPaymentAllocations((current) => {
                      const allocatedCents = current.reduce((sum, item) => {
                        const cents = amountToCents(item.montant);
                        return sum + (Number.isFinite(cents) ? cents : 0);
                      }, 0);
                      const remainingCents = Math.max(0, paymentTotalCents - allocatedCents);
                      return [
                        ...current.map((item) => ({ ...item, autoFill: false })),
                        { moyen_paiement: nextMethod.value, montant: String(remainingCents / 100), autoFill: true },
                      ];
                    });
                  }
                }}
                disabled={updatingId === paymentOrder?.id}
              >
                <Plus size={16} /> Ajouter un mode
              </BarActionButton>
            )}
          </div>
          <p className={`text-sm ${paymentTotalCents > 0 && paymentAllocatedCents === paymentTotalCents ? 'text-emerald-400' : paymentAllocatedCents > paymentTotalCents ? 'text-red-400' : 'text-amber-400'}`}>
            {paymentTotalCents <= 0
              ? 'Total de commande indisponible.'
              : paymentAllocatedCents === paymentTotalCents && paymentAllocatedCents > 0
                ? 'La répartition correspond au total de la commande.'
                : paymentAllocatedCents > paymentTotalCents
                  ? `Le montant dépasse le total de ${formatCurrency((paymentAllocatedCents - paymentTotalCents) / 100)}.`
                  : `Reste à répartir : ${formatCurrency(Math.max(0, paymentRemainingCents) / 100)}.`}
          </p>
          <div className="flex gap-3 pt-2">
            <BarActionButton
              styled
              variant="secondary"
              type="button"
              onClick={() => {
                setIsPaymentModalOpen(false);
                setPaymentOrder(null);
                setPaymentAllocations([]);
                setPaymentError(null);
              }}
              disabled={updatingId === paymentOrder?.id}
              className="flex-1"
            >
              Annuler
            </BarActionButton>
            <BarActionButton styled type="button" onClick={() => void handleConfirmPayment()} disabled={updatingId === paymentOrder?.id || !paymentAllocationsValid} className="flex-1">
              <CheckCircle2 size={16} />
              {updatingId === paymentOrder?.id ? 'Confirmation...' : 'Confirmer'}
            </BarActionButton>
          </div>
        </div>
      </Modal>

      <Modal isOpen={pendingDeleteOrder !== null} onClose={() => setPendingDeleteOrder(null)} title="Confirmer la suppression" size="sm">
        <div className="space-y-5">
          <div className="flex gap-3 rounded-xl border border-red-500/20 bg-red-500/10 p-4">
            <AlertTriangle className="mt-0.5 shrink-0 text-red-400" size={20} />
            <div>
              <p className="font-semibold text-primary">Supprimer cette commande ?</p>
              <p className="mt-1 text-sm leading-relaxed text-secondary">
                Cette action supprimera définitivement la commande de {pendingDeleteOrder?.client || 'ce client'} et ses articles.
              </p>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <BarActionButton styled variant="secondary" type="button" onClick={() => setPendingDeleteOrder(null)} className="rounded-lg px-4">
              Annuler
            </BarActionButton>
            <BarActionButton styled variant="danger" type="button" onClick={() => pendingDeleteOrder && void handleDeleteCommande(pendingDeleteOrder)} disabled={pendingDeleteOrder !== null && deletingId === pendingDeleteOrder.id} className="rounded-lg px-4">
              {pendingDeleteOrder !== null && deletingId === pendingDeleteOrder.id ? 'Suppression...' : 'Supprimer'}
            </BarActionButton>
          </div>
        </div>
      </Modal>

      <div className="rounded-2xl overflow-hidden border border-base bg-surface">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between border-b border-base px-3 py-3 sm:px-6 sm:py-4 gap-3">
          <h3 className="text-primary font-semibold text-base sm:text-lg">Liste des commandes</h3>
          <label className="w-full text-xs font-medium text-muted sm:max-w-xs">
            Rechercher une commande
            <Input
              value={commandeSearchTerm}
              onChange={(event) => setCommandeSearchTerm(event.target.value)}
              placeholder="Client ou table..."
              className="mt-1 w-full text-xs sm:text-sm"
            />
          </label>
        </div>

        {data.length === 0 ? (
          <div className="p-6 sm:p-8 text-center text-slate-500 text-sm">
            {activeCommandes.length === 0
              ? `${BAR_COMMANDES_ACTIONS.emptyTitle}. ${BAR_COMMANDES_ACTIONS.emptyDescription}`
              : 'Aucune commande ne correspond à votre recherche.'}
          </div>
        ) : (
          <>
            <div className="block sm:hidden space-y-3 p-3">
              {data.map((commande) => (
                <div key={commande.id} className="rounded-lg border border-base bg-surface-2 p-3 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 flex-1 min-w-0">
                      {columns[0].render(commande)}
                    </div>
                    <span className="flex-shrink-0">{columns[3].render(commande)}</span>
                  </div>
                  <div className="text-slate-400">{columns[1].render(commande)}</div>
                  <div className="flex items-center justify-between pt-2 border-t border-base">
                    <div className="text-slate-400">{columns[2].render(commande)}</div>
                    {columns[4].render(commande)}
                  </div>
                  <div className="flex gap-1 pt-2 border-t border-base">{columns[5].render(commande)}</div>
                </div>
              ))}
            </div>

            <div className="hidden sm:block overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-surface-2 text-slate-400 text-xs">
                  <tr>
                    <th className="px-3 py-3 font-medium">Table</th>
                    <th className="px-3 py-3 font-medium">Articles</th>
                    <th className="px-3 py-3 font-medium">Date</th>
                    <th className="px-3 py-3 font-medium">Montant</th>
                    <th className="px-3 py-3 font-medium">Statut</th>
                    <th className="px-3 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {data.map((commande) => (
                    <tr key={commande.id} className={`border-t border-base transition ${commande.statut === 'Encaissée' ? 'bg-emerald-500/10 hover:bg-emerald-500/15' : 'hover:bg-surface-2/50'}`}>
                      <td className="px-3 py-3">{columns[0].render(commande)}</td>
                      <td className="px-3 py-3">{columns[1].render(commande)}</td>
                      <td className="px-3 py-3">{columns[2].render(commande)}</td>
                      <td className="px-3 py-3">{columns[3].render(commande)}</td>
                      <td className="px-3 py-3">{columns[4].render(commande)}</td>
                      <td className="px-3 py-3 text-right">
                        <div className="flex gap-1 justify-end">{columns[5].render(commande)}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
