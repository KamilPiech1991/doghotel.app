// Nowy pobyt i zmiana pobytu: wszystko na jednym ekranie.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useStore } from '../store';
import { endOf, freeHour, freeKennels, kennelNumbers, kennelText } from '../lib/booking';
import { Care, CareKey, emptyCare, formatCare, hasCare, lastCare, parseCare } from '../lib/care';
import { isValidDateKey, isValidTime, localDateKey, localTime, parseLocal, plusDays, today, zl } from '../lib/dates';
import { isDogIncomplete, isOwnerIncomplete, splitDogNames } from '../lib/incomplete';
import { applyDiscount, discountOf, holidayNote, parseAmount, parseDiscount } from '../lib/pricing';
import { capitalize, plain, searchDogs } from '../lib/search';
import { phoneText, smsNumber } from '../lib/sms';
import { Discount, Dog, Size, sizeLabel, sizes } from '../lib/types';
import { Button, Field, H2, Note, Row, st, Tap, Text, Tile, Warning } from '../ui/components';
import { Icon } from '../ui/Icon';
import { cardShadow, colors, weight } from '../ui/theme';
import { CareInputs, dogInfo, fullPrice, keepsPrice, KennelPicker, stayPrice, TermField, useSaveStay } from './stayParts';

export type StayPreset = { ownerId?: string; kennel?: number; date?: string; dogIds?: string[]; arrivalTime?: string; departureDate?: string; departureTime?: string; newDog?: string };

const validDate = (d?: string) => (d && isValidDateKey(d) ? d : null);
const validTime = (t: string | undefined, fallback: string) => (t && isValidTime(t) ? t : fallback);
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

