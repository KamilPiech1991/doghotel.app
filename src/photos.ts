// Zdjęcia psów: małe obrazki JPEG w osobnej tabeli bazy (albo w pamięci urządzenia, gdy baza nie jest podłączona).
// Pobieramy je dopiero na karcie psa, żeby nie spowalniały wczytywania reszty danych.
import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { friendlyError } from './backend/mapping';
import { supabase } from './backend/supabase';
import { notify } from './ui/dialog';

const SIDE = 480;
const localKey = (dogId: string) => `psotelgracja-foto-${dogId}`;
const isMissingTable = (e: unknown) => ['PGRST205', '42P01'].includes((e as { code?: string } | null)?.code ?? '');

async function load(dogId: string): Promise<string | null> {
  if (!supabase) return AsyncStorage.getItem(localKey(dogId));
  const { data, error } = await supabase.from('dog_photos').select('data').eq('dog_id', dogId).maybeSingle();
  if (error) throw error;
  return (data?.data as string | undefined) ?? null;
}

async function store(dogId: string, data: string | null) {
  if (!supabase) return data ? AsyncStorage.setItem(localKey(dogId), data) : AsyncStorage.removeItem(localKey(dogId));
  const table = supabase.from('dog_photos');
  const { error } = data ? await table.upsert({ dog_id: dogId, data, updated_at: new Date().toISOString() }) : await table.delete().eq('dog_id', dogId);
  if (error) throw error;
}

/** Po usunięciu psa z kartoteki nie zostawiamy jego zdjęcia. */
export const forgetPhotos = (dogIds: string[]) => Promise.all(dogIds.map(id => store(id, null).catch(() => {})));

/** Zdjęcie psa: undefined = jeszcze się wczytuje. */
export function useDogPhoto(dogId: string) {
  const [photo, setPhoto] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    // brak zdjęcia (także przy słabym internecie) nie przeszkadza w pracy, więc bez komunikatu
    load(dogId).catch(() => null).then(p => { if (live) setPhoto(p); });
    return () => { live = false; };
  }, [dogId]);

  const save = async (data: string | null) => {
    try {
      await store(dogId, data);
      setPhoto(data);
    } catch (e) {
      notify('Nie udało się zapisać zdjęcia', isMissingTable(e) ? 'Zdjęcia nie są jeszcze włączone w bazie. Trzeba raz uruchomić skrypt „autor-i-zdjecia” w Supabase.' : friendlyError(e));
    }
  };
  return { photo, save };
}

/** Aparat albo galeria telefonu. Zwraca kwadratowe, zmniejszone zdjęcie albo null, gdy nic nie wybrano. */
export function pickPhoto(): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.style.display = 'none';
    const done = (r: Promise<string> | null) => { input.remove(); if (r) r.then(resolve, reject); else resolve(null); };
    input.onchange = () => { const f = input.files?.[0]; done(f ? shrink(f) : null); };
    input.oncancel = () => done(null);
    document.body.appendChild(input);
    input.click();
  });
}

async function shrink(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new window.Image();
    img.src = url;
    await img.decode();
    const cut = Math.min(img.naturalWidth, img.naturalHeight);
    const side = Math.min(SIDE, cut);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = side;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff'; // przezroczyste tło (PNG) nie robi się czarne
    ctx.fillRect(0, 0, side, side);
    ctx.drawImage(img, (img.naturalWidth - cut) / 2, (img.naturalHeight - cut) / 2, cut, cut, 0, 0, side, side);
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}
