// Potwierdzenie pobytu SMS-em z własnego telefonu: aplikacja przygotowuje numer i treść, a wysyła osoba z obsługi.
import { localDateKey, localTime } from './dates';
import { Booking, DB } from './types';

/** Numer do wysyłki (+48501234567) albo null, gdy to nie jest pełny numer. Bez kierunkowego przyjmujemy Polskę. */
export const smsNumber = (text: string): string | null => {
  const t = text.replace(/[\s().-]/g, '').replace(/^00/, '+');
  if (/^\d{9}$/.test(t)) return `+48${t}`;
  if (/^48\d{9}$/.test(t)) return `+${t}`;
  if (t.startsWith('+48')) return /^\+48\d{9}$/.test(t) ? t : null;
  return /^\+[1-9]\d{7,14}$/.test(t) ? t : null;
};

/** „501 234 567”; numery zagraniczne zostają z kierunkowym. */
export const phoneText = (text: string) => {
  const n = smsNumber(text);
  return n?.startsWith('+48') ? n.slice(3).replace(/(\d{3})(?=\d)/g, '$1 ') : n ?? text.trim();
};

// z polskimi literami w jednym SMS-ie mieści się 70 znaków zamiast 160
const ascii = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'L');
const moment = (iso: string) => { const [, m, d] = localDateKey(iso).split('-'); return `${Number(d)}.${m} godz. ${localTime(iso)}`; };

export const confirmText = (db: DB, b: Pick<Booking, 'dogIds' | 'arrival' | 'departure'>) => {
  const names = b.dogIds.map(id => db.dogs.find(d => d.id === id)?.name).filter(Boolean).join(' i ');
  return ascii(`Psotel Gracja potwierdza pobyt: ${names}. Przyjazd ${moment(b.arrival)}, odbiór ${moment(b.departure)}. Do zobaczenia!`);
};

/** Odnośnik otwierający Wiadomości; iPhone i Android inaczej oddzielają treść od numeru. */
export const smsLink = (number: string, text: string, apple: boolean) => `sms:${number}${apple ? '&' : '?'}body=${encodeURIComponent(text)}`;
