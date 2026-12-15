import React, { useMemo, useState } from 'react';
import { Loader2, Minus, Plus, Printer, Waves } from 'lucide-react';
import { formatCurrency } from '../../utils/data';
import { openPrintWindow } from '../../utils/thermalPrint';
import spaService, { SPA_PAYMENT_LABELS, SpaPaymentMethod, SpaTarif } from '../../services/spa.service';
import { printSpaVente } from './spaPrint';

interface Props {
  tarifs: SpaTarif[];
  notify: (message: string, type?: 'success' | 'error') => void;
}

const PAYMENT_METHODS: SpaPaymentMethod[] = ['ESPECES', 'TPE', 'MVOLA', 'ORANGE_MONEY'];
const cleanName = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export const SpaPiscine: React.FC<Props> = ({ tarifs, notify }) => {
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const [payment, setPayment] = useState<SpaPaymentMethod>('ESPECES');
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [saving, setSaving] = useState(false);

  const products = useMemo(() => {
    const entries = tarifs.filter((tarif) => tarif.actif && tarif.categorie === 'ENTREE');
    return [
      { key: 'adulte', label: 'Entrée adulte', description: 'Accès piscine · tarif adulte', match: (name: string) => name.includes('adulte'), fallbackPrice: 15000 },
      { key: 'enfant', label: 'Entrée enfant', description: 'Accès piscine · tarif enfant', match: (name: string) => name.includes('enfant'), fallbackPrice: 10000 },
    ].map((product) => ({ ...product, tarif: entries.find((tarif) => product.match(cleanName(tarif.nom))) }));
  }, [tarifs]);

  const cart = products.flatMap((product) => {
    const tarif = product.tarif;
    const quantity = tarif ? quantities[tarif.id] || 0 : 0;
    return tarif && quantity > 0 ? [{ tarif, quantity }] : [];
  });
  const total = cart.reduce((sum, line) => sum + line.tarif.prix * line.quantity, 0);
  const changeQuantity = (id: number, delta: number) => setQuantities((current) => {
    const quantity = Math.max(0, (current[id] || 0) + delta);
    const next = { ...current };
    if (quantity) next[id] = quantity; else delete next[id];
    return next;
  });

  const submitSale = async () => {
    if (!cart.length || saving) return;
    const printWindow = openPrintWindow();
    setSaving(true);
    try {
      const sale = await spaService.createVente({
        lignes: cart.map(({ tarif, quantity }) => ({ tarifId: tarif.id, quantite: quantity })),
        moyenPaiement: payment,
        clientNom: clientName.trim() || undefined,
        clientTelephone: clientPhone.trim() || undefined,
      });
      printSpaVente(sale, printWindow);
      setQuantities({});
      setClientName('');
      setClientPhone('');
      notify(`Entrées piscine enregistrées · ${formatCurrency(sale.montant)}`);
    } catch (error: any) {
      printWindow?.close();
      notify(error?.response?.data?.error?.message || error?.message || 'La vente piscine n’a pas pu être enregistrée.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
      <section className="rounded-2xl border border-base bg-white p-4 shadow-sm sm:p-6">
        <div className="mb-5">
          <p className="mb-1 text-xs font-semibold uppercase tracking-[0.12em] text-accent">Spa · Point de vente</p>
          <h2 className="text-2xl font-semibold text-primary" style={{ fontFamily: 'Playfair Display, Georgia, serif' }}>Entrées piscine</h2>
          <p className="mt-1 text-sm text-muted">Sélectionnez les entrées à vendre puis imprimez le ticket.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {products.map((product) => {
            const tarif = product.tarif;
            const quantity = tarif ? quantities[tarif.id] || 0 : 0;
            return <article key={product.key} className={`rounded-xl border p-4 transition ${quantity ? 'border-accent bg-accent-4' : 'border-base bg-[#FAF9F6]'}`}>
              <div className="flex items-start justify-between gap-3">
                <div><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800"><Waves size={19} /></span><h3 className="mt-3 font-semibold text-primary">{product.label}</h3><p className="mt-1 text-xs text-muted">{product.description}</p></div>
                <strong className="whitespace-nowrap text-lg text-primary">{formatCurrency(tarif?.prix ?? product.fallbackPrice)}</strong>
              </div>
              {tarif ? <div className="mt-4 flex items-center justify-between border-t border-base pt-3"><span className="text-xs text-muted">Quantité</span><div className="flex items-center gap-2"><button type="button" aria-label={`Retirer ${product.label}`} onClick={() => changeQuantity(tarif.id, -1)} disabled={!quantity} className="rounded-lg border border-base bg-white p-1.5 text-secondary disabled:opacity-40"><Minus size={15} /></button><span className="w-6 text-center text-sm font-bold text-primary">{quantity}</span><button type="button" aria-label={`Ajouter ${product.label}`} onClick={() => changeQuantity(tarif.id, 1)} className="rounded-lg border border-base bg-white p-1.5 text-secondary"><Plus size={15} /></button></div></div> : <p className="mt-4 border-t border-base pt-3 text-xs text-red-700">Tarif indisponible. Vérifiez le tarif « {product.label} » dans les données Spa.</p>}
            </article>;
          })}
        </div>
      </section>

      <aside className="h-fit rounded-2xl border border-base bg-white p-4 shadow-sm sm:p-5">
        <div className="flex items-center justify-between"><h3 className="font-semibold text-primary">Ticket piscine</h3><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">{cart.reduce((sum, line) => sum + line.quantity, 0)} entrée(s)</span></div>
        {cart.length ? <div className="mt-4 space-y-3">{cart.map(({ tarif, quantity }) => <div key={tarif.id} className="flex justify-between gap-3 text-sm"><span className="text-secondary">{quantity} × {tarif.nom}</span><span className="font-medium text-primary">{formatCurrency(quantity * tarif.prix)}</span></div>)}</div> : <p className="mt-4 rounded-lg border border-dashed border-base py-5 text-center text-sm text-muted">Aucune entrée sélectionnée.</p>}
        <label className="mt-4 block text-xs font-medium text-muted">Mode de paiement<select value={payment} onChange={(event) => setPayment(event.target.value as SpaPaymentMethod)} className="mt-1 block w-full rounded-lg border border-base bg-[#FAF9F6] px-3 py-2.5 text-sm text-primary">{PAYMENT_METHODS.map((method) => <option key={method} value={method}>{SPA_PAYMENT_LABELS[method]}</option>)}</select></label>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-1"><label className="block text-xs font-medium text-muted">Nom du client (facultatif)<input value={clientName} onChange={(event) => setClientName(event.target.value)} placeholder="Nom et prénom" className="mt-1 block w-full rounded-lg border border-base bg-[#FAF9F6] px-3 py-2.5 text-sm text-primary" /></label><label className="block text-xs font-medium text-muted">Téléphone (facultatif)<input value={clientPhone} onChange={(event) => setClientPhone(event.target.value)} placeholder="034 00 000 00" className="mt-1 block w-full rounded-lg border border-base bg-[#FAF9F6] px-3 py-2.5 text-sm text-primary" /></label></div>
        <div className="mt-4 flex items-center justify-between border-t border-base pt-4"><span className="font-semibold text-primary">Total</span><strong className="text-xl text-primary">{formatCurrency(total)}</strong></div>
        <button type="button" onClick={() => void submitSale()} disabled={!cart.length || saving} aria-busy={saving || undefined} className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-3 text-sm font-semibold text-black hover:bg-accent-2 disabled:cursor-not-allowed disabled:opacity-50">{saving ? <Loader2 size={16} className="animate-spin" /> : <Printer size={16} />}{saving ? 'Enregistrement…' : 'Encaisser et imprimer le ticket'}</button>
      </aside>
    </div>
  );
};
