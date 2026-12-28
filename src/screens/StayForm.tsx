// Nowy pobyt i zmiana pobytu: wszystko na jednym ekranie.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useStore } from '../store';
import { freeKennels, kennelNumbers } from '../lib/booking';
import { Care, CareKey, emptyCare, formatCare, hasCare, lastCare, parseCare } from '../lib/care';
import { isValidDateKey, isValidTime, localDateKey, localTime, parseLocal, plusDays, today, zl } from '../lib/dates';
import { isDogIncomplete, splitDogNames } from '../lib/incomplete';
import { capitalize, searchDogs } from '../lib/search';
import { Dog } from '../lib/types';
import { Button, Field, H2, Note, st, Tap, Text, Warning } from '../ui/components';
import { cardShadow, colors, weight } from '../ui/theme';
import { CareInputs, dogInfo, keepsPrice, KennelPicker, stayPrice, TermField, useSaveStay } from './stayParts';

export type StayPreset = { ownerId?: string; kennel?: number; date?: string; dogIds?: string[]; arrivalTime?: string; departureDate?: string; departureTime?: string; newDog?: string };

const validDate = (d?: string) => (d && isValidDateKey(d) ? d : null);
const validTime = (t: string | undefined, fallback: string) => (t && isValidTime(t) ? t : fallback);
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

export function useStayForm({ preset = {}, bookingId, onSaved }: { preset?: StayPreset; bookingId?: string; onSaved: (id: string) => void }) {
  const { db } = useStore();
  const { save, saving } = useSaveStay();
  const old = db.bookings.find(b => b.id === bookingId);
  const [query, setQuery] = useState('');
  const [dogIds, setDogIds] = useState<string[]>(old?.dogIds ?? (preset.dogIds ?? []).filter(id => db.dogs.some(d => d.id === id)));
  const [newDog, setNewDog] = useState<string | undefined>(preset.newDog?.trim() || undefined);
  const [from, setFrom] = useState(old ? localDateKey(old.arrival) : validDate(preset.date) ?? today());
  const [fromHour, setFromHour] = useState(old ? localTime(old.arrival) : validTime(preset.arrivalTime, '10:00'));
  const [to, setTo] = useState(old ? localDateKey(old.departure) : validDate(preset.departureDate) ?? plusDays(from, 2));
  const [toHour, setToHour] = useState(old ? localTime(old.departure) : validTime(preset.departureTime, '15:00'));
  const [chosen, setKennel] = useState<number | null>(old?.kennel ?? preset.kennel ?? null);
  const [care, setCare] = useState<Care>(old ? parseCare(old.notes) : dogIds.length ? lastCare(db, dogIds) : emptyCare());
  const [careTouched, setCareTouched] = useState(!!old);

  // kliknięcie innego pola w kalendarzu (komputer) przestawia boks i dzień, długość pobytu zostaje
  const { kennel: pKennel, date: pDate } = preset;
  useEffect(() => {
    if (old) return;
    if (pKennel) setKennel(pKennel);
    const d = validDate(pDate);
    if (d) { setTo(t => plusDays(d, Math.max(0, days(from, t)))); setFrom(d); }
    // celowo tylko po zmianie wskazanego pola
  }, [pKennel, pDate]);

  const arrival = parseLocal(from, fromHour);
  const departure = parseLocal(to, toHour);
  const free = freeKennels(db, arrival, departure, bookingId);
  const kennel = chosen !== null && free.includes(chosen) ? chosen : free[0] ?? null;
  const dogs = dogIds.map(id => db.dogs.find(d => d.id === id)).filter((d): d is Dog => !!d);
  const ownerId = newDog !== undefined ? preset.ownerId ?? '' : dogs[0]?.ownerId ?? '';
  const owner = db.owners.find(o => o.id === ownerId);
  const hasDog = dogs.length > 0 || newDog !== undefined;
  const price = stayPrice(db, { newDog, dogIds, arrival, departure });
  const total = newDog === undefined && keepsPrice(old, { dogIds, arrival, departure }) ? old!.total : price.total;
  const wrongOrder = !!arrival && !!departure && departure <= arrival;

  const pickDogs = (ids: string[]) => {
    setDogIds(ids); setNewDog(undefined); setQuery('');
    if (!careTouched) setCare(ids.length ? lastCare(db, ids) : emptyCare());
  };
  // ten sam pies nie może być w dwóch miejscach naraz – ostrzegamy, ale nie blokujemy
  const twice = arrival && departure ? dogs.filter(d => db.bookings.some(b => b.id !== bookingId && b.status !== 'cancelled' && b.dogIds.includes(d.id) && b.arrival < departure && b.departure > arrival)).map(d => d.name) : [];
  const block = !hasDog ? 'Wybierz psa' : wrongOrder ? 'Popraw termin' : !kennel ? 'Brak wolnego boksu' : total === null && !price.pending ? 'Popraw pobyt' : '';

  return {
    db, old, query, setQuery, dogs, newDog, owner, hasDog, from, fromHour, to, toHour, kennel, chosen, free, care, price, total, wrongOrder, saving, block, preset, twice,
    pickDogs,
    addNew: (name: string) => { setDogIds([]); setNewDog(name); setQuery(''); if (!careTouched) setCare(emptyCare()); },
    clearDog: () => { pickDogs([]); },
    setFrom: (d: string) => { if (to < d) setTo(plusDays(d, Math.max(1, days(from, to)))); setFrom(d); },
    setTo, setFromHour, setToHour, setKennel,
    setCare: (key: CareKey, text: string) => { setCareTouched(true); setCare(c => ({ ...c, [key]: text })); },
    submit: async () => {
      const id = await save({ newDog, ownerId, dogIds: newDog !== undefined ? [] : dogIds, kennel, arrival, departure, notes: formatCare(care) }, old);
      if (id) onSaved(id);
    },
  };
}
export type StayFormState = ReturnType<typeof useStayForm>;

