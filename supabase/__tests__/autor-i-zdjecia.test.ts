// Zapis autora pobytu i zdjęcia psów na prawdziwym PostgreSQL (PGlite).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { expect, it } from 'vitest';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');

const script = read('autor-i-zdjecia.sql');

async function hotel() {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create schema auth;
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    grant usage on schema auth to anon, authenticated; grant execute on function auth.jwt() to anon, authenticated;`);
  await db.exec(read('migrations/20261116000000_init.sql'));
  await db.exec(`
    grant usage on schema public to authenticated, anon; grant all on all tables in schema public to authenticated;
    insert into staff (email) values ('anna@hotel.pl'), ('jan@hotel.pl');
    insert into owners (id, name) values ('o1', 'Ewa'); insert into dogs (id, owner_id, name, size) values ('d1', 'o1', 'Felek', 'large');`);
  const as = (email: string, sql: string, params: unknown[] = []) => db.transaction(async tx => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ email })]);
    await tx.exec('set local role authenticated');
    return (await tx.query(sql, params)).rows;
  });
  const add = (email: string, id: string, day: number, total = 100) => as(email, `
    insert into bookings (id, owner_id, dog_ids, kennel, arrival, departure, total) values ($1, 'o1', '{d1}', 1, $2, $3, $4)
    on conflict (id) do update set total = excluded.total`, [id, `2027-01-${day}T10:00Z`, `2027-01-${day + 1}T10:00Z`, total]);
  return { db, as, add };
}

it('baza zapisuje autora pobytu (nie da się go podrobić) i zdjęcia psów', async () => {
  const { db, as, add } = await hotel();
  const authors = async () => Object.fromEntries(((await db.query('select id, created_by from bookings')).rows as { id: string; created_by: string | null }[]).map(r => [r.id, r.created_by]));

  await add('anna@hotel.pl', 'stary', 10); // przed uruchomieniem skryptu
  await db.exec(script);
  await db.exec(script); // ponowne uruchomienie nic nie psuje
  await db.exec('grant all on public.bookings to authenticated');
  await add('Anna@Hotel.pl', 'a', 12);
  await add('jan@hotel.pl', 'b', 14);
  // zmiana przez inną osobę nie zmienia autora, podrobić też się nie da
  await add('jan@hotel.pl', 'a', 12, 250);
  await add('jan@hotel.pl', 'stary', 10, 250);
  await as('jan@hotel.pl', `update bookings set created_by = 'ktos@inny.pl' where id = 'a'`);
  const expected = { stary: null, a: 'anna@hotel.pl', b: 'jan@hotel.pl' };
  expect(await authors()).toEqual(expected);
  await expect(as('jan@hotel.pl', 'select * from booking_authors')).rejects.toThrow(/permission denied/);

  // przywrócenie kopii zapasowej przez Jana nie przypisuje mu cudzych pobytów
  const bookings = ((await db.query('select * from bookings')).rows as Record<string, unknown>[]).map(b => ({ id: b.id, ownerId: b.owner_id, dogIds: b.dog_ids, kennel: b.kennel, arrival: b.arrival, departure: b.departure, status: b.status, total: b.total }));
  await as('jan@hotel.pl', 'select replace_all($1)', [JSON.stringify({ owners: [{ id: 'o1', name: 'Ewa' }], dogs: [{ id: 'd1', ownerId: 'o1', name: 'Felek', size: 'large' }], bookings })]);
  expect(await authors()).toEqual(expected);

  // zdjęcia: tylko personel i tylko małe obrazki JPEG; zostają po przywróceniu kopii
  const photo = (email: string, data: string) => as(email, `insert into dog_photos (dog_id, data) values ('d1', $1) on conflict (dog_id) do update set data = excluded.data`, [data]);
  await photo('anna@hotel.pl', 'data:image/jpeg;base64,AAAA');
  await photo('jan@hotel.pl', 'data:image/jpeg;base64,BBBB');
  await expect(photo('obcy@gmail.com', 'data:image/jpeg;base64,CCCC')).rejects.toThrow(/row-level security/);
  await expect(photo('anna@hotel.pl', 'javascript:alert(1)')).rejects.toThrow(/check constraint/);
  expect(await as('obcy@gmail.com', 'select * from dog_photos')).toEqual([]);
  await as('jan@hotel.pl', 'select replace_all($1)', [JSON.stringify({ owners: [{ id: 'o1', name: 'Ewa' }], dogs: [{ id: 'd1', ownerId: 'o1', name: 'Felek', size: 'large' }], bookings: [] })]);
  expect(await as('anna@hotel.pl', 'select data from dog_photos')).toEqual([{ data: 'data:image/jpeg;base64,BBBB' }]);
}, 20_000);

it('po potwierdzeniu odbioru boks jest od razu wolny', async () => {
  const { db, as, add } = await hotel();
  const status = (id: string, value: string) => as('anna@hotel.pl', `update bookings set status = $2 where id = $1`, [id, value]);
  const picked = async (id: string) => ((await db.query(`select picked_up_at from bookings where id = $1`, [id])).rows[0] as { picked_up_at: Date | null }).picked_up_at;
  const next = (id: string) => as('jan@hotel.pl', `insert into bookings (id, owner_id, dog_ids, kennel, arrival, departure) values ($1, 'o1', '{d1}', 1, '2027-01-11T09:00Z', '2027-01-11T20:00Z')`, [id]);

  await add('anna@hotel.pl', 'przed', 5);
  await status('przed', 'checked_out'); // odbiór potwierdzony jeszcze przed uruchomieniem skryptu
  await db.exec(script);
  await db.exec(script);
  await db.exec('grant all on public.bookings to authenticated');
  expect(await picked('przed')).toBeInstanceOf(Date);

  await add('anna@hotel.pl', 'a', 10); // planowany odbiór 11.01 o 10:00
  await status('a', 'checked_in');
  expect(await picked('a')).toBeNull();
  await expect(next('b')).rejects.toThrow(/zajęty/);
  await status('a', 'checked_out');
  const time = await picked('a');
  expect(time).toBeInstanceOf(Date);
  await next('b');

  // cofnięcie pomyłki nie wpuści dwóch psów do jednego boksu; po zwolnieniu boksu działa
  await expect(status('a', 'checked_in')).rejects.toThrow(/zajęty/);
  expect(await picked('a')).toEqual(time);
  // zmiana ceny (zapis całego pobytu, jak w aplikacji) nie zmienia chwili odbioru
  await as('jan@hotel.pl', `insert into bookings (id, owner_id, dog_ids, kennel, arrival, departure, status, total) select id, owner_id, dog_ids, kennel, arrival, departure, status, 300 from bookings where id = 'a'
    on conflict (id) do update set status = excluded.status, total = excluded.total`);
  expect(await picked('a')).toEqual(time);
  // kopia zapasowa z nakładającymi się w planie pobytami daje się przywrócić
  const bookings = ((await db.query('select * from bookings')).rows as Record<string, unknown>[]).map(b => ({ id: b.id, ownerId: b.owner_id, dogIds: b.dog_ids, kennel: b.kennel, arrival: b.arrival, departure: b.departure, status: b.status }));
  await as('jan@hotel.pl', 'select replace_all($1)', [JSON.stringify({ owners: [{ id: 'o1', name: 'Ewa' }], dogs: [{ id: 'd1', ownerId: 'o1', name: 'Felek', size: 'large' }], bookings })]);
  expect(await picked('a')).toEqual(time);
  await status('b', 'cancelled');
  await status('a', 'checked_in');
  expect(await picked('a')).toBeNull();
}, 20_000);
