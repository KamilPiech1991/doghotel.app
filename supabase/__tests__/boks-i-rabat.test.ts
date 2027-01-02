// Boks pierwotny i rabat na prawdziwym PostgreSQL (PGlite).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, expect, it } from 'vitest';
import { bookingFromRow, BookingRow, bookingToRow } from '../../src/backend/mapping';
import { Booking } from '../../src/lib/types';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
let db: PGlite;

const as = (sql: string, params: unknown[] = []) => db.transaction(async tx => {
  await tx.query(`select set_config('request.jwt.claims', '{"email":"anna@hotel.pl"}', true)`);
  await tx.exec('set local role authenticated');
  return (await tx.query(sql, params)).rows;
});
const row = async (id: string) => (await db.query<BookingRow>('select * from bookings where id = $1', [id])).rows[0];
const kennels = async (id: string) => { const r = await row(id); return [r.kennel, r.original_kennel]; };
/** Zapis całego pobytu tak, jak robi to aplikacja (upsert wszystkich kolumn z wiersza). */
const save = (b: Booking) => {
  const r = bookingToRow(b) as Record<string, unknown>;
  const keys = Object.keys(r);
  return as(`insert into bookings (${keys}) values (${keys.map((_, i) => `$${i + 1}`)}) on conflict (id) do update set ${keys.map(k => `${k} = excluded.${k}`)}`, Object.values(r));
};
const stay = (id: string, kennel: number, from: number, over: Partial<Booking> = {}): Booking =>
  ({ id, ownerId: 'o1', dogIds: ['d1'], kennel, arrival: day(from), departure: day(from + 3), status: 'reserved', total: 200, deposit: 60, paid: 0, createdAt: day(0), ...over });
const move = (id: string, kennel: number) => as('update bookings set kennel = $2 where id = $1', [id, kennel]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create schema auth;
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    grant usage on schema auth to anon, authenticated; grant execute on function auth.jwt() to anon, authenticated;`);
  await db.exec(read('migrations/20261116000000_init.sql'));
  await db.exec(read('autor-i-zdjecia.sql'));
  await db.exec(`
    grant usage on schema public to authenticated, anon; grant all on all tables in schema public to authenticated;
    insert into staff (email) values ('anna@hotel.pl');
    insert into owners (id, name) values ('o1', 'Ewa'); insert into dogs (id, owner_id, name, size) values ('d1', 'o1', 'Felek', 'large');
    insert into bookings (id, owner_id, dog_ids, kennel, arrival, departure, status) values ('stary', 'o1', '{d1}', 7, now() - interval '1 day', now() + interval '1 day', 'checked_in');`);
  await db.exec(read('boks-i-rabat.sql'));
  await db.exec(read('boks-i-rabat.sql')); // ponowne uruchomienie nic nie psuje
}, 30_000);

it('przeniesienie w trakcie pobytu zachowuje boks pierwotny', async () => {
  expect(await kennels('stary')).toEqual([7, 7]);
  await move('stary', 1);
  await move('stary', 2);
  expect(await kennels('stary')).toEqual([2, 7]);
  await as(`update bookings set original_kennel = 5 where id = 'stary'`); // z aplikacji nie da się go zmienić
  expect(await kennels('stary')).toEqual([2, 7]);
  await save(bookingFromRow(await row('stary'))); // np. zmiana karmienia
  await save({ ...bookingFromRow(await row('stary')), kennel: 3 }); // zmiana w formularzu pobytu
  expect(await kennels('stary')).toEqual([3, 7]);
  await as(`update bookings set status = 'checked_out' where id = 'stary'`);
  expect(await kennels('stary')).toEqual([3, 7]);
});

it('przed przyjazdem zmiana boksu to poprawka rezerwacji, a zajęty boks jest odrzucany', async () => {
  await save(stay('r', 4, 10));
  await move('r', 5);
  expect(await kennels('r')).toEqual([5, 5]);
  await save(stay('obok', 6, 10));
  await expect(move('r', 6)).rejects.toThrow(/zajęty/);
  await as(`update bookings set status = 'checked_in' where id = 'r'`);
  await move('r', 8);
  expect(await kennels('r')).toEqual([8, 5]);
});

it('rabat zapisuje się, a bzdury baza odrzuca; kopia zapasowa zachowuje oba pola', async () => {
  const discount = { type: 'percent', value: 10, before: 200 } as const;
  await save({ ...bookingFromRow(await row('r')), total: 180, discount });
  expect(bookingFromRow(await row('r'))).toMatchObject({ total: 180, discount, originalKennel: 5 });
  for (const bad of ['{"type":"percent","value":101}', '{"type":"amount","value":0}', '{"type":"inny","value":5}', '{}', '[]'])
    await expect(as(`update bookings set discount = $1 where id = 'r'`, [bad])).rejects.toThrow(/discount_check/);

  const before = (await db.query<BookingRow>('select * from bookings order by id')).rows.map(bookingFromRow);
  await as('select replace_all($1)', [JSON.stringify({ owners: [{ id: 'o1', name: 'Ewa' }], dogs: [{ id: 'd1', ownerId: 'o1', name: 'Felek', size: 'large' }], bookings: before })]);
  expect((await db.query<BookingRow>('select * from bookings order by id')).rows.map(bookingFromRow)).toEqual(before);

  await save({ ...bookingFromRow(await row('r')), total: 200, discount: undefined });
  expect((await row('r')).discount).toBeNull();
});
