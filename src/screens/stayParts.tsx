// Części wspólne pobytu: zapis, wybór psa, terminu i boksu, karmienie i leki.
import { useState } from 'react';
import { View } from 'react-native';
import { useStore } from '../store';
import { validateBooking, kennelText, SPARE_KENNEL } from '../lib/booking';
import { Care, CareKey, careFields } from '../lib/care';
import { nextDogColor, kennelColor } from '../lib/colors';
import { displayDay, displayMid, plusDays, today, weekStart } from '../lib/dates';
import { monthLabel, monthOf, plusMonths } from '../lib/history';
import { dogSizeText, isDogIncomplete, placeholderDogNotes, placeholderOwnerName, splitDogNames } from '../lib/incomplete';
import { applyDiscount, depositFor, Quote, quote } from '../lib/pricing';
import { Booking, DB, Discount, Dog, Owner, Size, uid } from '../lib/types';
import { notify } from '../ui/dialog';
import { ArrowButton, Field, HourSelect, st, Tap, Text } from '../ui/components';
import { cardShadow, colors, weight } from '../ui/theme';

export type StayInput = {
  ownerId: string; dogIds: string[]; kennel: number | null; arrival: string | null; departure: string | null; notes?: string;
  /** Imię (imiona) psa spoza kartoteki – zostanie założony razem z pobytem, dane do uzupełnienia później. */
  newDog?: string;
  /** Wielkości nowych psów, po kolei jak imiona; bez niej cena policzy się dopiero po uzupełnieniu danych. */
  newSizes?: (Size | null)[];
  /** Cena wpisana ręcznie zamiast wyliczonej z cennika. */
  ownTotal?: number | null;
  /** Rabat od ceny z cennika albo własnej. */
  discount?: Discount;
  /** Numer klienta do zapisania w jego karcie (potwierdzenie SMS). */
  phone?: string;
};

const newDogDrafts = (s: Pick<StayInput, 'newDog' | 'newSizes'>): Omit<Dog, 'id' | 'ownerId'>[] =>
  (s.newDog === undefined ? [] : splitDogNames(s.newDog)).map((name, i) => {
    const size = s.newSizes?.[i];
    return size ? { name, size } : { name, size: 'medium', notes: placeholderDogNotes };
  });

export const stayPrice = (db: DB, s: Pick<StayInput, 'dogIds' | 'arrival' | 'departure' | 'newDog' | 'newSizes'>): Quote => {
  const added = newDogDrafts(s);
  if (s.newDog !== undefined && (!added.length || added.some(isDogIncomplete))) return { total: null, days: 0, details: [], missing: [], pending: true };
  return quote(db.settings, [...db.dogs.filter(d => s.dogIds.includes(d.id)), ...added.map((d, i) => ({ ...d, id: `nowy-${i}`, ownerId: '' }))], s.arrival, s.departure);
};

/** Zmiana samego boksu albo opieki nie przelicza ceny ustalonej wcześniej (np. po starym cenniku). */
export const keepsPrice = (old: Booking | undefined, s: Pick<StayInput, 'dogIds' | 'arrival' | 'departure'>): old is Booking & { total: number } =>
  !!old && old.total !== null && old.arrival === s.arrival && old.departure === s.departure && old.dogIds.length === s.dogIds.length && old.dogIds.every(id => s.dogIds.includes(id));

/** Cena pobytu przed rabatem. */
export const fullPrice = (b: Booking) => b.discount?.before ?? b.total;

export const dogInfo = (d: Dog) => [dogSizeText(d).toLowerCase(), d.weight ? `${d.weight} kg` : '', d.breed ?? ''].filter(Boolean).join(', ');

