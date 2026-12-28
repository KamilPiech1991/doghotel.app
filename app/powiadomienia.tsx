import { View } from 'react-native';
import { Redirect } from 'expo-router';
import { useStore } from '../src/store';
import { useNotices } from '../src/notices';
import { dogNamesAnd } from '../src/lib/booking';
import { localTime, zl } from '../src/lib/dates';
import { isOwnerIncomplete } from '../src/lib/incomplete';
import { noticesTitle } from '../src/lib/notifications';
import { dueOf } from '../src/lib/report';
import { Booking } from '../src/lib/types';
import { openStay, openTodo } from '../src/nav';
import { PushCard } from '../src/push';
import { todoWhen } from '../src/screens/NoticeList';
import { Button, CallButton, KennelBadge, Panel, Screen, Text } from '../src/ui/components';
import { useWide } from '../src/ui/hooks';
import { colors, weight } from '../src/ui/theme';

export default function Notifications() {
  const { db } = useStore();
  const n = useNotices();
  if (useWide()) return <Redirect href="/" />;

  const card = (b: Booking, what: 'Przyjazd' | 'Odjazd', time: string) => {
    const owner = db.owners.find(o => o.id === b.ownerId);
    const known = owner && !isOwnerIncomplete(owner);
    return (
      <Panel key={b.id + what}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={{ fontSize: 21, fontWeight: weight.medium, color: colors.green }}>{what}</Text>
          <Text style={{ fontSize: 31, lineHeight: 35, fontWeight: weight.bold, color: colors.ink }}>{localTime(time)}</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <KennelBadge n={b.kennel} size={60} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ fontSize: 25, lineHeight: 30, fontWeight: weight.bold, color: colors.ink }}>{dogNamesAnd(db, b)}</Text>
            <Text style={{ fontSize: 19, lineHeight: 25, color: colors.muted }}>{known ? owner.name : 'właściciel do uzupełnienia'}</Text>
            {dueOf(b) > 0 ? <Text style={{ fontSize: 19, lineHeight: 25, color: colors.muted }}>do zapłaty {zl(dueOf(b))}</Text> : null}
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {known && owner.phone ? <CallButton phone={owner.phone} name={owner.name} style={{ flex: 1, paddingHorizontal: 6 }} /> : null}
          <Button title="Pokaż pobyt" onPress={() => openStay(b.id, false)} style={{ flex: 1, paddingHorizontal: 6 }} />
        </View>
      </Panel>
    );
  };

  return (
    <Screen title="Powiadomienia" subtitle={noticesTitle(n)}>
      {n.arrivals.map(b => card(b, 'Przyjazd', b.arrival))}
      {n.departures.map(b => card(b, 'Odjazd', b.departure))}
      {n.todo.map(t => (
        <View key={t.owner.id} style={{ padding: 18, borderRadius: 24, backgroundColor: colors.amberSoft, gap: 12 }}>
          <View>
            <Text style={{ fontSize: 23, lineHeight: 28, fontWeight: weight.bold, color: colors.ink }}>Uzupełnij dane: {t.dogs.map(d => d.name).join(', ') || t.owner.name}</Text>
            <Text style={{ fontSize: 19, lineHeight: 26, color: colors.ink }}>{todoWhen(t.next, n.day).replace(/^./, c => c.toUpperCase())}.</Text>
          </View>
          <Button kind="dark" title="Uzupełnij dane" label={`Uzupełnij dane: ${t.dogs.map(d => d.name).join(', ')}`} onPress={() => openTodo(t.owner.id)} />
        </View>
      ))}
      <PushCard />
    </Screen>
  );
}
