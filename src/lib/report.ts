// Raport miesięczny. Pobyt liczy się w całości w miesiącu, w którym pies jest odbierany.
import type { SheetData } from 'write-excel-file/universal';
import { dogNames, ownerName } from './booking';
import { localDateKey } from './dates';
import { monthLabel, monthOf, plusMonths, summarize } from './history';
import { Booking, DB } from './types';
import { cells, ExportSheet } from './exportClients';

const DAY = 86_400_000;
/** Doby liczone tak jak w cenniku: każde rozpoczęte 24 godziny od przyjazdu. */
export const stayDays = (b: Pick<Booking, 'arrival' | 'departure'>) => Math.max(1, Math.ceil((Date.parse(b.departure) - Date.parse(b.arrival)) / DAY));
export const dueOf = (b: Booking) => (b.status === 'cancelled' || b.total === null ? 0 : Math.max(0, Math.round((b.total - b.paid) * 100) / 100));

export type Report = { month: string; stays: Booking[]; revenue: number; paid: number; unpaid: number; dogs: number; days: number; /** pobyty bez ceny, bo brakuje danych psa */ unpriced: number };

export function monthReport(db: DB, month: string): Report {
  const stays = db.bookings
    .filter(b => b.status !== 'cancelled' && monthOf(localDateKey(b.departure)) === month)
    .sort((a, b) => a.departure.localeCompare(b.departure));
  const s = summarize(stays);
  const revenue = s.revenue;
  // nadpłata jednego pobytu nie zmniejsza długu innego, więc „wpłacono” liczymy do wysokości ceny
  return {
    month, stays, revenue, unpaid: s.unpaid, paid: Math.round((revenue - s.unpaid) * 100) / 100,
    dogs: s.dogs, days: stays.reduce((n, b) => n + stayDays(b), 0), unpriced: stays.filter(b => b.total === null).length,
  };
}

/** Ostatnie miesiące do wykresu, zakończone danym miesiącem. */
export const lastMonths = (end: string, n = 6) => Array.from({ length: n }, (_, i) => plusMonths(end, i - n + 1));

export function buildReportExport(db: DB, r: Report): ExportSheet[] {
  const { head, text, num, int, day } = cells;
  const rows: SheetData = [
    head(['Boks', 'Pies', 'Klient', 'Przyjazd', 'Odbiór', 'Doby', 'Cena (zł)', 'Wpłacono (zł)', 'Do zapłaty (zł)']),
    ...r.stays.map(b => [int(b.kennel), text(dogNames(db, b)), text(ownerName(db, b.ownerId)), day(b.arrival), day(b.departure), int(stayDays(b)), b.total === null ? text('brak danych psa') : num(b.total), num(b.paid), num(dueOf(b))]),
    [text('Razem'), text(''), text(''), text(''), text(''), int(r.days), num(r.revenue), num(r.paid), num(r.unpaid)],
  ];
  return [{ sheet: monthLabel(r.month), data: rows, columns: [8, 22, 28, 14, 14, 8, 14, 14, 15].map(width => ({ width })), stickyRowsCount: 1 }];
}
