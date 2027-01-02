// Powiadomienia na telefon i komputer z przyjazdami i odjazdami danego dnia.
// Z podłączoną wysyłką w bazie (supabase/powiadomienia.sql + funkcja) przychodzą codziennie rano, także przy zamkniętej aplikacji.
// Bez niej aplikacja pokazuje je sama, gdy ktoś ją danego dnia otworzy.
import { useEffect, useSyncExternalStore, useState } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { supabase } from './backend/supabase';
import { pushEvents, pushMessages, PushMessage } from './lib/pushText';
import { useNotices } from './notices';
import { useStore } from './store';
import { confirm, notify } from './ui/dialog';
import { Button, H2, Note, Panel } from './ui/components';
import { useWide } from './ui/hooks';
import { baseUrl } from './ui/web';
import { today } from './lib/dates';

const MODE_KEY = 'psotelgracja-push';
const SHOWN_KEY = 'psotelgracja-push-dzien';
const ASKED_KEY = 'psotelgracja-push-pytanie';
/** off – wyłączone, local – tylko po otwarciu aplikacji, server – wysyłane codziennie rano */
type Mode = 'off' | 'local' | 'server';

const web = Platform.OS === 'web' && typeof window !== 'undefined';
const supported = web && 'Notification' in window && 'serviceWorker' in navigator;
const iphone = web && /iPhone|iPad|iPod/.test(navigator.userAgent);

let mode: Mode | null = null;
const listeners = new Set<() => void>();
const setMode = (m: Mode, store = true) => {
  mode = m;
  listeners.forEach(f => f());
  if (store) AsyncStorage.setItem(MODE_KEY, m).catch(() => {});
};
if (web) AsyncStorage.getItem(MODE_KEY).then(v => setMode(supported && Notification.permission === 'granted' && (v === 'local' || v === 'server') ? v : 'off', false)).catch(() => setMode('off', false));
const useMode = () => useSyncExternalStore(f => { listeners.add(f); return () => { listeners.delete(f); }; }, () => mode, () => null);

const register = async () => {
  await navigator.serviceWorker.register(`${baseUrl}/sw.js`, { scope: `${baseUrl}/` });
  return navigator.serviceWorker.ready;
};

