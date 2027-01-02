import { describe, expect, it } from 'vitest';
import { arrivalsOn, bookingsOnDay, busyKennelsOn, conflicts, endOf, freeHour, freeKennels, isKennelFree, occupiedKennelsAt, validateBooking, kennelSchedule, kennelText } from '../booking';
import { kennelBars } from '../calendar';
import { emptyDb } from '../data';
import { parseLocal } from '../dates';
import { Booking, DB } from '../types';

const at = (date: string, time: string) => parseLocal(date, time)!;

const withBooking = (b: Partial<Booking>): DB => {
  const db = emptyDb();
  db.owners = [{ id: 'o1', name: 'Anna', phone: '' }];
  db.dogs = [{ id: 'd1', ownerId: 'o1', name: 'Luna', size: 'small' }, { id: 'd9', ownerId: 'oX', name: 'Obcy', size: 'small' }];
  db.bookings = [{
    id: 'b1', ownerId: 'o1', dogIds: ['d1'], kennel: 1, status: 'reserved', total: 100, deposit: 30, paid: 0, createdAt: '',
    arrival: at('2026-12-10', '10:00'), departure: at('2026-12-12', '14:00'), ...b,
  }];
  return db;
};

describe('czas na sprzątanie (bufor)', () => {
  it('blokuje przyjazd zaraz PO istniejącym pobycie', () => {
    const db = withBooking({});
    expect(isKennelFree(db, 1, at('2026-12-12', '14:30'), at('2026-12-13', '10:00'))).toBe(false);
    expect(isKennelFree(db, 1, at('2026-12-12', '15:00'), at('2026-12-13', '10:00'))).toBe(true);
  });

  it('blokuje odbiór tuż PRZED istniejącym pobytem (błąd z prototypu)', () => {
    const db = withBooking({});
    // nowy pobyt kończy się 09:30, istniejący zaczyna się 10:00 – za mało czasu na sprzątanie (60 min)
    expect(isKennelFree(db, 1, at('2026-12-08', '10:00'), at('2026-12-10', '09:30'))).toBe(false);
    expect(isKennelFree(db, 1, at('2026-12-08', '10:00'), at('2026-12-10', '09:00'))).toBe(true);
  });

  it('bez bufora dopuszcza pobyty „styk w styk”', () => {
    expect(conflicts(at('2026-12-01', '10:00'), at('2026-12-02', '10:00'), at('2026-12-02', '10:00'), at('2026-12-03', '10:00'), 0)).toBe(false);
  });

  it('anulowane pobyty nie blokują boksu', () => {
    const db = withBooking({ status: 'cancelled' });
    const free = freeKennels(db, at('2026-12-10', '12:00'), at('2026-12-11', '12:00'));
    expect(free).toHaveLength(11);
    // łazienka (rezerwowy) zawsze na końcu
    expect(kennelText(free[10])).toBe('11 (łazienka)');
  });

  it('edytowany pobyt nie koliduje sam ze sobą', () => {
    const db = withBooking({});
    expect(isKennelFree(db, 1, at('2026-12-10', '10:00'), at('2026-12-13', '14:00'), 'b1')).toBe(true);
  });
});

