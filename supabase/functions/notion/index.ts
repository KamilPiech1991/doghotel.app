// Psotelgracja – kopia psów i pobytów w Notion (Supabase Edge Function o nazwie „notion”).
// Wywołuje ją baza po każdym zapisie w aplikacji (supabase/notion.sql) ze swoim kluczem, dlatego „Verify JWT” jest wyłączone.
// Sekret NOTION_TOKEN: token połączenia z Notion. Plik nie ma żadnych zależności.

// deno-lint-ignore no-explicit-any
declare const Deno: any;
// deno-lint-ignore no-explicit-any
declare const EdgeRuntime: any;

type Json = Record<string, unknown>;
type Dog = { imie: string; wlasciciel: string; telefon: string; wielkosc: string; rasa: string | null; waga: string | null; uwagi: string | null };
type Stay = {
  psy: { imie: string; strona: string | null }[]; od: string; do: string; odebrano: string | null; boks: number; boks_pierwotny: number | null; rabat: { type: string; value: number } | null; status: string;
  cena: number | null; wplacono: number; wlasciciel: string; telefon: string; uwagi: string | null; dodane_przez: string | null;
};
type Item = { id: string; wersja: number; strona: string | null; usuniety: boolean } & ({ rodzaj: 'pies'; dane: Dog | null } | { rodzaj: 'pobyt'; dane: Stay | null });
export type Env = { url: string; secret: string; token: string; pause?: number; limit?: number };

const API = 'https://api.notion.com/v1';
const ID = 'Nr w aplikacji';

// ---------- treść ----------
// Te same znaczniki co w aplikacji: src/lib/incomplete.ts i src/lib/care.ts.
const OWNER_MARK = ' – do uzupełnienia';
const DOG_MARK = 'Do uzupełnienia: wielkość psa';
const sizes: Record<string, string> = { small: 'mały', medium: 'średni', large: 'duży' };
const statuses: Record<string, string> = { reserved: 'Zarezerwowany', checked_in: 'Na miejscu', checked_out: 'Odebrany', cancelled: 'Anulowany' };

const pieces = (s: string | null | undefined) => ((s ?? '').match(/[\s\S]{1,1900}/g) ?? []).slice(0, 50).map(content => ({ type: 'text', text: { content } }));
const text = (s: string | null | undefined) => ({ rich_text: pieces(s) });
const title = (s: string) => ({ title: pieces(s) });
const select = (name: string | undefined) => ({ select: name ? { name } : null });
const phone = (s: string | null) => ({ phone_number: s?.trim() || null });
const date = (start: string | null, end?: string) => ({ date: start ? { start, ...(end ? { end } : {}), time_zone: 'Europe/Warsaw' } : null });
const owner = (name: string) => text(name.endsWith(OWNER_MARK) ? '' : name);

export function careParts(notes: string | null): { food: string; meds: string; info: string } {
  const out = { food: '', meds: '', info: '' };
  const heads = [['food', 'Karmienie:'], ['meds', 'Leki:'], ['info', 'Informacje od właściciela:']] as const;
  let key: keyof typeof out = 'info';
  for (const line of (notes ?? '').replace(/^Dodano głosem: „[^”]*”\s*/, '').split('\n')) {
    const head = heads.find(h => line.startsWith(h[1]));
    if (head) key = head[0];
    const part = head ? line.slice(head[1].length).trim() : line;
    out[key] = out[key] ? `${out[key]}\n${part}` : part;
  }
  return { food: out.food.trim(), meds: out.meds.trim(), info: out.info.trim() };
}

export function dogProps(id: string, d: Dog): Json {
  const noSize = !!d.uwagi?.startsWith(DOG_MARK);
  return {
    'Imię': title(d.imie), 'Właściciel': owner(d.wlasciciel), 'Telefon': phone(d.telefon),
    'Wielkość': select(noSize ? 'nieznana' : sizes[d.wielkosc]), 'Rasa': text(d.rasa), 'Waga': text(d.waga),
    'Uwagi': text(noSize ? d.uwagi!.slice(DOG_MARK.length).trim() : d.uwagi),
    'Do uzupełnienia': { checkbox: noSize || d.wlasciciel.endsWith(OWNER_MARK) }, [ID]: text(id),
  };
}

export function stayProps(id: string, s: Stay): Json {
  const care = careParts(s.uwagi);
  return {
    'Pies': title(s.psy.map(p => p.imie).join(', ').replace(/, ([^,]*)$/, ' i $1')), 'Termin': date(s.od, s.do), 'Boks': { number: s.boks }, 'Boks pierwotny': { number: s.boks_pierwotny ?? s.boks },
    'Rabat': text(s.rabat && `${String(s.rabat.value).replace('.', ',')}${s.rabat.type === 'percent' ? '%' : ' zł'}`),
    'Status': select(statuses[s.status]), 'Cena': { number: s.cena }, 'Wpłacono': { number: s.wplacono },
    'Do zapłaty': { number: s.cena === null || s.status === 'cancelled' ? null : Math.max(0, Math.round((s.cena - s.wplacono) * 100) / 100) },
    'Właściciel': owner(s.wlasciciel), 'Telefon': phone(s.telefon), 'Karmienie': text(care.food), 'Leki': text(care.meds),
    'Informacje od właściciela': text(care.info), 'Odebrano': date(s.odebrano), 'Dodane przez': text(s.dodane_przez),
    'Karta psa': { relation: s.psy.filter(p => p.strona).map(p => ({ id: p.strona })) }, [ID]: text(id),
  };
}

// ---------- Notion ----------
class NotionError extends Error {
  constructor(readonly status: number, message: string) { super(`Notion ${status}: ${message}`); }
  /** Token, dostęp albo limit konta: kolejne wpisy też by się nie udały. */
  get stop() { return this.status === 401 || this.status === 403; }
}
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

