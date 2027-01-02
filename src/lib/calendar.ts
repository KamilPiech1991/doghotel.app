// Położenie pobytów w siatce kalendarza. Dzień ma dwie połówki: pies przyjeżdża i wyjeżdża w połowie dnia,
// dzięki czemu w dniu zmiany widać oba pobyty obok siebie.
import { bookingsOnDay, busyKennelsOn, endOf } from './booking';
import { fromKey, localDateKey } from './dates';
import { Booking, DB } from './types';

const diff = (a: string, b: string) => Math.round((fromKey(a).getTime() - fromKey(b).getTime()) / 86_400_000);

export type Bar = { booking: Booking; /** w połówkach dnia od początku siatki */ from: number; to: number };

export function kennelBars(db: DB, kennel: number, days: string[]): Bar[] {
  const max = days.length * 2;
  const bars = db.bookings
    .filter(b => b.kennel === kennel && b.status !== 'cancelled')
    .map(booking => {
      const a = diff(localDateKey(booking.arrival), days[0]) * 2 + 1;
      const d = diff(localDateKey(endOf(booking)), days[0]) * 2 + 1;
      // pobyt w jednym dniu też musi być widoczny
      return { booking, from: Math.max(0, a), to: Math.min(max, Math.max(d, a + 1)) };
    })
    .filter(b => b.to > b.from)
    .sort((x, y) => x.from - y.from);
  // pies przeniesiony tu w trakcie pobytu nie zasłania poprzedniego, który już wyjechał
  return bars.map(b => (b.booking.originalKennel ? { ...b, from: Math.max(b.from, ...bars.filter(o => o.booking.status === 'checked_out' && o.to < b.to).map(o => o.to)) } : b));
}

export const freeOnDay = (db: DB, day: string) => db.settings.kennelCount - busyKennelsOn(db, day).size;
export const staysOnDay = (db: DB, day: string) => bookingsOnDay(db, day).sort((a, b) => a.kennel - b.kennel || a.arrival.localeCompare(b.arrival));

/** Dni miesiąca „RRRR-MM”. */
export const monthDays = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
};
/** Kolumna dnia w tygodniu: 0 = poniedziałek. */
export const weekdayIndex = (day: string) => (fromKey(day).getDay() + 6) % 7;
