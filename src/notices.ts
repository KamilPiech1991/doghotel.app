// Powiadomienia na dziś + pamięć, które już obejrzano na tym urządzeniu.
import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { dayNotices } from './lib/notifications';
import { useStore } from './store';
import { useToday } from './ui/hooks';

const KEY = 'psotelgracja-obejrzane-powiadomienia';
let seen: string[] | null = null; // null = jeszcze nie wczytano, dzwonek czeka spokojnie
const listeners = new Set<() => void>();
const set = (ids: string[]) => { seen = ids; listeners.forEach(f => f()); };
AsyncStorage.getItem(KEY).then(raw => set(raw ? JSON.parse(raw) : []), () => set([])).catch(() => set([]));

const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

export function useNotices() {
  const { db } = useStore();
  const day = useToday();
  const known = useSyncExternalStore(subscribe, () => seen, () => null);
  const n = dayNotices(db, day);
  return {
    ...n,
    day,
    fresh: known !== null && n.ids.some(id => !known.includes(id)),
    markSeen: () => { set(n.ids); AsyncStorage.setItem(KEY, JSON.stringify(n.ids)).catch(() => {}); },
  };
}
