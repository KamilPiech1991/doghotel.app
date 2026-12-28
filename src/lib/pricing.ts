import { Dog, Settings, Size } from './types';
import { dateKey, displayShort, pln, zl } from './dates';
import { holidayName } from './holidays';
import { isDogIncomplete } from './incomplete';

const sizeOrder: Record<Size, number> = { small: 0, medium: 1, large: 2 };
const DAY = 86_400_000;
/** Tyle po końcu doby można odebrać psa bez dopłaty. */
const GRACE = 2 * 3_600_000;
/** Dopłata do ceny doby w dzień świąteczny. */
const HOLIDAY_EXTRA = 0.5;

export type Quote = { total: number | null; days: number; details: string[]; missing: string[]; /** dopłata za święta zawarta w cenie i dni, których dotyczy */ extra?: { amount: number; days: string[] }; /** cena będzie znana po uzupełnieniu danych psa – pobyt można zapisać bez niej */ pending?: boolean };

export const PENDING_PRICE = 'po uzupełnieniu danych psa';

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Doby pobytu: każde rozpoczęte 24 godziny od przyjazdu, z 2 godzinami na odbiór bez dopłaty. */
export const stayDays = (s: { arrival: string; departure: string }) => Math.max(1, Math.ceil((Date.parse(s.departure) - Date.parse(s.arrival) - GRACE) / DAY));

/** „W tym za święta: 105 zł (24.12, 25.12, 26.12)” – tylko gdy podana cena jest policzona według tej wyceny. */
export const holidayNote = (q: Quote, total: number | null) =>
  q.extra && total !== null && total === q.total ? `W tym za święta: ${zl(q.extra.amount)} (${q.extra.days.map(displayShort).join(', ')})` : null;

/**
 * Wycena pobytu (zasady z cennika hotelu):
 * - doba liczy się od godziny przyjazdu, patrz stayDays,
 * - stawka zależy od wielkości psa; okres specjalny z ustawień ma własne stawki,
 * - doba zaczynająca się w święto kosztuje 50% więcej,
 * - przy 2 psach mniejszy pies ma 50% rabatu,
 * - dla 3+ psów brak reguły – wycena zablokowana.
 */
export function quote(settings: Settings, dogs: Dog[], arrival: string | null, departure: string | null): Quote {
  if (!arrival || !departure || !(Date.parse(departure) > Date.parse(arrival)))
    return { total: null, days: 0, details: [], missing: ['Nieprawidłowy termin'] };
  if (!dogs.length) return { total: null, days: 0, details: [], missing: ['Wybierz psa'] };
  if (dogs.some(isDogIncomplete)) return { total: null, days: 0, details: [], missing: [`Cena: ${PENDING_PRICE}`], pending: true };
  if (dogs.length > 2)
    return { total: null, days: 0, details: [], missing: ['Brak zatwierdzonej reguły cenowej dla 3 lub więcej psów'] };

  const start = Date.parse(arrival);
  const days = stayDays({ arrival, departure });
  const sorted = [...dogs].sort((a, b) => sizeOrder[b.size] - sizeOrder[a.size]);
  const details: string[] = [];
  const missing: string[] = [];
  const extra = { amount: 0, days: [] as string[] };
  let total = 0;

  for (let i = 0; i < days; i++) {
    const key = dateKey(new Date(start + i * DAY));
    const special = settings.specialPeriods.find(p => p.from <= key && p.to >= key);
    const rates = special?.rates ?? settings.rates;
    const prices = sorted.map(d => rates[d.size]);
    if (prices.some(v => !Number.isFinite(v) || v <= 0)) {
      missing.push(`Brak stawki na dzień ${key}`);
      continue;
    }
    let day = prices.reduce((s, p) => s + p, 0);
    if (sorted.length === 2) day -= prices[1] * 0.5;
    const holiday = special ? null : holidayName(key);
    if (holiday) {
      const more = round2(day * HOLIDAY_EXTRA);
      extra.amount = round2(extra.amount + more);
      extra.days.push(key);
      day += more;
    }
    day = round2(day);
    details.push(`${displayShort(key)}: ${pln(day)}${special ? ` (${special.name})` : holiday ? ` (${holiday}, +50%)` : ''}${sorted.length === 2 ? ' · rabat 50% na mniejszego psa' : ''}`);
    total += day;
  }
  return { total: missing.length ? null : round2(total), days, details, missing, ...(extra.days.length ? { extra } : null) };
}

/** Kwota wpisana ręcznie: „1 200”, „120,50 zł” → liczba; pusty tekst → null, niezrozumiały → NaN. */
export const parseAmount = (text: string): number | null => {
  const t = text.replace(/\s|zł/gi, '').replace(',', '.');
  return t ? (/^-?\d+(\.\d{1,2})?$/.test(t) ? Number(t) : NaN) : null;
};

export const depositFor = (total: number, percent: number) => round2((total * percent) / 100);
