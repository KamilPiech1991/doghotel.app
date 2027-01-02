// Psotelgracja – zamiana nagrania na tekst (Supabase Edge Function o nazwie „glos”).
// Aplikacja przysyła krótkie nagranie, funkcja sprawdza, czy to ktoś z obsługi, i oddaje tekst. Nagrania nie zapisujemy.
// Funkcja sama sprawdza logowanie (is_staff), dlatego „Verify JWT” jest wyłączone.
// Sekret GROQ_API_KEY: klucz z console.groq.com. Plik nie ma żadnych zależności.

// deno-lint-ignore no-explicit-any
declare const Deno: any;

export type Env = { url: string; key: string };
type Segment = { text?: string; no_speech_prob?: number; avg_logprob?: number };

const MAX_BYTES = 5_000_000;
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

/** Podpowiedź pisowni: imiona psów z kartoteki. Bez dat, żeby nigdy nie udawała gotowego zdania. */
export const hint = (names: string) => {
  const clean = names.replace(/[^\p{L}\d ,'-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 300).replace(/,[^,]*$/, m => (names.length > 300 ? '' : m));
  return `Rezerwacja pobytu psa w hotelu.${clean ? ` Imiona psów: ${clean}.` : ''}`;
};

/** Bez fragmentów, w których nikt nie mówił – z ciszy i szumu model potrafi zmyślić zdanie. */
export const spoken = (r: { text?: string; segments?: Segment[] }) =>
  (r.segments?.length ? r.segments.filter(s => !((s.no_speech_prob ?? 0) > 0.6 && (s.avg_logprob ?? 0) < -0.7)).map(s => s.text ?? '').join('') : r.segments ? '' : r.text ?? '').trim();

const extension = (type: string) => (type.includes('webm') ? 'webm' : type.includes('ogg') ? 'ogg' : type.includes('wav') ? 'wav' : 'mp4');

export async function handle(req: Request, env: Env): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const staff = await fetch(`${env.url}/rest/v1/rpc/is_staff`, {
      method: 'POST', body: '{}',
      headers: { apikey: req.headers.get('apikey') ?? '', Authorization: req.headers.get('authorization') ?? '', 'Content-Type': 'application/json' },
    });
    if (!staff.ok || (await staff.json()) !== true) return reply({ blad: 'brak_uprawnien' }, 403);

    // samo pytanie, czy nagrywanie jest włączone
    if (!(req.headers.get('content-type') ?? '').includes('multipart/form-data')) return reply({ gotowe: !!env.key });
    if (!env.key) return reply({ blad: 'brak_klucza' });
    if (Number(req.headers.get('content-length') ?? 0) > MAX_BYTES + 10_000) return reply({ blad: 'za_dlugie' });

    const form = (await req.formData()) as unknown as { get: (name: string) => unknown };
    const sound = form.get('nagranie');
    if (!(sound instanceof Blob) || !sound.size) return reply({ tekst: '' });
    if (sound.size > MAX_BYTES) return reply({ blad: 'za_dlugie' });

    const body = new FormData();
    body.append('file', sound, `glos.${extension(sound.type)}`);
    body.append('model', 'whisper-large-v3');
    body.append('language', 'pl');
    body.append('temperature', '0');
    body.append('response_format', 'verbose_json');
    body.append('prompt', hint(String(form.get('imiona') ?? '')));
    const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${env.key}` }, body, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) {
      // treść błędu tylko w dzienniku funkcji
      console.error('Groq', res.status, (await res.text()).slice(0, 300));
      return reply({ blad: res.status === 401 || res.status === 403 ? 'zly_klucz' : res.status === 429 ? 'limit' : 'usluga' });
    }
    return reply({ tekst: spoken(await res.json()) });
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    return reply({ blad: 'usluga' });
  }
}

if (typeof Deno !== 'undefined') Deno.serve((req: Request) => handle(req, { url: Deno.env.get('SUPABASE_URL'), key: (Deno.env.get('GROQ_API_KEY') ?? '').trim() }));
