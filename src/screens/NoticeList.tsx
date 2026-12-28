// Krótka lista powiadomień – rozwijana spod dzwonka na komputerze.
import { View } from 'react-native';
import { dogNamesAnd, ownerName } from '../lib/booking';
import { localDateKey, localTime, onDay } from '../lib/dates';
import { noticesTitle } from '../lib/notifications';
import { openStay, openTodo } from '../nav';
import { useNotices } from '../notices';
import { useStore } from '../store';
import { H2, KennelBadge, Tap, Text } from '../ui/components';
import { colors, weight } from '../ui/theme';

/** Wiersz: znaczek boksu, imię i drobniejszy opis. */
export function LineItem({ onPress, badge, title, sub, amber }: { onPress: () => void; badge: React.ReactNode; title: string; sub: string; amber?: boolean }) {
  return (
    <Tap onPress={onPress} label={`${title}, ${sub}`} bg={amber ? colors.amberSoft : colors.soft} hover={amber ? '#FFDF8C' : colors.softHover} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 12, borderRadius: 16 }}>
      {badge}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontSize: 20, lineHeight: 25, fontWeight: weight.bold, color: colors.ink }}>{title}</Text>
        <Text style={{ fontSize: 17, lineHeight: 23, color: amber ? colors.ink : colors.muted }}>{sub}</Text>
      </View>
    </Tap>
  );
}

export const Exclaim = ({ size = 48 }: { size?: number }) => (
  <View style={{ width: size, height: size, borderRadius: size * 0.3, backgroundColor: colors.amberDark, alignItems: 'center', justifyContent: 'center' }}>
    <Text style={{ fontSize: size * 0.54, lineHeight: size * 0.7, fontWeight: weight.bold, color: colors.ink }}>!</Text>
  </View>
);

/** „przyjeżdża w czwartek” / „jest u nas” / „był u nas 12 grudnia” */
export const todoWhen = (next: { arrival: string; departure: string } | undefined, day: string) => {
  if (!next) return 'brak pobytu';
  const a = localDateKey(next.arrival);
  if (a >= day) return `przyjeżdża ${onDay(a, day)}`;
  return localDateKey(next.departure) >= day ? 'jest teraz u nas' : `pobyt od ${onDay(a, day)}`;
};

export function NoticeList({ onOpen }: { onOpen: () => void }) {
  const { db } = useStore();
  const n = useNotices();
  const go = (f: () => void) => () => { onOpen(); f(); };
  return (
    <View style={{ gap: 12 }}>
      <H2>{noticesTitle(n.all)}</H2>
      {n.arrivals.map(b => <LineItem key={b.id} badge={<KennelBadge n={b.kennel} size={50} />} title={`${dogNamesAnd(db, b)}: przyjazd`} sub={`o ${localTime(b.arrival)}, ${ownerName(db, b.ownerId)}`} onPress={go(() => openStay(b.id, true))} />)}
      {n.departures.map(b => <LineItem key={b.id} badge={<KennelBadge n={b.kennel} size={50} />} title={`${dogNamesAnd(db, b)}: odjazd`} sub={`o ${localTime(b.departure)}, ${ownerName(db, b.ownerId)}`} onPress={go(() => openStay(b.id, true))} />)}
      {n.todo.map(t => <LineItem key={t.owner.id} amber badge={<Exclaim size={50} />} title={`Uzupełnij dane: ${t.dogs.map(d => d.name).join(', ') || t.owner.name}`} sub={todoWhen(t.next, n.day)} onPress={go(() => openTodo(t.owner.id))} />)}
    </View>
  );
}
