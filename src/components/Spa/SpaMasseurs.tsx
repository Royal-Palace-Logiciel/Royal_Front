import React, { useEffect, useState } from 'react';
import { Check, Loader2, UserRound, UserRoundPlus, UserRoundX } from 'lucide-react';
import { formatCurrency } from '../../utils/data';
import spaService, { SpaMasseur, SpaMasseurEarnings } from '../../services/spa.service';

interface Props { notify: (message: string, type?: 'success' | 'error') => void }
const pad = (value: number) => String(value).padStart(2, '0');
const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};
const monthStart = () => `${today().slice(0, 7)}-01`;
const errorMessage = (error: any) => error?.response?.data?.error?.message || error?.message || 'Une erreur est survenue.';

export const SpaMasseurs: React.FC<Props> = ({ notify }) => {
  const [masseurs, setMasseurs] = useState<SpaMasseur[]>([]);
  const [earnings, setEarnings] = useState<SpaMasseurEarnings[]>([]);
  const [startDate, setStartDate] = useState(monthStart);
  const [endDate, setEndDate] = useState(today);
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [updatingMasseurId, setUpdatingMasseurId] = useState<number | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [staff, pay] = await Promise.all([spaService.getMasseurs(true), spaService.getMasseurEarnings(startDate, endDate)]);
      setMasseurs(staff);
      setEarnings(pay);
    } catch (error) { notify(errorMessage(error), 'error'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, [startDate, endDate]);

  const add = async () => {
    if (!name.trim()) { notify('Saisissez le nom du masseur.', 'error'); return; }
    setSaving(true);
    try { const added = await spaService.createMasseur(name.trim()); setMasseurs((current) => [...current, added].sort((a, b) => a.name.localeCompare(b.name, 'fr'))); setName(''); notify('Masseur ajouté.'); }
    catch (error) { notify(errorMessage(error), 'error'); }
    finally { setSaving(false); }
  };

  const toggle = async (masseur: SpaMasseur) => {
    if (updatingMasseurId !== null) return;
    setUpdatingMasseurId(masseur.id);
    try {
      const updated = await spaService.setMasseurActive(masseur.id, !masseur.active);
      setMasseurs((current) => current.map((item) => item.id === updated.id ? updated : item));
      notify(masseur.active ? 'Masseur désactivé.' : 'Masseur activé.');
    } catch (error) { notify(errorMessage(error), 'error'); }
    finally { setUpdatingMasseurId(null); }
  };

  return <section className="space-y-5 rounded-2xl border border-base bg-surface p-4 sm:p-5">
    <div><h3 className="font-semibold text-primary">Masseurs du SPA</h3><p className="mt-1 text-sm text-muted">Cette liste est indépendante des comptes utilisateurs connectés.</p></div>
    <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(event) => { event.preventDefault(); void add(); }}>
      <input value={name} onChange={(event) => setName(event.target.value)} className="h-11 flex-1 rounded-xl border border-base bg-surface-2 px-4 text-sm text-primary" placeholder="Nom du masseur" aria-label="Nom du masseur" />
      <button type="submit" disabled={saving || !name.trim()} aria-busy={saving || undefined} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white disabled:opacity-50">{saving ? <Loader2 size={16} className="animate-spin" /> : <UserRoundPlus size={16} />}{saving ? 'Ajout…' : 'Ajouter le masseur'}</button>
    </form>

    <div className="space-y-3 rounded-xl border border-base p-3 sm:p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div><h4 className="font-semibold text-primary">Suivi des rémunérations</h4><p className="mt-1 text-xs text-muted">25 000 Ar par soin du corps effectué · 15 000 Ar par massage partiel effectué.</p></div>
        <div className="flex flex-wrap gap-2"><label className="text-xs text-muted">Du<input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} className="mt-1 block rounded-lg border border-base bg-surface-2 px-2 py-1.5 text-sm text-primary" /></label><label className="text-xs text-muted">Au<input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} className="mt-1 block rounded-lg border border-base bg-surface-2 px-2 py-1.5 text-sm text-primary" /></label></div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead><tr className="border-b border-base text-xs text-muted"><th className="p-2">Masseur</th><th className="p-2">Soins du corps</th><th className="p-2">Massages partiels</th><th className="p-2">Total effectués</th><th className="p-2 text-right">Salaire à payer</th></tr></thead>
          <tbody>
            {earnings.length === 0 && <tr><td colSpan={5} className="p-4 text-center text-muted">Aucun masseur pour cette période.</td></tr>}
            {earnings.map((row) => <tr key={row.masseurId} className="border-b border-base/70"><td className="p-2 font-medium text-primary">{row.name}</td><td className="p-2">{row.bodyCareCount} × 25 000 Ar</td><td className="p-2">{row.partialMassageCount} × 15 000 Ar</td><td className="p-2">{row.totalCount}</td><td className="p-2 text-right font-bold text-emerald-800">{formatCurrency(row.salary)}</td></tr>)}
            {loading && <tr><td colSpan={5} className="p-3 text-center text-muted">Mise à jour du calcul…</td></tr>}
          </tbody>
        </table>
      </div>
    </div>

    <div className="space-y-3"><h4 className="text-sm font-semibold text-primary">Liste des masseurs</h4>
      {loading && masseurs.length === 0 ? <p className="py-6 text-center text-sm text-muted">Chargement…</p> : masseurs.length === 0 ? <div className="rounded-xl border border-dashed border-base p-8 text-center text-sm text-muted"><UserRound className="mx-auto mb-2" size={22} />Aucun masseur enregistré.</div> : <div className="divide-y divide-base rounded-xl border border-base">{masseurs.map((masseur) => <div key={masseur.id} className="flex items-center justify-between gap-3 p-3"><div><p className="font-medium text-primary">{masseur.name}</p><p className={`mt-0.5 text-xs ${masseur.active ? 'text-emerald-700' : 'text-muted'}`}>{masseur.active ? 'Actif · proposé dans les réservations' : 'Inactif'}</p></div><button type="button" onClick={() => void toggle(masseur)} disabled={updatingMasseurId !== null} aria-busy={updatingMasseurId === masseur.id || undefined} className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium disabled:opacity-50 ${masseur.active ? 'border-base text-muted hover:bg-surface-2' : 'border-emerald-700/30 text-emerald-800 hover:bg-emerald-50'}`}>{updatingMasseurId === masseur.id ? 'Mise à jour…' : masseur.active ? <><UserRoundX size={14} />Désactiver</> : <><Check size={14} />Activer</>}</button></div>)}</div>}
    </div>
  </section>;
};
