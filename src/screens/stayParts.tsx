// Części wspólne dla dodawania pobytu głosem i krok po kroku.
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useStore } from '../store';
import { dogNames, ownerName, validateBooking } from '../lib/booking';
import { dateKey, displayDay, displayDayBrief, localDateKey, localTime, pln, plusDays, today, weekStart } from '../lib/dates';
import { monthLabel, monthOf, plusMonths } from '../lib/history';
import { depositFor, PENDING_PRICE, quote } from '../lib/pricing';
import { Booking, DB, Dog, Owner, uid } from '../lib/types';
import { nextDogColor } from '../lib/colors';
import { placeholderDogNotes, placeholderOwnerName, reminder, splitDogNames } from '../lib/incomplete';
import { confirm, notify } from '../ui/dialog';
import { Button, KennelBadge, TimeGrid } from '../ui/components';
import { colors } from '../ui/theme';

export type StayInput = {
  ownerId: string; dogIds: string[]; kennel: number | null; arrival: string | null; departure: string | null; notes?: string;
  /** Imię (imiona) psa spoza kartoteki – zostanie założony razem z pobytem, dane do uzupełnienia później. */
  newDog?: string;
};

export const stayPrice = (db: DB, s: Pick<StayInput, 'dogIds' | 'arrival' | 'departure' | 'newDog'>) =>
  s.newDog !== undefined
    ? { total: null, days: 0, details: [], missing: [], pending: true }
    : quote(db.settings, db.dogs.filter(d => s.dogIds.includes(d.id)), s.arrival, s.departure);

/** Zapis pobytu z dużym potwierdzeniem na koniec i powrotem na Start. */
export function useSaveStay() {
  const { db, saveBooking, saveOwner, saveDog, deleteOwner, deleteDog } = useStore();
  const [saving, setSaving] = useState(false);

  const save = async (s: StayInput) => {
    // nowy pies: zakładamy go razem z pobytem (właściciel zastępczy, jeśli nie wiadomo, czyj to pies)
    const names = s.newDog === undefined ? [] : splitDogNames(s.newDog);
    if (s.newDog !== undefined && !names.length) return notify('Jak ma na imię pies?', 'Wpisz imię psa, resztę danych uzupełnisz później.');
    const newOwner: Owner | null = names.length && !s.ownerId ? { id: uid(), name: placeholderOwnerName(names), phone: '' } : null;
    const ownerId = newOwner?.id ?? s.ownerId;
    const newDogs: Dog[] = [];
    for (const name of names) newDogs.push({ id: uid(), ownerId, name, size: 'medium', notes: placeholderDogNotes, color: nextDogColor([...db.dogs, ...newDogs], ownerId) });
    const dogIds = names.length ? newDogs.map(d => d.id) : s.dogIds;

    const after: DB = { ...db, owners: newOwner ? [...db.owners, newOwner] : db.owners, dogs: [...db.dogs, ...newDogs] };
    const errors = validateBooking(after, { ...s, ownerId, dogIds });
    if (errors.length) return notify('Jeszcze czegoś brakuje', errors.join('\n'));
    const price = stayPrice(after, { dogIds, arrival: s.arrival, departure: s.departure });
    if (price.total === null && !price.pending) return notify('Nie mogę policzyć ceny', price.missing.join('\n'));

    const b: Booking = {
      id: uid(), ownerId, dogIds, kennel: s.kennel!, arrival: s.arrival!, departure: s.departure!, status: 'reserved',
      total: price.total, deposit: price.total === null ? 0 : depositFor(price.total, db.settings.depositPercent), paid: 0, notes: s.notes?.trim() || undefined, createdAt: new Date().toISOString(),
    };
    setSaving(true);
    let ok = newOwner ? !!(await saveOwner(newOwner)) : true;
    const added: string[] = [];
    for (const d of newDogs) if (ok) { ok = !!(await saveDog(d)); if (ok) added.push(d.id); }
    if (ok) ok = await saveBooking(b);
    // nieudany pobyt (np. boks zajęty w międzyczasie) nie zostawia po sobie pustej karty psa
    if (!ok && newOwner) await deleteOwner(newOwner.id);
    else if (!ok) for (const id of added) await deleteDog(id);
    setSaving(false);
    if (!ok) return;

    if (names.length) reminder.shownOn = today(); // pytamy o dane od razu niżej, więc bez drugiego okna na Starcie
    router.dismissTo('/');
    const summary = `${dogNames(after, b)}, boks ${b.kennel}.\nPrzyjazd: ${displayDayBrief(localDateKey(b.arrival))}, godz. ${localTime(b.arrival)}.`;
    if (!names.length) return void notify('Zapisane', summary);
    if (await confirm('Zapisane', `${summary}\n\nTo nowy pies. Uzupełnić teraz jego dane?`, 'Uzupełnij teraz', false, 'Później')) router.push(`/uzupelnij/${ownerId}`);
  };
  return { save, saving };
}

