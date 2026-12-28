import { describe, expect, it } from 'vitest';
import { kennelBars, monthDays, weekdayIndex } from '../calendar';
import { displayMid, onDay, parseLocal, untilDay, zl } from '../dates';
import { demoDb, emptyDb } from '../data';
import { placeholderDogNotes, placeholderOwnerName } from '../incomplete';
import { dayNotices, noticeId, noticesTitle, withoutHidden } from '../notifications';
import { buildReportExport, lastMonths, monthReport } from '../report';
import { searchDogs } from '../search';
import { Booking, DB } from '../types';

const at = (d: string, t = '10:00') => parseLocal(d, t)!;
const stay = (id: string, a: string, d: string, more: Partial<Booking> = {}): Booking => ({
  id, ownerId: 'o1', dogIds: ['d1'], kennel: 1, arrival: a, departure: d, status: 'reserved', total: 100, deposit: 0, paid: 0, createdAt: a, ...more,
});
const withStays = (...bookings: Booking[]): DB => ({ ...demoDb(), bookings });

describe('wyszukiwanie psa', () => {
  const names = (q: string) => searchDogs(demoDb(), q).map(m => m.dog.name);
  it('od pierwszej litery: imię psa, nazwisko i telefon', () => {
    expect(names('b')).toEqual(['Borys']);
    expect(names('kow').sort()).toEqual(['Borys', 'Luna']);
    expect(names('WISN')).toEqual(['Figa']);
    expect(names('600 1')).toEqual(['Reksio']);
    expect(names('luna kowalska')).toEqual(['Luna']);
    expect(names('60')).toEqual([]);
    expect(names('  ')).toEqual([]);
    expect(names('una')).toEqual([]);
  });
});

describe('powiadomienia dnia', () => {
  const day = '2026-12-28';
  it('liczy przyjazdy, odjazdy i psy bez danych', () => {
    const db = withStays(
      stay('a', at(day), at('2026-12-30')),
      stay('b', at('2026-12-20'), at(day), { kennel: 2, status: 'checked_in' }),
      stay('c', at('2026-12-21'), at(day), { kennel: 3 }), // zapomniano potwierdzić przyjazd
      stay('d', at(day), at('2026-12-29'), { kennel: 4, status: 'checked_in' }), // już przyjechał
      stay('e', at('2026-12-31'), at('2027-01-02'), { ownerId: 'n', dogIds: ['nd'], total: null }),
    );
    db.owners.push({ id: 'n', name: placeholderOwnerName(['Burek']), phone: '' });
    db.dogs.push({ id: 'nd', ownerId: 'n', name: 'Burek', size: 'medium', notes: placeholderDogNotes });
    const n = dayNotices(db, day);
    expect([n.arrivals.map(b => b.id), n.departures.map(b => b.id), n.todo.map(t => t.next?.id), n.count]).toEqual([['a'], ['b', 'c'], ['e'], 4]);
    expect(noticesTitle(n)).toBe('Dziś jeden przyjazd i dwa odjazdy');
    expect(noticesTitle(dayNotices(emptyDb(), day))).toMatch(/nikt nie/);

    // usunięte palcem znikają z listy i z liczby przy dzwonku, ale tylko danego dnia
    const left = withoutHidden(n, day, [noticeId(day, 'odjazd', 'b'), noticeId(day, 'dane', 'n'), noticeId('2020-01-01', 'przyjazd', 'a')]);
    expect([left.arrivals.map(b => b.id), left.departures.map(b => b.id), left.todo, left.count]).toEqual([['a'], ['c'], [], 2]);
    expect(withoutHidden(n, day, n.ids).count).toBe(0);
  });
});

describe('raport miesiąca', () => {
  it('pobyt liczy się w miesiącu odbioru, anulowane się nie liczą', () => {
    const db = withStays(
      stay('a', at('2026-11-28'), at('2026-12-02'), { total: 300, paid: 100 }),
      stay('b', at('2026-12-05'), at('2026-12-06', '12:00'), { total: 140, paid: 200 }),
      stay('c', at('2026-12-30'), at('2027-01-02'), { total: 999 }),
      stay('d', at('2026-12-10'), at('2026-12-12'), { status: 'cancelled' }),
      stay('e', at('2026-12-13'), at('2026-12-14'), { total: null, dogIds: ['d2'] }),
    );
    const r = monthReport(db, '2026-12');
    expect(r).toMatchObject({ revenue: 440, paid: 240, unpaid: 200, dogs: 2, days: 4 + 1 + 1, unpriced: 1 });
    expect(r.stays.map(b => b.id)).toEqual(['a', 'b', 'e']);
    const [sheet] = buildReportExport(db, r);
    expect(sheet.sheet).toBe('grudzień 2026');
    expect(sheet.data).toHaveLength(5);
    expect(lastMonths('2027-02', 3)).toEqual(['2026-12', '2027-01', '2027-02']);
  });
});

describe('siatka kalendarza', () => {
  const days = Array.from({ length: 7 }, (_, i) => `2026-12-${28 + i}`).map((d, i) => (i < 4 ? d : `2027-01-0${i - 3}`));
  it('pobyt zaczyna się i kończy w połowie dnia, a zmiana psa mieści się w jednym dniu', () => {
    const db = withStays(stay('a', at('2026-12-20'), at('2026-12-28')), stay('b', at('2026-12-28', '15:00'), at('2026-12-30')), stay('c', at('2026-12-31'), at('2026-12-31', '18:00')), stay('d', at('2027-01-02'), at('2027-02-02')), stay('x', at('2026-12-20'), at('2026-12-27')));
    expect(kennelBars(db, 1, days).map(b => [b.booking.id, b.from, b.to])).toEqual([['a', 0, 1], ['b', 1, 5], ['c', 7, 8], ['d', 11, 14]]);
    expect(kennelBars(db, 2, days)).toEqual([]);
  });
  it('dni miesiąca', () => {
    expect(monthDays('2028-02')).toHaveLength(29);
    expect(weekdayIndex('2026-12-28')).toBe(0);
    expect(weekdayIndex('2027-01-03')).toBe(6);
  });
});

describe('krótkie daty i kwoty', () => {
  it('po polsku', () => {
    expect(displayMid('2027-01-06', '2026-12-28')).toBe('śr, 6\u00a0stycznia');
    expect([onDay('2026-12-28', '2026-12-28'), onDay('2026-12-29', '2026-12-28'), onDay('2026-12-31', '2026-12-28')]).toEqual(['dzisiaj', 'jutro', 'w czwartek']);
    expect(untilDay('2026-12-30', '2026-12-28')).toBe('do środy');
    expect(untilDay('2027-01-12', '2026-12-28')).toBe('do 12\u00a0stycznia');
    expect([zl(1234.5), zl(1234567), zl(0)]).toEqual(['1\u00a0234,50\u00a0zł', '1\u00a0234\u00a0567\u00a0zł', '0\u00a0zł']);
  });
});
