// Historique des commandes piscine.
import React, { useEffect, useState } from 'react';
import { Printer, Trash2 } from 'lucide-react';
import { Modal } from '../UI';
import { formatCurrency } from '../../utils/data';
import { openPrintWindow } from '../../utils/thermalPrint';
import spaService, { SPA_PAYMENT_LABELS, SpaVente } from '../../services/spa.service';
import { printSpaVente } from './spaPrint';

interface Props {
  refreshKey: number;
  isAdmin: boolean;
  notify: (message: string, type?: 'success' | 'error') => void;
}

export const SpaHistorique: React.FC<Props> = ({ refreshKey, isAdmin, notify }) => {
  const [ventes, setVentes] = useState<SpaVente[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<SpaVente | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    spaService.getVentes()
      .then(setVentes)
      .catch(() => notify("Impossible de charger l'historique piscine.", 'error'));
  }, [refreshKey]);

  const reprintVente = (vente: SpaVente) => {
    const printWindow = openPrintWindow();
    try { printSpaVente(vente, printWindow); }
    catch { printWindow?.close(); notify("Impression du ticket impossible.", 'error'); }
  };

  const deleteVente = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await spaService.cancelVente(deleteTarget.id);
      setVentes((current) => current.filter((vente) => vente.id !== deleteTarget.id));
      setDeleteTarget(null);
      notify('Commande piscine supprimée.', 'success');
    } catch {
      notify('Impossible de supprimer cette commande. Seules les commandes non clôturées peuvent être supprimées.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className="space-y-4 rounded-2xl border border-base bg-surface p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-primary font-semibold">Commandes piscine</h3>
        <span className="rounded-full bg-surface-2 px-3 py-1 text-xs text-muted">{ventes.length} commande{ventes.length === 1 ? '' : 's'}</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead><tr><th className="p-3">Date</th><th>Commande</th><th>Articles</th><th>Client</th><th>Paiement</th><th>Montant</th><th className="p-3 text-right">Actions</th></tr></thead>
          <tbody>
            {ventes.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-muted">Aucune commande piscine.</td></tr>}
            {ventes.map((vente) => (
              <tr key={vente.id} className="border-t border-base/70">
                <td className="p-3 whitespace-nowrap">{new Date(vente.date).toLocaleString('fr-FR')}</td>
                <td className="font-medium">n° {vente.id}</td>
                <td>{vente.lignes.map((ligne) => `${ligne.quantite} × ${ligne.nom}`).join(', ')}</td>
                <td>{vente.clientNom || vente.chambre || '—'}</td>
                <td>{SPA_PAYMENT_LABELS[vente.moyenPaiement]}</td>
                <td className="font-semibold whitespace-nowrap">{formatCurrency(vente.montant)}</td>
                <td className="p-3 text-right"><div className="flex justify-end gap-1"><button type="button" title="Réimprimer le ticket" aria-label={`Réimprimer le ticket de la commande ${vente.id}`} className="rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-primary" onClick={() => reprintVente(vente)}><Printer size={15} /></button>{isAdmin && !vente.clotureId && <button type="button" title="Supprimer la commande" aria-label={`Supprimer la commande ${vente.id}`} className="rounded-lg p-2 text-red-600 hover:bg-red-50" onClick={() => setDeleteTarget(vente)}><Trash2 size={15} /></button>}</div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal isOpen={Boolean(deleteTarget)} onClose={() => !deleting && setDeleteTarget(null)} title="Supprimer la commande" size="sm">
        {deleteTarget && <div className="space-y-4"><p className="text-sm text-secondary">Confirmer la suppression définitive de la commande n° {deleteTarget.id} ({formatCurrency(deleteTarget.montant)}) ? Cette action retirera également son écriture de caisse.</p><div className="flex justify-end gap-2"><button type="button" onClick={() => setDeleteTarget(null)} disabled={deleting} className="rounded-xl border border-base px-4 py-2 text-sm text-muted disabled:opacity-50">Retour</button><button type="button" onClick={() => void deleteVente()} disabled={deleting} className="rounded-xl bg-red-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{deleting ? 'Suppression…' : 'Supprimer'}</button></div></div>}
      </Modal>
    </section>
  );
};
