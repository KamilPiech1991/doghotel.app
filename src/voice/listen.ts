// Jedno „słuchanie” przeglądarki (Web Speech API), odporne na różnice między telefonami:
// - Safari na iPhonie często nie oznacza zdania jako ostateczne albo nigdy nie kończy słuchania,
// - Chrome na Androidzie powtarza coraz dłuższe fragmenty jako osobne wyniki i bywa, że oddaje pusty wynik.
// Zasada: to, co telefon usłyszał, nigdy nie ginie, a każde słuchanie kończy się wynikiem albo komunikatem.

export type RecognitionResult = { isFinal: boolean; length: number; [i: number]: { transcript: string } };
export type RecognitionEvent = { results: { length: number; [i: number]: RecognitionResult } };
export type Recognition = {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void; stop: () => void; abort: () => void;
};

/** Ile czekamy na pierwsze słowo, zanim uznamy, że telefon nie słyszy. */
export const FIRST_WORD_MS = 15_000;
/** Cisza po ostatnim słowie, po której kończymy sami (gdy przeglądarka tego nie zrobi). */
export const SILENCE_MS = 4_000;
/** Ile czekamy na zakończenie po dotknięciu „Gotowe”. */
export const STOP_MS = 1_500;

const same = (s: string) => s.toLocaleLowerCase('pl').replace(/\s+/g, ' ').trim();

/** Warianty całej wypowiedzi z wyników przeglądarki, najbardziej prawdopodobny pierwszy. Pusta lista = nic nie usłyszano. */
export function heardTexts(results: RecognitionEvent['results']): string[] {
  let parts: string[][] = [];
  for (let i = 0; i < results.length; i++) {
    const res = results[i];
    const alts = Array.from({ length: res.length }, (_, k) => res[k].transcript.trim()).filter(Boolean);
    if (!alts.length) continue;
    // Android: „Luna”, „Luna od”, „Luna od piątku” – kolejny wynik zawiera poprzednie
    const before = same(parts.map(p => p[0]).join(' '));
    if (before && `${same(alts[0])} `.startsWith(`${before} `)) parts = [alts];
    else parts.push(alts);
  }
  if (!parts.length) return [];
  const head = parts.slice(0, -1).map(p => p[0]).join(' ');
  return [...new Set(parts[parts.length - 1].map(a => `${head} ${a}`.trim()))];
}

export type ListenEvents = {
  /** tekst na bieżąco */
  onInterim: (text: string) => void;
  /** koniec: albo usłyszane warianty, albo kod błędu */
  onDone: (result: { texts: string[] } | { error: string }) => void;
};

/** Zaczyna słuchać. Musi być wywołane wprost z dotknięcia przycisku (wymóg iPhone'a). */
export function listen(r: Recognition, { onInterim, onDone }: ListenEvents) {
  let texts: string[] = [];
  let error = '';
  let done = false;
  let stopping = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const quiet = (f: () => void) => { try { f(); } catch { /* już zatrzymane */ } };
  const finish = (report = true) => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    r.onresult = r.onerror = r.onend = null;
    quiet(() => r.abort());
    if (report) onDone(texts.length ? { texts } : { error: error || 'no-speech' });
  };
  const endIn = (ms: number) => { clearTimeout(timer); timer = setTimeout(finish, ms); };
  const stop = () => { if (!done && !stopping) { stopping = true; endIn(STOP_MS); quiet(() => r.stop()); } };

  r.lang = 'pl-PL';
  r.interimResults = true;
  r.continuous = false;
  r.maxAlternatives = 5;
  r.onresult = e => {
    const now = heardTexts(e.results);
    if (!now.length || now[0] === texts[0]) { if (now.length) texts = now; return; }
    texts = now;
    onInterim(texts[0]);
    if (stopping) return;
    clearTimeout(timer);
    timer = setTimeout(stop, SILENCE_MS);
  };
  r.onerror = e => { error = e.error; finish(); };
  r.onend = () => finish();
  endIn(FIRST_WORD_MS);
  try { r.start(); } catch { error = 'start'; finish(); }

  return { stop, cancel: () => finish(false) };
}