const bytes = (b64url: string) => {
  const raw = atob(b64url.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
};
const same = (a: ArrayBuffer | null | undefined, b: Uint8Array) => !!a && a.byteLength === b.length && new Uint8Array(a).every((x, i) => x === b[i]);

/** Zapisuje to urządzenie w bazie. false = wysyłka w bazie nie jest jeszcze podłączona. */
async function connectServer(reg: ServiceWorkerRegistration): Promise<boolean> {
  if (!supabase || !('pushManager' in reg)) return false;
  const { data, error } = await supabase.functions.invoke('powiadomienia', { body: { akcja: 'klucz' } });
  const key = !error && typeof data?.klucz === 'string' ? bytes(data.klucz) : null;
  if (!key) return false;
  let sub = await reg.pushManager.getSubscription();
  // po zmianie klucza w bazie stara zgoda już nie działa
  if (sub && !same(sub.options.applicationServerKey, key)) { await sub.unsubscribe(); sub = null; }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const json = sub.toJSON();
  const res = await supabase.rpc('push_save', { p_endpoint: sub.endpoint, p_p256dh: json.keys?.p256dh, p_auth: json.keys?.auth });
  return !res.error;
}

const show = (reg: ServiceWorkerRegistration, m: PushMessage) =>
  reg.showNotification(m.title, { body: m.body, tag: m.tag, requireInteraction: true, icon: `${baseUrl}/icon-192.png`, badge: `${baseUrl}/badge-96.png`, lang: 'pl' });

const BLOCKED = iphone
  ? 'W iPhonie otwórz: Ustawienia, potem Powiadomienia, znajdź Psotelgrację i włącz „Zezwalaj na powiadomienia”.'
  : 'Wejdź w ustawienia przeglądarki, znajdź tę stronę i zezwól na powiadomienia.';

/** Pyta o zgodę (musi być wywołane od razu po dotknięciu przycisku) i zapisuje urządzenie. */
async function turnOn() {
  const answer = await Notification.requestPermission();
  if (answer !== 'granted') return notify('Powiadomienia są zablokowane', BLOCKED);
  const reg = await register();
  const server = await connectServer(reg).catch(() => false);
  setMode(server ? 'server' : 'local');
  await show(reg, { title: 'Powiadomienia są włączone', body: 'Tu pojawią się przyjazdy i odjazdy psów.', tag: 'proba' });
}

/** Prośba po zalogowaniu na telefonie, najwyżej raz dziennie. Nie wraca, gdy ktoś sam wyłączył powiadomienia. */
async function askOnce() {
  if ((await AsyncStorage.getItem(MODE_KEY)) === 'off' || (await AsyncStorage.getItem(ASKED_KEY)) === today()) return;
  if (!supported && !iphone) return;
  await AsyncStorage.setItem(ASKED_KEY, today());
  if (!supported) {
    await notify('Włącz powiadomienia', 'Najpierw dodaj aplikację do ekranu początkowego: dotknij Udostępnij, potem „Do ekranu początkowego”. Otwórz ją z nowej ikony i zaloguj się.');
  } else if (Notification.permission === 'denied') {
    await notify('Powiadomienia są zablokowane', BLOCKED);
  } else if (await confirm('Włącz powiadomienia', 'Telefon pokaże codziennie o 8:00, które psy przyjeżdżają i wyjeżdżają, oraz od razu każdą zmianę w pobycie. Gdy telefon zapyta o zgodę, wybierz „Zezwól”.', 'Włącz powiadomienia', false, 'Nie teraz')) {
    await turnOn().catch(() => notify('Nie udało się', 'Sprawdź internet i spróbuj ponownie na liście powiadomień (ikona dzwonka).'));
  }
}

/** Działa w tle aplikacji: odnawia zgodę, reaguje na kliknięcie powiadomienia, a bez wysyłki z bazy samo pokazuje dzień. */
export function PushHost() {
  const { db, mode: data } = useStore();
  const n = useNotices();
  const m = useMode();
  const wide = useWide();

  useEffect(() => {
    if (m === 'off' && data === 'remote' && !wide) askOnce().catch(() => {});
  }, [m, data, wide]);

  useEffect(() => {
    if (!supported) return;
    const onMessage = (e: MessageEvent) => { if (e.data?.psotel === 'powiadomienia') router.push(`/${e.data.strona ?? 'powiadomienia'}` as '/'); };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    if (!m || m === 'off') return;
    // odnowienie przy każdym starcie: przeglądarka mogła zmienić adres, a wysyłkę mogli w międzyczasie podłączyć
    register().then(connectServer).then(ok => { if (ok && mode === 'local') setMode('server'); }).catch(() => {});
  }, [m]);

  const messages = pushMessages(pushEvents(db, n.all), n.day);
  useEffect(() => {
    if (m !== 'local' || !messages.length) return;
    (async () => {
      if ((await AsyncStorage.getItem(SHOWN_KEY)) === n.day) return;
      await AsyncStorage.setItem(SHOWN_KEY, n.day);
      const reg = await register();
      for (const x of messages) await show(reg, x);
    })().catch(() => {});
  }, [m, n.day, messages.length]);

  return null;
}

/** Włączanie powiadomień: w Ustawieniach zawsze, a na liście powiadomień tylko dopóki są wyłączone. */
export function PushCard({ settings }: { settings?: boolean }) {
  const m = useMode();
  const [busy, setBusy] = useState(false);
  if (!web || (!settings && m !== 'off')) return null;

  const run = (f: () => Promise<unknown>) => async () => {
    setBusy(true);
    try { await f(); } catch { notify('Nie udało się', 'Sprawdź internet i spróbuj ponownie.'); }
    setBusy(false);
  };

  const enable = run(turnOn);

  const disable = run(async () => {
    const reg = await navigator.serviceWorker.getRegistration(`${baseUrl}/`);
    const sub = await reg?.pushManager?.getSubscription();
    if (sub) {
      await supabase?.rpc('push_remove', { p_endpoint: sub.endpoint });
      await sub.unsubscribe();
    }
    setMode('off');
  });

  const test = run(async () => {
    const { data, error } = await supabase!.functions.invoke('powiadomienia', { body: { akcja: 'proba' } });
    if (error || !data?.wyslano) notify('Próba się nie udała', 'Wyłącz i włącz powiadomienia, a potem spróbuj jeszcze raz.');
    else notify('Wysłano', 'Powiadomienie powinno pojawić się za chwilę.');
  });

  const body = () => {
    if (!supported) return <Note>{iphone ? 'Na iPhonie najpierw dodaj aplikację do ekranu początkowego: Udostępnij, potem „Do ekranu początkowego”. Otwórz ją z nowej ikony i wróć tutaj.' : 'Ta przeglądarka nie obsługuje powiadomień. Użyj Chrome.'}</Note>;
    if (m === 'server') return (
      <>
        <Note>Włączone. Codziennie o 8:00 to urządzenie pokaże przyjazdy i odjazdy z danego dnia, a zmiany w pobytach od razu.</Note>
        <Button title="Wyślij próbne powiadomienie" kind="secondary" disabled={busy} onPress={test} />
        <Button title="Wyłącz powiadomienia" kind="quiet" disabled={busy} onPress={disable} />
      </>
    );
    if (m === 'local') return (
      <>
        <Note>Włączone, ale na razie pojawiają się dopiero po otwarciu aplikacji. Aby przychodziły same o 8:00, trzeba raz podłączyć wysyłkę według instrukcji „Powiadomienia”.</Note>
        <Button title="Wyłącz powiadomienia" kind="quiet" disabled={busy} onPress={disable} />
      </>
    );
    return (
      <>
        <Note>To urządzenie przypomni, kto dziś przyjeżdża i kto wyjeżdża.</Note>
        <Button title={busy ? 'Włączam…' : 'Włącz powiadomienia'} disabled={busy} onPress={enable} />
      </>
    );
  };
  return <Panel><H2>Powiadomienia na tym urządzeniu</H2>{body()}</Panel>;
}
