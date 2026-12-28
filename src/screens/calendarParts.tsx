// Kalendarz boksów: siatka boks × dzień (telefon: tydzień, komputer: 2 tygodnie lub miesiąc) i miesiąc z kropkami.
import { View } from 'react-native';
import { useStore } from '../store';
import { dogNames, kennelNumbers } from '../lib/booking';
import { freeOnDay, kennelBars, monthDays, staysOnDay, weekdayIndex } from '../lib/calendar';
import { kennelColor } from '../lib/colors';
import { displayDay } from '../lib/dates';
import { bookingNeedsData } from '../lib/incomplete';
import { KennelBadge, Tap, Text } from '../ui/components';
import { cardShadow, colors, weight } from '../ui/theme';

const names = ['pn', 'wt', 'śr', 'cz', 'pt', 'sb', 'nd'];

export function KennelGrid({ days, today, onStay, onCell, selected, draft, compact }: {
  days: string[]; today: string; onStay: (id: string) => void; onCell: (kennel: number, day: string) => void; selected?: string;
  /** pobyt, który właśnie się wpisuje – pasek z przerywaną ramką */
  draft?: { kennel: number | null; from: string; to: string; name: string };
  /** telefon */
  compact?: boolean;
}) {
  const { db } = useStore();
  const side = compact ? 44 : 58;
  const height = compact ? 54 : 58;
  const dense = days.length > 20;
  const max = days.length * 2;
  const pct = (n: number) => `${(n / max) * 100}%` as const;
  const at = (day: string) => days.indexOf(day) * 2 + 1;
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', paddingBottom: compact ? 6 : 8 }}>
        <Text style={{ width: side, fontSize: 15, color: colors.muted }}>{compact ? '' : 'Boks'}</Text>
        {days.map(d => {
          const on = d === today;
          return (
            <View key={d} accessibilityLabel={displayDay(d)} style={{ flex: 1, minWidth: 0, alignItems: 'center', paddingVertical: 5, borderRadius: 12, backgroundColor: on ? colors.green : 'transparent' }}>
              <Text style={{ fontSize: dense ? 14 : 16, lineHeight: 19, color: on ? colors.white : colors.muted }}>{names[weekdayIndex(d)]}</Text>
              <Text style={{ fontSize: dense ? 16 : 19, lineHeight: 23, fontWeight: weight.bold, color: on ? colors.white : colors.ink }}>{Number(d.slice(8))}</Text>
            </View>
          );
        })}
      </View>
      {kennelNumbers(db).map(k => {
        const c = kennelColor(k);
        const show = draft && draft.kennel === k && days.includes(draft.from) ? draft : null;
        const end = show ? (days.includes(show.to) ? Math.max(at(show.to), at(show.from) + 1) : max) : 0;
        return (
          <View key={k} style={{ flexDirection: 'row' }}>
            <View style={{ width: side, justifyContent: 'center' }}><KennelBadge n={k} size={compact ? 36 : 40} /></View>
            <View style={{ flex: 1, height, flexDirection: 'row' }}>
              {days.map(d => (
                <Tap key={d} tabStop={false} onPress={() => onCell(k, d)} label={`Dodaj pobyt: boks ${k}, ${displayDay(d)}`} bg={d === today ? '#EAF5EE' : weekdayIndex(d) > 4 ? '#F6F9F7' : colors.white} hover={colors.softHover} style={{ flex: 1, minWidth: 0, borderLeftWidth: 1, borderTopWidth: 1, borderColor: colors.line }} />
              ))}
              {kennelBars(db, k, days).map(({ booking: b, from, to }) => (
                <View key={b.id} style={{ position: 'absolute', top: 6, bottom: 6, left: pct(from), width: pct(to - from), paddingHorizontal: 2, zIndex: b.id === selected ? 2 : 1 }}>
                  <Tap onPress={() => onStay(b.id)} label={`${dogNames(db, b)}, boks ${k}, od ${displayDay(b.arrival.slice(0, 10))}`} selected={selected === undefined ? undefined : b.id === selected} bg={c.strong} style={{ flex: 1, minWidth: 0, justifyContent: 'center', overflow: 'hidden', borderRadius: 12, paddingHorizontal: to - from < 2 ? 2 : dense || compact ? 7 : 12, boxShadow: b.id === selected ? `0 0 0 3px #FFFFFF, 0 0 0 6px ${colors.ink}` : undefined }}>
                    {to - from > 1 ? <Text numberOfLines={1} style={{ color: colors.white, fontSize: dense ? 16 : 17, fontWeight: weight.medium }}>{bookingNeedsData(db, b) ? '! ' : ''}{dogNames(db, b)}</Text> : null}
                  </Tap>
                </View>
              ))}
              {show ? (
                <View style={{ position: 'absolute', top: 6, bottom: 6, left: pct(at(show.from)), width: pct(end - at(show.from)), paddingHorizontal: 2, zIndex: 3, pointerEvents: 'none' }}>
                  <View style={{ flex: 1, justifyContent: 'center', overflow: 'hidden', borderRadius: 12, borderWidth: 3, borderStyle: 'dashed', borderColor: c.strong, backgroundColor: colors.white, paddingHorizontal: 8 }}>
                    <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: weight.medium, color: colors.ink }}>{show.name}</Text>
                  </View>
                </View>
              ) : null}
            </View>
          </View>
        );
      })}
      {compact ? null : (
        <View style={{ flexDirection: 'row', borderTopWidth: 1, borderColor: colors.line, paddingTop: 10 }}>
          <Text style={{ width: side, fontSize: 15, color: colors.muted }}>Wolne</Text>
          {days.map(d => <Text key={d} style={{ flex: 1, textAlign: 'center', fontSize: 16, color: colors.muted }}>{freeOnDay(db, d)}</Text>)}
        </View>
      )}
    </View>
  );
}