export function useStayForm({ preset = {}, bookingId, onSaved }: { preset?: StayPreset; bookingId?: string; onSaved: (id: string, sms: boolean) => void }) {
  const { db } = useStore();
  const { save, saving } = useSaveStay();
  const old = db.bookings.find(b => b.id === bookingId);
  const [query, setQuery] = useState('');
  const [dogIds, setDogIds] = useState<string[]>(old?.dogIds ?? (preset.dogIds ?? []).filter(id => db.dogs.some(d => d.id === id)));
  const [newDog, setNewDog] = useState<string | undefined>(preset.newDog?.trim() || undefined);
  const [newSizes, setNewSizes] = useState<(Size | null)[]>([]);
  const [ownText, setOwnText] = useState<string | null>(null);
  const [discountOn, setDiscountOn] = useState(!!old?.discount);
  const [discountType, setDiscountType] = useState<Discount['type']>(old?.discount?.type ?? 'percent');
  const [discountValue, setDiscountValue] = useState(old?.discount ? String(old.discount.value).replace('.', ',') : '');
  const [smsOn, setSmsOn] = useState(false);
  const [phoneInput, setPhone] = useState<string | null>(null);
  const [from, setFrom] = useState(old ? localDateKey(old.arrival) : validDate(preset.date) ?? today());
  const [fromHour, setFromHour] = useState(() => (old ? localTime(old.arrival) : preset.arrivalTime || !preset.kennel ? validTime(preset.arrivalTime, '10:00') : freeHour(db, preset.kennel, from, '10:00')));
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
    if (pKennel && !preset.arrivalTime) setFromHour(h => freeHour(db, pKennel, d ?? from, h));
    // celowo tylko po zmianie wskazanego pola
  }, [pKennel, pDate]);

  const arrival = parseLocal(from, fromHour);
  const departure = parseLocal(to, toHour);
  const free = freeKennels(db, arrival, departure, bookingId);
  const kennel = chosen !== null && free.includes(chosen) ? chosen : free[0] ?? null;
  const dogs = dogIds.map(id => db.dogs.find(d => d.id === id)).filter((d): d is Dog => !!d);
  const ownerId = dogs[0]?.ownerId ?? (newDog !== undefined ? preset.ownerId ?? '' : '');
  const owner = db.owners.find(o => o.id === ownerId);
  const phone = phoneInput ?? owner?.phone ?? '';
  const phoneWrong = smsOn && !smsNumber(phone);
  const hasDog = dogs.length > 0 || newDog !== undefined;
  const added = newDog === undefined ? [] : splitDogNames(newDog);
  const names = [...dogs.map(d => d.name), ...added];
  const siblings = ownerId ? db.dogs.filter(d => d.ownerId === ownerId && !dogIds.includes(d.id)) : [];
  const price = stayPrice(db, { newDog, newSizes, dogIds, arrival, departure });
  const own = ownText === null ? null : parseAmount(ownText);
  const ownWrong = own !== null && !(own >= 0);
  const listed = newDog === undefined && keepsPrice(old, { dogIds, arrival, departure }) ? fullPrice(old!) : price.total;
  const base = ownWrong ? null : own ?? listed;
  const value = discountOn ? parseDiscount(discountType, discountValue) : null;
  const discount: Discount | undefined = value !== null && value > 0 ? { type: discountType, value } : undefined;
  const tooMuch = !!discount && discount.type === 'amount' && base !== null && discount.value > base;
  const discountWrong = discountOn && (!discount || tooMuch);
  const { total } = discountWrong ? { total: null } : applyDiscount(base, discount);
  const wrongOrder = !!arrival && !!departure && departure <= arrival;

  const pickDogs = (ids: string[]) => {
    setDogIds(ids); setNewDog(undefined); setNewSizes([]); setQuery(''); if (!dogs.length || !ids.length) setPhone(null);
    if (!careTouched) setCare(ids.length ? lastCare(db, ids) : emptyCare());
  };
  // ten sam pies nie może być w dwóch miejscach naraz – ostrzegamy, ale nie blokujemy
  const twice = arrival && departure ? dogs.filter(d => db.bookings.some(b => b.id !== bookingId && b.status !== 'cancelled' && b.dogIds.includes(d.id) && b.arrival < departure && endOf(b) > arrival)).map(d => d.name) : [];
  const block = !hasDog ? 'Wybierz psa' : wrongOrder ? 'Popraw termin' : !kennel ? 'Brak wolnego boksu' : ownWrong ? 'Popraw cenę' : discountWrong ? (value === null ? 'Wpisz rabat' : 'Popraw rabat') : phoneWrong ? (phone.trim() ? 'Popraw numer telefonu' : 'Wpisz numer telefonu') : total === null && !price.pending ? 'Popraw pobyt' : '';

  return {
    db, old, names, added, newSizes, siblings, query, setQuery, dogs, newDog, owner, hasDog, from, fromHour, to, toHour, kennel, chosen, free, care, price, listed, total, ownText, setOwnText, ownWrong, base, discount, discountOn, setDiscountOn, discountType, setDiscountType, discountValue, setDiscountValue, discountWrong, discountEmpty: value === null, tooMuch, wrongOrder, smsOn, setSmsOn, phone, setPhone, phoneWrong, saving, block, preset, twice,
    pickDogs,
    addNew: (name: string) => { setDogIds([]); setNewDog(name); setNewSizes([]); setQuery(''); if (!careTouched) setCare(emptyCare()); },
    /** Drugi pies tego samego właściciela: znany z kartoteki albo zupełnie nowy. */
    addSecond: (text: string) => {
      const name = splitDogNames(text)[0];
      if (!name) return;
      const known = siblings.find(d => plain(d.name) === plain(name));
      if (!known) setNewDog([...added, name].join(', '));
      else if (newDog === undefined) pickDogs([...dogIds, known.id]);
      else setDogIds([...dogIds, known.id]);
    },
    setNewSize: (i: number, size: Size) => setNewSizes(p => added.map((_, k) => (k === i ? size : p[k] ?? null))),
    clearDog: () => { pickDogs([]); },
    setFrom: (d: string) => { if (to < d) setTo(plusDays(d, Math.max(1, days(from, to)))); setFrom(d); },
    setTo, setFromHour, setToHour, setKennel,
    setCare: (key: CareKey, text: string) => { setCareTouched(true); setCare(c => ({ ...c, [key]: text })); },
    submit: async () => {
      const id = await save({ newDog, newSizes, ownerId, dogIds, ownTotal: own, discount, kennel, arrival, departure, notes: formatCare(care), phone: smsOn ? phoneText(phone) : undefined }, old);
      if (id) onSaved(id, smsOn);
    },
  };
}
export type StayFormState = ReturnType<typeof useStayForm>;

