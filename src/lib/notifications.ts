// Powiadomienia na dany dzień: przyjazdy, odjazdy i psy bez danych.
import { arrivalsOn, departuresOn } from './booking';
import { plural } from './dates';
import { incompleteList, Todo } from './incomplete';
import { Booking, DB } from './types';

export type DayNotices = { arrivals: Booking[]; departures: Booking[]; todo: (Todo & { next: Booking | undefined })[]; count: number; ids: string[] };

/** Znak rozpoznawczy powiadomienia. Zawiera dzień, więc usunięte dotyczy tylko tego dnia. */
export const noticeId = (day: string, kind: 'przyjazd' | 'odjazd' | 'dane', id: string) => `${day}:${kind[0]}:${id}`;

export function dayNotices(db: DB, day: string): DayNotices {
  const arrivals = arrivalsOn(db, day);
  const departures = departuresOn(db, day);
  const todo = incompleteList(db).map(t => ({
    ...t,
    next: db.bookings
      .filter(b => b.status !== 'cancelled' && b.dogIds.some(id => t.dogs.some(d => d.id === id)))
      .sort((a, b) => b.arrival.localeCompare(a.arrival))[0],
  }));
  const ids = [...arrivals.map(b => noticeId(day, 'przyjazd', b.id)), ...departures.map(b => noticeId(day, 'odjazd', b.id)), ...todo.map(t => noticeId(day, 'dane', t.owner.id))];
  return { arrivals, departures, todo, count: ids.length, ids };
}

/** Powiadomienia bez tych, które usunięto palcem. Same pobyty zostają bez zmian. */
export function withoutHidden(n: DayNotices, day: string, hidden: string[]): DayNotices {
  const left = (kind: Parameters<typeof noticeId>[1], id: string) => !hidden.includes(noticeId(day, kind, id));
  const ids = n.ids.filter(id => !hidden.includes(id));
  return {
    arrivals: n.arrivals.filter(b => left('przyjazd', b.id)),
    departures: n.departures.filter(b => left('odjazd', b.id)),
    todo: n.todo.filter(t => left('dane', t.owner.id)),
    count: ids.length,
    ids,
  };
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
