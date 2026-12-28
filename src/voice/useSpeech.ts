// Rozpoznawanie mowy w przeglądarce (Web Speech API) – po polsku.
// Chrome na Androidzie i Safari na iPhonie mają je wbudowane. Gdy brak – zostaje pole tekstowe
// (można dyktować mikrofonem z klawiatury telefonu).
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { listen, Recognition } from './listen';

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
  start: 'Nie udało się uruchomić mikrofonu. Spróbuj ponownie.',
};
/** Przeglądarka ma tę funkcję, ale w tym telefonie nie zadziała – ponawianie nic nie da. */
const hopeless = ['service-not-allowed', 'language-not-supported'];

/**
 * onFinal dostaje kilka wersji rozpoznanego tekstu (najbardziej prawdopodobna pierwsza),
 * żeby ekran mógł wybrać tę, w której rozpoznano psa i daty.
 */
export function useSpeech(onFinal: (alternatives: string[]) => void) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState('');
  const [supported, setSupported] = useState(() => !!getCtor());
  const session = useRef<ReturnType<typeof listen> | null>(null);
  const finalCb = useRef(onFinal);
  finalCb.current = onFinal;

  useEffect(() => () => session.current?.cancel(), []);

  const start = useCallback(() => {
    const Ctor = getCtor();
    if (!Ctor) return setSupported(false);
    session.current?.cancel();
    setError('');
    setInterim('');
    setListening(true);
    session.current = listen(new Ctor(), {
      onInterim: setInterim,
      onDone: res => {
        setListening(false);
        if ('texts' in res) finalCb.current(res.texts);
        else if (hopeless.includes(res.error)) setSupported(false);
        else setError(errorText[res.error] ?? `Błąd rozpoznawania mowy (${res.error}).`);
      },
    });
  }, []);

  const stop = useCallback(() => session.current?.stop(), []);

  return { listening, interim, error, start, stop, supported };
}
