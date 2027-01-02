// Kopia w Notion: prawdziwa baza (PGlite) i funkcja wysyłająca, a zamiast Notion – jego uproszczona zaślepka.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { parseCare } from '../../src/lib/care';
import { demoDb } from '../../src/lib/data';
import { placeholderDogNotes, placeholderOwnerName } from '../../src/lib/incomplete';
import { careParts, dogProps, handle, stayProps } from '../functions/notion/index';

const read = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');
const sql = read('supabase/notion.sql').replace(/create extension[^;]*;/g, '');
const source = demoDb();
const ANNA = 'anna@hotel.pl';
let pg: PGlite;

const as = async <T,>(role: string, email: string | null, q: string, params: unknown[] = []) =>
  pg.transaction(async tx => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(email ? { email } : {})]);
    await tx.exec(`set local role ${role}`);
    return (await tx.query<{ r: T }>(q, params)).rows[0]?.r;
  });
const anna = (q: string, params: unknown[] = []) => as('authenticated', ANNA, q, params);
const one = async <T,>(q: string) => (await pg.query<{ r: T }>(q)).rows[0]?.r;
const calls = () => one<number>('select count(*)::int as r from net.calls');
const dirty = () => one<number>('select count(*)::int as r from public.notion_sync where brudny');

// ---------- zaślepka Notion ----------
type Page = { id: string; source: string; properties: Record<string, any>; trash: boolean };
let pages: Page[] = [];
let requests: string[] = [];
let trouble: (method: string, path: string) => Response | null = () => null;
const err = (status: number, message = '') => new Response(JSON.stringify({ message }), { status });
const env = { url: 'https://baza.test', secret: 'sekret', token: 'ntn_test', pause: 0 };

const network = async (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => {
  const body = JSON.parse(init.body ?? '{}');
  if (url.startsWith(env.url)) {
    expect(init.headers.apikey).toBe(env.secret);
    const keys = Object.keys(body);
    const r = await as('service_role', null, `select public.${url.split('/rpc/')[1]}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, keys.map(k => body[k]));
    return new Response(r === '' || r === undefined ? '' : JSON.stringify(r));
  }
  const path = url.replace('https://api.notion.com/v1', '');
  requests.push(`${init.method} ${path}`);
  const bad = trouble(init.method, path);
  if (bad) return bad;
  const [, kind, id] = path.split('/');
  if (kind === 'data_sources' && init.method === 'GET') return new Response('{}');
  if (kind === 'data_sources') {
    const hit = pages.filter(p => !p.trash && p.source === id && p.properties['Nr w aplikacji'].rich_text[0].text.content === body.filter.rich_text.equals);
    return new Response(JSON.stringify({ results: hit }));
  }
  for (const r of body.properties?.['Karta psa']?.relation ?? []) if (!pages.some(p => p.id === r.id && !p.trash)) return err(404, 'Could not find page');
  if (init.method === 'POST') {
    const page = { id: `strona-${pages.length + 1}`, source: body.parent.data_source_id, properties: body.properties, trash: false };
    pages.push(page);
    return new Response(JSON.stringify(page));
  }
  const page = pages.find(p => p.id === id)!;
  if (page.trash) return err(400, "Can't edit block that is archived.");
  if (body.in_trash) page.trash = true;
  Object.assign(page.properties, body.properties);
  return new Response(JSON.stringify(page));
};
const run = async (over: object = {}, key?: string) => {
  vi.stubGlobal('fetch', network);
  const klucz = key ?? await one<string>('select klucz as r from public.notion_config');
  let work: Promise<void> | undefined;
  const res = await handle(new Request('https://f.test', { method: 'POST', body: '{}', headers: { 'x-klucz': klucz! } }), { ...env, ...over }, w => { work = w; });
  await work;
  return { status: res.status, body: await res.json() };
};
const live = (s: string) => pages.filter(p => p.source === s && !p.trash);
const byId = (id: string) => pages.filter(p => !p.trash && p.properties['Nr w aplikacji'].rich_text[0].text.content === id);
const plain = (p: any) => (p.title ?? p.rich_text).map((t: any) => t.text.content).join('');

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create schema auth;
    create function auth.jwt() returns jsonb language sql stable as
      $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    grant usage on schema auth to anon, authenticated; grant execute on function auth.jwt() to anon, authenticated;
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    create schema cron; create table cron.jobs (name text primary key, plan text, command text);
    create function cron.schedule(n text, p text, c text) returns void language sql as
      $$ insert into cron.jobs values (n, p, c) on conflict (name) do update set plan = p, command = c $$;
    create schema net; create table net.calls (url text, body jsonb, headers jsonb);
    create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds int) returns void language sql as
      $$ insert into net.calls values (url, body, headers) $$;
  `);
  await pg.exec(read('supabase/migrations/20261116000000_init.sql'));
  await pg.exec(read('supabase/autor-i-zdjecia.sql').replace(/create extension[^;]*;/g, ''));
  await pg.exec(read('supabase/boks-i-rabat.sql'));
  await pg.exec(`insert into staff (email) values ('${ANNA}')`);
  await anna('select public.replace_all($1) as r', [source]);
  await pg.exec(sql);
  await pg.exec(sql); // ponowne uruchomienie niczego nie psuje
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); trouble = () => null; requests = []; });

