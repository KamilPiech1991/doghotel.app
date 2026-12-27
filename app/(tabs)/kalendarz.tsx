import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useStore } from '../../src/store';
import { bookingsOnDay, dogNames, kennelNumbers, kennelSchedule } from '../../src/lib/booking';
import { displayDate, displayDay, displayDayBrief, displayShort, localDateKey, plusDays, today, weekdayShort, weekStart } from '../../src/lib/dates';
import { statusLabel } from '../../src/lib/types';
import { Button, DateField, DogAvatars, H3, KennelBadge, Note, Panel, Row, Screen, Tile } from '../../src/ui/components';
import { bookingNeedsData } from '../../src/lib/incomplete';
import { dogColor, kennelColor } from '../../src/lib/colors';
import { colors } from '../../src/ui/theme';

export default function Calendar() {
  const { db } = useStore();
  const [mode, setMode] = useState<'day' | 'week'>('week');
  const [day, setDay] = useState(today());
  const step = mode === 'day' ? 1 : 7;
  const newAt = (kennel: number, date: string) => router.push(`/pobyt/nowy?kennel=${kennel}&date=${date}`);

  const week = Array.from({ length: 7 }, (_, i) => plusDays(weekStart(day), i));
  const isNow = mode === 'day' ? day === today() : week.includes(today());

  return (
    <Screen home title="Kalendarz pobytów">
      <Row>
        <Tile label="Tydzień" active={mode === 'week'} onPress={() => setMode('week')} style={{ flex: 1 }} />
        <Tile label="Jeden dzień" active={mode === 'day'} onPress={() => setMode('day')} style={{ flex: 1 }} />
      </Row>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Button title="‹" label={mode === 'day' ? 'Poprzedni dzień' : 'Poprzedni tydzień'} kind="outline" onPress={() => setDay(plusDays(day, -step))} style={{ width: 64 }} />
        <Text style={{ flex: 1, textAlign: 'center', fontSize: 21, lineHeight: 28, fontWeight: '900', color: colors.ink }}>
          {mode === 'day' ? displayDayBrief(day) : `${displayShort(week[0])} – ${displayShort(week[6])}`}
        </Text>
        <Button title="›" label={mode === 'day' ? 'Następny dzień' : 'Następny tydzień'} kind="outline" onPress={() => setDay(plusDays(day, step))} style={{ width: 64 }} />
      </View>
      {!isNow ? <Button title="Pokaż dzisiaj" kind="outline" onPress={() => setDay(today())} /> : null}
      {mode === 'day' ? renderDay(day, newAt) : renderWeek(week, newAt, d => { setDay(d); setMode('day'); })}
      <DateField label="Przejdź do innego dnia" value={day} onChange={v => v && setDay(v)} />
    </Screen>
  );

  function renderDay(day: string, onNew: (k: number, d: string) => void) {
    const list = bookingsOnDay(db, day);
    return (
      <>
        <Note>Zajęte: {new Set(list.map(b => b.kennel)).size} z {db.settings.kennelCount}</Note>
        {kennelNumbers(db).map(k => {
          const bs = list.filter(b => b.kennel === k);
          return (
            <Panel key={k} style={{ backgroundColor: kennelColor(k).light, padding: 12, gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <KennelBadge n={k} />
                <H3>Boks {k} · {bs.length ? 'zajęty' : 'wolny'}</H3>
              </View>
              {bs.map(b => (
                <Tile key={b.id} leading={<DogAvatars dogs={db.dogs.filter(d => b.dogIds.includes(d.id))} />} label={dogNames(db, b)} sub={`${displayDate(b.arrival)} – ${displayDate(b.departure)} · ${statusLabel[b.status]}`} onPress={() => router.push(`/pobyt/${b.id}`)} />
              ))}
              {!bs.length ? <Button title="+ Zarezerwuj ten boks" kind="outline" onPress={() => onNew(k, day)} /> : null}
            </Panel>
          );
        })}
      </>
    );
  }

  function renderWeek(days: string[], onNew: (k: number, d: string) => void, onPickDay: (d: string) => void) {
    const t = today();
    return (
      <>
        <Panel style={{ padding: 8, gap: 6 }}>
          <View style={{ flexDirection: 'row' }}>
            <View style={{ width: 40 }} />
            {days.map(d => (
              <Pressable key={d} onPress={() => onPickDay(d)} style={{ flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: d === t ? colors.green : undefined }} accessibilityRole="button" accessibilityLabel={`Pokaż dzień ${displayDay(d)}`}>
                <Text style={{ fontSize: 18, fontWeight: '800', color: d === t ? colors.white : colors.ink }}>{weekdayShort(d)}</Text>
                <Text style={{ fontSize: 18, fontWeight: '600', color: d === t ? colors.white : colors.muted }}>{Number(d.slice(8))}</Text>
              </Pressable>
            ))}
          </View>
          {kennelNumbers(db).map(k => (
            <View key={k} style={{ flexDirection: 'row' }}>
              <View style={{ width: 40, justifyContent: 'center' }}><KennelBadge n={k} size={34} /></View>
              {/* szerokość w % siódmej części tygodnia, żeby paski trafiały równo w kolumny dni */}
              <View style={{ flex: 1, flexDirection: 'row' }}>
              {kennelSchedule(db, k, days).map(({ from, days: n, booking: b }) => {
                const firstDog = b ? db.dogs.find(d => d.id === b.dogIds[0]) : undefined;
                const name = b ? `${bookingNeedsData(db, b) ? '! ' : ''}${dogNames(db, b)}` : '';
                return (
                  <View key={from} style={{ width: `${(n / 7) * 100}%`, paddingHorizontal: 1.5 }}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={b ? `Boks ${k}: ${name}, do ${displayDay(localDateKey(b.departure))}` : `Boks ${k}, ${displayDay(from)}: wolny`}
                      onPress={() => (b ? router.push(`/pobyt/${b.id}`) : onNew(k, from))}
                      style={{ minHeight: 50, borderRadius: 10, justifyContent: 'center', paddingHorizontal: b ? 5 : 0, backgroundColor: b ? (firstDog ? dogColor(firstDog).hex : kennelColor(k).strong) : kennelColor(k).light }}
                    >
                      <Text numberOfLines={1} style={{ fontSize: n > 1 ? 19 : 16, fontWeight: '800', textAlign: 'center', color: colors.white }}>{name}</Text>
                    </Pressable>
                  </View>
                );
              })}
              </View>
            </View>
          ))}
        </Panel>
        <Note>Dotknij imienia, żeby zobaczyć pobyt. Dotknij pustego pola, żeby dodać nowy. Znak „!” oznacza, że brakuje danych psa.</Note>
      </>
    );
  }
}
