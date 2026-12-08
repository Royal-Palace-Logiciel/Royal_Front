import React, { useEffect, useState } from 'react';

interface ReasonModalProps {
  title: string;
  description?: string;
  isSubmitting?: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}

export const ReasonModal: React.FC<ReasonModalProps> = ({ title, description, isSubmitting = false, onCancel, onConfirm }) => {
  const [reason, setReason] = useState('');
  useEffect(() => { setReason(''); }, [title]);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !isSubmitting) onCancel(); }}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="reason-modal-title"
        onSubmit={(event) => { event.preventDefault(); if (reason.trim()) onConfirm(reason.trim()); }}
        className="w-full max-w-sm rounded-xl border border-base bg-surface p-4 shadow-2xl"
      >
        <h3 id="reason-modal-title" className="text-base font-bold text-primary">{title}</h3>
        <p className="mt-1 text-xs text-muted">{description || 'Veuillez indiquer le motif. Il sera conservé dans l’historique.'}</p>
        <textarea
          autoFocus
          required
          rows={3}
          maxLength={1000}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Écrire le motif…"
          className="input-field mt-3 w-full resize-none rounded-lg px-3 py-2 text-sm"
          disabled={isSubmitting}
        />
        <div className="mt-3 flex justify-end gap-2">
          <button type="button" onClick={onCancel} disabled={isSubmitting} className="rounded-lg bg-surface-2 px-3 py-2 text-sm text-muted disabled:opacity-50">Annuler</button>
          <button type="submit" disabled={!reason.trim() || isSubmitting} className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-black disabled:opacity-50">{isSubmitting ? 'Enregistrement…' : 'Confirmer'}</button>
        </div>
      </form>
    </div>
  );
};
