// Powiadomienia o zmianach w pobycie: wyzwalacz w bazie (PGlite) i jego wiadomość w funkcji wysyłającej.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { b64, handle, newKeys } from '../functions/powiadomienia/index';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8').replace(/create extension[^;]*;/g, '');
let pg: PGlite;
type Call = { body: { akcja: string; wiadomosc: { title: string; body: string; tag: string; strona: string } }; headers: Record<string, string> };
const calls = async () => (await pg.query<Call>('select body, headers from net.calls')).rows;
const change = async (set: string, id = 'b1') => {
  await pg.exec('delete from net.calls');
  await pg.transaction(async tx => {
    await tx.query(`select set_config('request.jwt.claims', '{"email":"anna@hotel.pl"}', true)`);
    await tx.exec('set local role authenticated');
    await tx.exec(`update bookings set ${set} where id = '${id}'`);
  });
  return (await calls()).map(c => [c.body.wiadomosc.title, c.body.wiadomosc.body]);
};

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create schema auth;
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    grant usage on schema auth to anon, authenticated; grant execute on function auth.jwt() to anon, authenticated;
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    create schema cron; create function cron.schedule(n text, p text, c text) returns void language sql as $$ select $$;
    create schema net; create table net.calls (url text, body jsonb, headers jsonb);
    create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds int) returns void language sql as $$ insert into net.calls values (url, body, headers) $$;`);
  for (const f of ['migrations/20261116000000_init.sql', 'autor-i-zdjecia.sql', 'boks-i-rabat.sql', 'powiadomienia.sql', 'powiadomienia-zmiany.sql', 'powiadomienia-zmiany.sql']) await pg.exec(read(f));
  await pg.exec(`insert into staff (email) values ('anna@hotel.pl'); insert into owners (id, name) values ('o1', 'Ewa');
    insert into dogs (id, owner_id, name, size) values ('d1', 'o1', 'Felek', 'large'), ('d2', 'o1', 'Luna', 'small');`);
}, 30_000);
beforeEach(async () => {
  await pg.exec(`delete from bookings; delete from push_subscriptions;
    insert into push_subscriptions values ('https://push.test/1', 'a', 'b', 'anna@hotel.pl');
    insert into bookings (id, owner_id, dog_ids, kennel, arrival, departure, status, total) values ('b1', 'o1', '{d1,d2}', 3, '2027-01-04 17:00Z', '2027-01-06 17:00Z', 'reserved', 200);
    delete from net.calls;`);
});
afterEach(() => vi.unstubAllGlobals());

it('zmiana godziny, dnia, boksu, ceny i uwag', async () => {
  expect(await change(`departure = '2027-01-06 11:00Z'`)).toEqual([['Zmiana w pobycie: Felek, Luna', 'Odbiór: śr. 6.01 o 12:00 (było śr. 6.01 o 18:00)']]);
  expect(await change(`arrival = '2027-01-10 09:00Z', departure = '2027-07-12 16:00Z'`)).toEqual([['Zmiana w pobycie: Felek, Luna',
    'Przyjazd: niedz. 10.01 o 10:00 (było pon. 4.01 o 18:00). Odbiór: pon. 12.07 o 18:00 (było śr. 6.01 o 12:00)']]);
  expect(await change(`kennel = 5, total = 250.50, notes = 'Leki rano'`)).toEqual([['Zmiana w pobycie: Felek, Luna',
    'Boks: 5 (był 3). Zmienione karmienie, leki lub uwagi. Cena: 250,50 zł. Pobyt: niedz. 10.01 o 10:00 – pon. 12.07 o 18:00']]);
  expect((await calls())[0].body.wiadomosc.strona).toBe('pobyt/b1');
  expect((await change(`dog_ids = '{d1}', total = null`))[0]).toEqual(['Zmiana w pobycie: Felek', expect.stringContaining('Zmienione psy lub właściciel. Cena: do ustalenia')]);
});

it('przyjazd, odbiór, odwołanie i przywrócenie', async () => {
  const title = async (status: string) => (await change(`status = '${status}'`)).map(x => x[0]);
  expect(await title('checked_in')).toEqual(['Przyjazd potwierdzony: Felek, Luna']);
  expect(await title('checked_out')).toEqual(['Odbiór potwierdzony: Felek, Luna']);
  expect(await change('total = 999')).toEqual([]); // zakończony pobyt
  expect(await title('reserved')).toEqual(['Przywrócony pobyt: Felek, Luna']);
  expect(await title('cancelled')).toEqual(['Odwołany pobyt: Felek, Luna']);
});

it('cisza przy wpłacie, zapisie bez zmian, nowym pobycie i bez urządzeń', async () => {
  expect(await change('paid = 100')).toEqual([]);
  expect(await change('kennel = kennel, departure = departure')).toEqual([]);
  await pg.exec(`insert into bookings (id, owner_id, dog_ids, kennel, arrival, departure, status) values ('b2', 'o1', '{d2}', 4, now(), now() + interval '1 day', 'reserved')`);
  expect(await calls()).toEqual([]);
  await pg.exec('delete from push_subscriptions');
  expect(await change('kennel = 6')).toEqual([]);
});

it('awaria powiadomień nie blokuje zapisu pobytu', async () => {
  await pg.exec('alter function net.http_post(text, jsonb, jsonb, int) rename to zepsute');
  await change('kennel = 7');
  await pg.exec('alter function net.zepsute(text, jsonb, jsonb, int) rename to http_post');
  expect((await pg.query('select kennel from bookings')).rows).toEqual([{ kennel: 7 }]);
});

it('funkcja wysyła zmianę na wszystkie urządzenia, ale tylko na polecenie bazy', async () => {
  const keys = await newKeys();
  const device = async (n: number) => ({ endpoint: `https://push.test/${n}`, p256dh: b64(await crypto.subtle.exportKey('raw', (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair).publicKey)), auth: b64(crypto.getRandomValues(new Uint8Array(16))) });
  const devices = [await device(1), await device(2)];
  const sent: string[] = [];
  vi.stubGlobal('fetch', async (url: string, init: { body: string }) => {
    if (url.startsWith('https://push.test')) { sent.push(url); return new Response(null, { status: 201 }); }
    if (url.endsWith('push_config_get')) return new Response(JSON.stringify({ cron_key: 'K', public_key: keys.publicKey, private_key: keys.privateKey }));
    if (url.endsWith('push_list')) { expect(init.body).toBe('{}'); return new Response(JSON.stringify(devices)); }
    return new Response('null');
  });
  await change('kennel = 8');
  const { body } = (await calls())[0];
  const call = async (key: string) => { const r = await handle(new Request('https://f.test', { method: 'POST', body: JSON.stringify(body), headers: { 'x-klucz': key } }), { url: 'https://baza.test', secret: 's' }); return [r.status, await r.json()]; };
  expect((await call('zgaduje'))[0]).toBe(403);
  expect(sent).toEqual([]);
  expect(await call('K')).toEqual([200, { wyslano: 2, urzadzenia: 2 }]);
  expect(sent).toHaveLength(2);
});
