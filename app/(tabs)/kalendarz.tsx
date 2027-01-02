import { useState } from 'react';
import { View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { useStore } from '../../src/store';
import { dogNamesAnd } from '../../src/lib/booking';
import { freeOnDay, staysOnDay } from '../../src/lib/calendar';
import { displayDay, displayDayBrief, fromKey, localDateKey, localTime, plusDays, weekStart } from '../../src/lib/dates';
import { monthLabel, monthOf, plusMonths } from '../../src/lib/history';
import { capitalize } from '../../src/lib/search';
import { KennelGrid, MonthDots } from '../../src/screens/calendarParts';
import { MovePanel, MovePill, useMoveStay } from '../../src/screens/moveStay';
import { ArrowButton, BackButton, Button, H1, H2, KennelBadge, Note, Switcher, Tap, Text } from '../../src/ui/components';
import { Dock } from '../../src/ui/Dock';
import { useToday, useWide } from '../../src/ui/hooks';
import { cardShadow, colors, footerShadow, weight } from '../../src/ui/theme';
import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const short = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
const dayShort = (k: string) => `${fromKey(k).getDate()} ${short[fromKey(k).getMonth()]}`;

export default function PhoneCalendar() {
  const { db } = useStore();
  const insets = useSafeAreaInsets();
  const t = useToday();
  const [view, setView] = useState<'week' | 'month'>('week');
  const [day, setDay] = useState(t);
  const mover = useMoveStay();
  const week = weekStart(day);
  const days = Array.from({ length: 7 }, (_, i) => plusDays(week, i));
  const month = monthOf(day);
  if (useWide()) return <Redirect href="/" />;

  const move = (n: number) => {
    if (view === 'week') return setDay(plusDays(day, n * 7));
    const m = plusMonths(month, n);
    setDay(m === monthOf(t) ? t : `${m}-01`);
  };
  const add = (date: string, kennel?: number) => router.push(`/pobyt/nowy?date=${date}${kennel ? `&kennel=${kennel}` : ''}`);
  const stays = staysOnDay(db, day);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ height: insets.top, backgroundColor: colors.green }} />
      <ScrollView contentContainerStyle={{ padding: 12, paddingTop: 16, gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 4 }}>
          <BackButton />
          <Switcher label="Widok kalendarza" value={view} onChange={v => { mover.cancel(); setView(v); }} options={[{ id: 'week', name: 'Tydzień' }, { id: 'month', name: 'Miesiąc' }]} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 }}>
          <View style={{ flex: 1 }}><H1>{view === 'week' ? `${dayShort(days[0])} – ${dayShort(days[6])}` : capitalize(monthLabel(month))}</H1></View>
          <ArrowButton dir="back" label={view === 'week' ? 'Poprzedni tydzień' : 'Poprzedni miesiąc'} onPress={() => move(-1)} />
          <ArrowButton dir="forward" label={view === 'week' ? 'Następny tydzień' : 'Następny miesiąc'} onPress={() => move(1)} />
        </View>

        {view === 'week' ? (
          <>
          <View style={{ paddingVertical: 12, paddingLeft: 8, paddingRight: 10, borderRadius: 22, backgroundColor: colors.white, boxShadow: cardShadow }}>
            <KennelGrid mover={mover} compact days={days} today={t} onStay={id => router.push(`/pobyt/${id}`)} onCell={(k, d) => add(d, k)} />
          </View>
          <Note style={{ paddingHorizontal: 4 }}>Przytrzymaj palcem pasek psa, aby zmienić dni pobytu.</Note>
          </>
        ) : (
          <>
            <MonthDots month={month} today={t} value={day} onChange={setDay} />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4, paddingTop: 4 }}>
              <View style={{ flex: 1 }}>
                <H2>{capitalize(displayDayBrief(day))}</H2>
                <Note>wolne {freeOnDay(db, day)} z {db.settings.kennelCount}</Note>
              </View>
              <Button size="small" icon="plus" title="Dodaj" label={`Dodaj pobyt od ${displayDay(day)}`} onPress={() => add(day)} />
            </View>
            {stays.map(b => (
              <Tap key={b.id} onPress={() => router.push(`/pobyt/${b.id}`)} label={`${dogNamesAnd(db, b)}, boks ${b.kennel}`} bg={colors.white} hover={colors.soft} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 9, paddingRight: 14, borderRadius: 16, boxShadow: cardShadow }}>
                <KennelBadge n={b.kennel} size={42} />
                <Text style={{ flex: 1, fontSize: 20, fontWeight: weight.bold, color: colors.ink }}>{dogNamesAnd(db, b)}</Text>
                <Text style={{ fontSize: 18, color: colors.muted }}>{localDateKey(b.arrival) === day ? `przyjazd ${localTime(b.arrival)}` : localDateKey(b.departure) === day ? `odjazd ${localTime(b.departure)}` : 'cały dzień'}</Text>
              </Tap>
            ))}
            {!stays.length ? <Note style={{ paddingHorizontal: 4 }}>Tego dnia nie ma żadnego psa.</Note> : null}
          </>
        )}
      </ScrollView>
      <MovePill mover={mover} />
      {mover.settled ? (
        <View style={{ padding: 16, paddingBottom: insets.bottom + 14, borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: colors.white, boxShadow: footerShadow }}>
          <MovePanel mover={mover} onView={d => { if (!days.includes(d)) setDay(d); }} />
        </View>
      ) : <Dock active="kalendarz" />}
    </View>
  );
}
