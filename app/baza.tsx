import { useMemo, useState } from 'react';
import { Linking, View } from 'react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useStore } from '../src/store';
import { sheetUrl } from '../src/backend/supabase';
import { dogNames, ownerName } from '../src/lib/booking';
import { displayDate, today, zl } from '../src/lib/dates';
import { buildClientExport, exportFileName } from '../src/lib/exportClients';
import { bookingPhase, dogStays, filterHistory, PhaseFilter } from '../src/lib/history';
import { dogSizeText, isDogIncomplete, isOwnerIncomplete } from '../src/lib/incomplete';
import { dueOf } from '../src/lib/report';
import { plain } from '../src/lib/search';
import { Booking, Owner } from '../src/lib/types';
import { openStay } from '../src/nav';
import { saveExcel } from '../src/excel';
import { notify } from '../src/ui/dialog';
import { Button, Field, H2, KennelBadge, Note, Panel, Screen, Switcher, Tap, Text } from '../src/ui/components';
import { useWide } from '../src/ui/hooks';
import { Due, Table } from '../src/ui/Table';
import { colors, weight } from '../src/ui/theme';

type Tab = 'klienci' | 'psy' | 'pobyty';
const PAGE = 40;
const phaseText: Record<PhaseFilter, string> = { all: 'Wszystkie', upcoming: 'Nadchodzące', current: 'Na miejscu', finished: 'Zakończone', cancelled: 'Anulowane' };
const date = (iso?: string) => (iso ? displayDate(iso).slice(0, 10) : '');