describe('kopia w Notion', () => {
  it('przed wskazaniem baz nic nie wysyła, a pierwsze wysłanie obejmuje wszystko dokładnie raz', async () => {
    await pg.exec('select public.notion_wyslij_wszystko()');
    expect(await calls()).toBe(0);
    await pg.exec(`update public.notion_config set psy = 'PSY', pobyty = 'POBYTY'; select public.notion_wyslij_wszystko()`);
    expect(await calls()).toBe(1);
    expect(await run()).toEqual({ status: 200, body: { stan: 'ok' } });
    expect(live('PSY')).toHaveLength(source.dogs.length);
    expect(live('POBYTY')).toHaveLength(source.bookings.length);
    expect(requests.filter(r => r === 'POST /pages')).toHaveLength(source.dogs.length + source.bookings.length);
    expect(await dirty()).toBe(0);
    const b = source.bookings.find(x => x.dogIds.length > 1) ?? source.bookings[0];
    const [stay] = byId(b.id);
    expect(plain(stay.properties['Pies'])).toBe(b.dogIds.map(id => source.dogs.find(d => d.id === id)!.name).join(' i '));
    expect(stay.properties['Karta psa'].relation.map((r: any) => r.id)).toEqual(b.dogIds.map(id => byId(id)[0].id));
    expect(await one('select zajete_do is null and blad is null and ostatnio_ok is not null as r from public.notion_config')).toBe(true);
  });

  it('zmiana pobytu w aplikacji: jedno wywołanie i poprawiona ta sama strona', async () => {
    const b = source.bookings[0];
    const before = [await calls(), pages.length];
    await anna(`update public.bookings set notes = 'Karmienie: 2x dziennie' where id = $1 returning id as r`, [b.id]);
    expect(await calls()).toBe(before[0]! + 1);
    await run();
    expect(pages.length).toBe(before[1]);
    expect(plain(byId(b.id)[0].properties['Karmienie'])).toBe('2x dziennie');
  });

  it('przeniesienie do innego boksu i rabat trafiają do Notion', async () => {
    const b = source.bookings.find(x => x.status === 'checked_in')!;
    await anna(`update public.bookings set kennel = 9, discount = '{"type":"amount","value":50,"before":400}' where id = $1 returning id as r`, [b.id]);
    await run();
    const p = byId(b.id)[0].properties;
    expect([p['Boks'].number, p['Boks pierwotny'].number, plain(p['Rabat'])]).toEqual([9, b.kennel, '50 zł']);
  });

  it('zmiana właściciela poprawia jego psy i pobyty', async () => {
    const o = source.owners.find(x => source.bookings.some(b => b.ownerId === x.id))!;
    await anna(`update public.owners set phone = '600700800' where id = $1 returning id as r`, [o.id]);
    await run();
    const ids = [...source.dogs, ...source.bookings].filter(x => x.ownerId === o.id).map(x => x.id);
    expect(ids.length).toBeGreaterThan(1);
    for (const id of ids) expect(byId(id)[0].properties['Telefon'].phone_number).toBe('600700800');
  });

  it('wczytanie kopii zapasowej nie tworzy podwójnych wpisów, a brakujące usuwa', async () => {
    const count = pages.length;
    const gone = source.bookings.at(-1)!;
    await anna('select public.replace_all($1) as r', [{ ...source, bookings: source.bookings.slice(0, -1) }]);
    await run();
    expect(pages.length).toBe(count);
    expect(byId(gone.id)).toHaveLength(0);
    expect(live('POBYTY')).toHaveLength(source.bookings.length - 1);
    await anna('select public.replace_all($1) as r', [source]);
    await run();
    expect(byId(gone.id)).toHaveLength(1);
    expect(await dirty()).toBe(0);
  });

  it('strona skasowana ręcznie w Notion wraca, a pobyt zapisuje się nawet bez karty psa', async () => {
    const b = source.bookings[0];
    byId(b.id)[0].trash = true;
    byId(b.dogIds[0])[0].trash = true;
    await anna(`update public.bookings set notes = 'x' where id = $1 returning id as r`, [b.id]);
    await run();
    expect(byId(b.id)).toHaveLength(1);
    expect(byId(b.id)[0].properties['Karta psa'].relation).toEqual([]);
    await anna(`update public.dogs set breed = 'mix' where id = $1 returning id as r`, [b.dogIds[0]]);
    await run();
    expect(byId(b.id)[0].properties['Karta psa'].relation).toEqual(b.dogIds.map(id => ({ id: byId(id)[0].id })));
  });

  it('przerwane dodawanie nie robi drugiego wpisu', async () => {
    const id = source.dogs[0].id;
    await pg.query('update public.notion_sync set strona = null, brudny = true where id = $1', [id]);
    await run();
    expect(byId(id)).toHaveLength(1);
  });

  it('awaria Notion: zapis w aplikacji działa, a wysłanie jest ponawiane', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = source.bookings[1];
    const edit = (n: string) => anna(`update public.bookings set notes = $2 where id = $1 returning notes as r`, [b.id, n]);
    expect(await edit('po awarii')).toBe('po awarii');
    trouble = m => (m === 'PATCH' ? err(500, 'awaria') : null);
    await run();
    expect(await one(`select proby || blad as r from public.notion_sync where id = '${b.id}'`)).toBe('1Notion 500: awaria');
    await run();
    expect(await one(`select proby as r from public.notion_sync where id = '${b.id}'`)).toBe(1); // czeka na swoją kolej
    trouble = () => null;
    await pg.exec(`update public.notion_sync set kolejna = now()`);
    const n = await calls();
    await pg.exec('select public.notion_ponow()');
    expect(await calls()).toBe(n! + 1);
    await run();
    expect(plain(byId(b.id)[0].properties['Informacje od właściciela'])).toBe('po awarii');
    await pg.exec('select public.notion_ponow()');
    expect(await calls()).toBe(n! + 1);

    // chwilowy limit zapytań
    let once = true;
    trouble = () => (once ? ((once = false), new Response('{}', { status: 429, headers: { 'retry-after': '1' } })) : null);
    await edit('po limicie');
    await run();
    expect(plain(byId(b.id)[0].properties['Informacje od właściciela'])).toBe('po limicie');

    // brak tokenu albo dostępu: nic nie ginie i widać przyczynę
    await edit('bez dostępu');
    await run({ token: '' });
    expect(await one('select blad as r from public.notion_config')).toBe('Brak sekretu NOTION_TOKEN');
    trouble = m => (m === 'GET' ? err(404) : null);
    await run();
    expect(await one('select blad as r from public.notion_config')).toBe('Połączenie nie ma dostępu do strony w Notion');
    expect([await dirty(), await one('select zajete_do as r from public.notion_config')]).toEqual([1, null]);
    trouble = () => null;
    await run();
    expect([await dirty(), await one('select blad as r from public.notion_config')]).toEqual([0, null]);
  });

  it('zepsuta kopia nie blokuje zapisu pobytu', async () => {
    await pg.exec('alter table net.calls rename to calls2');
    const b = source.bookings[2];
    expect(await anna(`update public.bookings set notes = 'ważne' where id = $1 returning notes as r`, [b.id])).toBe('ważne');
    await pg.exec('alter table net.calls2 rename to calls');
    await anna(`update public.bookings set notes = 'ważne' where id = $1 returning notes as r`, [b.id]);
    await run();
  });

  it('zmiana w trakcie wysyłania idzie jeszcze raz, a drugie wysyłanie naraz się nie zaczyna', async () => {
    const b = source.bookings[0];
    const edit = (n: string) => anna(`update public.bookings set notes = $2 where id = $1 returning id as r`, [b.id, n]);
    await edit('pierwsza');
    let mid: Promise<unknown> | undefined;
    const original = network;
    vi.stubGlobal('fetch', original);
    const klucz = await one<string>('select klucz as r from public.notion_config');
    const slow = async (url: string, init: any) => {
      if (!mid && init.method === 'PATCH') { mid = edit('druga'); await mid; }
      return original(url, init);
    };
    vi.stubGlobal('fetch', slow);
    let work: Promise<void> | undefined;
    const req = () => new Request('https://f.test', { method: 'POST', body: '{}', headers: { 'x-klucz': klucz! } });
    await handle(req(), env, w => { work = w; });
    const second = await handle(req(), env, () => { throw new Error('nie powinno ruszyć'); });
    expect(await second.json()).toEqual({ stan: 'zajęte' });
    await work;
    expect(plain(byId(b.id)[0].properties['Informacje od właściciela'])).toBe('druga');
    expect(await dirty()).toBe(0);
  });

  it('obcy nie uruchomią wysyłania i niczego nie odczytają', async () => {
    expect((await run({}, 'zly')).status).toBe(403);
    for (const role of ['anon', 'authenticated']) {
      for (const q of ['public.notion_start(\'x\')', 'public.notion_paczka()', 'public.notion_wywolaj()', 'public.notion_wyslij_wszystko()', 'public.notion_koniec()', 'klucz from public.notion_config', 'id from public.notion_sync'])
        await expect(as(role, ANNA, `select ${q}`)).rejects.toThrow(/permission denied/);
    }
  });
});

