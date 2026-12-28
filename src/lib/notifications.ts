// Powiadomienia na dany dzień: przyjazdy, odjazdy i psy bez danych.
import { arrivalsOn, departuresOn } from './booking';
import { plural } from './dates';
import { incompleteList, Todo } from './incomplete';
import { Booking, DB } from './types';

export type DayNotices = { arrivals: Booking[]; departures: Booking[]; todo: (Todo & { next: Booking | undefined })[]; count: number; ids: string[] };

export function dayNotices(db: DB, day: string): DayNotices {
  const arrivals = arrivalsOn(db, day);
  const departures = departuresOn(db, day);
  const todo = incompleteList(db).map(t => ({
    ...t,
    next: db.bookings
      .filter(b => b.status !== 'cancelled' && b.dogIds.some(id => t.dogs.some(d => d.id === id)))
      .sort((a, b) => b.arrival.localeCompare(a.arrival))[0],
  }));
  const ids = [...arrivals.map(b => `${day}:p:${b.id}`), ...departures.map(b => `${day}:o:${b.id}`), ...todo.map(t => `${day}:d:${t.owner.id}`)];
  return { arrivals, departures, todo, count: ids.length, ids };
}

const words = ['', 'jeden', 'dwa', 'trzy', 'cztery', 'pięć', 'sześć', 'siedem', 'osiem', 'dziewięć'];
const amount = (n: number, one: string, few: string, many: string) => `${words[n] ?? n} ${plural(n, one, few, many)}`;

/** „Dziś jeden przyjazd i dwa odjazdy” */
export function noticesTitle(n: Pick<DayNotices, 'arrivals' | 'departures'>): string {
  const parts = [
    n.arrivals.length ? amount(n.arrivals.length, 'przyjazd', 'przyjazdy', 'przyjazdów') : '',
    n.departures.length ? amount(n.departures.length, 'odjazd', 'odjazdy', 'odjazdów') : '',
  ].filter(Boolean);
  return parts.length ? `Dziś ${parts.join(' i ')}` : 'Dziś nikt nie przyjeżdża ani nie wyjeżdża';
}
