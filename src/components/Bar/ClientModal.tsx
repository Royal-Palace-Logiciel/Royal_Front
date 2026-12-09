import React, { useState } from 'react';
import { BarActionButton } from './BarActionButton';
import { Modal, Input, Select } from '../UI';

interface ClientModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: any) => void;
}

export const ClientModal: React.FC<ClientModalProps> = ({ isOpen, onClose, onSubmit }) => {
  const [form, setForm] = useState({
    nom: '',
    prenom: '',
    telephone: '',
    email: '',
    adresse: '',
  });

  const handleSubmit = () => {
    if (!form.nom || !form.prenom) return;
    onSubmit(form);
    setForm({ nom: '', prenom: '', telephone: '', email: '', adresse: '' });
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Nouveau Client" size="lg">
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input label="Nom" value={form.nom} onChange={e => setForm({...form, nom: e.target.value})} placeholder="Nom" />
          <Input label="Prénom" value={form.prenom} onChange={e => setForm({...form, prenom: e.target.value})} placeholder="Prénom" />
        </div>
        <Input label="Téléphone" value={form.telephone} onChange={e => setForm({...form, telephone: e.target.value})} placeholder="+261 34 12 345 67" />
        <Input label="Email" type="email" value={form.email} onChange={e => setForm({...form, email: e.target.value})} placeholder="email@exemple.com" />
        <Input label="Adresse" value={form.adresse} onChange={e => setForm({...form, adresse: e.target.value})} placeholder="Adresse complète" />
        <div className="flex gap-3 pt-2">
          <BarActionButton styled variant="secondary" onClick={onClose} className="flex-1">Annuler</BarActionButton>
          <BarActionButton styled onClick={handleSubmit} className="flex-1" disabled={!form.nom || !form.prenom}>Enregistrer</BarActionButton>
        </div>
      </div>
    </Modal>
  );
};