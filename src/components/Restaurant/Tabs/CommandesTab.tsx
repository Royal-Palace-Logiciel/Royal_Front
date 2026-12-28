import { RestaurantActionButton } from '../RestaurantActionButton';
import React, { useEffect, useState } from 'react';
import { Badge, DataTable, Input, Modal, Select } from '../../UI';
import { formatCurrency, formatDate } from '../../../utils/data';
import { Plus, Trash2, XCircle, Pencil, CheckCircle2, Coffee } from 'lucide-react';
import type { Order } from '../types';
import type { RestaurantPaymentAllocation } from '../../../types/restaurant';
import AuthService from '../../../services/authService';
import { isAdmin, isCashier, isManager } from '../../../utils/permissions';
import * as restaurantService from '../../../services/restaurantService';

const STATUTS_ORDER: Record<string, { label: string; variant: string }> = {
  EN_ATTENTE: { label: 'En attente', variant: 'warning' },
  EN_COURS: { label: 'En cours', variant: 'info' },
  SERVIE: { label: 'Servie', variant: 'success' },
  PAYE: { label: 'Payée', variant: 'success' },
  PAYEE: { label: 'Payée', variant: 'success' },
  ANNULEE: { label: 'Annulée', variant: 'danger' },
};

const PAYMENT_METHOD_OPTIONS = [
  { value: 'ESPECES', label: 'Espèces' },
  { value: 'CREDIT', label: 'Crédit' },
  { value: 'TPE', label: 'TPE' },
  { value: 'CHEQUE', label: 'Chèque' },
  { value: 'ORANGE_MONEY', label: 'Orange Money' },
  { value: 'MVOLA', label: 'MVola' },
  { value: 'GRATUIT', label: 'Gratuit' },
];

interface PaymentAllocationDraft {
  moyen_paiement: string;
  montant: string;
  autoFill?: boolean;
}

const toCents = (value: string | number) => Math.round((Number(value) + Number.EPSILON) * 100);

const updateAutoFilledAmount = (allocations: PaymentAllocationDraft[], totalCents: number) => {
  const autoIndex = allocations.findIndex((allocation) => allocation.autoFill);
  if (autoIndex < 0) return allocations;
  const allocatedElsewhere = allocations.reduce((sum, allocation, index) => {
    if (index === autoIndex) return sum;
    const cents = toCents(allocation.montant);
    return sum + (Number.isFinite(cents) ? cents : 0);
  }, 0);
  const remainingCents = Math.max(0, totalCents - allocatedElsewhere);
  return allocations.map((allocation, index) => (
    index === autoIndex ? { ...allocation, montant: String(remainingCents / 100) } : allocation
  ));
};

const getOrderPaymentTotal = (order: Order) => {
  for (const candidate of [order.montant_total, order.total]) {
    const total = Number(candidate);
    if (Number.isFinite(total) && total > 0) return total;
  }
  const itemsTotal = (order.items || []).reduce(
    (sum, item) => sum + Number(item.prix_unitaire || item.product?.prix_vente || 0) * Number(item.quantite || 0)
      + (item.supplements || []).reduce((supplementTotal, supplement) => supplementTotal
        + Number(item.quantite || 0) * Number(supplement.quantite || 0) * Number(supplement.prix_unitaire || 0), 0),
    0
  );
  return itemsTotal + (order.supplements || []).reduce(
    (sum, supplement) => sum + Number(supplement.quantite || 0) * Number(supplement.prix_unitaire || 0),
    0
  );
};

interface CommandesTabProps {
  orders: Order[];
  products: any[];
  onUpdateStatus: (orderId: number, status: Order['statut']) => void;
  onPayment: (orderId: number, paymentMethods: RestaurantPaymentAllocation[]) => void | Promise<void>;
  onCancel: (orderId: number) => void;
  onDelete: (orderId: number) => void;
  onNewOrder: () => void;
  onEditOrder: (order: Order) => void;
  onInvoice?: (orderId: number) => void;
}