/** Zapis nowego pobytu albo zmian w istniejącym. Zwraca numer pobytu albo null, gdy się nie udało (komunikat już pokazany). */
export function useSaveStay() {
  const { db, saveBooking, saveOwner, saveDog, deleteOwner, deleteDog } = useStore();
  const [saving, setSaving] = useState(false);

  const save = async (s: StayInput, old?: Booking): Promise<string | null> => {
    const stop = (title: string, message: string) => { notify(title, message); return null; };
    // nowy pies: zakładamy go razem z pobytem (właściciel zastępczy, jeśli nie wiadomo, czyj to pies)
    const drafts = newDogDrafts(s);
    const names = drafts.map(d => d.name);
    if (s.newDog !== undefined && !names.length) return stop('Jak ma na imię pies?', 'Wpisz imię psa, resztę danych uzupełnisz później.');
    const newOwner: Owner | null = names.length && !s.ownerId ? { id: uid(), name: placeholderOwnerName(names), phone: s.phone ?? '' } : null;
    const ownerId = newOwner?.id ?? s.ownerId;
    const newDogs: Dog[] = [];
    for (const d of drafts) newDogs.push({ ...d, id: uid(), ownerId, color: nextDogColor([...db.dogs, ...newDogs], ownerId) });
    const dogIds = [...s.dogIds, ...newDogs.map(d => d.id)];

    const after: DB = { ...db, owners: newOwner ? [...db.owners, newOwner] : db.owners, dogs: [...db.dogs, ...newDogs] };
    const errors = validateBooking(after, { ...s, id: old?.id, ownerId, dogIds });
    if (errors.length) return stop('Jeszcze czegoś brakuje', errors.join('\n'));

    const samePrice = keepsPrice(old, { dogIds, arrival: s.arrival, departure: s.departure });
    const price = stayPrice(after, { dogIds, arrival: s.arrival, departure: s.departure });
    const own = s.ownTotal ?? null;
    if (own === null && !samePrice && price.total === null && !price.pending) return stop('Nie mogę policzyć ceny', price.missing.join('\n'));

    const { total, discount } = applyDiscount(own ?? (samePrice ? fullPrice(old) : price.total), s.discount);
    const b: Booking = {
      id: old?.id ?? uid(), ownerId, dogIds, kennel: s.kennel!, arrival: s.arrival!, departure: s.departure!,
      status: old?.status ?? 'reserved',
      total, discount,
      deposit: samePrice && total === old.total ? old.deposit : total === null ? 0 : depositFor(total, db.settings.depositPercent),
      paid: old?.paid ?? 0, notes: s.notes?.trim() || undefined, createdAt: old?.createdAt ?? new Date().toISOString(), createdBy: old?.createdBy, pickedUpAt: old?.pickedUpAt,
    };
    setSaving(true);
    let ok = newOwner ? !!(await saveOwner(newOwner)) : true;
    const added: string[] = [];
    for (const d of newDogs) if (ok) { ok = !!(await saveDog(d)); if (ok) added.push(d.id); }
    if (ok) ok = await saveBooking(b);
    // nieudany pobyt (np. boks zajęty w międzyczasie) nie zostawia po sobie pustej karty psa
    if (!ok && newOwner) await deleteOwner(newOwner.id);
    else if (!ok) for (const id of added) await deleteDog(id);
    const owner = newOwner ? undefined : db.owners.find(o => o.id === ownerId);
    if (ok && s.phone && owner && owner.phone !== s.phone) await saveOwner({ ...owner, phone: s.phone });
    setSaving(false);
    return ok ? b.id : null;
  };
  return { save, saving };
}

const weekdays = ['pn', 'wt', 'śr', 'cz', 'pt', 'sb', 'nd'];

