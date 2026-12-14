// src/hooks/useReservations.ts
import { useState, useEffect, useCallback } from 'react';
import { reservationService } from '../services/reservation.service';
import { Reservation } from '../types/hotel.types';

export const useReservations = (enabled = true) => {
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);

  // Charger toutes les réservations
  const loadReservations = useCallback(async (filters?: {
    statut?: string;
    client_id?: number;
    room_id?: number;
    date_arrivee?: string;
    date_depart?: string;
  }) => {
    try {
      setLoading(true);
      setError(null);
      const response = await reservationService.getReservations(filters);

      const dataArray = Array.isArray(response)
        ? response
        : ((response as any)?.data || (response as any)?.reservations || []);

      setReservations(dataArray);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Erreur lors du chargement des réservations');
      console.error('❌ loadReservations error:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  // Créer une réservation
  const createReservation = useCallback(async (data: any) => {
    try {
      setError(null);
      const newReservation = await reservationService.createReservation(data);
      setReservations(prev => [...prev, newReservation]);
      return newReservation;
    } catch (err: any) {
      setError(err.response?.data?.message || 'Erreur lors de la création');
      console.error('❌ createReservation error:', err);
      throw err;
    }
  }, []);

  // Mettre à jour une réservation
  const updateReservation = useCallback(async (id: number, data: any) => {
    try {
      setError(null);
      const updatedReservation = await reservationService.updateReservation(id, data);
      setReservations(prev => prev.map(res => res.id === id ? updatedReservation : res));
      return updatedReservation;
    } catch (err: any) {
      setError(err.response?.data?.message || 'Erreur lors de la mise à jour');
      console.error('❌ updateReservation error:', err);
      throw err;
    }
  }, []);

  // Mettre à jour le statut (utilisé pour encaisser / terminer)
  const updateStatus = useCallback(async (id: number, statut: string) => {
    try {
      setError(null);
      const updatedReservation = await reservationService.updateReservationStatus(id, statut);
      setReservations(prev => prev.map(res => res.id === id ? updatedReservation : res));
      return updatedReservation;
    } catch (err: any) {
      setError(err.response?.data?.message || 'Erreur lors de la mise à jour du statut');
      console.error('❌ updateStatus error:', err);
      throw err;
    }
  }, []);

  // Supprimer une réservation
  const deleteReservation = useCallback(async (id: number) => {
    try {
      setError(null);
      await reservationService.deleteReservation(id);
      setReservations(prev => prev.filter(res => res.id !== id));
    } catch (err: any) {
      setError(err.response?.data?.message || 'Erreur lors de la suppression');
      console.error('❌ deleteReservation error:', err);
      throw err;
    }
  }, []);

  // Annuler une réservation
  const cancelReservation = useCallback(async (id: number) => {
    try {
      setError(null);
      const updated = await reservationService.cancelReservation(id);
      setReservations(prev => prev.map(res => res.id === id ? updated : res));
      return updated;
    } catch (err: any) {
      setError(err.response?.data?.message || 'Erreur lors de l’annulation');
      console.error('❌ cancelReservation error:', err);
      throw err;
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      setReservations([]);
      setError(null);
      setLoading(false);
      return;
    }

    void loadReservations();
  }, [enabled, loadReservations]);

  return {
    reservations,
    loading,
    error,
    loadReservations,
    createReservation,
    updateReservation,
    updateStatus,
    deleteReservation,
    cancelReservation
  };
};
