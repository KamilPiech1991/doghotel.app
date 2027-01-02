// Mowa → tekst po polsku. Najpierw nagranie rozpoznawane na serwerze (record.ts, transcribe.ts).
// Gdy serwer nie ma klucza – dyktowanie wbudowane w przeglądarkę, a gdy i tego brak – pole tekstowe
// (można dyktować mikrofonem z klawiatury telefonu).
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { listen, Recognition } from './listen';
import { canRecord, record } from './record';
import { recordingReady, transcribe } from './transcribe';

const getCtor = (): (new () => Recognition) | null => {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

const errorText: Record<string, string> = {
  'not-allowed': 'Telefon nie pozwala tej stronie używać mikrofonu. Zezwól na mikrofon w ustawieniach przeglądarki albo dotknij „Wolę napisać”.',
  'no-speech': 'Nic nie usłyszałem. Dotknij mikrofonu i powiedz jeszcze raz, trochę głośniej.',
  'audio-capture': 'Nie znaleziono mikrofonu.',
  network: 'Rozpoznawanie mowy potrzebuje internetu. Sprawdź połączenie.',
  aborted: 'Słuchanie zostało przerwane. Dotknij mikrofonu i powiedz jeszcze raz.',
  limit: 'Za dużo nagrań naraz. Odczekaj minutę i powiedz jeszcze raz.',
  usluga: 'Rozpoznawanie mowy chwilowo nie działa. Spróbuj jeszcze raz albo dotknij „Wolę napisać”.',
  za_dlugie: 'Nagranie jest za długie. Powiedz krócej: imię psa i termin.',
  start: 'Nie udało się uruchomić mikrofonu. Spróbuj ponownie.',
};
/** Przeglądarka ma tę funkcję, ale w tym telefonie nie zadziała – ponawianie nic nie da. */
const hopeless = ['service-not-allowed', 'language-not-supported'];

/**
 * onFinal dostaje kilka wersji rozpoznanego tekstu (najbardziej prawdopodobna pierwsza),
 * żeby ekran mógł wybrać tę, w której rozpoznano psa i daty.
 */
export function useSpeech(onFinal: (alternatives: string[]) => void, names: string[] = []) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState('');
  // nagranie poszło na serwer i czekamy na tekst
  const [busy, setBusy] = useState(false);
  const [level, setLevel] = useState(0);
  // mikrofon już zbiera dźwięk (wcześniej powiedziane słowa by przepadły)
  const [ready, setReady] = useState(false);
  // null = jeszcze nie wiadomo; wtedy próbujemy nagrywać
  const [server, setServer] = useState<boolean | null>(() => (canRecord() ? null : false));
  const [deaf, setDeaf] = useState(() => !getCtor());
  const supported = server !== false || !deaf;
  const session = useRef<{ stop: () => void; cancel: () => void } | null>(null);
  const alive = useRef(true);
  const namesRef = useRef(names);
  namesRef.current = names;
  const finalCb = useRef(onFinal);
  finalCb.current = onFinal;

  useEffect(() => {
    alive.current = true;
    if (canRecord()) recordingReady().then(ok => { if (ok !== null && alive.current) setServer(ok); });
    return () => { alive.current = false; session.current?.cancel(); };
  }, []);

  const startRecording = useCallback(() => {
    session.current?.cancel();
    setError('');
    setInterim('');
    setLevel(0);
    setReady(false);
    setListening(true);
    session.current = record({
      onReady: () => setReady(true),
      onLevel: setLevel,
      onDone: async res => {
        setListening(false);
        setLevel(0);
        if ('error' in res) return setError(errorText[res.error] ?? errorText.start);
        setBusy(true);
        const out = await transcribe(res.sound, namesRef.current).catch(() => ({ error: 'network' }));
        if (!alive.current) return;
        setBusy(false);
        if ('text' in out) return finalCb.current([out.text]);
        if (out.error === 'brak_klucza' || out.error === 'zly_klucz') {
          setServer(false);
          return setError('Nagrywanie nie jest jeszcze włączone. Dotknij mikrofonu i powiedz jeszcze raz.');
        }
        setError(errorText[out.error] ?? errorText.usluga);
      },
    });
  }, []);

  const startBrowser = useCallback(() => {
    const Ctor = getCtor();
    if (!Ctor) return setDeaf(true);
    session.current?.cancel();
    setError('');
    setInterim('');
    setReady(true);
    setListening(true);
    session.current = listen(new Ctor(), {
      onInterim: setInterim,
      onDone: res => {
        setListening(false);
        if ('texts' in res) finalCb.current(res.texts);
        else if (hopeless.includes(res.error)) setDeaf(true);
        else setError(errorText[res.error] ?? `Błąd rozpoznawania mowy (${res.error}).`);
      },
    });
  }, []);

  const stop = useCallback(() => session.current?.stop(), []);

  const start = server === false ? startBrowser : startRecording;

  return { listening, ready, busy, level, interim, error, start, stop, supported };
}