export const CommandesTab: React.FC<CommandesTabProps> = ({
  orders,
  products,
  onUpdateStatus,
  onPayment,
  onCancel,
  onDelete,
  onNewOrder,
  onEditOrder,
  onInvoice
}) => {
  const [paymentOrderId, setPaymentOrderId] = useState<number | null>(null);
  const [paymentOrderTotal, setPaymentOrderTotal] = useState(0);
  const [paymentAllocations, setPaymentAllocations] = useState<PaymentAllocationDraft[]>([]);
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [hotelBreakfast, setHotelBreakfast] = useState<{ items: Array<{ article: string; quantite: number; montant: number }>; total: number }>({ items: [], total: 0 });
  const [isLoadingBreakfast, setIsLoadingBreakfast] = useState(true);
  const [breakfastError, setBreakfastError] = useState(false);
  const currentUser = AuthService.getCurrentUser();
  const canEncaisser = isAdmin(currentUser) || isCashier(currentUser) || isManager(currentUser);
  const canDeleteCommande = isAdmin(currentUser);
  const today = new Date();
  const serviceDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const paymentOrderTotalCents = toCents(paymentOrderTotal);
  const paymentAllocatedCents = paymentAllocations.reduce((sum, allocation) => {
    const cents = toCents(allocation.montant);
    return sum + (Number.isFinite(cents) ? cents : 0);
  }, 0);
  const paymentRemainingCents = paymentOrderTotalCents - paymentAllocatedCents;
  const getMaxAllocationCents = (allocationIndex: number) => {
    const allocatedElsewhere = paymentAllocations.reduce((sum, allocation, index) => {
      if (index === allocationIndex) return sum;
      const cents = toCents(allocation.montant);
      return sum + (Number.isFinite(cents) ? cents : 0);
    }, 0);
    return Math.max(0, paymentOrderTotalCents - allocatedElsewhere);
  };
  const paymentAllocationsValid = paymentAllocations.length > 0
    && paymentOrderTotalCents > 0
    && paymentAllocatedCents > 0
    && paymentAllocations.every((allocation) => (
      PAYMENT_METHOD_OPTIONS.some((option) => option.value === allocation.moyen_paiement)
      && Number.isFinite(Number(allocation.montant))
      && toCents(allocation.montant) > 0
    ))
    && new Set(paymentAllocations.map((allocation) => allocation.moyen_paiement)).size === paymentAllocations.length
    && paymentAllocatedCents === paymentOrderTotalCents;

  useEffect(() => {
    let active = true;
    setIsLoadingBreakfast(true);
    restaurantService.getHotelBreakfast(serviceDate)
      .then((response) => {
        if (!active) return;
        if (!response.success) throw new Error(response.message || 'Chargement impossible');
        setHotelBreakfast(response.data || { items: [], total: 0 });
        setBreakfastError(false);
      })
      .catch(() => { if (active) setBreakfastError(true); })
      .finally(() => { if (active) setIsLoadingBreakfast(false); });
    return () => { active = false; };
  }, [serviceDate]);
  const getLocationLabel = (order: Order) => {
    const normalized = order.location_type?.trim().toUpperCase();
    if (normalized === 'POCKER' || normalized === 'POCKER GRATUIT' || normalized === 'GRATUIT POCKER') return 'Gratuit Pocker';
    if (normalized === 'GRATUIT') return 'Gratuit';
    if (normalized === 'CHAMBRE') return 'Chambre';
    return order.table?.numero || order.table_numero || order.table_id || 'N/A';
  };
  const columns = [
    { key: 'table', label: 'Table', render: (order: Order) => {
      const locationLabel = getLocationLabel(order);
      const isSpecialLocation = ['Gratuit', 'Gratuit Pocker', 'Chambre'].includes(String(locationLabel));
      return (
        <div className={`flex min-h-10 items-center justify-center rounded-xl px-3 py-2 text-center ${isSpecialLocation ? 'min-w-[92px]' : 'min-w-10'}`} style={{ background: 'var(--color-accent)', boxShadow: 'var(--shadow-accent)' }}>
          <span className="text-black text-sm font-bold leading-tight">
            {locationLabel}
          </span>
        </div>
      );
    }},
    { key: 'items', label: 'Articles', render: (order: Order) => (
      <div>
        {!order.items || order.items.length === 0 ? (
          <span className="text-muted text-sm">—</span>
        ) : (
          <>
            {order.items.slice(0, 2).map((item, i) => (
              <p key={i} className="text-secondary text-sm">
                {item.product_nom || item.product?.nom || products.find(p => p.id === Number(item.product_id))?.nom || `Article #${item.product_id}`} x{item.quantite}
                {Boolean(item.offert) && <span className="ml-1 text-[10px] text-emerald-500">Offert</span>}
                {item.cuisson && <span className="ml-1 text-[10px] bg-accent/10 text-accent px-1 rounded">{item.cuisson}</span>}
                {item.supplements?.map((supplement) => (
                  <span key={supplement.id} className="ml-1 text-[10px] text-accent">
                    + {supplement.nom} ×{supplement.quantite * item.quantite}
                  </span>
                ))}
              </p>
            ))}
            {order.items.length > 2 && <p className="text-subtle text-xs">+{order.items.length - 2} autres</p>}
          </>
        )}
        {order.supplements?.map((supplement, index) => (
          <p key={supplement.id ?? index} className="text-accent text-sm">
            Supplément : {supplement.nom} ×{supplement.quantite}
          </p>
        ))}
        {order.notes && (
          <p className="text-subtle text-xs mt-1 italic truncate max-w-[200px]" title={order.notes}>
            📝 {order.notes}
          </p>
        )}
      </div>
    )},
    { key: 'montant', label: 'Montant', render: (order: Order) => (
      <span className="text-accent font-bold">{formatCurrency(order.montant_total)}</span>
    )},
    { key: 'statut', label: 'Statut', render: (order: Order) => {
      const status = STATUTS_ORDER[order.statut] || STATUTS_ORDER.EN_ATTENTE;
      return <Badge variant={status.variant as any}>{status.label}</Badge>;
    }},
    { key: 'date', label: 'Heure', render: (order: Order) => (
      <span className="text-subtle text-xs">{formatDate(order.created_at)}</span>
    )},
    { key: 'actions', label: '', render: (order: Order) => (
      <div className="flex items-center gap-2">
        {(order.statut === 'EN_ATTENTE' || order.statut === 'EN_COURS') && (
          <RestaurantActionButton styled size="sm" variant="secondary" onClick={() => onEditOrder(order)} title="Modifier">
            <Pencil size={14} />
          </RestaurantActionButton>
        )}

        {order.statut === 'EN_ATTENTE' && (
          <RestaurantActionButton styled size="sm" variant="secondary" onClick={() => onUpdateStatus(order.id, 'EN_COURS')}>Démarrer</RestaurantActionButton>
        )}
        {order.statut === 'EN_COURS' && (
          <RestaurantActionButton styled size="sm" variant="secondary" onClick={() => onUpdateStatus(order.id, 'SERVIE')}>Servir</RestaurantActionButton>
        )}
        {canEncaisser && order.statut === 'SERVIE' && (
          <RestaurantActionButton styled size="sm" onClick={() => {
            const totalCents = toCents(getOrderPaymentTotal(order));
            setPaymentOrderId(order.id);
            setPaymentOrderTotal(totalCents / 100);
            setPaymentAllocations([{ moyen_paiement: 'ESPECES', montant: String(totalCents / 100), autoFill: true }]);
            setPaymentError(null);
          }}>Encaisser</RestaurantActionButton>
        )}
        {/* Invoice button */}
        {onInvoice && (
          <RestaurantActionButton styled size="sm" variant="secondary" onClick={() => onInvoice(order.id)}>Facture</RestaurantActionButton>
        )}
        {(order.statut === 'EN_ATTENTE' || order.statut === 'EN_COURS') && (
          <RestaurantActionButton styled size="sm" variant="danger" onClick={() => onCancel(order.id)}>
            <XCircle size={14} />
          </RestaurantActionButton>
        )}
        <RestaurantActionButton styled
          size="sm"
          variant="danger"
          title="Supprimer la commande"
          aria-label={`Supprimer la commande ${order.id}`}
          onClick={() => onDelete(order.id)}
          disabled={!canDeleteCommande}
        >
          <Trash2 size={14} />
        </RestaurantActionButton>
      </div>
    )},
  ];

  // Tri des commandes : les plus récentes (plus grandes dates/IDs) en premier
  const activeOrders = orders.filter((order) => !['PAYE', 'PAYEE'].includes(order.statut));
  const sortedOrders = [...activeOrders].sort((a, b) => {
    const timeA = new Date(a.created_at || 0).getTime();
    const timeB = new Date(b.created_at || 0).getTime();
    if (timeA !== timeB) return timeB - timeA; // Tri par date décroissante
    return Number(b.id) - Number(a.id); // Fallback par ID décroissant
  });

  const data = sortedOrders.map(order => ({ ...order, id: String(order.id) }));

  const handleConfirmPayment = async () => {
    if (paymentOrderId === null) return;
    try {
      setIsProcessingPayment(true);
      setPaymentError(null);
      await onPayment(paymentOrderId, paymentAllocations.map((allocation) => ({
        moyen_paiement: allocation.moyen_paiement,
        montant: Number(allocation.montant),
      })));
      setPaymentOrderId(null);
      setPaymentAllocations([]);
    } catch (error: any) {
      setPaymentError(error?.response?.data?.error?.message || error?.response?.data?.message || error?.message || 'Le paiement n’a pas pu être confirmé.');
    } finally {
      setIsProcessingPayment(false);
    }
  };

  return (
    <div className="rounded-2xl overflow-hidden w-full" style={{ backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)' }}>
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between px-3 sm:px-6 py-3 sm:py-4 border-b" style={{ borderColor: 'var(--color-border)' }}>
        <h3 className="text-primary font-semibold text-sm sm:text-base flex items-center gap-2">
          Commandes
        </h3>
        <RestaurantActionButton styled icon={<Plus size={16} />} onClick={onNewOrder} className="w-full sm:w-auto text-sm">
          Nouvelle commande
        </RestaurantActionButton>
      </div>
      <section className="mx-3 my-3 rounded-xl border border-accent/25 bg-surface-2 p-4 sm:mx-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Coffee size={18} className="text-accent" />
            <h4 className="font-semibold text-primary">Petit-déjeuner Hôtel / Hébergement</h4>
            <span className="text-xs text-muted">À servir aujourd’hui</span>
          </div>
          <span className="font-semibold text-accent">{isLoadingBreakfast ? 'Chargement…' : formatCurrency(hotelBreakfast.total)}</span>
        </div>
        {breakfastError ? (
          <p className="mt-2 text-sm text-red-400">Impossible de charger les petits-déjeuners inclus.</p>
        ) : hotelBreakfast.items.length > 0 ? (
          <div className="mt-3 divide-y divide-base">
            {hotelBreakfast.items.map((item) => (
              <div key={item.article} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="text-primary">{item.article} <span className="text-secondary">· {item.quantite} réservation{item.quantite === 1 ? '' : 's'}</span></span>
                <span className="text-secondary">{formatCurrency(item.montant)}</span>
              </div>
            ))}
          </div>
        ) : !isLoadingBreakfast && <p className="mt-2 text-sm text-muted">Aucun petit-déjeuner inclus prévu aujourd’hui.</p>}
        <p className="mt-2 text-xs text-muted">Inclus aux réservations de l’hôtel, affiché pour le service et non à encaisser ici.</p>
      </section>
      <div className="overflow-x-auto">
        <DataTable data={data} columns={columns as any} />
      </div>

      <Modal
        isOpen={paymentOrderId !== null}
        onClose={() => {
          if (!isProcessingPayment) {
            setPaymentOrderId(null);
            setPaymentOrderTotal(0);
            setPaymentError(null);
          }
        }}
        title={`Encaisser la commande #${paymentOrderId ?? ''}`}
        size="md"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="rounded-lg border border-base bg-surface-2 px-3 py-2">
              <p className="text-xs text-secondary">Total de la commande</p>
              <p className="mt-1 font-semibold text-primary">{formatCurrency(paymentOrderTotal)}</p>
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
          <p className="text-sm text-secondary">
            Répartissez le montant entre plusieurs modes. Le reste à payer est prérempli à l’ajout d’un mode.
          </p>
          {paymentOrderTotalCents <= 0 && (
            <div className="rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-2 text-sm text-red-300">
              Le total de cette commande est indisponible. L’encaissement est bloqué.
            </div>
          )}
          {paymentError && <div className="rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-2 text-sm text-red-300">{paymentError}</div>}
          <div className="space-y-3">
            {paymentAllocations.map((allocation, index) => (
              <div key={index} className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
                <Select
                  label={`Mode ${index + 1}`}
                  value={allocation.moyen_paiement}
                  onChange={(event) => {
                    const value = event.target.value;
                    setPaymentAllocations((current) => current.map((item, itemIndex) => (
                      itemIndex === index ? { ...item, moyen_paiement: value } : item
                    )));
                    setPaymentError(null);
                  }}
                  options={PAYMENT_METHOD_OPTIONS.filter((option) => (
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
                  max={getMaxAllocationCents(index) / 100}
                  step="100"
                  value={allocation.montant}
                  onChange={(event) => {
                    const rawValue = event.target.value;
                    const maxAmount = getMaxAllocationCents(index) / 100;
                    const value = rawValue === ''
                      ? ''
                      : String(Math.min(maxAmount, Math.max(0, Number(rawValue))));
                    setPaymentAllocations((current) => updateAutoFilledAmount(
                      current.map((item, itemIndex) => (
                        itemIndex === index ? { ...item, montant: value, autoFill: false } : item
                      )),
                      paymentOrderTotalCents
                    ));
                    setPaymentError(null);
                  }}
                />
                <RestaurantActionButton
                  styled
                  variant="danger"
                  type="button"
                  onClick={() => setPaymentAllocations((current) => updateAutoFilledAmount(
                    current.filter((_, itemIndex) => itemIndex !== index),
                    paymentOrderTotalCents
                  ))}
                  disabled={paymentAllocations.length === 1 || isProcessingPayment}
                  aria-label={`Supprimer le mode de paiement ${index + 1}`}
                  title="Supprimer ce mode"
                >
                  <Trash2 size={16} />
                </RestaurantActionButton>
              </div>
            ))}
            {PAYMENT_METHOD_OPTIONS.some((option) => !paymentAllocations.some((item) => item.moyen_paiement === option.value)) && (
              <RestaurantActionButton
                styled
                variant="secondary"
                type="button"
                onClick={() => {
                  const nextMethod = PAYMENT_METHOD_OPTIONS.find((option) => (
                    !paymentAllocations.some((item) => item.moyen_paiement === option.value)
                  ));
                  if (nextMethod) {
                    setPaymentAllocations((current) => {
                      const allocatedCents = current.reduce((sum, allocation) => {
                        const cents = toCents(allocation.montant);
                        return sum + (Number.isFinite(cents) ? cents : 0);
                      }, 0);
                      const remainingCents = Math.max(0, paymentOrderTotalCents - allocatedCents);
                      return [
                        ...current.map((allocation) => ({ ...allocation, autoFill: false })),
                        {
                          moyen_paiement: nextMethod.value,
                          montant: String(remainingCents / 100),
                          autoFill: true,
                        },
                      ];
                    });
                  }
                }}
                disabled={isProcessingPayment}
              >
                <Plus size={16} /> Ajouter un mode
              </RestaurantActionButton>
            )}
          </div>
          <p className={`text-sm ${paymentAllocatedCents === paymentOrderTotalCents ? 'text-emerald-400' : paymentAllocatedCents > paymentOrderTotalCents ? 'text-red-400' : 'text-amber-400'}`}>
            {paymentOrderTotalCents <= 0
              ? 'Total de commande indisponible.'
              : paymentAllocatedCents === paymentOrderTotalCents && paymentAllocatedCents > 0
              ? 'La répartition correspond au total de la commande.'
              : paymentAllocatedCents > paymentOrderTotalCents
                ? `Le montant dépasse le total de ${formatCurrency((paymentAllocatedCents - paymentOrderTotalCents) / 100)}.`
                : `Reste à répartir : ${formatCurrency(paymentRemainingCents / 100)}.`}
          </p>
          <div className="flex gap-3 pt-2">
            <RestaurantActionButton styled variant="secondary" type="button" onClick={() => { setPaymentOrderId(null); setPaymentError(null); setPaymentAllocations([]); }} disabled={isProcessingPayment} className="flex-1">Annuler</RestaurantActionButton>
            <RestaurantActionButton styled type="button" onClick={handleConfirmPayment} disabled={isProcessingPayment || !paymentAllocationsValid} className="flex-1">
              <CheckCircle2 size={16} />
              {isProcessingPayment ? 'Confirmation...' : 'Confirmer'}
            </RestaurantActionButton>
          </div>
        </div>
      </Modal>
    </div>
  );
};