/** Cena i przycisk zapisu – na telefonie przypięte do dołu ekranu. */
export function StaySave({ f }: { f: StayFormState }) {
  const extra = f.hasDog ? holidayNote(f.price, f.base, !!f.discount) : null;
  return (
    <View style={{ gap: 10 }}>
      {extra ? <Text style={{ fontSize: 18, lineHeight: 24, color: colors.ink }}>{extra}</Text> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <View>
          <Text style={{ fontSize: 17, lineHeight: 22, color: colors.muted }}>Cena</Text>
          <Text style={{ fontSize: 24, lineHeight: 29, fontWeight: weight.bold, color: colors.ink }}>{!f.hasDog ? '–' : f.total === null ? (f.ownWrong || f.discountWrong ? '–' : 'później') : zl(f.total)}</Text>
        </View>
        <Button size="big" title={f.saving ? 'Zapisuję…' : f.block || (f.old ? 'Zapisz zmiany' : 'Zapisz pobyt')} disabled={f.saving || !!f.block} onPress={f.submit} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

export function StayFields({ f }: { f: StayFormState }) {
  const { db } = f;
  const q = f.query.trim();
  const own = !q && f.preset.ownerId ? db.dogs.filter(d => d.ownerId === f.preset.ownerId) : [];
  const matches = q ? searchDogs(db, q) : own.map(dog => ({ dog, owner: db.owners.find(o => o.id === dog.ownerId) }));
  const [second, setSecond] = useState<string | null>(null);
  const { names } = f;
  const amber = f.added.some((_, i) => !f.newSizes[i]) || f.dogs.some(isDogIncomplete);
  // u nieznanego właściciela wszystkie dane i tak uzupełnia się później, na jednym ekranie
  const askSize = !!f.owner && !isOwnerIncomplete(f.owner);
  const info = [
    ...f.dogs.map(d => ({ name: d.name, text: dogInfo(d) })),
    ...f.added.map((name, i) => { const size = f.newSizes[i]; return { name, text: size ? `nowy pies, ${sizeLabel[size].toLowerCase()}` : 'nowy pies, dane uzupełnisz później' }; }),
  ];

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
              <Text style={{ fontSize: 18, lineHeight: 25, color: colors.ink }}>{info.length === 1 ? info[0].text : info.map(x => `${x.name}: ${x.text}`).join('\n')}</Text>
              {f.owner ? <Text style={{ fontSize: 18, lineHeight: 25, color: colors.ink }}>{[f.owner.name, f.owner.phone.replace(/\s/g, '\u00a0')].filter(Boolean).join(', ')}</Text> : null}
            </View>
            <Button size="small" title="Zmień" label="Zmień psa" onPress={() => { f.clearDog(); setSecond(null); }} kind="secondary" style={{ backgroundColor: colors.white }} />
          </View>
          {askSize ? f.added.map((name, i) => (
            <View key={i} style={{ gap: 7, paddingTop: 4 }}>
              <Text style={st.label}>Jaki duży jest {name}?</Text>
              <Row>{sizes.map(s => <Tile key={s} label={sizeLabel[s]} active={f.newSizes[i] === s} onPress={() => f.setNewSize(i, s)} style={{ flex: 1 }} />)}</Row>
            </View>
          )) : null}
          {names.length === 2 ? <Note>Dwa psy w jednym boksie: drugi, mniejszy pies ma 50% rabatu.</Note> : null}
          {names.length === 1 && second === null ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {f.siblings.map(d => <Button key={d.id} size="small" kind="secondary" icon="plus" title={`Dodaj też: ${d.name}`} onPress={() => f.addSecond(d.name)} />)}
              <Button size="small" kind="secondary" icon="plus" title={f.siblings.length ? 'Inny pies' : 'Dodaj drugiego psa'} label="Dodaj drugiego psa tego samego właściciela" onPress={() => setSecond('')} />
            </View>
          ) : null}
          {names.length === 1 && second !== null ? (
            <View style={{ gap: 8, paddingTop: 4 }}>
              <Field strong label="Imię drugiego psa" value={second} onChange={setSecond} hint="Pies tego samego właściciela, w tym samym boksie." />
              <Row>
                <Button title="Dodaj" label="Dodaj drugiego psa" disabled={!/\p{L}/u.test(second)} onPress={() => { f.addSecond(second); setSecond(null); }} style={{ flex: 1 }} />
                <Button title="Anuluj" kind="secondary" onPress={() => setSecond(null)} style={{ flex: 1 }} />
              </Row>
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
        {f.chosen !== null && f.chosen !== f.kennel && f.kennel && !f.wrongOrder ? <Warning>Boks {kennelText(f.chosen)} jest wtedy zajęty. Wybrano wolny boks {kennelText(f.kennel)}.</Warning> : null}
        {!f.kennel && !f.wrongOrder ? <Warning>W tym terminie nie ma wolnego boksu. Zmień dni.</Warning> : null}
      </View>
      {f.hasDog ? <SmsFields f={f} /> : null}
      {f.hasDog && f.base === null && !f.ownWrong && !f.price.pending && !f.wrongOrder ? f.price.missing.map(m => <Warning key={m}>{m}</Warning>) : null}

      <View style={{ gap: 14 }}>
        <View style={{ paddingHorizontal: 4 }}>
          <H2>Karmienie i leki</H2>
          <Note>{!f.old && hasCare(f.care) ? 'Podpowiadamy to, co wpisano ostatnio. Możesz zmienić.' : 'Zapytaj właściciela przy przyjeździe psa.'}</Note>
        </View>
        <CareInputs value={f.care} onChange={f.setCare} />
      </View>

      {f.hasDog && !f.wrongOrder ? (
        <View style={{ gap: 10 }}>
          <View style={{ paddingHorizontal: 4 }}>
            <H2>Cena</H2>
            <Note>{f.listed === null ? 'Policzy się po uzupełnieniu danych psa.' : f.price.total !== null && f.listed !== f.price.total ? `Zapisana: ${zl(f.listed)}. Według cennika: ${zl(f.price.total)}.` : `Według cennika: ${zl(f.listed)}.`}</Note>
          </View>
          {f.ownText === null ? <Button kind="secondary" title="Wpisz własną cenę" onPress={() => f.setOwnText('')} /> : (
            <>
              <Field strong label="Własna cena za cały pobyt (zł)" value={f.ownText} onChange={f.setOwnText} keyboardType="decimal-pad" />
              {f.ownWrong ? <Warning>Wpisz samą kwotę, np. 320 albo 320,50.</Warning> : null}
              <Button kind="secondary" title="Zostaw wyliczoną cenę" onPress={() => f.setOwnText(null)} />
            </>
          )}
          <DiscountFields f={f} />
        </View>
      ) : null}
    </View>
  );
}

/** Duże pole do zaznaczenia. */
function Check({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <Tap onPress={() => onChange(!on)} label={label} selected={on} bg={colors.white} hover={colors.softHover} style={{ minHeight: 60, paddingHorizontal: 16, borderRadius: 16, flexDirection: 'row', alignItems: 'center', gap: 14, boxShadow: cardShadow }}>
      <View style={{ width: 32, height: 32, borderRadius: 9, borderWidth: 2, borderColor: colors.green, backgroundColor: on ? colors.green : colors.white, alignItems: 'center', justifyContent: 'center' }}>
        {on ? <Icon name="check" size={24} color={colors.white} /> : null}
      </View>
      <Text style={{ flex: 1, fontSize: 20, lineHeight: 26, fontWeight: weight.medium, color: colors.ink }}>{label}</Text>
    </Tap>
  );
}

/** Pole „Potwierdzenie SMS”; po zaznaczeniu numer klienta, który trafia do jego karty. */
function SmsFields({ f }: { f: StayFormState }) {
  const old = f.owner?.phone.trim();
  const replaces = !!old && !f.phoneWrong && smsNumber(old) !== smsNumber(f.phone);
  return (
    <View style={{ gap: 12 }}>
      <Check label="Potwierdzenie SMS" on={f.smsOn} onChange={f.setSmsOn} />
      {f.smsOn ? (
        <>
          <Field strong label="Numer telefonu klienta" value={f.phone} onChange={f.setPhone} keyboardType="phone-pad" hint="Zapisze się w danych klienta. SMS wyślesz po zapisaniu pobytu." />
          {f.phoneWrong && f.phone.trim() ? <Warning>Numer powinien mieć 9 cyfr, np. 501 234 567.</Warning> : null}
          {replaces ? <Warning>Ten numer zastąpi dotychczasowy: {old}.</Warning> : null}
        </>
      ) : null}
    </View>
  );
}

/** Pole „Rabat”; po zaznaczeniu wybór: procent albo kwota. */
function DiscountFields({ f }: { f: StayFormState }) {
  const percent = f.discountType === 'percent';
  return (
    <View style={{ gap: 12 }}>
      <Check label="Rabat" on={f.discountOn} onChange={f.setDiscountOn} />
      {f.discountOn ? (
        <>
          <Row>
            <Tile label="Procent (%)" active={percent} onPress={() => f.setDiscountType('percent')} style={{ flex: 1 }} />
            <Tile label="Kwota (zł)" active={!percent} onPress={() => f.setDiscountType('amount')} style={{ flex: 1 }} />
          </Row>
          <Field strong label={percent ? 'Ile procent rabatu?' : 'Ile złotych rabatu?'} value={f.discountValue} onChange={f.setDiscountValue} keyboardType="decimal-pad" />
          {f.tooMuch ? <Warning>Rabat jest większy niż cena pobytu ({zl(f.base!)}).</Warning>
            : f.discountWrong && !f.discountEmpty ? <Warning>{percent ? 'Wpisz liczbę od 1 do 100, np. 10.' : 'Wpisz samą kwotę, np. 50.'}</Warning>
            : f.discount && f.base !== null ? <Note>{`${zl(f.base)} − ${zl(discountOf(f.discount, f.base))} rabatu = ${zl(f.total!)}`}</Note>
            : f.discount && f.price.pending ? <Note>Rabat odejmie się, gdy policzy się cena.</Note> : null}
        </>
      ) : null}
    </View>
  );
}
