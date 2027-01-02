// Psotelgracja – wysyłanie powiadomień push (Supabase Edge Function o nazwie „powiadomienia”).
// Supabase: Edge Functions → Deploy a new function → Via Editor → nazwa „powiadomienia” → wklej całość → Deploy.
// Potem w ustawieniach funkcji wyłącz „Verify JWT”: funkcja sama sprawdza, kto ją wywołuje.
//
// Akcje: „klucz” i „proba” – tylko dla zalogowanego personelu; „dzien” i „zmiana” – tylko dla bazy (z jej kluczem).
// Plik nie ma żadnych zależności. Szyfrowanie według RFC 8291 (aes128gcm), podpis VAPID według RFC 8292.

// deno-lint-ignore no-explicit-any
declare const Deno: any;

type Bytes = Uint8Array<ArrayBuffer>;
type Sub = { endpoint: string; p256dh: string; auth: string };
type Keys = { publicKey: string; privateKey: string };
type Event = { id: string; rodzaj: 'przyjazd' | 'odjazd'; psy: string[]; boks: number; godzina: string };
type Message = { title: string; body: string; tag: string; strona?: string };

const APP = 'https://kamilpiech1991.github.io/doghotel.app/';
const utf8 = (s: string): Bytes => new TextEncoder().encode(s) as Bytes;
export const b64 = (b: ArrayBuffer | Bytes) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64 = (s: string): Bytes => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const join = (...parts: Bytes[]): Bytes => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((at, p) => { out.set(p, at); return at + p.length; }, 0);
  return out;
};

// ---------- treść ----------
export function pushMessages(events: Event[], day: string): Message[] {
  const names = (psy: string[]) => psy.join(', ').replace(/, ([^,]*)$/, ' i $1');
  if (events.length > 6) {
    const a = events.filter(e => e.rodzaj === 'przyjazd').length;
    return [{ title: `Dziś przyjazdy: ${a}, odjazdy: ${events.length - a}`, body: events.map(e => `${e.godzina} ${names(e.psy)}`).join(', '), tag: `${day}:razem` }];
  }
  return events.map(e => ({
    title: `Dziś ${e.rodzaj === 'przyjazd' ? 'przyjeżdża' : 'wyjeżdża'}${e.psy.length > 1 ? 'ją' : ''} ${names(e.psy)}`,
    body: `o ${e.godzina}, boks ${e.boks}`,
    tag: `${day}:${e.rodzaj}:${e.id}`,
  }));
}

// ---------- szyfrowanie ----------
const hkdf = async (salt: Bytes, ikm: Bytes, info: Bytes, length: number): Promise<Bytes> =>
  new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), length * 8));

const EC = { name: 'ECDH', namedCurve: 'P-256' };

export async function encrypt(sub: Sub, text: string, fixed?: { pair: CryptoKeyPair; salt: Bytes }): Promise<Bytes> {
  const ua = unb64(sub.p256dh);
  const pair = fixed?.pair ?? await crypto.subtle.generateKey(EC, true, ['deriveBits']) as CryptoKeyPair;
  const salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const own = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', ua, EC, false, []) }, pair.privateKey, 256));
  const ikm = await hkdf(unb64(sub.auth), shared, join(utf8('WebPush: info\0'), ua, own), 32);
  const key = await crypto.subtle.importKey('raw', await hkdf(salt, ikm, utf8('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
  const iv = await hkdf(salt, ikm, utf8('Content-Encoding: nonce\0'), 12);
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, join(utf8(text), new Uint8Array([2]))));
  return join(salt, new Uint8Array([0, 0, 16, 0, own.length]), own, data);
}

// ---------- podpis serwera ----------
export async function newKeys(): Promise<Keys> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  return { publicKey: b64(await crypto.subtle.exportKey('raw', pair.publicKey)), privateKey: (await crypto.subtle.exportKey('jwk', pair.privateKey)).d! };
}

