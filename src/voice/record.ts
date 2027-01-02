// Nagranie jednej wypowiedzi. Kończy się samo, gdy zapadnie cisza, po dotknięciu „Gotowe” albo po 30 sekundach.
// Dyktowanie wbudowane w Safari bywa głuche w aplikacji z ekranu początkowego, a zwykłe nagrywanie działa.

/** Cisza po wypowiedzi, po której kończymy. */
export const QUIET_MS = 2_000;
/** Tyle czekamy, aż ktoś się odezwie. */
export const WAIT_MS = 12_000;
export const MAX_MS = 30_000;

/** Rozpoznaje z głośności, czy ktoś mówi, i kiedy skończył. Próg dopasowuje się do szumu w tle. */
export function silenceDetector() {
  let floor = 0.02;
  let smooth = 0;
  let voiced = 0;
  let last = 0;
  let prev = 0;
  return (rms: number, ms: number): { end: boolean; speaking: boolean } => {
    const dt = Math.max(0, ms - prev);
    prev = ms;
    smooth = smooth ? smooth * 0.6 + rms * 0.4 : rms;
    floor = Math.min(floor * (1 + dt / 20_000), rms);
    const speaking = smooth > Math.max(0.012, floor * 2.5);
    if (speaking) { voiced += dt; last = ms; }
    return { speaking, end: ms >= MAX_MS || (voiced > 250 ? ms - last >= QUIET_MS : ms >= WAIT_MS) };
  };
}

const mimes = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'];

export const canRecord = () =>
  typeof window !== 'undefined' && typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

const errorCode = (e: unknown) => {
  const name = (e as { name?: string } | null)?.name;
  return name === 'NotAllowedError' || name === 'SecurityError' ? 'not-allowed' : name === 'NotFoundError' ? 'audio-capture' : 'start';
};

export type RecordEvents = {
  /** mikrofon już nagrywa */
  onReady: () => void;
  /** głośność 0–1, żeby było widać, że telefon słyszy */
  onLevel: (level: number) => void;
  onDone: (result: { sound: Blob } | { error: string }) => void;
};

/** Zaczyna nagrywać. Musi być wywołane wprost z dotknięcia przycisku (wymóg iPhone'a). */
export function record({ onReady, onLevel, onDone }: RecordEvents) {
  let done = false;
  let stopAsked = false;
  let stream: MediaStream | undefined;
  let recorder: MediaRecorder | undefined;
  let tick: ReturnType<typeof setInterval> | undefined;
  let limit: ReturnType<typeof setTimeout> | undefined;
  const chunks: Blob[] = [];
  // tylko do mierzenia głośności; bez tego nagrywanie też działa
  let audio: AudioContext | undefined;
  try { audio = new AudioContext(); audio.resume().catch(() => {}); } catch { /* brak pomiaru */ }

  const finish = (result?: { sound: Blob } | { error: string }) => {
    if (done) return;
    done = true;
    clearInterval(tick);
    clearTimeout(limit);
    try { if (recorder && recorder.state !== 'inactive') recorder.stop(); } catch { /* już zatrzymane */ }
    stream?.getTracks().forEach(t => t.stop());
    audio?.close().catch(() => {});
    if (result) onDone(result);
  };
  const deliver = () => {
    const sound = new Blob(chunks, { type: recorder?.mimeType || chunks[0]?.type || 'audio/mp4' });
    finish(sound.size ? { sound } : { error: 'no-speech' });
  };
  const stop = () => {
    if (done || stopAsked) return;
    stopAsked = true;
    clearInterval(tick);
    clearTimeout(limit);
    if (!recorder) return; // jeszcze czekamy na zgodę na mikrofon
    limit = setTimeout(deliver, 2_000);
    try { recorder.stop(); } catch { deliver(); }
  };

  (async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      if (done) return stream.getTracks().forEach(t => t.stop());
      if (stopAsked) return finish({ error: 'aborted' });
      const mimeType = mimes.find(m => MediaRecorder.isTypeSupported(m));
      recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 64_000 });
      recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      recorder.onstop = deliver;
      recorder.onerror = () => finish({ error: 'start' });
      recorder.start();
      onReady();
      limit = setTimeout(stop, MAX_MS);
      if (!audio) return;
      const meter = audio.createAnalyser();
      meter.fftSize = 1024;
      audio.createMediaStreamSource(stream).connect(meter);
      const wave = new Float32Array(meter.fftSize);
      const check = silenceDetector();
      const t0 = Date.now();
      tick = setInterval(() => {
        // uśpiony pomiar pokazuje samą ciszę – wtedy kończy „Gotowe” albo limit czasu
        if (audio!.state !== 'running') return;
        meter.getFloatTimeDomainData(wave);
        const rms = Math.sqrt(wave.reduce((a, v) => a + v * v, 0) / wave.length);
        onLevel(Math.min(1, rms * 8));
        if (check(rms, Date.now() - t0).end) stop();
      }, 80);
    } catch (e) {
      finish({ error: errorCode(e) });
    }
  })();

  return { stop, cancel: () => finish() };
}