/** Miesiąc: w każdym dniu kropki w kolorach zajętych boksów. */
export function MonthDots({ month, today, value, onChange }: { month: string; today: string; value: string; onChange: (day: string) => void }) {
  const { db } = useStore();
  const days = monthDays(month);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 3, padding: 8, borderRadius: 22, backgroundColor: colors.white, boxShadow: cardShadow }}>
      {names.map(n => <Text key={n} style={{ width: `${100 / 7}%`, textAlign: 'center', fontSize: 16, lineHeight: 24, color: colors.muted }}>{n}</Text>)}
      {days.map(d => {
        const stays = staysOnDay(db, d);
        const kennels = [...new Set(stays.map(b => b.kennel))];
        return (
          <View key={d} style={{ width: `${100 / 7}%`, marginLeft: d === days[0] ? `${(weekdayIndex(d) * 100) / 7}%` : 0, paddingHorizontal: 1.5 }}>
            <Tap onPress={() => onChange(d)} label={`${displayDay(d)}, zajęte boksy: ${kennels.length}`} selected={d === value} bg={d === today ? '#DDEEE3' : 'transparent'} hover={colors.soft} style={{ height: 50, borderRadius: 13, alignItems: 'center', paddingTop: 4, gap: 3, boxShadow: d === value ? `inset 0 0 0 3px ${colors.green}` : undefined }}>
              <Text style={{ fontSize: 20, lineHeight: 24, fontWeight: weight.medium, color: colors.ink }}>{Number(d.slice(8))}</Text>
              <View style={{ flexDirection: 'row', gap: 2 }}>
                {kennels.slice(0, 4).map(k => <View key={k} style={{ width: 9, height: 9, borderRadius: 4, backgroundColor: kennelColor(k).strong }} />)}
                {kennels.length > 4 ? <Text style={{ fontSize: 13, lineHeight: 10, color: colors.ink }}>+</Text> : null}
              </View>
            </Tap>
          </View>
        );
      })}
    </View>
  );
}
