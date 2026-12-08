import React, { useEffect, useMemo, useState } from 'react';
import { Minus, Plus, Printer, RefreshCw } from 'lucide-react';
import type { Reservation, Room } from '../../types/hotel.types';
import { reservationService } from '../../services/reservation.service';

interface Props {
  reservations: Reservation[];
  rooms: Room[];
  refreshTrigger: number;
}

const localDate = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

const displayDate = (value: string) => {
  const [year, month, day] = String(value || '').slice(0, 10).split('-');
  return year && month && day ? `${day}/${month}/${year}` : '—';
};

const mealPlanLabel = (reservation: Reservation) => {
  const labels: Record<string, string> = {
    PETIT_DEJEUNER: 'PDJ inclus',
    BED_AND_BREAKFAST: 'Bed & Breakfast',
    BED_EN_LIT: 'Bed en lit',
    DEMI_PENSION: 'Demi-pension',
    PENSION_COMPLETE: 'Pension complète',
    SANS_PENSION: 'Petit-déjeuner non inclus',
  };
  return labels[reservation.formule_repas || (reservation.pdj_inclus ? 'PETIT_DEJEUNER' : 'SANS_PENSION')] || '—';
};


const roomTypeCode = (room: Room | undefined, reservation: Reservation, occupantsCount: number) => {
  const type = String(room?.room_type?.nom || '').trim();
  const clientType = String(reservation.client?.type_client || reservation.client_type_client || '').toUpperCase();
  if (clientType === 'TOUR_OPERATEUR' && occupantsCount === 2) return 'TWIN';
  if (occupantsCount === 1) return 'SGL';
  if (occupantsCount === 2) return 'DBL';
  if (occupantsCount === 3) return 'TPL';
  if (!type) return room?.capacite === 1 ? 'SGL' : room?.capacite === 2 ? 'DBL' : room?.capacite === 3 ? 'TPL' : '—';
  const normalized = type.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (/twin/.test(normalized)) return 'TWIN';
  if (/single|simple|individuel/.test(normalized)) return 'SGL';
  if (/triple|trip|trpl/.test(normalized)) return 'TPL';
  if (/double|deluxe|delux/.test(normalized)) return 'DBL';
  return room?.capacite === 1 ? 'SGL' : room?.capacite === 2 ? 'DBL' : room?.capacite === 3 ? 'TPL' : '—';
};

const sourceLabel = (reservation: Reservation) => {
  if (reservation.type_reservation === 'BOOKING') return 'Booking.com';
  if (reservation.type_reservation === 'GRATUIT') return 'Gratuit';
  return reservation.origine_reservation === 'TELEPHONE' ? 'Téléphone'
    : reservation.origine_reservation === 'MAIL' ? 'E-mail' : 'Réception';
};

const roomingStatusLabel = (reservation: Reservation) => {
  const status = String(reservation.statut).toUpperCase();
  if (status === 'CHECKED_IN') return 'Check-in effectué';
  if (status === 'EN_COURS') return 'En cours';
  if (status === 'EN_ATTENTE') return 'En attente';
  if (status === 'CONFIRMEE') return 'Confirmée';
  return status;
};

const sortByRoom = (left: Reservation, right: Reservation, roomById: Map<number, Room>) =>
  String(roomById.get(left.room_id)?.numero || left.room_numero || '').localeCompare(
    String(roomById.get(right.room_id)?.numero || right.room_numero || ''), undefined, { numeric: true }
  );

