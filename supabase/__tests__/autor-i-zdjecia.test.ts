// Zapis autora pobytu i zdjęcia psów na prawdziwym PostgreSQL (PGlite).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { expect, it } from 'vitest';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');

it('baza zapisuje autora pobytu (nie da się go podrobić) i zdjęcia psów', async () => {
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
  const authors = async () => Object.fromEntries(((await db.query('select id, created_by from bookings')).rows as { id: string; created_by: string | null }[]).map(r => [r.id, r.created_by]));

  await add('anna@hotel.pl', 'stary', 10); // przed uruchomieniem skryptu
  await db.exec(read('autor-i-zdjecia.sql'));
  await db.exec(read('autor-i-zdjecia.sql')); // ponowne uruchomienie nic nie psuje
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
});