/** Kalendarz miesiąca z dużymi polami (zamiast małego kalendarza przeglądarki). */
export function MonthPicker({ value, onChange, min }: { value: string; onChange: (key: string) => void; min?: string }) {
  const [month, setMonth] = useState(monthOf(value));
  const first = weekStart(`${month}-01`);
  const weeks = Array.from({ length: 6 }, (_, w) => Array.from({ length: 7 }, (_, d) => plusDays(first, w * 7 + d))).filter(w => w.some(k => monthOf(k) === month));
  const t = today();
  return (
    <View style={{ gap: 6, paddingTop: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <ArrowButton soft dir="back" size={50} label="Poprzedni miesiąc" onPress={() => setMonth(plusMonths(month, -1))} />
        <Text style={{ flex: 1, textAlign: 'center', fontSize: 20, fontWeight: weight.bold, color: colors.ink }}>{monthLabel(month)}</Text>
        <ArrowButton soft dir="forward" size={50} label="Następny miesiąc" onPress={() => setMonth(plusMonths(month, 1))} />
      </View>
      <View style={{ flexDirection: 'row' }}>{weekdays.map(d => <Text key={d} style={{ flex: 1, textAlign: 'center', fontSize: 16, color: colors.muted }}>{d}</Text>)}</View>
      {weeks.map(w => (
        <View key={w[0]} style={{ flexDirection: 'row', gap: 3 }}>
          {w.map(k => {
            if (monthOf(k) !== month) return <View key={k} style={{ flex: 1 }} />;
            const on = k === value;
            const off = !!min && k < min;
            return (
              <Tap key={k} label={displayDay(k)} selected={on} disabled={off} onPress={() => onChange(k)} bg={on ? colors.green : k === t ? colors.amberSoft : 'transparent'} hover={on ? colors.green : colors.softHover} style={{ flex: 1, height: 48, borderRadius: 13, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontSize: 20, fontWeight: weight.medium, color: on ? colors.white : off ? '#8B9A91' : colors.ink }}>{Number(k.slice(8))}</Text>
              </Tap>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** Dzień (− / +, a po dotknięciu daty cały miesiąc) i godzina w jednym rzędzie. */
export function TermField({ title, date, hour, onDate, onHour, min }: { title: string; date: string; hour: string; onDate: (d: string) => void; onHour: (h: string) => void; min?: string }) {
  const [open, setOpen] = useState(false);
  const step = (n: number) => { const next = plusDays(date, n); if (!min || next >= min) onDate(next); };
  const sign = (text: string, label: string, n: number) => (
    <Tap onPress={() => step(n)} label={label} disabled={n < 0 && !!min && date <= min} bg={colors.soft} hover={colors.softHover} style={{ width: 50, height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: 29, lineHeight: 34, fontWeight: weight.medium, color: n < 0 && min && date <= min ? '#A8BDB0' : colors.green }}>{text}</Text>
    </Tap>
  );
  return (
    <View style={{ gap: 7 }}>
      <Text style={st.label}>{title}</Text>
      <View style={{ padding: 6, borderRadius: 18, backgroundColor: colors.white, boxShadow: cardShadow }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          {sign('−', `${title}: dzień wcześniej`, -1)}
          <Tap onPress={() => setOpen(v => !v)} label={`${title}: ${displayDay(date)}. Pokaż kalendarz`} hover={colors.soft} style={{ flex: 1, height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center' }}>
            <Text numberOfLines={1} style={{ fontSize: 19, fontWeight: weight.medium, color: colors.ink }}>{displayMid(date)}</Text>
          </Tap>
          {sign('+', `${title}: dzień później`, 1)}
          <HourSelect label={`${title}, godzina`} value={hour} onChange={onHour} />
        </View>
        {open ? <MonthPicker value={date} min={min} onChange={d => { onDate(d); setOpen(false); }} /> : null}
      </View>
    </View>
  );
}

/** Wszystkie boksy; zajęte w wybranym terminie są przekreślone. */
export function KennelPicker({ value, free, all, onChange, label = 'Boks', hint = 'Przekreślone są zajęte w tym terminie.' }: { value: number | null; free: number[]; all: number[]; onChange: (k: number) => void; label?: string; hint?: string }) {
  return (
    <View style={{ gap: 7 }}>
      <Text style={st.label}>{label}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4, rowGap: 8 }}>
        {all.map(k => {
          const taken = !free.includes(k);
          const on = value === k && !taken;
          const spare = k === SPARE_KENNEL;
          return (
            <View key={k} style={{ width: spare ? '100%' : '20%', paddingHorizontal: 4 }}>
              <Tap onPress={() => onChange(k)} label={`Boks ${kennelText(k)}, ${taken ? 'zajęty' : 'wolny'}`} selected={on} disabled={taken} bg={on ? kennelColor(k).strong : taken ? '#E4E9E6' : colors.white} hover={on ? kennelColor(k).strong : colors.softHover} style={{ height: 54, borderRadius: 16, alignItems: 'center', justifyContent: 'center', boxShadow: on || taken ? undefined : cardShadow }}>
                <Text style={{ fontSize: 21, fontWeight: weight.bold, color: on ? colors.white : taken ? '#56645C' : colors.ink, textDecorationLine: taken ? 'line-through' : 'none' }}>{spare ? `${k} – łazienka (rezerwowy)` : k}</Text>
              </Tap>
            </View>
          );
        })}
      </View>
      <Text style={st.hint}>{hint}</Text>
    </View>
  );
}

export function CareInputs({ value, onChange }: { value: Care; onChange: (key: CareKey, text: string) => void }) {
  return <>{careFields.map(f => <Field key={f.key} label={f.title} value={value[f.key]} onChange={v => onChange(f.key, v)} multiline />)}</>;
}

/** Karmienie, leki i informacje do czytania; wpisane leki są wyróżnione. */
export function CareView({ care }: { care: Care }) {
  return (
    <View style={{ gap: 12 }}>
      {careFields.map(f => {
        const text = care[f.key];
        const strong = f.key === 'meds' && !!text;
        return (
          <View key={f.key} style={strong ? { padding: 12, borderRadius: 14, backgroundColor: colors.amberSoft } : null}>
            <Text style={{ fontSize: 17, lineHeight: 23, color: strong ? colors.ink : colors.muted }}>{f.title}</Text>
            <Text style={{ fontSize: 19, lineHeight: 26, fontWeight: weight.medium, color: text ? colors.ink : colors.muted }}>{text || f.none}</Text>
          </View>
        );
      })}
    </View>
  );
}