export default function Base() {
  const { db } = useStore();
  const wide = useWide();
  const p = useLocalSearchParams<{ tab?: Tab }>();
  const [tab, setTab] = useState<Tab>(p.tab ?? 'klienci');
  const [query, setQuery] = useState('');
  const [phase, setPhase] = useState<PhaseFilter>('all');
  const [picked, setPicked] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [opening, setOpening] = useState(false);

  const words = plain(query).split(/\s+/).filter(Boolean);
  const hit = (...texts: (string | undefined)[]) => { const all = plain(texts.filter(Boolean).join(' ')); const digits = texts.join(' ').replace(/\D/g, ''); return words.every(w => all.includes(w) || (/^\d{3,}$/.test(w) && digits.includes(w))); };
  const ofOwner = useMemo(() => {
    const m = new Map<string, Booking[]>();
    for (const b of [...db.bookings].sort((x, y) => y.arrival.localeCompare(x.arrival))) if (b.status !== 'cancelled') m.set(b.ownerId, [...(m.get(b.ownerId) ?? []), b]);
    return m;
  }, [db.bookings]);

  if (!wide) return <Redirect href="/klienci" />;

  const owners = db.owners.filter(o => hit(o.name, o.phone, ...db.dogs.filter(d => d.ownerId === o.id).map(d => d.name))).sort((a, b) => a.name.localeCompare(b.name, 'pl'));
  const dogs = db.dogs.map(d => ({ d, o: db.owners.find(o => o.id === d.ownerId) })).filter(({ d, o }) => hit(d.name, d.breed, o?.name, o?.phone)).sort((a, b) => a.d.name.localeCompare(b.d.name, 'pl'));
  const stays = filterHistory(db, { query, phase, month: null });
  const shown = tab === 'klienci' ? owners.length : tab === 'psy' ? dogs.length : stays.length;
  const card = tab !== 'pobyty' ? db.owners.find(o => o.id === picked) : undefined;
  // przy otwartej karcie klienta jest mniej miejsca: chowamy mniej ważne kolumny
  const slim = <T,>(list: T[], ...drop: number[]) => (card ? list.filter((_, i) => !drop.includes(i)) : list);
  const change = (f: () => void) => { f(); setLimit(PAGE); };

  const openSheet = async () => {
    // karta otwierana od razu po kliknięciu, inaczej przeglądarka ją zablokuje
    const win = window.open('about:blank');
    setOpening(true);
    const url = await sheetUrl();
    setOpening(false);
    if (url && win) { win.opener = null; win.location.href = url; } else {
      win?.close();
      if (url) Linking.openURL(url);
      else notify('Arkusz nie jest jeszcze podłączony', 'Podłączysz go według instrukcji „Arkusz Google”. Do tego czasu możesz pobrać dane do Excela.');
    }
  };

  // autor (początek e-maila) zajmuje miejsce telefonu, żeby kwoty zmieściły się na ekranie; cały e-mail jest w szczegółach
  const authors = db.bookings.some(b => b.createdBy);
  return (
    <Screen
      full
      title="Cała baza"
      subtitle="Wszystko, co jest w arkuszu: klienci, psy i pobyty"
      right={(
        <>
          <Button size="small" kind="secondary" title={opening ? 'Otwieram…' : 'Otwórz Arkusz Google'} disabled={opening} onPress={openSheet} style={{ minHeight: 54, backgroundColor: colors.white }} />
          <Button size="small" title="Pobierz do Excela" onPress={() => saveExcel(() => buildClientExport(db), exportFileName(today()))} style={{ minHeight: 54 }} />
        </>
      )}
    >
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16 }}>
        <Switcher
          label="Co pokazać" height={50} value={tab} onChange={v => change(() => setTab(v))}
          options={[{ id: 'klienci', name: 'Klienci', count: db.owners.length }, { id: 'psy', name: 'Psy', count: db.dogs.length }, { id: 'pobyty', name: 'Pobyty', count: db.bookings.length }]}
        />
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12, flexGrow: 1, justifyContent: 'flex-end' }}>
          <View style={{ flexGrow: 1, maxWidth: 420 }}><Field label="Szukaj: pies, klient lub telefon" value={query} onChange={v => change(() => setQuery(v))} /></View>
          <Button size="small" icon="plus" kind="secondary" title="Dodaj klienta" onPress={() => router.push('/klient/nowy')} style={{ minHeight: 58 }} />
        </View>
      </View>
      {tab === 'pobyty' ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {(Object.keys(phaseText) as PhaseFilter[]).map(k => (
            <Tap key={k} onPress={() => change(() => setPhase(k))} selected={phase === k} bg={phase === k ? colors.green : colors.white} hover={phase === k ? colors.green : colors.softHover} style={{ minHeight: 48, paddingHorizontal: 18, borderRadius: 14, justifyContent: 'center' }}>
              <Text style={{ fontSize: 18, fontWeight: weight.medium, color: phase === k ? colors.white : colors.green }}>{phaseText[k]}</Text>
            </Tap>
          ))}
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 22, marginTop: 4 }}>
        <Panel style={{ flexGrow: 999, flexShrink: 1, flexBasis: 620, minWidth: 0, borderRadius: 24, paddingHorizontal: 22, paddingBottom: 12 }}>
          {!shown ? <Note>{words.length ? 'Nic nie znaleziono. Sprawdź pisownię albo wpisz krótsze słowo.' : 'Tu nie ma jeszcze żadnych danych.'}</Note> : null}
          {shown && tab === 'klienci' ? (
            <Table
              minWidth={card ? 620 : 860}
              columns={slim([{ title: 'Klient', flex: 1.7 }, { title: 'Telefon', width: 124 }, { title: 'Psy', flex: 1.2 }, { title: 'Pobyty', width: 62, right: true }, { title: 'Ostatni', width: 106 }, { title: 'Suma', width: 96, right: true }, { title: 'Do zapłaty', width: 104, right: true }], 3, 4)}
              rows={owners.slice(0, limit).map(o => {
                const list = ofOwner.get(o.id) ?? [];
                const due = list.reduce((s, b) => s + dueOf(b), 0);
                return {
                  id: o.id, label: o.name, selected: o.id === picked, onPress: () => setPicked(o.id === picked ? null : o.id),
                  cells: slim([o.name, o.phone, db.dogs.filter(d => d.ownerId === o.id).map(d => d.name).join(', '), String(list.length), date(list[0]?.arrival), zl(list.reduce((s, b) => s + (b.total ?? 0), 0)), <Due open={due > 0} text={zl(due)} />], 3, 4),
                };
              })}
            />
          ) : null}
          {shown && tab === 'psy' ? (
            <Table
              minWidth={card ? 620 : 860}
              columns={slim([{ title: 'Pies', flex: 1.1 }, { title: 'Klient', flex: 1.6 }, { title: 'Wielkość', width: 110 }, { title: 'Waga', width: 70 }, { title: 'Rasa', flex: 1 }, { title: 'Pobyty', width: 62, right: true }, { title: 'Uwagi', flex: 1.7 }], 4, 6)}
              rows={dogs.slice(0, limit).map(({ d, o }) => ({
                id: d.id, label: d.name, selected: !!o && o.id === picked, onPress: () => setPicked(o && o.id !== picked ? o.id : null),
                cells: slim([d.name, o?.name ?? '', isDogIncomplete(d) ? 'nieznana' : dogSizeText(d), d.weight ? `${d.weight} kg` : '', d.breed ?? '', String(dogStays(db, d.id).length), d.notes ?? ''], 4, 6),
              }))}
            />
          ) : null}
          {shown && tab === 'pobyty' ? (
            <Table
              minWidth={1080} strong={3}
              columns={[{ title: 'Przyjazd', width: 104 }, { title: 'Odbiór', width: 104 }, { title: 'Boks', width: 46 }, { title: 'Psy', flex: 1.1 }, { title: 'Klient', flex: 1.5 }, authors ? { title: 'Dodane przez', width: 122 } : { title: 'Telefon', width: 122 }, { title: 'Status', width: 116 }, { title: 'Cena', width: 92, right: true }, { title: 'Wpłacono', width: 92, right: true }, { title: 'Do zapłaty', width: 98, right: true }]}
              rows={stays.slice(0, limit).map(b => ({
                id: b.id, label: `${dogNames(db, b)}, ${date(b.arrival)}`, onPress: () => openStay(b.id, true),
                cells: [date(b.arrival), date(b.departure), b.originalKennel ? <View style={{ alignItems: 'center', width: 40 }}><KennelBadge n={b.kennel} size={34} /><Text style={{ fontSize: 16, lineHeight: 20, color: colors.muted }}>był {b.originalKennel}</Text></View> : <KennelBadge n={b.kennel} size={34} />, dogNames(db, b), ownerName(db, b.ownerId), authors ? b.createdBy?.split('@')[0] ?? '' : db.owners.find(o => o.id === b.ownerId)?.phone ?? '', { upcoming: 'nadchodzi', current: 'na miejscu', finished: 'zakończony', cancelled: 'anulowany' }[bookingPhase(b)], b.total === null ? 'później' : zl(b.total), zl(b.paid), <Due open={dueOf(b) > 0} text={zl(dueOf(b))} />],
              }))}
            />
          ) : null}
          {shown > limit ? <Button kind="secondary" title={tab === 'pobyty' ? `Pokaż starsze pobyty (${shown - limit})` : `Pokaż więcej (${shown - limit})`} onPress={() => setLimit(l => l + PAGE)} style={{ marginBottom: 8 }} /> : null}
        </Panel>
        {card ? <OwnerCard owner={card} stays={ofOwner.get(card.id) ?? []} onClose={() => setPicked(null)} /> : null}
      </View>
    </Screen>
  );
}

