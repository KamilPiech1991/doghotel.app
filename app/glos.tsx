import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useStore } from '../src/store';
import { ownerName } from '../src/lib/booking';
import { parseLocal, today } from '../src/lib/dates';
import { chooseDog, parseVoiceBooking, VoiceDraft } from '../src/lib/voice';
import { useSpeech } from '../src/voice/useSpeech';
import { Button, DogAvatar, Field, H1, Note, Panel, Screen, Tile, Warning } from '../src/ui/components';
import { Icon } from '../src/ui/Icon';
import { colors } from '../src/ui/theme';
import { StayInput, stayPrice, StaySummary, useSaveStay } from '../src/screens/stayParts';

const score = (d: VoiceDraft) => (d.dogs.length ? 4 : d.candidates.length ? 2 : 0) + (d.arrivalDate ? 1 : 0) + (d.departureDate ? 1 : 0);

export default function VoiceBooking() {
  const { db } = useStore();
  const { save, saving } = useSaveStay();
  const [text, setText] = useState('');
  const [typing, setTyping] = useState(false);
  const [pickedDogId, setPickedDogId] = useState<string | null>(null);
  const t = today();

  const speech = useSpeech(alternatives => {
    // wybierz wariant, w którym rozpoznano najwięcej (pies, daty)
    const best = alternatives.map(a => ({ a, s: score(parseVoiceBooking(a, db, t)) })).sort((x, y) => y.s - x.s)[0];
    setText(best.a);
    setPickedDogId(null);
  });
  const showField = typing || !speech.supported;

  const draft = useMemo(() => {
    if (!text.trim()) return null;
    const d = parseVoiceBooking(text, db, t);
    const picked = pickedDogId ? d.candidates.find(c => c.id === pickedDogId) : undefined;
    return picked ? chooseDog(d, picked) : d;
  }, [text, db, t, pickedDogId]);

  const stay: StayInput | null = draft && {
    ownerId: draft.ownerId ?? '', dogIds: draft.dogs.map(d => d.id), kennel: draft.kennel,
    arrival: draft.arrivalDate ? parseLocal(draft.arrivalDate, draft.arrivalTime) : null,
    departure: draft.departureDate ? parseLocal(draft.departureDate, draft.departureTime) : null,
    notes: `Dodano głosem: „${text.trim()}”`,
  };
  const price = stay ? stayPrice(db, stay) : null;
  const ready = !!draft && !!stay && !draft.problems.length && !!stay.kennel && price?.total != null;
  const unknownDog = !!draft && !draft.dogs.length && !draft.candidates.length;

  const again = () => { setText(''); setPickedDogId(null); if (speech.supported) speech.start(); else setTyping(true); };
  const byHand = () => {
    const q = new URLSearchParams();
    if (draft?.dogs.length) q.set('dogIds', draft.dogs.map(d => d.id).join(','));
    if (draft?.arrivalDate) { q.set('date', draft.arrivalDate); q.set('arrivalTime', draft.arrivalTime); }
    if (draft?.departureDate) { q.set('departureDate', draft.departureDate); q.set('departureTime', draft.departureTime); }
    if (draft?.kennel) q.set('kennel', String(draft.kennel));
    router.push(`/pobyt/nowy?${q.toString()}`);
  };

  if (draft && stay && !speech.listening && !showField)
    return (
      <Screen back title="Dodaj psa głosem">
        <H1>{ready ? 'Czy wszystko się zgadza?' : unknownDog ? 'Nie znam tego psa' : draft.candidates.length ? 'O którego psa chodzi?' : 'Czegoś brakuje'}</H1>
        <Note>„{text.trim()}”</Note>
        {result()}
      </Screen>
    );

  return (
    <Screen back title="Dodaj psa głosem">
      {speech.supported ? (
        <>
          <H1>{speech.listening ? 'Słucham…' : 'Dotknij i powiedz'}</H1>
          <View style={{ backgroundColor: '#FFF6DD', borderRadius: 20, padding: 18, gap: 4 }}>
            <Text style={{ fontSize: 18, fontWeight: '700', color: colors.muted }}>{speech.listening && speech.interim ? 'Słyszę:' : 'Na przykład:'}</Text>
            <Text style={{ fontSize: 25, lineHeight: 33, fontWeight: '800', color: colors.ink }}>„{speech.listening && speech.interim ? speech.interim : `${db.dogs[0]?.name ?? 'Luna'} od piątku do niedzieli`}”</Text>
          </View>
          <View style={{ alignItems: 'center', gap: 14, paddingVertical: 18 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={speech.listening ? 'Skończyłem mówić' : 'Mów'}
              onPress={speech.listening ? speech.stop : speech.start}
              style={({ pressed }) => ({ width: 196, height: 196, borderRadius: 98, alignItems: 'center', justifyContent: 'center', backgroundColor: speech.listening ? colors.red : colors.green, borderWidth: 10, borderColor: speech.listening ? '#F3CBC7' : '#CFE6D7', opacity: pressed ? 0.85 : 1 })}
            >
              <Icon name={speech.listening ? 'stop' : 'mic'} size={100} color={colors.white} />
            </Pressable>
            <Text style={{ fontSize: 23, fontWeight: '900', color: speech.listening ? colors.red : colors.green }}>{speech.listening ? 'Dotknij, gdy skończysz' : 'Mów'}</Text>
          </View>
          {speech.error ? <Warning>{speech.error}</Warning> : null}
        </>
      ) : <Warning>Ten telefon nie słucha w przeglądarce. Dotknij pola niżej i użyj mikrofonu na klawiaturze.</Warning>}

      {showField ? (
        <>
          <Field label="Napisz albo podyktuj" value={text} onChange={v => { setText(v); setPickedDogId(null); }} placeholder="Luna od piątku do niedzieli" multiline />
          {draft && stay ? result() : null}
        </>
      ) : !speech.listening ? <Button title="Wolę napisać" kind="outline" onPress={() => setTyping(true)} /> : null}
    </Screen>
  );

  function result() {
    if (!draft || !stay) return null;
    return (
      <>
        {draft.candidates.length ? (
          <>
            {draft.candidates.map(c => <Tile key={c.id} leading={<DogAvatar dog={c} size={48} />} label={c.name} sub={ownerName(db, c.ownerId)} onPress={() => setPickedDogId(c.id)} />)}
          </>
        ) : unknownDog ? <Note>Powiedz imię jeszcze raz albo dodaj psa do kartoteki.</Note> : (
          <Panel>
            <StaySummary stay={stay} />
            {draft.notes.filter(n => n.startsWith('Boks')).map(n => <Note key={n}>{n}</Note>)}
            {draft.problems.map(m => <Warning key={m}>{m}</Warning>)}
            {price?.total == null && draft.dogs.length > 2 ? price?.missing.map(m => <Warning key={m}>{m}</Warning>) : null}
          </Panel>
        )}
        {ready ? <Button title={saving ? 'Zapisuję…' : 'Tak, zapisz'} onPress={() => save(stay)} disabled={saving} /> : null}
        {!showField ? <Button title={ready ? 'Nie, powiem jeszcze raz' : 'Powiem jeszcze raz'} kind={ready ? 'outline' : 'primary'} onPress={again} /> : null}
        {unknownDog ? <Button title="Dodaj nowego psa" kind="outline" onPress={() => router.push('/klient/nowy')} /> : <Button title="Poprawię ręcznie" kind="outline" onPress={byHand} />}
      </>
    );
  }
}