describe('potwierdzony odbiór', () => {
  const day = '2026-12-12';
  const next = [at(day, '20:00'), at('2026-12-14', '10:00')] as const;

  it('po planowanym odbiorze o 18:00 boks przyjmie psa na 20:00', () => {
    const db = withBooking({ departure: at(day, '18:00') });
    expect(isKennelFree(db, 1, ...next)).toBe(true);
    // formularz otwarty z kalendarza sam podpowiada pierwszą wolną godzinę (po sprzątaniu)
    expect([freeHour(db, 1, day, '10:00'), freeHour(db, 2, day, '10:00'), freeHour(db, 1, '2026-12-11', '10:00')]).toEqual(['19:00', '10:00', '10:00']);
  });

  it('od kliknięcia boks jest wolny, także gdy pies wyjechał wcześniej niż planowano', () => {
    const stay = { status: 'checked_in' as const, departure: at('2026-12-13', '18:00') };
    expect(isKennelFree(withBooking(stay), 1, ...next)).toBe(false);
    expect(busyKennelsOn(withBooking(stay), day).has(1)).toBe(true);
    const out = withBooking({ ...stay, status: 'checked_out', pickedUpAt: at(day, '18:05') });
    // bez czekania na sprzątanie i mimo że formularz ma tylko pełne pół godziny
    expect(isKennelFree(out, 1, at(day, '18:00'), next[1])).toBe(true);
    expect([day, '2026-12-13', '2026-12-11'].map(d => busyKennelsOn(out, d).has(1))).toEqual([false, false, true]);
    expect(bookingsOnDay(out, '2026-12-13')).toHaveLength(0);
    expect(kennelBars(out, 1, [day, '2026-12-13']).map(b => [b.from, b.to])).toEqual([[0, 1]]);
  });

  it('spóźnione potwierdzenie nie wydłuża pobytu', () => {
    const late = withBooking({ status: 'checked_out', pickedUpAt: at('2026-12-15', '09:00') });
    expect(endOf(late.bookings[0])).toBe(late.bookings[0].departure);
  });
});

describe('dni lokalne', () => {
  it('pobyt z przyjazdem tuż po północy pokazuje się we właściwym dniu', () => {
    const db = withBooking({ arrival: at('2026-12-10', '00:30'), departure: at('2026-12-10', '23:30') });
    expect(bookingsOnDay(db, '2026-12-10')).toHaveLength(1);
    expect(bookingsOnDay(db, '2026-12-09')).toHaveLength(0);
    expect(arrivalsOn(db, '2026-12-10')).toHaveLength(1);
  });

  it('liczy zajęte boksy w danej chwili', () => {
    const db = withBooking({});
    expect(occupiedKennelsAt(db, Date.parse(at('2026-12-11', '12:00')))).toBe(1);
    expect(occupiedKennelsAt(db, Date.parse(at('2026-12-13', '12:00')))).toBe(0);
  });
});

describe('walidacja rezerwacji', () => {
  it('przepuszcza poprawny szkic', () => {
    const db = withBooking({ status: 'cancelled' });
    expect(validateBooking(db, { ownerId: 'o1', dogIds: ['d1'], kennel: 1, arrival: at('2026-12-10', '10:00'), departure: at('2026-12-11', '10:00') })).toEqual([]);
  });

  it('odrzuca psa innego właściciela, zły termin i zajęty boks', () => {
    const db = withBooking({});
    expect(validateBooking(db, { ownerId: 'o1', dogIds: ['d9'], kennel: 1, arrival: null, departure: null }).length).toBe(2);
    expect(validateBooking(db, { ownerId: 'o1', dogIds: ['d1'], kennel: 1, arrival: at('2026-12-11', '10:00'), departure: at('2026-12-12', '10:00') })[0]).toMatch(/zajęty/);
  });
});

describe('harmonogram boksu', () => {
  const days = ['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'];

  it('łączy dni jednego pobytu w pasek, wolne dni zostawia osobno', () => {
    expect(kennelSchedule(withBooking({}), 1, days).map(s => [s.from, s.days, s.booking?.id ?? null])).toEqual([
      ['2026-12-09', 1, null], ['2026-12-10', 3, 'b1'], ['2026-12-13', 1, null],
    ]);
    expect(kennelSchedule(withBooking({ status: 'cancelled' }), 1, days).every(s => !s.booking)).toBe(true);
  });

  it('w dniu zmiany psów pokazuje przyjeżdżającego', () => {
    const db = withBooking({});
    db.bookings.push({ ...db.bookings[0], id: 'b2', arrival: at('2026-12-12', '16:00'), departure: at('2026-12-14', '10:00') });
    expect(kennelSchedule(db, 1, days).map(s => [s.days, s.booking?.id ?? null])).toEqual([[1, null], [2, 'b1'], [2, 'b2']]);
  });
});