/** Jeden wiersz podsumowania: pytanie, duża odpowiedź i opcjonalnie „Zmień”. */
export function SummaryRow({ label, value, sub, leading, onChange, changeLabel = 'Zmień' }: { label: string; value: string; sub?: string; leading?: React.ReactNode; onChange?: () => void; changeLabel?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border }}>
      {leading}
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 17, lineHeight: 23, fontWeight: '700', color: colors.muted }}>{label}</Text>
        <Text style={{ fontSize: 22, lineHeight: 29, fontWeight: '800', color: colors.ink }}>{value}</Text>
        {sub ? <Text style={{ fontSize: 19, lineHeight: 26, color: colors.ink }}>{sub}</Text> : null}
      </View>
      {onChange ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`${changeLabel}: ${label}`} onPress={onChange} style={{ minHeight: 52, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 14, borderWidth: 2, borderColor: colors.green, backgroundColor: colors.white }}>
          <Text style={{ fontSize: 18, fontWeight: '800', color: colors.green }}>{changeLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function StaySummary({ stay, onChange, onOtherDog }: { stay: StayInput; onChange?: { dog: () => void; arrival: () => void; departure: () => void; kennel: () => void }; onOtherDog?: () => void }) {
  const { db } = useStore();
  const price = stayPrice(db, stay);
  const names = db.dogs.filter(d => stay.dogIds.includes(d.id)).map(d => d.name).join(' i ');
  const when = (iso: string | null) => (iso ? displayDayBrief(localDateKey(iso)) : 'nie podano');
  const hour = (iso: string | null) => (iso ? `godz. ${localTime(iso)}` : undefined);
  return (
    <View>
      {stay.newDog !== undefined ? (
        <SummaryRow label="Nowy pies" value={splitDogNames(stay.newDog).join(' i ') || 'wpisz imię'} sub="Dane uzupełnisz później" onChange={onChange?.dog} />
      ) : (
        <SummaryRow label="Pies" value={names || 'nie rozpoznano'} sub={stay.ownerId ? ownerName(db, stay.ownerId) : undefined} onChange={onChange?.dog ?? onOtherDog} changeLabel={onOtherDog ? 'To inny' : undefined} />
      )}
      <SummaryRow label="Przyjazd" value={when(stay.arrival)} sub={hour(stay.arrival)} onChange={onChange?.arrival} />
      <SummaryRow label="Odbiór" value={when(stay.departure)} sub={hour(stay.departure)} onChange={onChange?.departure} />
      {stay.kennel ? <SummaryRow label="Miejsce" value={`Boks ${stay.kennel}`} leading={<KennelBadge n={stay.kennel} size={48} />} onChange={onChange?.kennel} /> : null}
      {price.total !== null ? <SummaryRow label="Cena" value={pln(price.total)} /> : price.pending ? <SummaryRow label="Cena" value={PENDING_PRICE} /> : null}
    </View>
  );
}

const weekdays = ['pn', 'wt', 'śr', 'cz', 'pt', 'sb', 'nd'];

/** Kalendarz miesiąca z dużymi polami (zamiast małego kalendarza przeglądarki). */
export function MonthPicker({ value, onChange, min, rangeStart }: { value: string | null; onChange: (key: string) => void; min?: string; rangeStart?: string }) {
  const [month, setMonth] = useState(monthOf(value ?? min ?? today()));
  const first = weekStart(`${month}-01`);
  const weeks = Array.from({ length: 6 }, (_, w) => Array.from({ length: 7 }, (_, d) => plusDays(first, w * 7 + d))).filter(w => w.some(k => monthOf(k) === month));
  const t = dateKey(new Date());
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Button title="‹" kind="outline" label="Poprzedni miesiąc" onPress={() => setMonth(plusMonths(month, -1))} style={{ width: 64 }} />
        <Text style={{ flex: 1, textAlign: 'center', fontSize: 22, fontWeight: '900', color: colors.ink }}>{monthLabel(month)}</Text>
        <Button title="›" kind="outline" label="Następny miesiąc" onPress={() => setMonth(plusMonths(month, 1))} style={{ width: 64 }} />
      </View>
      <View style={{ flexDirection: 'row' }}>
        {weekdays.map(d => <Text key={d} style={{ flex: 1, textAlign: 'center', fontSize: 18, fontWeight: '700', color: colors.muted }}>{d}</Text>)}
      </View>
      {weeks.map(w => (
        <View key={w[0]} style={{ flexDirection: 'row', gap: 4 }}>
          {w.map(k => {
            if (monthOf(k) !== month) return <View key={k} style={{ flex: 1 }} />;
            const on = k === value;
            const start = k === rangeStart;
            const between = !!rangeStart && !!value && k > rangeStart && k < value;
            const off = !!min && k < min;
            return (
              <Pressable
                key={k}
                accessibilityRole="button"
                accessibilityLabel={displayDay(k)}
                accessibilityState={{ selected: on, disabled: off }}
                disabled={off}
                onPress={() => onChange(k)}
                style={({ pressed }) => ({ flex: 1, height: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1,
                  backgroundColor: on ? colors.green : start || between ? '#CFE6D7' : off ? 'transparent' : colors.white, borderWidth: k === t ? 3 : off ? 0 : 1, borderColor: k === t ? colors.green : colors.inputBorder })}
              >
                <Text style={{ fontSize: 21, fontWeight: '800', color: on ? colors.white : off ? '#8B9A91' : colors.ink }}>{Number(k.slice(8))}</Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** Godzina: najpierw tylko wybrana wartość; pełna lista dopiero po „Zmień”. */
export function HourPicker({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  if (open) return <TimeGrid label={label} value={value} onChange={v => { onChange(v); setOpen(false); }} />;
  return <SummaryRow label={label} value={value} onChange={() => setOpen(true)} />;
}
