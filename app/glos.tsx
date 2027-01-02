import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../src/store';
import { dogNamesAnd, ownerName, kennelText } from '../src/lib/booking';
import { formatCare, lastCare } from '../src/lib/care';
import { displayMoment, parseLocal, today, zl } from '../src/lib/dates';
import { bookingNeedsData, isOwnerIncomplete } from '../src/lib/incomplete';
import { holidayNote } from '../src/lib/pricing';
import { chooseDog, parseVoiceBooking, VoiceDraft } from '../src/lib/voice';
import { StayInput, stayPrice, useSaveStay } from '../src/screens/stayParts';
import { Button, Facts, Field, H2, KennelBadge, Note, Panel, Screen, Text, Tile, Warning } from '../src/ui/components';
import { useWide } from '../src/ui/hooks';
import { Icon } from '../src/ui/Icon';
import { colors, weight } from '../src/ui/theme';
import { useSpeech } from '../src/voice/useSpeech';

const score = (d: VoiceDraft) => (d.dogs.length ? 4 : d.candidates.length ? 2 : 0) + (d.arrivalDate ? 1 : 0) + (d.departureDate ? 1 : 0);

export default function VoiceBooking() {
  const { db } = useStore();
  const wide = useWide();
  const insets = useSafeAreaInsets();
  const { save, saving } = useSaveStay();
  const [text, setText] = useState('');
  const [typing, setTyping] = useState(false);
  const [pickedDogId, setPickedDogId] = useState<string | null>(null);
  // imię nowego psa: null = zgodnie z rozpoznaniem, tekst = poprawione lub „to inny pies”
  const [newName, setNewName] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  // wypowiedź, która czeka na samodzielny zapis (gdy wszystko jest jasne)
  const auto = useRef<string | null>(null);
  const t = today();

  // psy z ostatnich pobytów najpierw: podpowiedź pisowni ma ograniczoną długość
  const dogNames = useMemo(() => {
    const last = new Map<string, string>();
    for (const b of db.bookings) for (const id of b.dogIds) if (b.arrival > (last.get(id) ?? '')) last.set(id, b.arrival);
    return [...new Set([...db.dogs].sort((a, b) => (last.get(b.id) ?? '').localeCompare(last.get(a.id) ?? '')).map(d => d.name))];
  }, [db.dogs, db.bookings]);

  const speech = useSpeech(alternatives => {
    // wybierz wariant, w którym rozpoznano najwięcej (pies, daty)
    const best = alternatives.map(a => ({ a, s: score(parseVoiceBooking(a, db, t)) })).sort((x, y) => y.s - x.s)[0];
    auto.current = best.a;
    setText(best.a);
    setPickedDogId(null);
    setNewName(null);
  }, dogNames);
  const showField = typing || !speech.supported;

  const draft = useMemo(() => {
    if (!text.trim() || savedId) return null;
    const d = parseVoiceBooking(text, db, t);
    const picked = pickedDogId ? d.candidates.find(c => c.id === pickedDogId) : undefined;
    return picked ? chooseDog(d, picked) : d;
  }, [text, db, t, pickedDogId, savedId]);

  const isNew = !!draft && (draft.unknownDog || newName !== null);
  const stay: StayInput | null = draft && {
    newDog: isNew ? newName ?? draft.spokenName : undefined,
    ownerId: isNew ? '' : draft.ownerId ?? '', dogIds: isNew ? [] : draft.dogs.map(d => d.id), kennel: draft.kennel,
    arrival: draft.arrivalDate ? parseLocal(draft.arrivalDate, draft.arrivalTime) : null,
    departure: draft.departureDate ? parseLocal(draft.departureDate, draft.departureTime) : null,
    notes: isNew ? undefined : formatCare(lastCare(db, draft.dogs.map(d => d.id))),
  };
  const price = stay ? stayPrice(db, stay) : null;
  const extra = price && holidayNote(price, price.total);
  const choosing = !!draft?.candidates.length && !isNew;
  const problems = draft?.problems.filter(m => !(isNew && m.startsWith('To imię ma kilka psów'))) ?? [];
  const ready = !!stay && !choosing && !problems.length && !!stay.kennel && (price?.total != null || !!price?.pending) && (!isNew || !!stay.newDog?.trim());

  const submit = async () => { if (stay) { const id = await save(stay); if (id) setSavedId(id); } };
  // wszystko zrozumiałe: pobyt zapisuje się od razu, a na następnym ekranie można go cofnąć
  useEffect(() => {
    if (!auto.current || speech.listening || auto.current !== text || !draft) return;
    auto.current = null;
    if (ready) submit();
  }, [text, draft, speech.listening]);

  const again = () => { setText(''); setSavedId(null); setPickedDogId(null); setNewName(null); if (speech.supported) speech.start(); else setTyping(true); };
  const byHand = () => {
    const q = new URLSearchParams();
    if (stay?.newDog !== undefined) q.set('newDog', stay.newDog);
    else if (draft?.dogs.length) q.set('dogIds', draft.dogs.map(d => d.id).join(','));
    if (draft?.arrivalDate) { q.set('date', draft.arrivalDate); q.set('arrivalTime', draft.arrivalTime); }
    if (draft?.departureDate) { q.set('departureDate', draft.departureDate); q.set('departureTime', draft.departureTime); }
    if (draft?.kennel) q.set('kennel', String(draft.kennel));
    router.push(`/pobyt/nowy?${q.toString()}`);
  };

  if (wide) return <Redirect href="/" />;
  if (savedId) return <Saved id={savedId} onUndone={() => { setSavedId(null); setText(''); }} />;
  if (saving) return <Screen title="Zapisuję…" back={false}><Note>„{text.trim()}”</Note></Screen>;

  if (speech.busy) return <Screen title="Rozpoznaję…" back={false}><Note>Zaraz pokażę, co zrozumiałem. To trwa kilka sekund.</Note></Screen>;

  if (draft && stay && !speech.listening && !showField)
    return (
      <Screen title={ready ? 'Czy wszystko się zgadza?' : choosing ? 'O którego psa chodzi?' : 'Czegoś brakuje'} subtitle={`„${text.trim()}”`}>
        {result()}
      </Screen>
    );

  if (showField)
    return (
      <Screen title="Napisz imię psa i termin">
        {!speech.supported ? <Note>Ten telefon nie słucha w przeglądarce. Dotknij pola i użyj mikrofonu na klawiaturze.</Note> : null}
        <Field label="Pies i termin" strong value={text} onChange={v => { setText(v); setPickedDogId(null); setNewName(null); }} hint={`Na przykład: ${db.dogs[0]?.name ?? 'Luna'} od piątku do niedzieli`} multiline />
        {draft && stay ? result() : null}
      </Screen>
    );

  const heard = speech.listening && speech.interim;
  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: 24, paddingTop: 6, paddingBottom: insets.bottom }}>
        <Text accessibilityRole="header" style={{ fontSize: 31, lineHeight: 36, fontWeight: weight.bold, letterSpacing: -0.6, textAlign: 'center', color: colors.ink }}>{speech.listening ? (speech.ready ? 'Mów teraz' : 'Włączam mikrofon…') : 'Powiedz imię psa i\u00a0termin'}</Text>
        <Panel style={{ alignSelf: 'stretch', alignItems: 'center', gap: 6 }}>
          <Note>{heard ? 'Słyszę:' : 'Na przykład:'}</Note>
          <Text style={{ fontSize: 24, lineHeight: 31, fontWeight: weight.bold, textAlign: 'center', color: colors.ink }}>„{heard || `${db.dogs[0]?.name ?? 'Luna'} od piątku do niedzieli`}”</Text>
        </Panel>
        {speech.error ? <Warning>{speech.error}</Warning> : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={speech.listening ? 'Gotowe, skończyłem mówić' : 'Dotknij i mów'}
          onPress={speech.listening ? speech.stop : speech.start}
          style={({ pressed }) => ({ width: 196, height: 196, borderRadius: 98, marginTop: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: speech.listening ? colors.red : colors.green, borderWidth: speech.listening ? 8 + Math.round(speech.level * 24) : 14, borderColor: speech.listening ? '#F6D3CF' : '#D3E8DA', opacity: pressed ? 0.88 : 1 })}
        >
          <Icon name={speech.listening ? 'stop' : 'mic'} size={86} color={colors.white} />
        </Pressable>
        <Text style={{ fontSize: 23, lineHeight: 29, fontWeight: weight.bold, color: colors.ink }}>{speech.listening ? 'Gotowe' : 'Dotknij i mów'}</Text>
        {speech.listening ? <Text style={{ fontSize: 18, lineHeight: 25, textAlign: 'center', color: colors.muted }}>Powiedz wszystko jednym zdaniem. Gdy skończysz, poczekaj chwilę albo dotknij „Gotowe”.</Text> : null}
        {!speech.listening ? <Button kind="secondary" title="Wolę napisać" onPress={() => setTyping(true)} style={{ alignSelf: 'stretch' }} /> : null}
      </View>
    </Screen>
  );

  function result() {
    if (!draft || !stay) return null;
    return (
      <>
        {choosing ? (
          <>
            {draft.candidates.map(c => <Tile key={c.id} leading={<Icon name="paw" size={30} color={colors.green} />} label={c.name} sub={ownerName(db, c.ownerId)} onPress={() => setPickedDogId(c.id)} />)}
            <Button title="Żaden z nich, to nowy pies" kind="secondary" onPress={() => setNewName(draft.spokenName)} />
          </>
        ) : (
          <Panel>
            {isNew ? (
              <Field label="Nowy pies. Popraw imię, jeśli źle słyszę" value={stay.newDog ?? ''} onChange={setNewName} />
            ) : draft.dogs.length ? <H2>{draft.dogs.map(d => d.name).join(' i ')}, {ownerName(db, draft.ownerId ?? '')}</H2> : null}
            <Facts rows={[
              !!stay.arrival && ['Przyjazd', displayMoment(stay.arrival)],
              !!stay.departure && ['Odbiór', displayMoment(stay.departure)],
              !!stay.kennel && ['Boks', String(stay.kennel)],
              ready && ['Cena', price?.total == null ? 'po uzupełnieniu danych' : zl(price.total)],
            ]} />
            {ready && extra ? <Note>{extra}</Note> : null}
            {draft.notes.filter(n => n.startsWith('Boks')).map(n => <Note key={n}>{n}</Note>)}
            {problems.map(m => <Warning key={m}>{m}</Warning>)}
            {!isNew && draft.dogs.length && !problems.length && !price?.pending ? price?.missing.map(m => <Warning key={m}>{m}</Warning>) : null}
          </Panel>
        )}
        {ready ? <Button size="big" title="Zapisz pobyt" onPress={submit} /> : null}
        {!showField ? <Button title="Powiem jeszcze raz" kind={ready ? 'secondary' : 'primary'} onPress={again} /> : null}
        <Button title="Poprawię ręcznie" kind="secondary" onPress={byHand} />
      </>
    );
  }
}

