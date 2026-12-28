// Powiadomienia push: baza (PGlite), szyfrowanie (przykład z RFC 8291) i cała droga przez funkcję wysyłającą.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { demoDb } from '../../src/lib/data';
import { dayNotices } from '../../src/lib/notifications';
import { pushEvents, pushMessages } from '../../src/lib/pushText';
import { today } from '../../src/lib/dates';
import { b64, encrypt, handle, newKeys, pushMessages as serverMessages, unb64, vapid } from '../functions/powiadomienia/index';

const read = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');
const sql = read('supabase/powiadomienia.sql').replace(/create extension[^;]*;/g, '');
type Role = 'anon' | 'authenticated' | 'service_role';
let pg: PGlite;
const source = demoDb();

const as = async <T,>(role: Role, email: string | null, q: string, params: unknown[] = []) =>
  pg.transaction(async tx => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(email ? { email } : {})]);
    await tx.exec(`set local role ${role}`);
    return (await tx.query<{ r: T }>(q, params)).rows[0]?.r;
  });
const ANNA = 'anna@hotel.pl';

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create schema auth;
    create function auth.jwt() returns jsonb language sql stable as
      $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    grant usage on schema auth to anon, authenticated; grant execute on function auth.jwt() to anon, authenticated;
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    -- zaślepki rozszerzeń Supabase
    create schema cron; create table cron.jobs (name text primary key, plan text, command text);
    create function cron.schedule(n text, p text, c text) returns void language sql as
      $$ insert into cron.jobs values (n, p, c) on conflict (name) do update set plan = p, command = c $$;
    create schema net; create table net.calls (url text, body jsonb, headers jsonb);
    create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds int) returns void language sql as
      $$ insert into net.calls values (url, body, headers) $$;
  `);
  await pg.exec(read('supabase/migrations/20261116000000_init.sql'));
  await pg.exec(`insert into staff (email) values ('${ANNA}')`);
  await as('authenticated', ANNA, 'select public.replace_all($1) as r', [source]);
  await pg.exec(sql);
  await pg.exec(sql); // ponowne uruchomienie niczego nie psuje
});
afterEach(() => vi.unstubAllGlobals());

describe('baza', () => {
  it('przyjazdy i odjazdy zgadzają się z ekranem Start, a zdania z aplikacją', async () => {
    let seen = 0;
    for (const day of new Set(source.bookings.flatMap(b => [b.arrival, b.departure]).map(d => today(new Date(d))))) {
      const r = (await as<{ dzien: string; zdarzenia: ReturnType<typeof pushEvents> }>('service_role', null, 'select public.push_day($1::date) as r', [day]))!;
      const mine = pushEvents(source, dayNotices(source, day));
      expect(r).toEqual({ dzien: day, zdarzenia: mine });
      expect(serverMessages(r.zdarzenia, day)).toEqual(pushMessages(mine, day));
      seen += mine.length;
    }
    expect(seen).toBeGreaterThan(3);
  });

  it('zdania: jeden pies, dwa psy, duży ruch', () => {
    const e = { id: 'a', rodzaj: 'przyjazd' as const, psy: ['Reksio'], boks: 2, godzina: '12:00' };
    const two = { ...e, id: 'b', rodzaj: 'odjazd' as const, psy: ['Luna', 'Borys'] };
    expect(serverMessages([e, two], 'd').map(m => [m.title, m.body])).toEqual([['Dziś przyjeżdża Reksio', 'o 12:00, boks 2'], ['Dziś wyjeżdżają Luna i Borys', 'o 12:00, boks 2']]);
    const many = Array.from({ length: 7 }, (_, i) => ({ ...(i ? e : two), id: String(i) }));
    expect(serverMessages(many, 'd')).toEqual(pushMessages(many, 'd'));
    expect(serverMessages(many, 'd')[0].title).toBe('Dziś przyjazdy: 6, odjazdy: 1');
  });

  it('obcy nie widzą kluczy ani urządzeń i nie zapiszą własnego', async () => {
    for (const role of ['anon', 'authenticated'] as const) {
      for (const q of ['select public.push_config_get() as r', 'select public.push_list() as r', 'select public.push_day() as r', 'select private_key as r from public.push_config', 'select endpoint as r from public.push_subscriptions'])
        await expect(as(role, ANNA, q)).rejects.toThrow(/permission denied/);
    }
    await expect(as('authenticated', 'obcy@example.com', `select public.push_save('https://x','a','b') as r`)).rejects.toThrow('Brak uprawnień');
    await expect(as('anon', null, `select public.push_save('https://x','a','b') as r`)).rejects.toThrow(/permission denied/);
    expect(await as('authenticated', 'obcy@example.com', 'select public.push_staff_email() as r')).toBeNull();
  });

  it('wysyła raz dziennie, od 8:00 czasu polskiego – zimą i latem', async () => {
    const tick = async (t: string) => (await pg.query<{ r: boolean }>('select public.push_tick($1) as r', [t])).rows[0].r;
    expect(await tick('2027-01-10T06:45:00Z')).toBe(false); // 7:45
    expect(await tick('2027-01-10T07:00:00Z')).toBe(true); // 8:00
    expect(await tick('2027-01-10T07:15:00Z')).toBe(false); // już wysłane
    expect(await tick('2027-07-10T06:00:00Z')).toBe(true); // 8:00 latem
    expect(await tick('2027-07-11T15:00:00Z')).toBe(false); // 17:00
    expect((await pg.query('select * from net.calls')).rows).toHaveLength(2);
    expect((await pg.query('select * from cron.jobs')).rows).toHaveLength(1);
  });
});

describe('szyfrowanie', () => {
  it('daje wynik z normy RFC 8291 (rozdział 5)', async () => {
    const pub = unb64('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8');
    const jwk = { kty: 'EC', crv: 'P-256', x: b64(pub.slice(1, 33)), y: b64(pub.slice(33)) };
    const ec = { name: 'ECDH', namedCurve: 'P-256' };
    const pair = {
      publicKey: await crypto.subtle.importKey('raw', pub, ec, true, []),
      privateKey: await crypto.subtle.importKey('jwk', { ...jwk, d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' }, ec, true, ['deriveBits']),
    };
    const out = await encrypt(
      { endpoint: '', p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' },
      'When I grow up, I want to be a watermelon', { pair, salt: unb64('DGv6ra1nlYgDCS1FRnbzlw') },
    );
    expect(b64(out)).toBe('DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
  });

  it('podpis serwera jest poprawny i ważny 12 godzin', async () => {
    const keys = await newKeys();
    const [, token, k] = (await vapid('https://push.example.com/abc', keys, 1_000_000)).match(/^vapid t=(.+), k=(.+)$/)!;
    const [h, c, sig] = token.split('.');
    const pub = await crypto.subtle.importKey('raw', unb64(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, unb64(sig), new TextEncoder().encode(`${h}.${c}`))).toBe(true);
    expect(JSON.parse(new TextDecoder().decode(unb64(c)))).toMatchObject({ aud: 'https://push.example.com', exp: 1000 + 43200 });
  });
});

describe('funkcja wysyłająca', () => {
  const env = { url: 'https://baza.test', secret: 'sekret' };
  const call = async (akcja: string, headers: Record<string, string> = {}) => {
    const res = await handle(new Request('https://f.test', { method: 'POST', body: JSON.stringify({ akcja }), headers }), env);
    return { status: res.status, body: await res.json() };
  };
  /** Baza i serwery powiadomień w jednym: zapytania REST trafiają do PGlite z właściwą rolą. */
  const network = (pushStatus: (url: string) => number) => {
    const sent: string[] = [];
    vi.stubGlobal('fetch', async (url: string, init: { headers: Record<string, string>; body: string }) => {
      if (!url.startsWith(env.url)) { sent.push(url); return new Response(null, { status: pushStatus(url) }); }
      const name = url.split('/rpc/')[1];
      const args = JSON.parse(init.body ?? '{}');
      const service = init.headers.apikey === env.secret;
      const email = init.headers.Authorization?.replace('Bearer ', '') || null;
      const keys = Object.keys(args);
      try {
        const r = await as(service ? 'service_role' : email ? 'authenticated' : 'anon', email, `select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, keys.map(k => args[k]));
        return new Response(JSON.stringify(r ?? null));
      } catch (e) { return new Response(String(e), { status: 403 }); }
    });
    return sent;
  };

  it('klucz, próba, wysyłka dnia i sprzątanie starych urządzeń', async () => {
    const day = today(new Date(source.bookings.find(b => b.status === 'reserved')!.arrival));
    const events = pushEvents(source, dayNotices(source, day)).length;
    // „dzisiaj” w bazie = dzień z przyjazdem
    await pg.exec(`create or replace function public.push_day(p_day date default null) returns jsonb language sql stable security definer set search_path = '' as $$ select public.push_day_real('${day}') $$`.replace('push_day(p_day', 'push_day_test(p_day').replace('push_day_real', 'push_day'));
    await pg.exec('alter function public.push_day(date) rename to push_day_orig; alter function public.push_day_test(date) rename to push_day;');
    await pg.exec((await pg.query<{ d: string }>(`select pg_get_functiondef('public.push_day(date)'::regprocedure) as d`)).rows[0].d.replace(`public.push_day('`, `public.push_day_orig('`));
    await pg.exec('grant execute on function public.push_day(date) to service_role');

    let sent = network(() => 201);
    expect((await call('klucz')).status).toBe(403);
    expect((await call('klucz', { authorization: 'Bearer obcy@example.com' })).status).toBe(403);
    const first = await call('klucz', { authorization: `Bearer ${ANNA}` });
    expect(unb64(first.body.klucz)).toHaveLength(65);
    expect((await call('klucz', { authorization: `Bearer ${ANNA}` })).body).toEqual(first.body); // klucz się nie zmienia

    const device = async (url: string) => {
      const p = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
      await as('authenticated', ANNA, 'select public.push_save($1, $2, $3) as r', [url, b64(await crypto.subtle.exportKey('raw', p.publicKey)), b64(crypto.getRandomValues(new Uint8Array(16)))]);
    };
    await device('https://push.test/telefon');
    await device('https://push.test/stary');
    expect((await call('proba', { authorization: `Bearer ${ANNA}` })).body).toEqual({ wyslano: 2, urzadzenia: 2 });

    expect((await call('dzien')).status).toBe(403);
    expect((await call('dzien', { 'x-klucz': 'zgaduje' })).status).toBe(403);
    expect((await call('dzien', { authorization: `Bearer ${ANNA}` })).status).toBe(403);
    const key = (await pg.query<{ k: string }>('select cron_key as k from public.push_config')).rows[0].k;
    sent = network(url => (url.endsWith('stary') ? 410 : 201));
    expect((await call('dzien', { 'x-klucz': key })).body).toEqual({ wyslano: events, urzadzenia: 2 });
    expect(sent.filter(u => u.endsWith('stary'))).toHaveLength(1);
    expect((await pg.query('select endpoint from public.push_subscriptions')).rows).toEqual([{ endpoint: 'https://push.test/telefon' }]);
  });
});
