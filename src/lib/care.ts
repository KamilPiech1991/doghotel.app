// Karmienie, leki i informacje od właściciela – osobne pola w każdym pobycie.
// W bazie to jeden czytelny tekst w polu „Uwagi” pobytu („Karmienie: …”, „Leki: …”), więc nie trzeba niczego
// zmieniać w Supabase, a kopie, Arkusz Google i Excel pokazują go bez dodatkowej pracy.
import { Booking, DB } from './types';

export type Care = { food: string; meds: string; info: string };
export type CareKey = keyof Care;

export const careFields: { key: CareKey; title: string; none: string }[] = [
  { key: 'food', title: 'Karmienie', none: 'nie wpisano' },
  { key: 'meds', title: 'Leki', none: 'nie wpisano' },
  { key: 'info', title: 'Informacje od właściciela', none: 'nie wpisano' },
];

export const emptyCare = (): Care => ({ food: '', meds: '', info: '' });
export const hasCare = (c: Care) => careFields.some(f => !!c[f.key].trim());

// dawniej pobyt dodany głosem zapisywał w uwagach usłyszane zdanie – to nie jest informacja od właściciela
const VOICE_NOTE = /^Dodano głosem: „[^”]*”\s*/;

export function parseCare(notes: string | undefined): Care {
  const care = emptyCare();
  let key: CareKey = 'info';
  for (const line of (notes ?? '').replace(VOICE_NOTE, '').split('\n')) {
    const field = careFields.find(f => line.startsWith(`${f.title}:`));
    if (field) key = field.key;
    const text = field ? line.slice(field.title.length + 1).trim() : line;
    care[key] = care[key] ? `${care[key]}\n${text}` : text;
  }
  for (const f of careFields) care[f.key] = care[f.key].trim();
  return care;
}

export function formatCare(care: Care): string | undefined {
  const c: Care = { food: care.food.trim(), meds: care.meds.trim(), info: care.info.trim() };
  if (!c.food && !c.meds) return c.info || undefined;
  return careFields.filter(f => c[f.key]).map(f => `${f.title}: ${c[f.key]}`).join('\n');
}

/** Z tekstu wspólnego dla kilku psów („Luna: …”, „Borys: …”) wybiera część jednego psa. */
const partFor = (text: string, dogs: string[], name: string) => {
  const lines = text.split('\n');
  const starts = (line: string, who: string) => line.startsWith(`${who}: `);
  if (dogs.length < 2 || !lines.some(l => dogs.some(d => starts(l, d)))) return text;
  const out: string[] = [];
  let mine = false;
  for (const line of lines) {
    const who = dogs.find(d => starts(line, d));
    if (who) mine = who === name;
    if (mine) out.push(who ? line.slice(name.length + 2) : line);
  }
  return out.join('\n');
};

/** Opieka wpisana ostatnio dla tych psów – podpowiedź do nowego pobytu. Gdy psa jeszcze nie było, biorą się uwagi z jego karty. */
export function lastCare(db: DB, dogIds: string[]): Care {
  const name = (id: string) => db.dogs.find(d => d.id === id)?.name ?? '';
  const latest = (id: string): Booking | undefined => db.bookings
    .filter(b => b.status !== 'cancelled' && b.dogIds.includes(id) && hasCare(parseCare(b.notes)))
    .sort((a, b) => b.arrival.localeCompare(a.arrival))[0];

  const parts = dogIds.map(id => {
    const stay = latest(id);
    if (!stay) return { id, care: { ...emptyCare(), info: db.dogs.find(d => d.id === id)?.notes ?? '' } };
    const care = parseCare(stay.notes);
    const names = stay.dogIds.map(name);
    return { id, care: { food: partFor(care.food, names, name(id)), meds: partFor(care.meds, names, name(id)), info: partFor(care.info, names, name(id)) } };
  });

  const join = (key: CareKey) => {
    const filled = parts.filter(p => p.care[key].trim());
    if (dogIds.length < 2) return filled[0]?.care[key] ?? '';
    const same = filled.length === dogIds.length && filled.every(p => p.care[key] === filled[0].care[key]);
    return same ? filled[0].care[key] : filled.map(p => `${name(p.id)}: ${p.care[key]}`).join('\n');
  };
  return { food: join('food'), meds: join('meds'), info: join('info') };
}