/** Potwierdzenie po zapisaniu głosem – z możliwością cofnięcia, gdy telefon źle usłyszał. */
function Saved({ id, onUndone }: { id: string; onUndone: () => void }) {
  const { db, deleteBooking, deleteOwner } = useStore();
  const [busy, setBusy] = useState(false);
  const b = db.bookings.find(x => x.id === id);
  if (!b) return <Screen title="Pobyt cofnięty"><Button title="Powiem jeszcze raz" onPress={onUndone} /></Screen>;
  const owner = db.owners.find(o => o.id === b.ownerId);
  const needs = bookingNeedsData(db, b);
  const extra = holidayNote(stayPrice(db, b), b.total);

  const undo = async () => {
    setBusy(true);
    const only = owner && isOwnerIncomplete(owner) && !db.bookings.some(x => x.ownerId === owner.id && x.id !== id);
    if ((await deleteBooking(id)) && only) await deleteOwner(owner.id);
    setBusy(false);
    onUndone();
  };

  return (
    <Screen
      footer={(
        <>
          <Button kind="secondary" title={busy ? 'Cofam…' : 'To pomyłka, cofnij'} disabled={busy} onPress={undo} />
          <Button size="big" title="Zobacz w kalendarzu" onPress={() => router.dismissTo('/kalendarz')} />
        </>
      )}
    >
      <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center' }}><Icon name="check" size={52} color={colors.white} /></View>
      <Text accessibilityRole="header" style={{ fontSize: 31, lineHeight: 36, fontWeight: weight.bold, letterSpacing: -0.6, color: colors.ink }}>Pobyt zapisany w kalendarzu</Text>
      <Panel>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <KennelBadge n={b.kennel} size={58} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 25, lineHeight: 30, fontWeight: weight.bold, color: colors.ink }}>{dogNamesAnd(db, b)}</Text>
            <Note>boks {kennelText(b.kennel)}</Note>
          </View>
        </View>
        <Facts rows={[['Przyjazd', displayMoment(b.arrival)], ['Odbiór', displayMoment(b.departure)], ['Cena', b.total === null ? 'po uzupełnieniu danych' : zl(b.total)]]} />
        {extra ? <Note>{extra}</Note> : null}
      </Panel>
      {needs ? (
        <View style={{ padding: 16, borderRadius: 20, backgroundColor: colors.amberSoft, gap: 12 }}>
          <Text style={{ fontSize: 19, lineHeight: 26, color: colors.ink }}>Ten pies jest u nas pierwszy raz. Dane można uzupełnić teraz albo później.</Text>
          <Button kind="dark" title="Uzupełnij dane" onPress={() => router.push(`/uzupelnij/${b.ownerId}`)} />
        </View>
      ) : null}
    </Screen>
  );
}
