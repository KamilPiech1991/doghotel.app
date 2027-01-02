import { describe, expect, it } from 'vitest';
import { MAX_MS, QUIET_MS, silenceDetector, WAIT_MS } from '../record';

/** Kiedy nagranie samo się skończy dla głośności zależnej od czasu. */
const endAt = (rms: (ms: number) => number) => {
  const check = silenceDetector();
  for (let ms = 0; ; ms += 80) if (check(rms(ms), ms).end) return ms;
};

describe('koniec nagrania', () => {
  const sentence = (noise: number, voice: number) => (ms: number) => (ms > 1000 && ms < 4000 && !(ms > 2000 && ms < 3000) ? voice : noise);
  it('kończy po ciszy za zdaniem, a krótka przerwa w zdaniu nie przeszkadza', () => {
    for (const [noise, voice] of [[0.002, 0.08], [0.02, 0.12], [0, 0.03]]) {
      const end = endAt(sentence(noise, voice));
      expect(end).toBeGreaterThan(4000 + QUIET_MS - 200);
      expect(end).toBeLessThan(4000 + QUIET_MS + 700);
    }
  });
  it('mowa od pierwszej chwili też się liczy', () => {
    const end = endAt(ms => (ms < 2500 ? (ms % 400 < 320 ? 0.1 : 0.01) : 0.003));
    expect(end).toBeGreaterThan(4000);
    expect(end).toBeLessThan(6000);
  });
  it('sama cisza i ciągły hałas też mają koniec', () => {
    expect(endAt(() => 0.002)).toBeLessThanOrEqual(WAIT_MS + 80);
    expect(endAt(ms => 0.01 + (ms % 300) / 1500)).toBeLessThanOrEqual(MAX_MS + 80);
  });
});
