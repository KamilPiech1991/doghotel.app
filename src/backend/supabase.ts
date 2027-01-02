import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { Booking, DB, Dog, Owner, Settings } from '../lib/types';
import { BookingRow, bookingToRow, dbFromRows, DogRow, dogToRow, OwnerRow, ownerToRow, SettingsRow, settingsToRow } from './mapping';

// Adres i klucz publiczny projektu Supabase (wstawiane przy budowaniu).
// Klucz publiczny (anon / publishable) może być jawny – dane chronią zasady RLS w bazie.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY ?? '';

export const remoteEnabled = !!url && !!key;

export const supabase: SupabaseClient | null = remoteEnabled
  ? createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: Platform.OS === 'web',
        ...(Platform.OS === 'web' ? {} : { storage: AsyncStorage }),
      },
    })
  : null;

const sb = () => {
  if (!supabase) throw new Error('Baza danych nie jest skonfigurowana.');
  return supabase;
};

const check = <T,>(res: { data: T; error: unknown }): T => {
  if (res.error) throw res.error;
  return res.data;
};

export async function isStaff(email: string): Promise<boolean> {
  const rows = check(await sb().from('staff').select('email').eq('email', email.toLowerCase()));
  return (rows ?? []).length > 0;
}

/** Konto główne: tylko ono zmienia ustawienia (supabase/konto-glowne.sql). Bez tego skryptu w bazie – każde konto. */
export async function isAdmin(): Promise<boolean> {
  const { data, error } = await sb().rpc('is_admin');
  if (error?.code === 'PGRST202') return true;
  return check({ data, error }) === true;
}

// Supabase oddaje najwyżej 1000 wierszy naraz, więc przy dużej bazie dobieramy kolejne porcje.
const PAGE = 1000;
async function allRows<T>(table: 'owners' | 'dogs' | 'bookings'): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const part = check(await sb().from(table).select('*').order('id').range(from, from + PAGE - 1)) as T[];
    rows.push(...part);
    if (part.length < PAGE) return rows;
  }
}

export async function loadAll(): Promise<DB> {
  const [owners, dogs, bookings, settings] = await Promise.all([
    allRows<OwnerRow>('owners'),
    allRows<DogRow>('dogs'),
    allRows<BookingRow>('bookings'),
    sb().from('settings').select('*').eq('id', 1).single(),
  ]);
  return dbFromRows(owners, dogs, bookings, check(settings) as SettingsRow);
}

/** Adres podłączonego Arkusza Google (null = jeszcze niepodłączony). */
export async function sheetUrl(): Promise<string | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('sheet_url');
  return !error && typeof data === 'string' && data.startsWith('https://docs.google.com/') ? data : null;
}

export const remote = {
  saveOwner: async (o: Owner) => { check(await sb().from('owners').upsert(ownerToRow(o))); },
  deleteOwner: async (id: string) => { check(await sb().from('owners').delete().eq('id', id)); },
  saveDog: async (d: Dog) => { check(await sb().from('dogs').upsert(dogToRow(d))); },
  deleteDog: async (id: string) => { check(await sb().from('dogs').delete().eq('id', id)); },
  saveBooking: async (b: Booking) => { check(await sb().from('bookings').upsert(bookingToRow(b))); },
  deleteBooking: async (id: string) => { check(await sb().from('bookings').delete().eq('id', id)); },
  setStatus: async (id: string, status: Booking['status']) => { check(await sb().from('bookings').update({ status }).eq('id', id)); },
  moveKennel: async (id: string, kennel: number) => { check(await sb().from('bookings').update({ kennel }).eq('id', id)); },
  addPayment: async (id: string, amount: number): Promise<number> =>
    Number(check(await sb().rpc('add_payment', { p_booking_id: id, p_amount: amount }))),
  updateSettings: async (patch: Partial<Settings>) => {
    const rows = check(await sb().from('settings').update(settingsToRow(patch)).eq('id', 1).select('id'));
    // baza pomija zmianę bez błędu, gdy konto nie ma do niej prawa
    if (!rows?.length) throw new Error('Ustawienia może zmieniać tylko konto główne.');
  },
  replaceAll: async (db: DB) => { check(await sb().rpc('replace_all', { p_data: db })); },
};

/** Nasłuch zmian z innych urządzeń. Zwraca funkcję wyłączającą nasłuch. */
export function subscribeChanges(onChange: () => void): () => void {
  const client = sb();
  const channel = client
    .channel('psotelgracja-zmiany')
    .on('postgres_changes', { event: '*', schema: 'public' }, () => onChange())
    .subscribe();
  return () => { client.removeChannel(channel); };
}