function notion(env: Env) {
  return async (path: string, method: string, body?: Json, safe = method !== 'POST'): Promise<Json> => {
    for (let i = 0; ; i++) {
      await wait(env.pause ?? 340); // Notion przyjmuje średnio 3 zapytania na sekundę
      const res = await fetch(`${API}${path}`, {
        method, headers: { Authorization: `Bearer ${env.token}`, 'Notion-Version': '2025-09-03', 'Content-Type': 'application/json' }, body: body && JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({})) as Json;
      if (res.ok) return data;
      const retry = res.status === 429 || res.status === 529 || (safe && res.status >= 500);
      if (!retry || i >= 4) throw new NotionError(res.status, String(data.message ?? data.code ?? ''));
      const seconds = Math.min(Number(res.headers.get('retry-after')) || 2 ** i, 30);
      await wait(env.pause === 0 ? 0 : seconds * 1000);
    }
  };
}

/** Zapisuje jeden wpis i zwraca numer strony w Notion (null po usunięciu). */
async function push(api: ReturnType<typeof notion>, source: string, item: Item): Promise<string | null> {
  // Strona bez zapamiętanego numeru mogła już powstać (przerwane połączenie), więc przed dodaniem szukamy jej po numerze z aplikacji.
  const find = async () => {
    const r = await api(`/data_sources/${source}/query`, 'POST', { filter: { property: ID, rich_text: { equals: item.id } }, page_size: 1 }, true);
    return (r.results as { id: string }[] | undefined)?.[0]?.id ?? null;
  };
  const gone = (e: unknown) => e instanceof NotionError && (e.status === 404 || (e.status === 400 && /archived|trash/i.test(e.message)));
  const page = item.strona ?? await find();
  if (item.usuniety || !item.dane) {
    if (page) await api(`/pages/${page}`, 'PATCH', { in_trash: true }).catch(e => { if (!gone(e)) throw e; });
    return null;
  }
  const save = async (properties: Json) => {
    // stronę skasowaną ręcznie w Notion zakładamy od nowa
    if (page && await api(`/pages/${page}`, 'PATCH', { properties }).then(() => true, e => { if (gone(e)) return false; throw e; })) return page;
    return (await api('/pages', 'POST', { parent: { type: 'data_source_id', data_source_id: source }, properties })).id as string;
  };
  if (item.rodzaj === 'pies') return save(dogProps(item.id, item.dane));
  const properties = stayProps(item.id, item.dane);
  try {
    return await save(properties);
  } catch (e) {
    // karta psa skasowana ręcznie w Notion: pobyt zapisujemy bez powiązania
    if (gone(e)) return save({ ...properties, 'Karta psa': { relation: [] } });
    throw e;
  }
}

// ---------- baza i wywołania ----------
export async function sync(env: Env, rpc: (name: string, body?: Json) => Promise<unknown>, sources: { psy: string; pobyty: string }): Promise<void> {
  const until = Date.now() + (env.limit ?? 110_000);
  const api = notion(env);
  let problem: string | null = null;
  try {
    if (!env.token) throw new Error('Brak sekretu NOTION_TOKEN');
    for (const source of [sources.psy, sources.pobyty]) {
      await api(`/data_sources/${source}`, 'GET').catch(e => {
        throw e instanceof NotionError && e.status === 404 ? new Error('Połączenie nie ma dostępu do strony w Notion') : e;
      });
    }
    do {
      const items = await rpc('notion_paczka') as Item[];
      for (const item of items) {
        if (Date.now() > until) break;
        const done = (strona: string | null, blad: string | null) =>
          rpc('notion_zapisane', { p_rodzaj: item.rodzaj, p_id: item.id, p_wersja: item.wersja, p_strona: strona, p_blad: blad });
        try {
          await done(await push(api, item.rodzaj === 'pies' ? sources.psy : sources.pobyty, item), null);
        } catch (e) {
          if (e instanceof NotionError && e.stop) throw e;
          await done(null, String((e as Error).message ?? e));
        }
      }
    } while (await rpc('notion_koniec', { p_przerwij: Date.now() > until }));
    return;
  } catch (e) {
    problem = String((e as Error).message ?? e);
    console.error(problem);
  }
  await rpc('notion_koniec', { p_blad: problem });
}

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export async function handle(req: Request, env: Env, later: (work: Promise<void>) => void): Promise<Response> {
  const rpc = async (name: string, body: Json = {}) => {
    const res = await fetch(`${env.url}/rest/v1/rpc/${name}`, {
      method: 'POST', headers: { apikey: env.secret, ...(env.secret.startsWith('ey') ? { Authorization: `Bearer ${env.secret}` } : {}), 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`Baza: ${res.status} ${await res.text()}`);
    const out = await res.text();
    return out ? JSON.parse(out) : null;
  };
  try {
    const start = await rpc('notion_start', { p_klucz: req.headers.get('x-klucz') ?? '' });
    if (start.stan === 'brak uprawnień') return reply({ blad: 'Brak uprawnień' }, 403);
    if (start.stan === 'ok') later(sync(env, rpc, start));
    return reply({ stan: start.stan });
  } catch (e) {
    console.error(e);
    return reply({ blad: 'Nie udało się wysłać' }, 500);
  }
}

if (typeof Deno !== 'undefined') {
  const secret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default ?? '';
  // odpowiedź idzie od razu, a wysyłanie trwa w tle
  Deno.serve((req: Request) => handle(req, { url: Deno.env.get('SUPABASE_URL'), secret, token: (Deno.env.get('NOTION_TOKEN') ?? '').trim() }, work => EdgeRuntime.waitUntil(work)));
}
