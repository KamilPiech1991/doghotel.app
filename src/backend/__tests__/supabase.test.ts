import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BookingRow, DogRow, OwnerRow } from '../mapping';

// Podstawiony klient Supabase: jak prawdziwy serwer oddaje najwyżej 1000 wierszy na zapytanie.
const fake = vi.hoisted(() => {
  process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://test.invalid';
  process.env.EXPO_PUBLIC_SUPABASE_KEY = 'test';
  const MAX_ROWS = 1000;
  const state = {
    tables: {} as Record<string, { id: string | number }[]>,
    requests: [] as { table: string; from: number }[],
    failAt: null as null | { table: string; from: number; error: unknown },
  };
  const from = (table: string) => {
    let rows = [...state.tables[table]];
    let start = 0;
    let end = Infinity;
    let one = false;
    const query = {
      select: () => query,
      eq: (column: 'id', value: unknown) => { rows = rows.filter(r => r[column] === value); return query; },
      order: (column: 'id') => { rows.sort((a, b) => (a[column] < b[column] ? -1 : 1)); return query; },
      range: (a: number, b: number) => { start = a; end = b + 1; return query; },
      single: () => { one = true; return query; },
      then: (resolve: (res: { data: unknown; error: unknown }) => void) => {
        state.requests.push({ table, from: start });
        const { failAt } = state;
        if (failAt && failAt.table === table && failAt.from === start) return resolve({ data: null, error: failAt.error });
        const data = rows.slice(start, Math.min(end, start + MAX_ROWS));
        resolve({ data: one ? data[0] : data, error: null });
      },
    };
    return query;
  };
  return { state, from };
});

vi.mock('react-native', () => ({ Platform: { OS: 'web' } }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: {} }));
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ from: fake.from }) }));

import { loadAll } from '../supabase';

// identyfikatory malejąco – baza bez .order() nie gwarantuje kolejności
const make = <T,>(n: number, row: (i: number) => T) => Array.from({ length: n }, (_, i) => row(n - 1 - i));
const id = (prefix: string, i: number) => `${prefix}${String(i).padStart(5, '0')}`;
const owner = (i: number): OwnerRow => ({ id: id('o', i), name: `Klient ${i}`, phone: '', notes: null });
const dog = (i: number): DogRow => ({ id: id('d', i), owner_id: id('o', i), name: `Pies ${i}`, size: 'small', weight: null, breed: null, notes: null, color: null });
const booking = (i: number): BookingRow => ({
  id: id('b', i), owner_id: id('o', 0), dog_ids: [id('d', 0)], kennel: 1, arrival: '2026-12-10T09:00:00Z', departure: '2026-12-12T09:00:00Z',
  status: 'checked_out', total: '100.00', deposit: '0', paid: '100.00', notes: null, created_at: '2026-12-01T09:00:00Z',
});
const ids = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => id(prefix, i));
const pages = (table: string) => fake.state.requests.filter(r => r.table === table).map(r => r.from);

const fill = (owners: number, dogs: number, bookings: number) => {
  fake.state.tables = {
    owners: make(owners, owner),
    dogs: make(dogs, dog),
    bookings: make(bookings, booking),
    settings: [{ id: 1, kennel_count: 9, rates: { small: 1, medium: 2, large: 3 }, deposit_percent: '30.00', cleaning_minutes: 60, special_periods: [] } as { id: number }],
  };
};

describe('wczytywanie wszystkich danych z bazy', () => {
  beforeEach(() => {
    fake.state.requests = [];
    fake.state.failAt = null;
  });

  it('pobiera komplet klientów, psów i pobytów także powyżej 1000 wierszy', async () => {
    fill(1001, 1500, 2345);
    const db = await loadAll();
    expect(db.owners.map(o => o.id)).toEqual(ids('o', 1001));
    expect(db.dogs.map(d => d.id)).toEqual(ids('d', 1500));
    expect(db.bookings.map(b => b.id)).toEqual(ids('b', 2345));
    expect(db.settings.kennelCount).toBe(9);
    expect(pages('bookings')).toEqual([0, 1000, 2000]);
  });

  it('równo 1000 wierszy, mała tabela i pusta tabela', async () => {
    fill(3, 0, 1000);
    const db = await loadAll();
    expect(db.owners).toHaveLength(3);
    expect(db.dogs).toEqual([]);
    expect(db.bookings).toHaveLength(1000);
    expect(pages('owners')).toEqual([0]);
    expect(pages('dogs')).toEqual([0]);
    expect(pages('bookings')).toEqual([0, 1000]);
  });

  it.each(['owners', 'dogs', 'bookings'])('błąd przy kolejnej stronie (%s) przerywa wczytywanie zamiast oddać część danych', async table => {
    fill(1200, 1200, 1200);
    const error = { code: '42501', message: 'permission denied' };
    fake.state.failAt = { table, from: 1000, error };
    await expect(loadAll()).rejects.toBe(error);
  });

  it('błąd odczytu ustawień nadal jest zgłaszany', async () => {
    fill(1, 1, 1);
    const error = { message: 'Failed to fetch' };
    fake.state.failAt = { table: 'settings', from: 0, error };
    await expect(loadAll()).rejects.toBe(error);
  });
});