function OwnerCard({ owner, stays, onClose }: { owner: Owner; stays: Booking[]; onClose: () => void }) {
  const { db } = useStore();
  const dogs = db.dogs.filter(d => d.ownerId === owner.id);
  const missing = isOwnerIncomplete(owner) || dogs.some(isDogIncomplete);
  return (
    <Panel style={{ flexGrow: 1, flexShrink: 1, flexBasis: 330, minWidth: 0, borderRadius: 24, padding: 22 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <Text style={{ flex: 1, fontSize: 24, lineHeight: 29, fontWeight: weight.bold, color: colors.ink }}>{owner.name}</Text>
        <Button size="small" kind="secondary" title="Zamknij" onPress={onClose} style={{ backgroundColor: colors.soft }} />
      </View>
      <Text style={{ fontSize: 21, lineHeight: 28, color: colors.ink }}>{owner.phone || 'Brak telefonu'}</Text>
      {owner.notes ? <Note>{owner.notes}</Note> : null}
      <H2>Psy</H2>
      {dogs.map(d => (
        <View key={d.id}>
          <Text style={{ fontSize: 20, lineHeight: 26, fontWeight: weight.bold, color: colors.ink }}>{d.name}</Text>
          <Note>{[dogSizeText(d), d.weight ? `${d.weight} kg` : '', d.breed].filter(Boolean).join(', ')}</Note>
          {d.notes && !isDogIncomplete(d) ? <Note>{d.notes}</Note> : null}
        </View>
      ))}
      {!dogs.length ? <Note>Brak psów</Note> : null}
      <H2>Ostatnie pobyty</H2>
      {stays.slice(0, 5).map(b => (
        <Tap key={b.id} onPress={() => openStay(b.id, true)} label={`Pobyt ${date(b.arrival)}`} bg={colors.soft} hover={colors.softHover} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 14 }}>
          <KennelBadge n={b.kennel} size={38} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 18, lineHeight: 24, fontWeight: weight.medium, color: colors.ink }}>{date(b.arrival)} – {date(b.departure)}</Text>
            <Text style={{ fontSize: 17, lineHeight: 23, color: colors.muted }}>{dogNames(db, b)}, {b.total === null ? 'cena później' : zl(b.total)}</Text>
          </View>
        </Tap>
      ))}
      {!stays.length ? <Note>Jeszcze nie było pobytu.</Note> : null}
      <Button title={missing ? 'Uzupełnij dane' : 'Zmień dane klienta'} onPress={() => router.push(missing ? `/uzupelnij/${owner.id}` : `/klient/${owner.id}`)} />
      {!missing && dogs.length ? <Button kind="secondary" title="Nowy pobyt" onPress={() => router.push(`/pobyt/nowy?ownerId=${owner.id}`)} /> : null}
    </Panel>
  );
}
