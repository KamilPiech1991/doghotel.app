import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FIRST_WORD_MS, heardTexts, listen, Recognition, RecognitionEvent, SILENCE_MS, STOP_MS } from '../listen';

type R = [string | string[], boolean];
const results = (...rs: R[]): RecognitionEvent['results'] =>
  rs.map(([t, isFinal]) => Object.assign([t].flat().map(transcript => ({ transcript })), { isFinal }));

const say = 'Luna od piątku do niedzieli';

describe('wyniki przeglądarki → tekst', () => {
  it('zdanie nieoznaczone jako ostateczne też się liczy (iPhone)', () => expect(heardTexts(results([say, false]))).toEqual([say]));
  it('ostateczny początek i dalszy ciąg w trakcie', () => expect(heardTexts(results(['Luna', true], ['od piątku', false]))).toEqual(['Luna od piątku']));
  it('coraz dłuższe powtórki nie dublują imienia (Android)', () =>
    expect(heardTexts(results(['Burek', true], ['Burek od', true], ['Burek od jutra do niedzieli', true]))).toEqual(['Burek od jutra do niedzieli']));
  it('imię będące początkiem innego słowa nie jest powtórką', () => expect(heardTexts(results(['Max', true], ['Maxi od jutra', true]))).toEqual(['Max Maxi od jutra']));
  it('warianty ostatniego fragmentu', () => expect(heardTexts(results(['dodaj', true], [['Luna', 'Lunę'], true]))).toEqual(['dodaj Luna', 'dodaj Lunę']));
  it('puste wyniki to nic', () => expect(heardTexts(results(['', true], [' ', false]))).toEqual([]));
});

describe('słuchanie zawsze się kończy', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  const setup = (over: Partial<Recognition> = {}) => {
    const r = { start: vi.fn(), stop: vi.fn(), abort: vi.fn(), ...over } as unknown as Recognition;
    const onDone = vi.fn();
    const s = listen(r, { onInterim: () => {}, onDone });
    return { r, onDone, s };
  };

  it('koniec bez wyniku ostatecznego oddaje to, co usłyszano', () => {
    const { r, onDone } = setup();
    r.onresult!({ results: results([say, false]) });
    r.onend!();
    expect(onDone.mock.calls).toEqual([[{ texts: [say] }]]);
  });

  it('cisza mówi, że nic nie słychać', () => {
    const { r, onDone } = setup();
    r.onend!();
    expect(onDone).toHaveBeenCalledWith({ error: 'no-speech' });
  });

  it('przeglądarka, która w ogóle nie odpowiada', () => {
    const { onDone } = setup();
    vi.advanceTimersByTime(FIRST_WORD_MS);
    expect(onDone).toHaveBeenCalledWith({ error: 'no-speech' });
  });

  it('przeglądarka, która nie kończy sama ani po „Gotowe”', () => {
    const a = setup();
    a.r.onresult!({ results: results([say, false]) });
    vi.advanceTimersByTime(SILENCE_MS + STOP_MS);
    expect(a.r.stop).toHaveBeenCalled();
    expect(a.onDone.mock.calls).toEqual([[{ texts: [say] }]]);

    const b = setup();
    b.r.onresult!({ results: results([say, false]) });
    b.s.stop();
    vi.advanceTimersByTime(STOP_MS);
    expect(b.onDone).toHaveBeenCalledWith({ texts: [say] });
  });

  it('po „Gotowe” czeka jeszcze na dokładniejszy wynik', () => {
    const { r, onDone, s } = setup();
    r.onresult!({ results: results(['Luna od', false]) });
    s.stop();
    r.onresult!({ results: results([say, true]) });
    r.onend!();
    expect(onDone.mock.calls).toEqual([[{ texts: [say] }]]);
  });

  it('błąd po usłyszeniu zdania nie kasuje zdania, a bez zdania trafia do ekranu', () => {
    const a = setup();
    a.r.onresult!({ results: results([say, false]) });
    a.r.onerror!({ error: 'network' });
    expect(a.onDone).toHaveBeenCalledWith({ texts: [say] });
    const b = setup();
    b.r.onerror!({ error: 'not-allowed' });
    expect(b.onDone.mock.calls).toEqual([[{ error: 'not-allowed' }]]);
  });

  it('nieudany start i wyjście z ekranu', () => {
    expect(setup({ start: () => { throw new Error(); } }).onDone).toHaveBeenCalledWith({ error: 'start' });
    const { s, onDone } = setup();
    s.cancel();
    vi.advanceTimersByTime(FIRST_WORD_MS);
    expect(onDone).not.toHaveBeenCalled();
  });
});
