// Powiadomienia na dziś + pamięć tego urządzenia: które już obejrzano, a które usunięto palcem.
import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { dayNotices, withoutHidden } from './lib/notifications';
import { useStore } from './store';
import { useToday } from './ui/hooks';

/** Lista zapamiętana na urządzeniu. null = jeszcze nie wczytano, dzwonek czeka spokojnie. */
function remembered(key: string) {
  let ids: string[] | null = null;
  const listeners = new Set<() => void>();
  const put = (next: string[]) => { ids = next; listeners.forEach(f => f()); };
  AsyncStorage.getItem(key).then(raw => put(raw ? JSON.parse(raw) : [])).catch(() => put([]));
  const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
  return {
    use: () => useSyncExternalStore(subscribe, () => ids, () => null),
    get: () => ids ?? [],
    save: (next: string[]) => { put(next); AsyncStorage.setItem(key, JSON.stringify(next)).catch(() => {}); },
  };
}
const seen = remembered('psotelgracja-obejrzane-powiadomienia');
const hidden = remembered('psotelgracja-usuniete-powiadomienia');

export function useNotices() {
  const { db } = useStore();
  const day = useToday();
  const known = seen.use();
  const gone = hidden.use();
  const all = dayNotices(db, day);
  const n = withoutHidden(all, day, gone ?? []);
  return {
    ...n,
    /** także te usunięte palcem */
    all,
    day,
    fresh: known !== null && gone !== null && n.ids.some(id => !known.includes(id)),
    markSeen: () => seen.save(all.ids),
    /** Usuwa z listy na tym urządzeniu, na dany dzień (przy okazji zapomina poprzednie dni). */
    hide: (id: string) => hidden.save([...hidden.get().filter(x => x !== id && x.startsWith(`${day}:`)), id]),
    unhide: (id: string) => hidden.save(hidden.get().filter(x => x !== id)),
  };
}