export async function vapid(endpoint: string, keys: Keys, now = Date.now()): Promise<string> {
  const pub = unb64(keys.publicKey);
  const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: b64(pub.slice(1, 33)), y: b64(pub.slice(33)), d: keys.privateKey }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const body = `${b64(utf8(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))}.${b64(utf8(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: APP })))}`;
  return `vapid t=${body}.${b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, utf8(body)))}, k=${keys.publicKey}`;
}

async function send(sub: Sub, m: Message, keys: Keys): Promise<number> {
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: { Authorization: await vapid(sub.endpoint, keys), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '36000', Urgency: 'high' },
    body: await encrypt(sub, JSON.stringify(m)),
  });
  await res.body?.cancel();
  return res.status;
}

// ---------- baza i wywołania ----------
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

export async function handle(req: Request, env: { url: string; secret: string }): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  const rest = async (path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}) => {
    const auth: Record<string, string> = init.headers ?? { apikey: env.secret, ...(env.secret.startsWith('ey') ? { Authorization: `Bearer ${env.secret}` } : {}) };
    const res = await fetch(`${env.url}/rest/v1/${path}`, { method: init.method ?? 'GET', headers: { ...auth, 'Content-Type': 'application/json' }, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
    if (!res.ok) throw new Error(`Baza: ${res.status} ${await res.text()}`);
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  };
  const rpc = (name: string, body: unknown = {}) => rest(`rpc/${name}`, { method: 'POST', body });

  try {
    const { akcja, wiadomosc } = await req.json().catch(() => ({ akcja: '' }));
    const config = await rpc('push_config_get');
    let user = '';

    if (akcja === 'dzien' || akcja === 'zmiana') {
      if (!config?.cron_key || req.headers.get('x-klucz') !== config.cron_key) return reply({ blad: 'Brak uprawnień' }, 403);
    } else {
      const headers = { apikey: req.headers.get('apikey') ?? '', Authorization: req.headers.get('authorization') ?? '' };
      user = await rest('rpc/push_staff_email', { method: 'POST', body: {}, headers }).catch(() => null) ?? '';
      if (!user) return reply({ blad: 'Brak uprawnień' }, 403);
    }

    let keys: Keys = { publicKey: config?.public_key, privateKey: config?.private_key };
    if (!keys.publicKey) {
      const made = await newKeys();
      const saved = await rpc('push_config_keys', { p_public: made.publicKey, p_private: made.privateKey });
      keys = { publicKey: saved.public_key, privateKey: saved.private_key };
    }
    if (akcja === 'klucz') return reply({ klucz: keys.publicKey });

    let messages: Message[];
    let subs: Sub[];
    if (akcja === 'proba') {
      messages = [{ title: 'Próbne powiadomienie', body: 'Działa. Tak będą wyglądały przyjazdy i odjazdy.', tag: 'proba' }];
      subs = await rpc('push_list', { p_email: user });
    } else if (akcja === 'dzien') {
      const day = await rpc('push_day');
      messages = pushMessages(day.zdarzenia, day.dzien);
      subs = messages.length ? await rpc('push_list') : [];
    } else if (akcja === 'zmiana' && typeof wiadomosc?.title === 'string') {
      messages = [wiadomosc];
      subs = await rpc('push_list');
    } else return reply({ blad: 'Nieznana akcja' }, 400);

    let wyslano = 0;
    await Promise.all(subs.map(async sub => {
      for (const m of messages) {
        const status = await send(sub, m, keys).catch(() => 0);
        if (status >= 200 && status < 300) wyslano++;
        // urządzenie wycofało zgodę albo odinstalowało aplikację
        if (status === 404 || status === 410) { await rpc('push_forget', { p_endpoint: sub.endpoint }); break; }
      }
    }));
    return reply({ wyslano, urzadzenia: subs.length });
  } catch (e) {
    console.error(e);
    return reply({ blad: 'Nie udało się wysłać' }, 500);
  }
}

if (typeof Deno !== 'undefined') {
  const secret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default ?? '';
  Deno.serve((req: Request) => handle(req, { url: Deno.env.get('SUPABASE_URL'), secret }));
}