export const HotelRoomingList: React.FC<Props> = ({ reservations, rooms, refreshTrigger }) => {
  const [reportDate, setReportDate] = useState(localDate);
  const [paxOverrides, setPaxOverrides] = useState<Record<number, number>>({});
  const [savingPax, setSavingPax] = useState<number | null>(null);
  useEffect(() => {
    const timer = window.setInterval(() => setReportDate(localDate()), 60_000);
    return () => window.clearInterval(timer);
  }, [refreshTrigger]);

  const roomById = useMemo(() => new Map(rooms.map((room) => [room.id, room])), [rooms]);
  const validReservations = reservations.filter((reservation) =>
    !['ANNULEE', 'NO_SHOW', 'TERMINEE'].includes(String(reservation.statut).toUpperCase())
  );
  // Une sélection multi-chambres est enregistrée comme plusieurs réservations
  // partageant reservation_group_id. Dès qu'une chambre du groupe correspond à
  // la date du rapport, on détaille aussi ses chambres sœurs avec leurs propres dates.
  const inHouseMatches = validReservations
    .filter((reservation) => {
      const arrivalDate = String(reservation.date_arrivee).slice(0, 10);
      const departureDate = String(reservation.date_depart).slice(0, 10);
      const status = String(reservation.statut).toUpperCase();
      const checkedIn = ['CHECKED_IN', 'EN_COURS'].includes(status);
      // Le statut de check-in confirme une présence réelle, même si les dates
      // prévues ont été modifiées ou si le check-in a été fait en avance.
      return departureDate > reportDate
        && (arrivalDate < reportDate || (checkedIn && arrivalDate <= reportDate));
    });
  // Le statut et les dates sont évalués chambre par chambre, même dans un groupe.
  const inHouse = inHouseMatches
    .sort((left, right) => sortByRoom(left, right, roomById));
  const arrivalMatches = validReservations
    .filter((reservation) => String(reservation.date_arrivee).slice(0, 10) === reportDate
      && !['CHECKED_IN', 'EN_COURS'].includes(String(reservation.statut).toUpperCase()));
  // Affiche aussi les autres chambres d'un groupe sélectionné, mais seulement
  // en arrivée si elles ne sont pas elles-mêmes présentes en chambre.
  const inHouseIds = new Set(inHouseMatches.map((reservation) => reservation.id));
  const arrivals = arrivalMatches
    .filter((reservation) => !inHouseIds.has(reservation.id))
    .sort((left, right) => sortByRoom(left, right, roomById));

  const occupantsForRoom = (reservation: Reservation) => {
    const occupants = reservation.occupants || [];
    const assignedToRoom = occupants.filter((occupant) => Number(occupant.room_id) === Number(reservation.room_id));
    // Une réservation correspond à une chambre. Si d'anciennes données ont un
    // room_id d'occupant incohérent, ne perdons pas ces personnes dans le PAX.
    return assignedToRoom.length ? assignedToRoom : occupants;
  };

  const isPublicClient = (reservation: Reservation) => {
    const type = String(reservation.client?.type_client || reservation.client_type_client || '').toUpperCase();
    return type === 'INDIVIDUEL' || (reservation.tarif_category === 'PUBLIC' && !['SOCIETE', 'TOUR_OPERATEUR'].includes(type));
  };
  const occupantNames = (reservation: Reservation) => {
    const names = occupantsForRoom(reservation)
      .map((occupant) => [occupant.prenom, occupant.nom].filter(Boolean).join(' ').trim())
      .filter(Boolean);
    if (names.length) return names.join(', ');
    if (isPublicClient(reservation)) return clientName(reservation);
    if (reservation.client?.type_client === 'SOCIETE' || reservation.client_type_client === 'SOCIETE') return 'Occupant non renseigné';
    return [reservation.client_prenom, reservation.client_nom].filter(Boolean).join(' ') || `Client #${reservation.client_id}`;
  };
  const clientName = (reservation: Reservation) =>
    [reservation.client?.prenom || reservation.client_prenom, reservation.client?.nom || reservation.client_nom]
      .filter(Boolean).join(' ') || `Client #${reservation.client_id}`;
  const adultCount = (reservation: Reservation) => {
    const savedPax = Number(reservation.pax);
    if (Number.isInteger(savedPax) && savedPax > 0) return savedPax;
    const count = occupantsForRoom(reservation).length || (isPublicClient(reservation) ? 1 : 0);
    return Math.max(1, count + Number(Boolean(reservation.lit_supplementaire)));
  };
  const paxCount = (reservation: Reservation) => paxOverrides[reservation.id] ?? adultCount(reservation);
  const changePax = async (reservation: Reservation, delta: number) => {
    const nextPax = paxCount(reservation) + delta;
    if (nextPax < 1 || nextPax > 20 || savingPax !== null) return;
    setSavingPax(reservation.id);
    try {
      await reservationService.updateReservation(reservation.id, { pax: nextPax });
      setPaxOverrides((current) => ({ ...current, [reservation.id]: nextPax }));
    } catch {
      window.alert('Impossible d’enregistrer le nombre de PAX. Vérifiez la connexion et réessayez.');
    } finally {
      setSavingPax(null);
    }
  };

  const renderSection = (title: string, rows: Reservation[]) => {
    const adultTotal = rows.reduce((sum, reservation) => sum + paxCount(reservation), 0);
    return (
      <section className="rooming-print-area overflow-hidden rounded-2xl border border-base bg-surface">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-base bg-surface-2 px-4 py-3">
          <div>
            <h3 className="text-lg font-bold text-primary">{title} du {displayDate(reportDate)}</h3>
            <p className="text-xs text-muted">Liste calculée automatiquement depuis les réservations et les occupants.</p>
          </div>
          <div className="text-sm font-semibold text-secondary">
            TOTAL : {rows.length} chambre{rows.length === 1 ? '' : 's'} · {adultTotal} PAX
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-[1050px] w-full border-collapse text-left text-xs">
            <thead>
              <tr className="bg-surface-2 text-[11px] uppercase tracking-wide text-secondary">
                {['Occupant', 'Alt.', 'Chb', 'NB', 'PAX', 'Client', 'Heb', 'Res', 'Statut', 'Arr', 'Dép'].map((label) => (
                  <th key={label} className="border border-base px-2 py-2 text-center">{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length ? rows.map((reservation) => {
                const room = roomById.get(reservation.room_id);
                const reservationOccupants = occupantsForRoom(reservation);
                const structureOccupantsCount = (reservationOccupants.length || (isPublicClient(reservation) ? 1 : 0))
                  + Number(Boolean(reservation.lit_supplementaire));
                return (
                  <tr key={reservation.id} className="text-primary hover:bg-surface-2/70">
                    <td className="border border-base px-3 py-2 font-semibold">{occupantNames(reservation)}</td>
                    <td className="border border-base px-2 py-2 text-center">{roomTypeCode(room, reservation, structureOccupantsCount)}</td>
                    <td className="border border-base px-2 py-2 text-center font-semibold">{room?.numero || reservation.room_numero || `#${reservation.room_id}`}</td>
                    <td className="border border-base px-2 py-2 text-center">1</td>
                    <td className="border border-base px-2 py-2 text-center print:hidden">
                      <div className="inline-flex items-center gap-1">
                        <button type="button" aria-label="Retirer un PAX" title="Retirer un PAX" disabled={paxCount(reservation) <= 1 || savingPax !== null} onClick={() => void changePax(reservation, -1)} className="rounded border border-base p-1 text-secondary hover:bg-surface-2 disabled:opacity-40"><Minus size={12} /></button>
                        <span className="min-w-5 font-semibold">{paxCount(reservation)}</span>
                        <button type="button" aria-label="Ajouter un PAX" title="Ajouter un PAX" disabled={paxCount(reservation) >= 20 || savingPax !== null} onClick={() => void changePax(reservation, 1)} className="rounded border border-base p-1 text-secondary hover:bg-surface-2 disabled:opacity-40"><Plus size={12} /></button>
                      </div>
                    </td>
                    <td className="hidden border border-base px-2 py-2 text-center print:table-cell">{paxCount(reservation)}</td>
                    <td className="border border-base px-2 py-2 text-center">{clientName(reservation)}</td>
                    <td className="border border-base px-2 py-2 text-center">{sourceLabel(reservation)}</td>
                    <td className="border border-base px-2 py-2 text-center">{mealPlanLabel(reservation)}</td>
                    <td className="border border-base px-2 py-2 text-center font-semibold">{roomingStatusLabel(reservation)}</td>
                    <td className="border border-base px-2 py-2 text-center">{displayDate(reservation.date_arrivee)}</td>
                    <td className="border border-base px-2 py-2 text-center">{displayDate(reservation.date_depart)}</td>
                  </tr>
                );
              }) : (
                <tr><td colSpan={11} className="border border-base px-4 py-8 text-center text-sm text-muted">Aucune réservation pour cette section à cette date.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    );
  };

  return (
    <div className="space-y-5">
      <style>{`@page { size: A4 landscape; margin: 8mm; } @media print { body * { visibility: hidden !important; } .rooming-print-area, .rooming-print-area * { visibility: visible !important; } .rooming-print-area { break-inside: avoid; width: 100% !important; margin: 0 0 8mm !important; border: 1px solid #333 !important; } .rooming-print-area table { min-width: 0 !important; width: 100% !important; font-size: 8pt !important; } .rooming-print-area th, .rooming-print-area td { padding: 4px !important; color: #111 !important; } }`}</style>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">Hôtel</p>
          <h2 className="text-2xl font-bold text-primary">Rooming List</h2>
          <p className="text-sm text-muted">Présents en chambre et arrivées attendues.</p>
        </div>
        <div className="flex flex-wrap items-end gap-2 print:hidden">
          <label className="text-xs text-secondary">Date<input type="date" value={reportDate} onChange={(event) => setReportDate(event.target.value)} className="mt-1 block rounded-lg border border-base bg-surface-2 px-3 py-2 text-sm text-primary" /></label>
          <button type="button" onClick={() => setReportDate(localDate())} className="inline-flex items-center gap-2 rounded-lg border border-base px-3 py-2 text-sm text-primary"><RefreshCw size={15} /> Aujourd’hui</button>
          <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-black"><Printer size={15} /> Imprimer</button>
        </div>
      </header>
      {renderSection('IN HOUSE', inHouse)}
      {renderSection('ARRIVÉE', arrivals)}
    </div>
  );
};
