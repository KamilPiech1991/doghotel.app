import { afterEach, describe, expect, it, vi } from 'vitest';
import { handle, hint, spoken } from '../functions/glos/index';

const env = { url: 'https://baza.test', key: 'klucz' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const recording = (size = 10) => {
  const form = new FormData();
  form.append('nagranie', new Blob([new Uint8Array(size)], { type: 'audio/mp4' }));
  form.append('imiona', 'Felek, Bubuś');
  return new Request('https://f.test', { method: 'POST', body: form, headers: { authorization: 'Bearer x', apikey: 'a' } });
};
const setup = (staff: Response, groq?: Response) => {
  const f = vi.fn(async (url: string, _init: RequestInit) => (url.includes('is_staff') ? staff : groq!));
  vi.stubGlobal('fetch', f);
  return f;
};

describe('funkcja „glos”', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('obca osoba nic nie wyśle', async () => {
    for (const r of [json(false), json({ message: 'JWT' }, 401)]) {
      const f = setup(r);
      expect((await handle(recording(), env)).status).toBe(403);
      expect(f).toHaveBeenCalledTimes(1);
    }
  });

  it('mówi, czy nagrywanie jest włączone', async () => {
    const ask = () => new Request('https://f.test', { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } });
    setup(json(true));
    expect(await (await handle(ask(), env)).json()).toEqual({ gotowe: true });
    setup(json(true));
    expect(await (await handle(ask(), { ...env, key: '' })).json()).toEqual({ gotowe: false });
  });

  it('wysyła nagranie po polsku z imionami psów i oddaje tekst', async () => {
    const f = setup(json(true), json({ text: ' Felek od jutra.', segments: [{ text: ' Felek od jutra.', no_speech_prob: 0.01, avg_logprob: -0.1 }] }));
    expect(await (await handle(recording(), env)).json()).toEqual({ tekst: 'Felek od jutra.' });
    const sent = f.mock.calls[1][1].body as FormData;
    expect([sent.get('language'), (sent.get('file') as File).name]).toEqual(['pl', 'glos.mp4']);
    expect(sent.get('prompt')).toContain('Felek, Bubuś');
  });

  it('błędy usługi mają zrozumiałe kody, bez szczegółów', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const [status, blad] of [[401, 'zly_klucz'], [429, 'limit'], [500, 'usluga']] as const) {
      setup(json(true), json({ error: 'tajne' }, status));
      expect(await (await handle(recording(), env)).json()).toEqual({ blad });
    }
  });

  it('zmyślone zdanie z ciszy odpada', () => {
    expect(spoken({ text: 'Napisy', segments: [{ text: 'Napisy', no_speech_prob: 0.9, avg_logprob: -1.1 }] })).toBe('');
    expect(spoken({ text: 'x', segments: [] })).toBe('');
  });

  it('długa lista imion jest ucinana na całym imieniu', () => {
    const h = hint(Array(100).fill('Burek').join(', '));
    expect(h.length).toBeLessThan(360);
    expect(h).toMatch(/Burek\.$/);
  });
});
