// Dni ustawowo wolne od pracy w Polsce (bez zwykłych niedziel) – w te dni doba jest droższa.
import { dateKey, plusDays } from './dates';

const fixed: Record<string, string> = {
  '01-01': 'Nowy Rok', '01-06': 'Trzech Króli', '05-01': 'Święto Pracy', '05-03': 'Święto Konstytucji 3 Maja',
  '08-15': 'Wniebowzięcie NMP', '11-01': 'Wszystkich Świętych', '11-11': 'Święto Niepodległości',
  '12-24': 'Wigilia', '12-25': 'Boże Narodzenie', '12-26': 'drugi dzień Bożego Narodzenia',
};

/** Niedziela wielkanocna (algorytm Gaussa w wersji Meeusa). */
export function easter(year: number): string {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
  return dateKey(new Date(year, Math.floor(n / 31) - 1, (n % 31) + 1, 12));
}

const movable: [number, string][] = [[0, 'Wielkanoc'], [1, 'Poniedziałek Wielkanocny'], [49, 'Zielone Świątki'], [60, 'Boże Ciało']];

/** Nazwa święta w danym dniu (RRRR-MM-DD) albo null. */
export function holidayName(key: string): string | null {
  const sunday = easter(Number(key.slice(0, 4)));
  return fixed[key.slice(5)] ?? movable.find(([n]) => plusDays(sunday, n) === key)?.[1] ?? null;
}
