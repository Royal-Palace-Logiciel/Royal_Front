// components/ClientSearch.tsx
import React, { useState, useEffect } from 'react';
import { 
  User, 
  Phone, 
  Mail, 
  Loader, 
  X, 
  AlertCircle,
  CheckCircle,
  Clock,
  Sparkles,
  Users,
  Edit,
  Trash2,
  UserPlus
} from 'lucide-react';
import { Client, ClientFormData, clientService } from '../../services/client.service';
import { useClients } from '../../hooks/useClients';
import { toast } from 'react-hot-toast';
import { ClientCoreFormFields } from '../Clients/ClientCoreFormFields';
import { signatureService } from '../../services/signature.service';

interface ClientSearchProps {
  onSelect: (client: Client) => void;
  onEdit?: (client: Client) => void;
  onDelete?: (clientId: number) => void;
  selectedClient?: Client | null;
  className?: string;
}

export const ClientSearch: React.FC<ClientSearchProps> = ({ 
  onSelect, 
  onEdit,
  onDelete,
  selectedClient = null,
  className = ""
}) => {
  const { clients, loading, error, loadClients, deleteClient, updateClient, createClient } = useClients();
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [clientToDelete, setClientToDelete] = useState<Client | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [clientToEdit, setClientToEdit] = useState<Client | null>(null);
  const [editFormData, setEditFormData] = useState<ClientFormData>({
    type_client: 'INDIVIDUEL', nom: '', prenom: '', telephone: '', email: '', adresse: '',
    date_naissance: '', type_piece: '', numero_piece: '', code_client: '', statut: 'ACTIF',
    nom_societe: '', nif: '', stat: '', rcs: '', cif: '', reference_client: '',
  });
  const [editFormErrors, setEditFormErrors] = useState<Record<string, string>>({});
  const [editSignature, setEditSignature] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [newClientErrors, setNewClientErrors] = useState<Record<string, string>>({});
  const [newClientSignature, setNewClientSignature] = useState<string | null>(null);
  const [newClientData, setNewClientData] = useState<ClientFormData>({
    type_client: 'INDIVIDUEL', nom: '', prenom: '', telephone: '', email: '', adresse: '',
    date_naissance: '', type_piece: '', numero_piece: '', code_client: '', statut: 'ACTIF',
    nom_societe: '', nif: '', stat: '', rcs: '', cif: '', reference_client: '',
  });

  // Charger tous les clients au montage
  useEffect(() => {
    loadClients();
  }, [loadClients]);

  const getInitials = (client: Client) => {
    return `${client.prenom?.[0] || ''}${client.nom?.[0] || ''}`.toUpperCase();
  };

  const getStatusBadge = (status: string) => {
    const colors: Record<string, string> = {
      ACTIF: 'bg-emerald-500/20 text-emerald-400',
      INACTIF: 'bg-gray-500/20 text-gray-400',
      BLOCKED: 'bg-red-500/20 text-red-400'
    };
    const labels: Record<string, string> = {
      ACTIF: 'Actif',
      INACTIF: 'Inactif',
      BLOCKED: 'Bloqué'
    };
    return (
      <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${colors[status] || colors.ACTIF}`}>
        {labels[status] || status}
      </span>
    );
  };

  const openAddModal = async () => {
    setNewClientData({ type_client: 'INDIVIDUEL', nom: '', prenom: '', telephone: '', email: '', adresse: '', date_naissance: '', type_piece: '', numero_piece: '', code_client: '', statut: 'ACTIF', nom_societe: '', nif: '', stat: '', rcs: '', cif: '', reference_client: '' });
    setNewClientErrors({});
    setNewClientSignature(null);
    setAddModalOpen(true);
    try {
      const code = await clientService.getNextClientCode();
      setNewClientData((current) => ({ ...current, code_client: code }));
    } catch (err) {
      console.error('Erreur lors de la génération du code client:', err);
    }
  };

  const handleNewClientChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setNewClientData((current) => ({ ...current, [name]: value }));
    setNewClientErrors((current) => ({ ...current, [name]: '' }));
  };

  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors: Record<string, string> = {};
    if (newClientData.type_client === 'INDIVIDUEL' && !newClientData.nom?.trim()) errors.nom = 'Le nom est obligatoire';
    if (newClientData.type_client !== 'INDIVIDUEL' && !newClientData.nom_societe?.trim()) errors.nom_societe = 'Le nom de société est obligatoire';
    if (!newClientData.email?.trim()) errors.email = "L'email est obligatoire";
    if (!newClientData.telephone?.trim()) errors.telephone = 'Le téléphone est obligatoire';
    if (!newClientData.adresse?.trim()) errors.adresse = "L'adresse est obligatoire";
    if (newClientData.type_client === 'TOUR_OPERATEUR' && !newClientData.reference_client?.trim()) errors.reference_client = 'La référence client est obligatoire';
    if (newClientData.email?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newClientData.email.trim())) errors.email = "L'adresse email n'est pas valide";
    if (Object.keys(errors).length) { setNewClientErrors(errors); return; }
    setIsCreating(true);
    try {
      const createdClient = await createClient({ ...newClientData, nom: newClientData.nom?.trim() || newClientData.nom_societe?.trim() || '' });
      if (newClientSignature) {
        await signatureService.createSignature('client_kyc', createdClient.id, newClientSignature, createdClient.id);
      }
      toast.success('Client créé avec succès');
      setAddModalOpen(false);
      await loadClients();
    } catch (err: any) {
      const message = err.response?.data?.message || 'Erreur lors de la création du client';
      setNewClientErrors((current) => ({ ...current, general: message }));
      toast.error(message);
    } finally { setIsCreating(false); }
  };

  // Ouvrir le modal de modification
  const handleEditClick = async (client: Client) => {
    setClientToEdit(client);
    setEditFormErrors({});
    setEditSignature(null);
    setEditModalOpen(true);
    setIsSubmitting(true);
    try {
      const details = await clientService.getClientWithDetails(client.id);
      setEditFormData({
        type_client: details.type_client || 'INDIVIDUEL', nom: details.nom || '', prenom: details.prenom || '',
        telephone: details.telephone || '', email: details.email || '', adresse: details.adresse || '',
        date_naissance: details.date_naissance?.slice(0, 10) || '', type_piece: details.type_piece || '',
        numero_piece: details.numero_piece || '', code_client: details.code_client || '', statut: details.statut || 'ACTIF',
        nom_societe: details.nom_societe || '', nif: details.nif || '', stat: details.stat || '',
        rcs: details.rcs || '', cif: details.cif || '', reference_client: details.reference_client || '',
      });
    } catch (err: any) {
      setEditFormData({
        type_client: client.type_client || 'INDIVIDUEL', nom: client.nom || '', prenom: client.prenom || '',
        telephone: client.telephone || '', email: client.email || '', adresse: client.adresse || '',
        date_naissance: client.date_naissance || '', type_piece: client.type_piece || '', numero_piece: client.numero_piece || '',
        code_client: client.code_client || '', statut: client.statut || 'ACTIF',
      });
      toast.error(err.response?.data?.message || 'Impossible de charger les détails du client');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Soumettre la modification
  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!clientToEdit) return;
    const errors: Record<string, string> = {};
    if (editFormData.type_client === 'INDIVIDUEL' && !editFormData.nom?.trim()) errors.nom = 'Le nom est obligatoire';
    if (editFormData.type_client !== 'INDIVIDUEL' && !editFormData.nom_societe?.trim()) errors.nom_societe = 'Le nom de société est obligatoire';
    if (!editFormData.email?.trim()) errors.email = "L'email est obligatoire";
    if (!editFormData.telephone?.trim()) errors.telephone = 'Le téléphone est obligatoire';
    if (!editFormData.adresse?.trim()) errors.adresse = "L'adresse est obligatoire";
    if (editFormData.type_client === 'TOUR_OPERATEUR' && !editFormData.reference_client?.trim()) errors.reference_client = 'La référence client est obligatoire';
    if (editFormData.email?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(editFormData.email.trim())) errors.email = "L'adresse email n'est pas valide";
    if (Object.keys(errors).length) { setEditFormErrors(errors); return; }
    setIsSubmitting(true);
    try {
      const updatedData: ClientFormData = {
        ...editFormData,
        nom: editFormData.nom?.trim() || editFormData.nom_societe?.trim() || '',
        prenom: editFormData.prenom?.trim(), telephone: editFormData.telephone?.trim(),
        email: editFormData.email?.trim(), adresse: editFormData.adresse?.trim(),
      };
      const updatedClient = await updateClient(clientToEdit.id, updatedData);
      if (editSignature) await signatureService.createSignature('client_kyc', updatedClient.id, editSignature, updatedClient.id);
      
      toast.success('Client modifié avec succès');
      setEditModalOpen(false);
      setClientToEdit(null);
      
      // Recharger la liste
      await loadClients();
      
      // Appeler onEdit si fourni
      if (onEdit) {
        onEdit({ ...clientToEdit, ...updatedData } as Client);
      }
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Erreur lors de la modification');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Supprimer un client
  const handleDeleteClick = (client: Client) => {
    setClientToDelete(client);
    setDeleteModalOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!clientToDelete) return;
    
    setIsDeleting(true);
    try {
      const result = await deleteClient(clientToDelete.id);
      // Client avec historique : retiré de la liste, historique conservé (voir ClientsPage).
      toast.success(result?.archived ? 'Client supprimé de la liste (historique conservé).' : 'Client supprimé définitivement');
      setDeleteModalOpen(false);
      setClientToDelete(null);
      if (onDelete) {
        onDelete(clientToDelete.id);
      }
      await loadClients();
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Erreur lors de la suppression');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleRowClick = (client: Client) => {
    onSelect(client);
  };

  // Si un client est sélectionné, afficher ses infos
  if (selectedClient) {
    return (
      <div className={`${className}`}>
        <div className="flex items-center gap-3 p-3 bg-gray-900 border-2 border-accent/50 rounded-xl">
          <div className="w-10 h-10 rounded-xl bg-accent/20 flex items-center justify-center text-accent font-semibold text-sm flex-shrink-0">
            {getInitials(selectedClient)}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-white font-medium text-sm truncate">
              {selectedClient.prenom} {selectedClient.nom}
            </p>
            <div className="flex flex-wrap items-center gap-2 text-xs text-gray-400">
              {selectedClient.telephone && (
                <span className="flex items-center gap-1">
                  <Phone size={12} />
                  {selectedClient.telephone}
                </span>
              )}
              {selectedClient.email && (
                <span className="flex items-center gap-1 truncate max-w-[150px]">
                  <Mail size={12} />
                  {selectedClient.email}
                </span>
              )}
              {getStatusBadge(selectedClient.statut)}
            </div>
          </div>
          <button
            onClick={() => onSelect(null as any)}
            className="p-1.5 hover:bg-gray-800 rounded-lg transition-colors text-gray-400 hover:text-gray-300"
          >
            <X size={16} />
          </button>
        </div>
      </div>
    );
  }

  // Affichage du chargement
  if (loading) {
    return (
      <div className={`flex items-center justify-center py-8 ${className}`}>
        <Loader size={32} className="animate-spin text-accent" />
        <span className="ml-3 text-gray-400 text-sm">Chargement des clients...</span>
      </div>
    );
  }

  // Affichage de l'erreur
  if (error) {
    return (
      <div className={`text-center py-8 ${className}`}>
        <AlertCircle size={32} className="mx-auto text-red-400 mb-3" />
        <p className="text-red-400 text-sm">{error}</p>
        <button onClick={() => loadClients()} className="mt-2 text-accent text-sm hover:underline">
          Réessayer
        </button>
      </div>
    );
  }

  return (
    <div className={`${className}`}>
      {/* En-tête avec compteur */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Users size={18} className="text-gray-400" />
          <span className="text-sm text-gray-400">
            {clients.length} client{clients.length > 1 ? 's' : ''} disponible{clients.length > 1 ? 's' : ''}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={openAddModal} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-accent text-black rounded-lg hover:bg-accent-2 transition text-xs font-semibold">
            <UserPlus size={14} /> Ajouter un client
          </button>
          <button onClick={() => loadClients()} className="text-xs text-gray-500 hover:text-gray-300 transition">
            Actualiser
          </button>
        </div>
      </div>

      {/* Tableau des clients */}
      {clients.length === 0 ? (
        <div className="text-center py-8 bg-gray-900/50 rounded-xl border border-gray-700">
          <User size={32} className="mx-auto text-gray-600 mb-2" />
          <p className="text-gray-400 text-sm">Aucun client trouvé</p>
        </div>
      ) : (
        <div className="bg-gray-900 border border-gray-700 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-gray-800 bg-gray-800/50">
                  <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-400">Client</th>
                  <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-400 hidden sm:table-cell">Contact</th>
                  <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-400 hidden md:table-cell">Code</th>
                  <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-400">Statut</th>
                  <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-400">Actions</th>
                </tr>
              </thead>
              <tbody>
                {clients.map((client) => (
                  <tr 
                    key={client.id} 
                    className="border-b border-gray-800 hover:bg-gray-800/30 transition cursor-pointer"
                    onClick={() => handleRowClick(client)}
                  >
                    {/* Client */}
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-accent/20 flex items-center justify-center text-accent font-semibold text-xs flex-shrink-0">
                          {getInitials(client)}
                        </div>
                        <div>
                          <p className="text-white font-medium text-sm">
                            {client.prenom} {client.nom}
                          </p>
                        </div>
                      </div>
                    </td>

                    {/* Contact */}
                    <td className="px-4 py-3 hidden sm:table-cell">
                      <div className="space-y-0.5 text-xs">
                        {client.telephone && (
                          <p className="text-gray-400 flex items-center gap-1">
                            <Phone size={12} className="text-gray-500" />
                            {client.telephone}
                          </p>
                        )}
                        {client.email && (
                          <p className="text-gray-400 flex items-center gap-1 truncate max-w-[150px]">
                            <Mail size={12} className="text-gray-500" />
                            {client.email}
                          </p>
                        )}
                      </div>
                    </td>

                    {/* Code */}
                    <td className="px-4 py-3 hidden md:table-cell">
                      <span className="text-xs font-mono text-gray-500">
                        {client.code_client || `#${client.id}`}
                      </span>
                    </td>

                    {/* Statut */}
                    <td className="px-4 py-3">
                      {getStatusBadge(client.statut)}
                    </td>

                    {/* Actions */}
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {/* Bouton Modifier */}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleEditClick(client);
                          }}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-500/10 hover:bg-blue-500/20 text-blue-400 rounded-lg transition text-xs font-medium"
                          title="Modifier"
                        >
                          <Edit size={14} className="text-blue-400" />
                          Modifier
                        </button>

                        {/* Bouton Supprimer */}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteClick(client);
                          }}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-lg transition text-xs font-medium"
                          title="Supprimer"
                        >
                          <Trash2 size={14} className="text-red-400" />
                          Supprimer
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {addModalOpen && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-[60]">
          <div className="bg-gray-900 border border-gray-700 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col">
            <div className="flex items-center justify-between p-6 border-b border-gray-800">
              <div>
                <h3 className="text-white font-bold text-lg">Nouveau client</h3>
                <p className="text-gray-400 text-sm">Création rapide</p>
              </div>
              <button onClick={() => setAddModalOpen(false)} className="text-gray-400 hover:text-gray-300" disabled={isCreating}><X size={20} /></button>
            </div>
            <form onSubmit={handleCreateClient} className="p-6 space-y-4 overflow-y-auto">
              {newClientErrors.general && <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-lg text-red-400 text-sm">{newClientErrors.general}</div>}
              <ClientCoreFormFields formData={newClientData} formErrors={newClientErrors} onChange={handleNewClientChange} isSubmitting={isCreating} signature={newClientSignature} onSignatureChange={setNewClientSignature} />
              <div className="flex justify-end gap-3 pt-4 border-t border-gray-800">
                <button type="button" onClick={() => setAddModalOpen(false)} className="px-5 py-2.5 bg-gray-800 text-gray-300 font-medium rounded-xl hover:bg-gray-700 transition" disabled={isCreating}>Annuler</button>
                <button type="submit" className="px-6 py-2.5 bg-accent text-white font-medium rounded-xl hover:bg-accent-2 transition flex items-center gap-2 disabled:opacity-50" disabled={isCreating}>
                  {isCreating ? <><Loader size={18} className="animate-spin" /> Création...</> : <><UserPlus size={18} /> Créer le client</>}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de modification avec updateClient */}
      {editModalOpen && clientToEdit && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50">
          <div className="bg-gray-900 border border-gray-700 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col">
            <div className="flex items-center justify-between p-6 border-b border-gray-800">
              <div>
                <h3 className="text-white font-bold text-lg">Modifier le client</h3>
                <p className="text-gray-400 text-sm">Coordonnées et informations administratives</p>
              </div>
              <button onClick={() => { setEditModalOpen(false); setClientToEdit(null); }} className="text-gray-400 hover:text-gray-300 transition" disabled={isSubmitting}><X size={20} /></button>
            </div>
            <form onSubmit={handleEditSubmit} className="p-6 space-y-4 overflow-y-auto">
              {editFormErrors.general && <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-lg text-red-400 text-sm">{editFormErrors.general}</div>}
              <ClientCoreFormFields
                formData={editFormData}
                formErrors={editFormErrors}
                onChange={(e) => { const { name, value } = e.target; setEditFormData((current) => ({ ...current, [name]: value })); setEditFormErrors((current) => ({ ...current, [name]: '' })); }}
                isSubmitting={isSubmitting}
                signature={editSignature}
                onSignatureChange={setEditSignature}
              />
              <div className="flex justify-end gap-3 pt-4 border-t border-gray-800">
                <button type="button" onClick={() => { setEditModalOpen(false); setClientToEdit(null); }} className="px-5 py-2.5 bg-gray-800 text-gray-300 font-medium rounded-xl hover:bg-gray-700 transition" disabled={isSubmitting}>Annuler</button>
                <button type="submit" className="px-6 py-2.5 bg-accent text-white font-medium rounded-xl hover:bg-accent-2 transition flex items-center gap-2 disabled:opacity-50" disabled={isSubmitting}>
                  {isSubmitting ? <><Loader size={18} className="animate-spin" /> Enregistrement...</> : <><Edit size={18} /> Enregistrer les modifications</>}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Modal de confirmation de suppression */}
      {deleteModalOpen && clientToDelete && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50">
          <div className="bg-gray-900 border border-gray-700 rounded-xl p-6 max-w-sm w-full">
            <div className="text-center">
              <AlertCircle size={32} className="mx-auto text-red-400 mb-3" />
              <h3 className="text-white font-bold mb-2">Confirmer la suppression</h3>
              <p className="text-gray-400 text-sm">
                Supprimer le client <br />
                <strong className="text-white">
                  {clientToDelete.prenom} {clientToDelete.nom}
                </strong>
              </p>
              <p className="text-red-400/80 text-xs mt-2">
                ⚠️ Cette action est irréversible
              </p>
              <div className="flex gap-3 mt-4">
                <button
                  onClick={() => {
                    setDeleteModalOpen(false);
                    setClientToDelete(null);
                  }}
                  className="flex-1 px-4 py-2 border border-gray-700 rounded-lg text-gray-300 hover:bg-gray-800 transition text-sm"
                >
                  Annuler
                </button>
                <button
                  onClick={handleConfirmDelete}
                  className="flex-1 px-4 py-2 bg-red-500 text-white rounded-lg hover:bg-red-600 transition text-sm flex items-center justify-center gap-2"
                  disabled={isDeleting}
                >
                  {isDeleting ? (
                    <>
                      <Loader size={16} className="animate-spin" />
                      Suppression...
                    </>
                  ) : (
                    <>
                      <Trash2 size={16} />
                      Supprimer
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
