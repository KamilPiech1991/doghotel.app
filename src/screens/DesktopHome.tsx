// Strona główna na komputerze: kalendarz wszystkich boksów, a obok panel (dzisiaj / pobyt / nowy pobyt).
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useStore } from '../store';
import { arrivalsOn, departuresOn, dogNamesAnd, ownerName, stayingNow } from '../lib/booking';
import { freeOnDay, monthDays } from '../lib/calendar';
import { displayDayBrief, displayDayMonth, localDateKey, localTime, plusDays, untilDay, weekStart } from '../lib/dates';
import { monthLabel, monthOf, plusMonths } from '../lib/history';
import { splitDogNames } from '../lib/incomplete';
import { capitalize } from '../lib/search';
import { openTodo } from '../nav';
import { useNotices } from '../notices';
import { Bell } from '../ui/Bell';
import { ArrowButton, BackButton, Button, H1, H2, KennelBadge, Note, Panel, Switcher, Text } from '../ui/components';
import { useToday } from '../ui/hooks';
import { colors } from '../ui/theme';
import { KennelGrid } from './calendarParts';
import { Exclaim, LineItem, todoWhen } from './NoticeList';
import { MovePanel, MovePill, useMoveStay } from './moveStay';
import { StayDetails } from './StayDetails';
import { StayFields, StayPreset, StaySave, useStayForm } from './StayForm';
import { isEmpty, Welcome } from './Welcome';

type Side = { kind: 'today' } | { kind: 'stay'; id: string; sms?: boolean } | { kind: 'new'; key: number; preset: StayPreset };
type Draft = { kennel: number | null; from: string; to: string; name: string };
type Params = { pobyt?: string; sms?: string; nowy?: string; ownerId?: string; dogIds?: string; date?: string; kennel?: string };