/** Cena i przycisk zapisu – na telefonie przypięte do dołu ekranu. */
export function StaySave({ f }: { f: StayFormState }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
      <View>
        <Text style={{ fontSize: 17, lineHeight: 22, color: colors.muted }}>Cena</Text>
        <Text style={{ fontSize: 24, lineHeight: 29, fontWeight: weight.bold, color: colors.ink }}>{!f.hasDog ? '–' : f.total === null ? 'później' : zl(f.total)}</Text>
      </View>
      <Button size="big" title={f.saving ? 'Zapisuję…' : f.block || (f.old ? 'Zapisz zmiany' : 'Zapisz pobyt')} disabled={f.saving || !!f.block} onPress={f.submit} style={{ flex: 1 }} />
    </View>
  );
}

export function StayFields({ f }: { f: StayFormState }) {
  const { db } = f;
  const q = f.query.trim();
  const own = !q && f.preset.ownerId ? db.dogs.filter(d => d.ownerId === f.preset.ownerId) : [];
  const matches = q ? searchDogs(db, q) : own.map(dog => ({ dog, owner: db.owners.find(o => o.id === dog.ownerId) }));
  const siblings = f.dogs.length ? db.dogs.filter(d => d.ownerId === f.dogs[0].ownerId && !f.dogs.includes(d)) : [];
  const amber = f.newDog !== undefined || f.dogs.some(isDogIncomplete);
  const names = f.newDog !== undefined ? splitDogNames(f.newDog) : f.dogs.map(d => d.name);

  return (
    <View style={{ gap: 18 }}>
      {!f.hasDog ? (
        <View style={{ gap: 8 }}>
          <Field strong label="Pies" value={f.query} onChange={f.setQuery} hint={q || own.length ? undefined : 'Wpisz pierwsze litery imienia psa albo nazwisko właściciela.'} />
          {matches.map(({ dog, owner }) => (
            <Tap key={dog.id} onPress={() => f.pickDogs([dog.id])} label={`${dog.name}, ${owner?.name ?? 'brak właściciela'}`} bg={colors.white} hover={colors.softHover} style={{ paddingVertical: 12, paddingHorizontal: 16, borderRadius: 16, boxShadow: cardShadow }}>
              <Text style={{ fontSize: 22, lineHeight: 27, fontWeight: weight.bold, color: colors.ink }}>{dog.name}</Text>
              <Text style={{ fontSize: 18, lineHeight: 24, color: colors.muted }}>{isDogIncomplete(dog) ? 'dane do uzupełnienia' : dogInfo(dog)}</Text>
              <Text style={{ fontSize: 18, lineHeight: 24, color: colors.muted }}>{[owner?.name, owner?.phone].filter(Boolean).join(', ')}</Text>
            </Tap>
          ))}
          {q.length > 1 && /\p{L}/u.test(q) ? (
            <Tap onPress={() => f.addNew(capitalize(q))} bg={colors.amberSoft} hover="#FFDF8C" style={{ minHeight: 60, paddingVertical: 10, paddingHorizontal: 16, borderRadius: 16, justifyContent: 'center' }}>
              <Text style={{ fontSize: 20, lineHeight: 26, fontWeight: weight.medium, color: colors.ink }}>Dodaj nowego psa: {capitalize(q)}</Text>
            </Tap>
          ) : null}
        </View>
      ) : (
        <View style={{ gap: 7 }}>
          <Text style={st.label}>{names.length > 1 ? 'Psy' : 'Pies'}</Text>
          <View style={{ padding: 14, paddingLeft: 16, borderRadius: 18, backgroundColor: amber ? colors.amberSoft : colors.secondary, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ fontSize: 23, lineHeight: 29, fontWeight: weight.bold, color: colors.ink }}>{names.join(' i ')}</Text>
              <Text style={{ fontSize: 18, lineHeight: 25, color: colors.ink }}>{f.newDog !== undefined ? 'Nowy pies, dane uzupełnisz później' : f.dogs.length === 1 ? dogInfo(f.dogs[0]) : f.dogs.map(d => `${d.name}: ${dogInfo(d)}`).join('\n')}</Text>
              {f.owner ? <Text style={{ fontSize: 18, lineHeight: 25, color: colors.ink }}>{[f.owner.name, f.owner.phone.replace(/\s/g, '\u00a0')].filter(Boolean).join(', ')}</Text> : null}
            </View>
            <Button size="small" title="Zmień" label="Zmień psa" onPress={f.clearDog} kind="secondary" style={{ backgroundColor: colors.white }} />
          </View>
          {siblings.length && f.dogs.length < 2 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {siblings.map(d => <Button key={d.id} size="small" kind="secondary" icon="plus" title={`Dodaj też: ${d.name}`} onPress={() => f.pickDogs([...f.dogs.map(x => x.id), d.id])} />)}
            </View>
          ) : null}
        </View>
      )}

      <TermField title="Przyjazd" date={f.from} hour={f.fromHour} onDate={f.setFrom} onHour={f.setFromHour} />
      <TermField title="Odbiór" date={f.to} hour={f.toHour} onDate={f.setTo} onHour={f.setToHour} min={f.from} />
      {f.wrongOrder ? <Warning>Odbiór musi być później niż przyjazd.</Warning> : null}
      {f.twice.map(n => <Warning key={n}>Uwaga: {n} ma już zapisany pobyt w tym terminie.</Warning>)}
      {!f.old && f.from < today() ? <Warning>Uwaga: dzień przyjazdu już minął.</Warning> : null}

      <View style={{ gap: 6 }}>
        <KennelPicker value={f.kennel} free={f.free} all={kennelNumbers(db)} onChange={f.setKennel} />
        {f.chosen !== null && f.chosen !== f.kennel && f.kennel && !f.wrongOrder ? <Warning>Boks {f.chosen} jest wtedy zajęty. Wybrano wolny boks {f.kennel}.</Warning> : null}
        {!f.kennel && !f.wrongOrder ? <Warning>W tym terminie nie ma wolnego boksu. Zmień dni.</Warning> : null}
      </View>
      {f.hasDog && f.total === null && !f.price.pending && !f.wrongOrder ? f.price.missing.map(m => <Warning key={m}>{m}</Warning>) : null}

      <View style={{ gap: 14 }}>
        <View style={{ paddingHorizontal: 4 }}>
          <H2>Karmienie i leki</H2>
          <Note>{!f.old && hasCare(f.care) ? 'Podpowiadamy to, co wpisano ostatnio. Możesz zmienić.' : 'Zapytaj właściciela przy przyjeździe psa.'}</Note>
        </View>
        <CareInputs value={f.care} onChange={f.setCare} />
      </View>
    </View>
  );
}
