// Treść powiadomień na telefon. Te same zdania układa funkcja wysyłająca (supabase/functions/powiadomienia).
import { dogNames } from './booking';
import { localTime, plural } from './dates';
import { DayNotices } from './notifications';
import { DB } from './types';

export type PushEvent = { id: string; rodzaj: 'przyjazd' | 'odjazd'; psy: string[]; boks: number; godzina: string };
export type PushMessage = { title: string; body: string; tag: string };

export const pushEvents = (db: DB, n: Pick<DayNotices, 'arrivals' | 'departures'>): PushEvent[] => [
  ...n.arrivals.map(b => ({ id: b.id, rodzaj: 'przyjazd' as const, psy: dogNames(db, b).split(', '), boks: b.kennel, godzina: localTime(b.arrival) })),
  ...n.departures.map(b => ({ id: b.id, rodzaj: 'odjazd' as const, psy: dogNames(db, b).split(', '), boks: b.kennel, godzina: localTime(b.departure) })),
];

/** Jedno powiadomienie na każdy przyjazd i odjazd; przy dużym ruchu jedno zbiorcze. */
export function pushMessages(events: PushEvent[], day: string): PushMessage[] {
  const names = (psy: string[]) => psy.join(', ').replace(/, ([^,]*)$/, ' i $1');
  if (events.length > 6) {
    const a = events.filter(e => e.rodzaj === 'przyjazd').length;
    const d = events.length - a;
    return [{ title: `Dziś przyjazdy: ${a}, odjazdy: ${d}`, body: events.map(e => `${e.godzina} ${names(e.psy)}`).join(', '), tag: `${day}:razem` }];
  }
  return events.map(e => ({
    title: `Dziś ${e.rodzaj === 'przyjazd' ? plural(e.psy.length, 'przyjeżdża', 'przyjeżdżają', 'przyjeżdżają') : plural(e.psy.length, 'wyjeżdża', 'wyjeżdżają', 'wyjeżdżają')} ${names(e.psy)}`,
    body: `o ${e.godzina}, boks ${e.boks}`,
    tag: `${day}:${e.rodzaj}:${e.id}`,
  }));
}
