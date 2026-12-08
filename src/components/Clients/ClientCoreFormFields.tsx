// src/components/Clients/ClientCoreFormFields.tsx
// Champs de base du formulaire client (identiques à ceux de la page "Clients"),
// extraits pour être réutilisés partout où un client est créé/modifié — ex.
// dans le modal Hôtel lors d'une réservation — sans dupliquer les champs.
// La section KYC reste propre à la page Clients : elle n'a pas sa
// place dans un ajout rapide de client pendant une réservation.
import React from 'react';
import { ClientFormData } from '../../services/client.service';
import SignaturePad from '../SignaturePad';

interface ClientCoreFormFieldsProps {
  formData: ClientFormData;
  formErrors: Record<string, string>;
  onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => void;
  isSubmitting?: boolean;
  signature: string | null;
  onSignatureChange: (dataUrl: string | null) => void;
}

export const ClientCoreFormFields: React.FC<ClientCoreFormFieldsProps> = ({
  formData,
  formErrors,
  onChange,
  isSubmitting = false,
  signature,
  onSignatureChange,
}) => (
  <>
    <div>
      <label className="block text-sm font-medium text-primary mb-1">Type de client *</label>
      <select
        name="type_client"
        value={formData.type_client || 'INDIVIDUEL'}
        onChange={onChange}
        className="w-full px-4 py-2.5 bg-surface-2 border border-base rounded-xl text-primary focus:outline-none focus:ring-2 focus:ring-accent/50 transition"
        disabled={isSubmitting}
      >
        <option value="INDIVIDUEL">Individuel</option>
        <option value="SOCIETE">Société</option>
        <option value="TOUR_OPERATEUR">Tour opérateur (T.O.)</option>
        <option value="ONG">ONG</option>
        <option value="PNUD">PNUD</option>
        <option value="OMS">OMS</option>
        <option value="OIT">OIT</option>
      </select>
    </div>
    {formData.type_client !== 'INDIVIDUEL' && (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-xl bg-surface-2 border border-base">
        <div className="md:col-span-2">
          <label className="block text-sm font-medium text-primary mb-1">Nom de société / organisation *</label>
          <input type="text" name="nom_societe" value={formData.nom_societe || ''} onChange={onChange} className="w-full px-4 py-2.5 bg-surface border border-base rounded-xl text-primary" disabled={isSubmitting} />
          {formErrors.nom_societe && <p className="text-danger text-xs mt-1">{formErrors.nom_societe}</p>}
        </div>
        {(['nif', 'stat', 'rcs', 'cif'] as const).map((field) => (
          <div key={field}>
            <label className="block text-sm font-medium text-primary mb-1">{field.toUpperCase()} (facultatif)</label>
            <input type="text" name={field} value={formData[field] || ''} onChange={onChange} className="w-full px-4 py-2.5 bg-surface border border-base rounded-xl text-primary" disabled={isSubmitting} />
          </div>
        ))}
        {formData.type_client === 'TOUR_OPERATEUR' && (
          <div>
            <label className="block text-sm font-medium text-primary mb-1">Référence client *</label>
            <input type="text" name="reference_client" value={formData.reference_client || ''} onChange={onChange} className="w-full px-4 py-2.5 bg-surface border border-base rounded-xl text-primary" disabled={isSubmitting} />
            {formErrors.reference_client && <p className="text-danger text-xs mt-1">{formErrors.reference_client}</p>}
          </div>
        )}
      </div>
    )}
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div>
        <label className="block text-sm font-medium text-primary mb-1">{formData.type_client === 'INDIVIDUEL' || !formData.type_client ? 'Nom *' : 'Contact (prénom)'}</label>
        <input
          type="text"
          name="nom"
          value={formData.nom}
          onChange={onChange}
          className="w-full px-4 py-2.5 bg-surface-2 border border-base rounded-xl text-primary focus:outline-none focus:ring-2 focus:ring-accent/50 transition"
          disabled={isSubmitting}
        />
        {formErrors.nom && <p className="text-danger text-xs mt-1">{formErrors.nom}</p>}
      </div>
      <div>
        <label className="block text-sm font-medium text-primary mb-1">Prénom</label>
        <input
          type="text"
          name="prenom"
          value={formData.prenom || ''}
          onChange={onChange}
          className="w-full px-4 py-2.5 bg-surface-2 border border-base rounded-xl text-primary focus:outline-none focus:ring-2 focus:ring-accent/50 transition"
          disabled={isSubmitting}
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-primary mb-1">{formData.type_client === 'INDIVIDUEL' || !formData.type_client ? 'Email *' : 'Email *'}</label>
        <input
          type="email"
          name="email"
          value={formData.email || ''}
          onChange={onChange}
          className="w-full px-4 py-2.5 bg-surface-2 border border-base rounded-xl text-primary focus:outline-none focus:ring-2 focus:ring-accent/50 transition"
          disabled={isSubmitting}
        />
        {formErrors.email && <p className="text-danger text-xs mt-1">{formErrors.email}</p>}
      </div>
      <div>
        <label className="block text-sm font-medium text-primary mb-1">Téléphone *</label>
        <input
          type="tel"
          name="telephone"
          value={formData.telephone || ''}
          onChange={onChange}
          className="w-full px-4 py-2.5 bg-surface-2 border border-base rounded-xl text-primary focus:outline-none focus:ring-2 focus:ring-accent/50 transition"
          disabled={isSubmitting}
        />
        {formErrors.telephone && <p className="text-danger text-xs mt-1">{formErrors.telephone}</p>}
      </div>
      <div className="md:col-span-2">
        <label className="block text-sm font-medium text-primary mb-1">Adresse *</label>
        <input
          type="text"
          name="adresse"
          value={formData.adresse || ''}
          onChange={onChange}
          className="w-full px-4 py-2.5 bg-surface-2 border border-base rounded-xl text-primary focus:outline-none focus:ring-2 focus:ring-accent/50 transition"
          disabled={isSubmitting}
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-primary mb-1">Date de naissance</label>
        <input
          type="date"
          name="date_naissance"
          value={formData.date_naissance || ''}
          onChange={onChange}
          className="w-full px-4 py-2.5 bg-surface-2 border border-base rounded-xl text-primary focus:outline-none focus:ring-2 focus:ring-accent/50 transition"
          disabled={isSubmitting}
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-primary mb-1">Type de pièce</label>
        <select
          name="type_piece"
          value={formData.type_piece || ''}
          onChange={onChange}
          className="w-full px-4 py-2.5 bg-surface-2 border border-base rounded-xl text-primary focus:outline-none focus:ring-2 focus:ring-accent/50 transition"
          disabled={isSubmitting}
        >
          <option value="">Sélectionner</option>
          <option value="CIN">Carte d'identité</option>
          <option value="Passeport">Passeport</option>
          <option value="Permis">Permis de conduire</option>
        </select>
      </div>
      <div>
        <label className="block text-sm font-medium text-primary mb-1">Numéro de pièce</label>
        <input
          type="text"
          name="numero_piece"
          value={formData.numero_piece || ''}
          onChange={onChange}
          className="w-full px-4 py-2.5 bg-surface-2 border border-base rounded-xl text-primary focus:outline-none focus:ring-2 focus:ring-accent/50 transition"
          disabled={isSubmitting}
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-primary mb-1">Code client</label>
        <input
          type="text"
          name="code_client"
          value={formData.code_client || ''}
          readOnly
          className="w-full px-4 py-2.5 bg-surface-2 border border-base rounded-xl text-muted cursor-not-allowed focus:outline-none"
          placeholder={`Généré automatiquement (CH…/${new Date().getFullYear()})`}
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-primary mb-1">Statut</label>
        <select
          name="statut"
          value={formData.statut || 'ACTIF'}
          onChange={onChange}
          className="w-full px-4 py-2.5 bg-surface-2 border border-base rounded-xl text-primary focus:outline-none focus:ring-2 focus:ring-accent/50 transition"
          disabled={isSubmitting}
        >
          <option value="ACTIF">Actif</option>
          <option value="INACTIF">Inactif</option>
          <option value="BLOCKED">Bloqué</option>
        </select>
      </div>
    </div>

    <div className="space-y-4 border-t border-base pt-4">
      <SignaturePad
        value={signature}
        onChange={onSignatureChange}
        disabled={isSubmitting}
        label="Signature électronique du client"
      />
    </div>
  </>
);