describe('treść wpisów', () => {
  it('karmienie i leki dzielą się jak w aplikacji', () => {
    for (const n of [null, 'zwykła uwaga', 'Karmienie: a\nb\nLeki: c', 'Leki: x\nInformacje od właściciela: y\nz', 'Dodano głosem: „Luna”', 'Dodano głosem: „Luna”\nboi się burzy'])
      expect(careParts(n)).toEqual(parseCare(n ?? undefined));
  });

  it('braki w kartotece są zaznaczone, a znaczniki aplikacji ukryte', () => {
    const p = dogProps('d', { imie: 'Luna', wlasciciel: placeholderOwnerName(['Luna']), telefon: '', wielkosc: 'medium', rasa: null, waga: null, uwagi: placeholderDogNotes });
    expect(p).toMatchObject({ 'Właściciel': { rich_text: [] }, 'Telefon': { phone_number: null }, 'Wielkość': { select: { name: 'nieznana' } }, 'Uwagi': { rich_text: [] }, 'Do uzupełnienia': { checkbox: true } });
  });

  it('kwoty, godziny i długie uwagi', () => {
    const s = { psy: [{ imie: 'A', strona: null }, { imie: 'B', strona: 'b' }, { imie: 'C', strona: null }], od: '2026-12-28T18:00:00', do: '2026-12-30T10:00:00', odebrano: null, boks: 3, boks_pierwotny: 7, rabat: { type: 'percent', value: 12.5 }, status: 'checked_in', cena: 300, wplacono: 100.5, wlasciciel: 'O', telefon: '1', uwagi: 'x'.repeat(4000), dodane_przez: null };
    const p = stayProps('s', s) as any;
    expect(plain(p['Pies'])).toBe('A, B i C');
    expect(p['Termin'].date).toEqual({ start: s.od, end: s.do, time_zone: 'Europe/Warsaw' });
    expect([p['Boks'].number, p['Boks pierwotny'].number, plain(p['Rabat'])]).toEqual([3, 7, '12,5%']);
    const q = stayProps('s', { ...s, boks_pierwotny: null, rabat: null }) as any;
    expect([q['Boks pierwotny'].number, q['Rabat'].rich_text]).toEqual([3, []]);
    expect(p['Odebrano']).toEqual({ date: null });
    expect(p['Do zapłaty'].number).toBe(199.5);
    expect(p['Status'].select.name).toBe('Na miejscu');
    expect(p['Informacje od właściciela'].rich_text).toHaveLength(3);
    expect((stayProps('s', { ...s, status: 'cancelled' }) as any)['Do zapłaty'].number).toBeNull();
  });
});
