import { useState } from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { useStore } from '../store';
import { incompleteList, isDogIncomplete, isOwnerIncomplete, placeholderDogNotes } from '../lib/incomplete';
import { pln } from '../lib/dates';
import { depositFor, quote } from '../lib/pricing';
import { Dog, Owner, Size, sizeLabel, sizes } from '../lib/types';
import { normalize } from '../lib/voice';
import { notify } from '../ui/dialog';
import { Button, DogAvatar, Field, H2, Note, Panel, Row, Screen, st, Tile } from '../ui/components';
import { colors } from '../ui/theme';

type Draft = { name: string; size: Size | null; notes: string };

/** Uzupełnienie danych psa dodanego samym imieniem: czyj to pies, telefon, wielkość. Na koniec liczy cenę pobytu. */
export function CompleteData({ ownerId }: { ownerId: string }) {
  const { db, saveOwner, saveDog, saveBooking, deleteOwner } = useStore();
  const owner = db.owners.find(o => o.id === ownerId);
  const [todo] = useState(() => incompleteList(db).find(t => t.owner.id === ownerId));
  const askOwner = !!owner && isOwnerIncomplete(owner);
  const [known, setKnown] = useState(false);
  const [knownId, setKnownId] = useState('');
  const [search, setSearch] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState(owner?.phone ?? '');
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() =>
    Object.fromEntries((todo?.dogs ?? []).map(d => [d.id, { name: d.name, size: isDogIncomplete(d) ? null : d.size, notes: (d.notes ?? '').replace(placeholderDogNotes, '').trim() }])));
  const [saving, setSaving] = useState(false);
  const set = (id: string, patch: Partial<Draft>) => setDrafts(p => ({ ...p, [id]: { ...p[id], ...patch } }));

  if (!owner || !todo) return <Screen back title="Uzupełnij dane"><Note>Wszystkie dane są już uzupełnione.</Note><Button title="Wróć na Start" onPress={() => router.dismissTo('/')} /></Screen>;

  const words = normalize(search).split(/\s+/).filter(Boolean);
  const owners = db.owners.filter(o => !isOwnerIncomplete(o) && words.every(w => normalize(`${o.name} ${o.phone}`).includes(w))).sort((a, b) => a.name.localeCompare(b.name, 'pl'));

  const save = async () => {
    const missing = [
      askOwner && !known && !name.trim() ? 'imię i nazwisko właściciela' : '',
      askOwner && known && !knownId ? 'wybór klienta z listy' : '',
      ...todo.dogs.flatMap(d => [drafts[d.id].name.trim() ? '' : 'imię psa', drafts[d.id].size ? '' : `wielkość psa ${drafts[d.id].name}`]),
    ].filter(Boolean);
    if (missing.length) return notify('Jeszcze czegoś brakuje', `Uzupełnij: ${missing.join(', ')}.`);

    const target: Owner = askOwner && known ? db.owners.find(o => o.id === knownId)! : { ...owner, name: askOwner ? name.trim() : owner.name, phone: phone.trim() };
    const dogs: Dog[] = todo.dogs.map(d => ({ ...d, ownerId: target.id, name: drafts[d.id].name.trim(), size: drafts[d.id].size!, notes: drafts[d.id].notes.trim() || undefined }));
    const all = [...db.dogs.filter(d => !dogs.some(x => x.id === d.id)), ...dogs];

    setSaving(true);
    let ok = known ? true : !!(await saveOwner(target));
    for (const d of dogs) if (ok) ok = !!(await saveDog(d));
    let total = 0;
    for (const b of db.bookings.filter(x => x.dogIds.some(id => dogs.some(d => d.id === id)))) {
      if (!ok) break;
      const price = b.total ?? quote(db.settings, all.filter(d => b.dogIds.includes(d.id)), b.arrival, b.departure).total;
      const priced = b.total === null && price !== null;
      if (priced && b.status !== 'cancelled') total += price;
      if (priced || b.ownerId !== target.id) ok = await saveBooking({ ...b, ownerId: target.id, total: price, deposit: priced ? depositFor(price, db.settings.depositPercent) : b.deposit });
    }
    // pies trafił do istniejącego klienta – karta zastępcza nie jest już potrzebna
    if (ok && target.id !== owner.id) ok = await deleteOwner(owner.id);
    setSaving(false);
    if (!ok) return;
    router.dismissTo('/');
    notify('Dane uzupełnione', total ? `${dogs.map(d => d.name).join(', ')}. Cena pobytu: ${pln(total)}.` : dogs.map(d => d.name).join(', '));
  };

  return (
    <Screen back title="Uzupełnij dane">
      {todo.dogs.map(d => (
        <Panel key={d.id}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <DogAvatar dog={{ ...d, name: drafts[d.id].name }} size={52} />
            <View style={{ flex: 1 }}><H2>{drafts[d.id].name || 'Pies'}</H2></View>
          </View>
          <Field label="Imię psa" value={drafts[d.id].name} onChange={v => set(d.id, { name: v })} />
          <Text style={st.label}>Jaki duży?</Text>
          <Row>{sizes.map(s => <Tile key={s} label={sizeLabel[s]} active={drafts[d.id].size === s} onPress={() => set(d.id, { size: s })} style={{ flex: 1 }} />)}</Row>
          <Field label="Karmienie, leki, zachowanie (jeśli są)" value={drafts[d.id].notes} onChange={v => set(d.id, { notes: v })} multiline />
        </Panel>
      ))}

      {askOwner ? (
        <Panel>
          <H2>Czyj to pies?</H2>
          {db.owners.some(o => !isOwnerIncomplete(o)) ? (
            <Row>
              <Tile label="Nowy klient" active={!known} onPress={() => setKnown(false)} style={{ flex: 1 }} />
              <Tile label="Jest na liście" active={known} onPress={() => setKnown(true)} style={{ flex: 1 }} />
            </Row>
          ) : null}
          {known ? (
            <>
              <Field label="Szukaj klienta" value={search} onChange={setSearch} placeholder="Nazwisko lub telefon" />
              {owners.slice(0, 6).map(o => <Tile key={o.id} label={`${knownId === o.id ? '✓ ' : ''}${o.name}`} sub={o.phone || undefined} active={knownId === o.id} onPress={() => setKnownId(o.id)} />)}
              {owners.length > 6 ? <Note>Nie widać klienta? Wpisz nazwisko wyżej.</Note> : null}
            </>
          ) : (
            <>
              <Field label="Imię i nazwisko" value={name} onChange={setName} />
              <Field label="Telefon" value={phone} onChange={setPhone} keyboardType="phone-pad" />
            </>
          )}
        </Panel>
      ) : <Note>Właściciel: {owner.name}</Note>}

      <Button title={saving ? 'Zapisuję…' : 'Zapisz dane'} onPress={save} disabled={saving} />
      <Text style={{ fontSize: 17, lineHeight: 24, color: colors.muted, textAlign: 'center' }}>Po zapisaniu policzę cenę pobytu.</Text>
    </Screen>
  );
}
