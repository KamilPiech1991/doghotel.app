import { useState } from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { useStore } from '../store';
import { freeKennels, kennelNumbers, ownerName } from '../lib/booking';
import { kennelColor } from '../lib/colors';
import { displayDayBrief, isValidDateKey, isValidTime, parseLocal, today } from '../lib/dates';
import { dogSizeText } from '../lib/incomplete';
import { normalize } from '../lib/voice';
import { Button, DogAvatar, Field, H1, Note, Panel, Row, Screen, Tile, Warning } from '../ui/components';
import { colors } from '../ui/theme';
import { HourPicker, MonthPicker, StayInput, stayPrice, StaySummary, useSaveStay } from './stayParts';

export type StayPreset = { ownerId?: string; kennel?: number; date?: string; dogIds?: string[]; arrivalTime?: string; departureDate?: string; departureTime?: string; newDog?: string };

const LIMIT = 6;
const validDate = (d?: string) => (d && isValidDateKey(d) ? d : null);
const validTime = (t: string | undefined, fallback: string) => (t && isValidTime(t) ? t : fallback);

/** Nowy pobyt: jedno pytanie na ekran (pies → przyjazd → odbiór → sprawdź i zapisz). */
export function StayWizard({ preset = {} }: { preset?: StayPreset }) {
  const { db } = useStore();
  const { save, saving } = useSaveStay();
  const [dogIds, setDogIds] = useState<string[]>((preset.dogIds ?? []).filter(id => db.dogs.some(d => d.id === id)));
  const [arrivalDate, setArrivalDate] = useState(validDate(preset.date));
  const [arrivalTime, setArrivalTime] = useState(validTime(preset.arrivalTime, '10:00'));
  const [departureDate, setDepartureDate] = useState(validDate(preset.departureDate));
  const [departureTime, setDepartureTime] = useState(validTime(preset.departureTime, '15:00'));
  const [chosenKennel, setKennel] = useState<number | null>(preset.kennel ?? null);
  const [pickKennel, setPickKennel] = useState(false);
  const [notes, setNotes] = useState('');
  const [search, setSearch] = useState('');
  // imię psa, którego nie ma w kartotece (undefined = wybieramy z listy)
  const [newDog, setNewDog] = useState<string | undefined>(preset.newDog);
  const complete = (dogIds.length > 0 || !!newDog?.trim()) && !!arrivalDate && !!departureDate;
  const [step, setStep] = useState(complete ? 4 : 1);
  // poprawka z podsumowania („Zmień”) wraca prosto do podsumowania
  const [fixing, setFixing] = useState(false);

  const arrival = arrivalDate ? parseLocal(arrivalDate, arrivalTime) : null;
  const departure = departureDate ? parseLocal(departureDate, departureTime) : null;
  const free = freeKennels(db, arrival, departure);
  const kennel = chosenKennel !== null && free.includes(chosenKennel) ? chosenKennel : free[0] ?? null;
  const ownerId = newDog !== undefined ? preset.ownerId ?? '' : db.dogs.find(d => d.id === dogIds[0])?.ownerId ?? '';
  const stay: StayInput = { newDog, ownerId, dogIds: newDog !== undefined ? [] : dogIds, kennel, arrival, departure, notes };
  const price = stayPrice(db, stay);
  const wrongOrder = !!arrival && !!departure && Date.parse(departure) <= Date.parse(arrival);

  const next = () => { setStep(fixing ? 4 : step + 1); setFixing(false); };
  const fix = (s: number) => { setFixing(true); setStep(s); };
  const back = () => {
    if (fixing) { setFixing(false); return setStep(4); }
    if (step > 1) return setStep(step - 1);
    router.canGoBack() ? router.back() : router.dismissTo('/');
  };

  const toggleDog = (id: string) => {
    const dog = db.dogs.find(d => d.id === id)!;
    setDogIds(p => (p.includes(id) ? p.filter(x => x !== id) : [...p.filter(x => db.dogs.find(d => d.id === x)?.ownerId === dog.ownerId), id]));
  };

  const words = normalize(search).split(/\s+/).filter(Boolean);
  const dogs = db.dogs
    .filter(d => (!preset.ownerId || words.length || d.ownerId === preset.ownerId) && words.every(w => normalize(`${d.name} ${ownerName(db, d.ownerId)}`).includes(w)))
    .sort((a, b) => Number(dogIds.includes(b.id)) - Number(dogIds.includes(a.id)) || a.name.localeCompare(b.name, 'pl'));

  // przycisk pojawia się, gdy jest po co iść dalej (zamiast wyszarzonego, który wygląda na zepsuty)
  const nextButton = (ok: boolean) => (ok ? <Button title={fixing ? 'Gotowe' : 'Dalej'} onPress={next} /> : null);

  return (
    // key: każdy krok zaczyna się od góry ekranu
    <Screen key={step} back onBack={back} title="Nowy pobyt">
      <View accessibilityLabel={`Krok ${step} z 4`} style={{ gap: 8 }}>
        <Text style={{ fontSize: 18, fontWeight: '700', color: colors.muted }}>Krok {step} z 4</Text>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {[1, 2, 3, 4].map(i => <View key={i} style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: i <= step ? colors.green : colors.border }} />)}
        </View>
      </View>

      {step === 1 && newDog !== undefined ? (
        <>
          <H1>Jak ma na imię nowy pies?</H1>
          <Field label="Imię psa" value={newDog} onChange={setNewDog} placeholder="np. Burek" />
          <Note>Telefon właściciela i resztę danych uzupełnisz później.</Note>
          {nextButton(!!newDog.trim())}
          <Button title="Wybiorę z listy" kind="outline" onPress={() => setNewDog(undefined)} />
        </>
      ) : null}

      {step === 1 && newDog === undefined ? (
        <>
          <H1>Który pies?</H1>
          {db.dogs.length > LIMIT ? <Field label="Szukaj" value={search} onChange={setSearch} placeholder="Imię psa lub nazwisko" /> : null}
          {dogs.slice(0, LIMIT).map(d => (
            <Tile key={d.id} leading={<DogAvatar dog={d} size={48} />} label={`${dogIds.includes(d.id) ? '✓ ' : ''}${d.name}`} sub={`${ownerName(db, d.ownerId)} · ${dogSizeText(d)}`} active={dogIds.includes(d.id)} onPress={() => toggleDog(d.id)} />
          ))}
          {dogs.length > LIMIT ? <Note>Nie widać psa? Wpisz imię w polu „Szukaj”.</Note> : null}
          {!dogs.length ? <Note>Nie ma takiego psa w kartotece.</Note> : null}
          {nextButton(dogIds.length > 0)}
          <Button title="To nowy pies" kind="outline" onPress={() => { setDogIds([]); setNewDog(''); }} />
        </>
      ) : null}

      {step === 2 ? (
        <>
          <H1>Kiedy przyjeżdża?</H1>
          <MonthPicker value={arrivalDate} onChange={d => { setArrivalDate(d); if (departureDate && departureDate < d) setDepartureDate(null); }} />
          <HourPicker label="Godzina przyjazdu" value={arrivalTime} onChange={setArrivalTime} />
          {arrivalDate && arrivalDate < today() ? <Warning>Uwaga: ten dzień już minął.</Warning> : null}
          {arrivalDate ? <Note>Wybrano: {displayDayBrief(arrivalDate)}</Note> : <Note>Dotknij dnia w kalendarzu.</Note>}
          {nextButton(!!arrivalDate)}
        </>
      ) : null}

      {step === 3 ? (
        <>
          <H1>Kiedy wyjeżdża?</H1>
          <MonthPicker value={departureDate} onChange={setDepartureDate} min={arrivalDate ?? undefined} rangeStart={arrivalDate ?? undefined} />
          <HourPicker label="Godzina odbioru" value={departureTime} onChange={setDepartureTime} />
          {wrongOrder ? <Warning>Odbiór musi być później niż przyjazd.</Warning> : null}
          {departureDate ? <Note>Wybrano: {displayDayBrief(departureDate)}</Note> : <Note>Dotknij dnia w kalendarzu.</Note>}
          {nextButton(!!departureDate && !wrongOrder)}
        </>
      ) : null}

      {step === 4 ? (
        <>
          <H1>Czy wszystko się zgadza?</H1>
          <Panel>
            <StaySummary stay={stay} onChange={{ dog: () => fix(1), arrival: () => fix(2), departure: () => fix(3), kennel: () => setPickKennel(v => !v) }} />
            {pickKennel ? (
              <Row style={{ justifyContent: 'space-between' }}>
                {kennelNumbers(db).map(k => (
                  <Tile key={k} label={`Boks ${k}`} sub={free.includes(k) ? 'wolny' : 'zajęty'} disabled={!free.includes(k)} active={kennel === k} tint={kennelColor(k).light} activeColor={kennelColor(k).strong} onPress={() => { setKennel(k); setPickKennel(false); }} style={{ width: '31%' }} />
                ))}
              </Row>
            ) : null}
            {chosenKennel !== null && chosenKennel !== kennel && kennel ? <Note>Boks {chosenKennel} jest w tym czasie zajęty. Wolny jest boks {kennel}.</Note> : null}
            {!kennel ? <Warning>W tym czasie nie ma wolnego boksu. Zmień termin.</Warning> : null}
            {price.total === null && !price.pending ? price.missing.map(m => <Warning key={m}>{m}</Warning>) : null}
          </Panel>
          <Field label="Uwagi: karmienie, leki (jeśli są)" value={notes} onChange={setNotes} multiline />
          <Button title={saving ? 'Zapisuję…' : 'Tak, zapisz'} onPress={() => save(stay)} disabled={saving || !kennel || (price.total === null && !price.pending)} />
        </>
      ) : null}
    </Screen>
  );
}
