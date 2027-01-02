// Zmiana dni pobytu w kalendarzu: przesunięcie całości albo samego początku lub końca. Godziny zostają te same.
import { localDateKey, localTime, parseLocal, plusDays } from './dates';
import { Booking } from './types';

/** Dni przyjazdu i odbioru, RRRR-MM-DD. */
export type Term = { from: string; to: string };
export type Grip = 'move' | 'start' | 'end';

export const canReschedule = (b: Booking) => b.status === 'reserved' || b.status === 'checked_in';
export const termOf = (b: Booking): Term => ({ from: localDateKey(b.arrival), to: localDateKey(b.departure) });

/** Chwile przyjazdu i odbioru dla nowych dni; niezmieniony dzień zostaje co do sekundy. */
export const momentsOf = (b: Booking, t: Term): { arrival: string; departure: string } => {
  const old = termOf(b);
  return {
    arrival: (t.from === old.from ? null : parseLocal(t.from, localTime(b.arrival))) ?? b.arrival,
    departure: (t.to === old.to ? null : parseLocal(t.to, localTime(b.departure))) ?? b.departure,
  };
};

/** Przesunięcie o n dni. Pies, który już przyjechał, ma stały dzień przyjazdu, a odbiór nigdy nie wypada przed przyjazdem. */
export function shiftTerm(b: Booking, base: Term, grip: Grip, n: number): Term {
  const here = b.status === 'checked_in';
  if (here && grip === 'start') return base;
  if (grip === 'move' && !here) return { from: plusDays(base.from, n), to: plusDays(base.to, n) };
  const sameDay = localTime(b.departure) > localTime(b.arrival);
  if (grip === 'start') {
    const last = sameDay ? base.to : plusDays(base.to, -1);
    const from = plusDays(base.from, n);
    return { ...base, from: from > last ? last : from };
  }
  const first = sameDay ? base.from : plusDays(base.from, 1);
  const to = plusDays(base.to, n);
  return { ...base, to: to < first ? first : to };
}
