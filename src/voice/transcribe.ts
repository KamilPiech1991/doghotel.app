// Nagranie → tekst przez własną funkcję w Supabase (supabase/functions/glos).
import { supabase } from '../backend/supabase';

/** Czy serwer umie rozpoznawać nagrania; null = nie wiadomo (np. brak internetu). */
export async function recordingReady(): Promise<boolean | null> {
  if (!supabase) return false;
  const { data, error } = await supabase.functions.invoke('glos', { body: {} });
  if (!error) return !!data?.gotowe;
  // funkcja nie jest wgrana albo konto nie ma dostępu
  return (error as { context?: { status?: number } }).context?.status ? false : null;
}

export async function transcribe(sound: Blob, names: string[]): Promise<{ text: string } | { error: string }> {
  if (!supabase) return { error: 'brak_klucza' };
  const body = new FormData();
  body.append('nagranie', sound, 'glos');
  body.append('imiona', names.join(', '));
  const { data, error } = await supabase.functions.invoke('glos', { body });
  if (error) return { error: (error as { context?: { status?: number } }).context?.status ? 'usluga' : 'network' };
  if (data?.blad) return { error: data.blad };
  return data?.tekst ? { text: data.tekst } : { error: 'no-speech' };
}