export function DesktopHome() {
  const { db } = useStore();
  const p = useLocalSearchParams<Params>();
  const t = useToday();
  const n = useNotices();
  const [view, setView] = useState<'weeks' | 'month'>('weeks');
  const [day, setDay] = useState(t);
  const [side, setSide] = useState<Side>({ kind: 'today' });
  const [draft, setDraft] = useState<Draft>();
  const mover = useMoveStay();

  // wejście z innego miejsca: szczegóły pobytu albo nowy pobyt wybranego klienta
  useEffect(() => {
    if (p.pobyt) setSide({ kind: 'stay', id: p.pobyt, sms: !!p.sms });
    else if (p.nowy) setSide({ kind: 'new', key: Date.now(), preset: { ownerId: p.ownerId, dogIds: p.dogIds?.split(','), date: p.date, kennel: Number(p.kennel) || undefined } });
  }, [p.pobyt, p.sms, p.nowy, p.ownerId, p.dogIds, p.date, p.kennel]);

  const clear = () => { mover.cancel(); if (p.pobyt || p.nowy) router.setParams({ pobyt: undefined, sms: undefined, nowy: undefined, ownerId: undefined, dogIds: undefined, date: undefined, kennel: undefined } as Params); };
  const close = () => { clear(); setSide({ kind: 'today' }); setDraft(undefined); };
  const show = (id: string, sms = false) => { clear(); setDraft(undefined); setSide({ kind: 'stay', id, sms }); };
  const add = (preset: StayPreset) => { clear(); setSide(s => (s.kind === 'new' ? { ...s, preset: { ...s.preset, ...preset } } : { kind: 'new', key: Date.now(), preset })); };

  const stay = side.kind === 'stay' ? db.bookings.find(b => b.id === side.id) : undefined;
  const month = monthOf(day);
  const start = weekStart(day);
  const days = view === 'month' ? monthDays(month) : Array.from({ length: 14 }, (_, i) => plusDays(start, i));
  const move = (d: number) => setDay(view === 'month' ? `${plusMonths(month, d)}-01` : plusDays(day, d * 7));
  const range = view === 'month' ? capitalize(monthLabel(month)) : `${displayDayMonth(days[0], days[0].slice(0, 4) !== days[13].slice(0, 4))} – ${displayDayMonth(days[13], true)}`;

  const arrivals = arrivalsOn(db, t);
  const departures = departuresOn(db, t);
  const staying = stayingNow(db, t);
  const busy = db.settings.kennelCount - freeOnDay(db, t);
  const aside = mover.settled || side.kind !== 'today' || view === 'weeks';
  const canBack = side.kind !== 'today' || view === 'month';

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 26, paddingHorizontal: 28, paddingBottom: 30, gap: 22 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16, zIndex: 5 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
            {canBack ? <BackButton onPress={() => (side.kind !== 'today' ? close() : setView('weeks'))} /> : null}
            <View>
              <H1>{capitalize(displayDayBrief(t))}</H1>
              <Text style={{ fontSize: 18, lineHeight: 25, color: colors.muted }}>Dziś zajęte {busy} z {db.settings.kennelCount} boksów</Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <Button title="Nowy pobyt" icon="plus" onPress={() => add({})} style={{ minHeight: 56, borderRadius: 16, paddingHorizontal: 22 }} />
            <Bell />
          </View>
        </View>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 22 }}>
          <Panel style={{ flexGrow: 999, flexShrink: 1, flexBasis: 620, minWidth: 0, borderRadius: 24, paddingHorizontal: 20 }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <H2>{range}</H2>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                <Switcher label="Widok kalendarza" height={42} value={view} onChange={setView} options={[{ id: 'weeks', name: '2 tygodnie' }, { id: 'month', name: 'Miesiąc' }]} />
                <ArrowButton soft size={50} dir="back" label={view === 'month' ? 'Poprzedni miesiąc' : 'Tydzień wcześniej'} onPress={() => move(-1)} />
                <Button size="small" kind="secondary" title="Dzisiaj" onPress={() => setDay(t)} style={{ backgroundColor: colors.soft }} />
                <ArrowButton soft size={50} dir="forward" label={view === 'month' ? 'Następny miesiąc' : 'Tydzień później'} onPress={() => move(1)} />
              </View>
            </View>
            <View style={{ overflow: 'auto' as 'scroll', paddingBottom: 2 }}>
              <View style={{ minWidth: view === 'month' ? 860 : 560 }}>
                <KennelGrid mover={mover} days={days} today={t} selected={stay?.id} draft={side.kind === 'new' ? draft : undefined} onStay={show} onCell={(kennel, date) => add({ kennel, date })} />
              </View>
            </View>
          </Panel>

          {aside ? (
            <View accessibilityLabel="Panel" style={{ flexGrow: 1, flexShrink: 1, flexBasis: side.kind === 'today' && !mover.settled ? 330 : 400, minWidth: 0, gap: 16 }}>
              {mover.settled ? <Panel style={{ borderRadius: 24, padding: 22 }}><MovePanel mover={mover} onView={d => { if (!days.includes(d)) setDay(d); }} /></Panel> : null}
              {side.kind === 'new' && !mover.settled ? <NewPanel key={side.key} preset={side.preset} onClose={close} onSaved={show} onDraft={setDraft} /> : null}
              {side.kind === 'stay' && !mover.settled ? (
                <Panel style={{ borderRadius: 24, padding: 22 }}>
                  {stay ? <StayDetails key={stay.id} b={stay} panel sms={side.sms} onClose={close} /> : <Note>Nie znaleziono pobytu.</Note>}
                </Panel>
              ) : null}
              {side.kind === 'today' && !mover.settled ? (
                isEmpty(db) ? <Welcome /> : (
                  <>
                    {n.todo.map(x => <LineItem key={x.owner.id} amber badge={<Exclaim />} title={`Uzupełnij dane: ${x.dogs.map(d => d.name).join(', ')}`} sub={todoWhen(x.next, t)} onPress={() => openTodo(x.owner.id)} />)}
                    <Panel style={{ borderRadius: 24, padding: 20 }}>
                      <H2>Dziś przyjeżdżają</H2>
                      {arrivals.map(b => <LineItem key={b.id} badge={<KennelBadge n={b.kennel} size={48} />} title={dogNamesAnd(db, b)} sub={`o ${localTime(b.arrival)}, ${ownerName(db, b.ownerId)}`} onPress={() => show(b.id)} />)}
                      {!arrivals.length ? <Note>Nikt.</Note> : null}
                      <View style={{ height: 2 }} />
                      <H2>Dziś wyjeżdżają</H2>
                      {departures.map(b => <LineItem key={b.id} badge={<KennelBadge n={b.kennel} size={48} />} title={dogNamesAnd(db, b)} sub={`o ${localTime(b.departure)}, ${ownerName(db, b.ownerId)}`} onPress={() => show(b.id)} />)}
                      {!departures.length ? <Note>Nikt.</Note> : null}
                    </Panel>
                    {staying.length ? (
                      <Panel style={{ borderRadius: 24, padding: 20 }}>
                        <H2>Są teraz u nas</H2>
                        {staying.map(b => <LineItem key={b.id} badge={<KennelBadge n={b.kennel} size={48} />} title={dogNamesAnd(db, b)} sub={`${localDateKey(b.departure) < t ? 'po terminie odbioru' : untilDay(localDateKey(b.departure), t)}, ${ownerName(db, b.ownerId)}`} onPress={() => show(b.id)} />)}
                      </Panel>
                    ) : null}
                  </>
                )
              ) : null}
            </View>
          ) : null}
        </View>
      </ScrollView>
      <MovePill mover={mover} />
    </View>
  );
}

function NewPanel({ preset, onClose, onSaved, onDraft }: { preset: StayPreset; onClose: () => void; onSaved: (id: string, sms: boolean) => void; onDraft: (d: Draft) => void }) {
  const f = useStayForm({ preset, onSaved });
  const name = f.names.join(', ') || 'nowy pobyt';
  useEffect(() => onDraft({ kennel: f.kennel, from: f.from, to: f.to, name }), [f.kennel, f.from, f.to, name]);
  return (
    <Panel style={{ borderRadius: 24, padding: 22, gap: 18 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <H2>Nowy pobyt</H2>
        <Button size="small" kind="secondary" title="Zamknij" onPress={onClose} style={{ backgroundColor: colors.soft }} />
      </View>
      <StayFields f={f} />
      <View style={{ position: 'sticky' as 'absolute', bottom: 0, marginHorizontal: -22, marginBottom: -22, paddingHorizontal: 22, paddingTop: 14, paddingBottom: 20, borderTopWidth: 1, borderColor: colors.line, borderBottomLeftRadius: 24, borderBottomRightRadius: 24, backgroundColor: colors.white, zIndex: 3 }}>
        <StaySave f={f} />
      </View>
    </Panel>
  );
}
