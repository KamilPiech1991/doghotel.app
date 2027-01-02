// Konto główne na prawdziwym PostgreSQL (PGlite).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, expect, it } from 'vitest';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');
let db: PGlite;
const as = <T = Record<string, unknown>>(email: string, sql: string, params: unknown[] = []) => db.transaction(async tx => {
  await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ email })]);
  await tx.exec('set local role authenticated');
  return (await tx.query<T>(sql, params)).rows;
});
const GLOWNE = 'szef@hotel.pl', ZWYKLE = 'anna@hotel.pl', OBCE = 'obcy@x.pl';
const admin = async (email: string) => (await as<{ a: boolean }>(email, 'select public.is_admin() as a'))[0].a;
const setDeposit = (email: string, n: number) => as(email, 'update settings set deposit_percent = $1 where id = 1 returning id', [n]);
const copy = JSON.stringify({ owners: [{ id: 'o2', name: 'Ewa' }], dogs: [], bookings: [] });

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create schema auth;
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    grant usage on schema auth to anon, authenticated; grant execute on function auth.jwt() to anon, authenticated;`);
  for (const f of ['migrations/20261116000000_init.sql', 'autor-i-zdjecia.sql', 'boks-i-rabat.sql', 'konto-glowne.sql', 'konto-glowne.sql']) await db.exec(read(f));
  await db.exec(`
    grant usage on schema public to authenticated, anon; grant all on all tables in schema public to authenticated;
    insert into staff (email) values ('${GLOWNE}'), ('${ZWYKLE}'); insert into owners (id, name) values ('o1', 'Jan');`);
}, 30_000);

it('bez wyznaczonego konta głównego ustawienia zmienia cała obsługa, ale nikt obcy', async () => {
  expect([await admin(GLOWNE), await admin(ZWYKLE), await admin(OBCE)]).toEqual([true, true, false]);
  expect(await setDeposit(ZWYKLE, 25)).toHaveLength(1);
});

it('po wyznaczeniu tylko konto główne zmienia ustawienia i wczytuje kopię', async () => {
  await db.query('update staff set admin = (email = $1)', [GLOWNE]);
  expect([await admin(GLOWNE), await admin(ZWYKLE), await admin(OBCE)]).toEqual([true, false, false]);
  expect(await setDeposit(ZWYKLE, 99)).toEqual([]);
  expect(await setDeposit(GLOWNE, 40)).toHaveLength(1);
  await expect(as(ZWYKLE, 'select replace_all($1)', [copy])).rejects.toThrow('Brak uprawnień');
  expect(await as(ZWYKLE, 'select id from owners')).toEqual([{ id: 'o1' }]);
  await as(GLOWNE, 'select replace_all($1)', [copy]);
  expect(await as(ZWYKLE, 'select id from owners')).toEqual([{ id: 'o2' }]);
});

it('zwykłe konto pracuje jak dotąd i nie nada sobie uprawnień', async () => {
  await as(ZWYKLE, `insert into owners (id, name) values ('o3', 'Ola')`);
  expect(await as(ZWYKLE, 'select deposit_percent from settings')).toHaveLength(1);
  expect(await as(ZWYKLE, 'update staff set admin = true returning email')).toEqual([]);
  expect(await admin(ZWYKLE)).toBe(false);
});
