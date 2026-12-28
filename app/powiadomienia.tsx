import { useState } from 'react';
import { View } from 'react-native';
import { Redirect } from 'expo-router';
import { useStore } from '../src/store';
import { useNotices } from '../src/notices';
import { dogNamesAnd } from '../src/lib/booking';
import { localTime, zl } from '../src/lib/dates';
import { isOwnerIncomplete } from '../src/lib/incomplete';
import { noticeId, noticesTitle } from '../src/lib/notifications';
import { dueOf } from '../src/lib/report';
import { Booking } from '../src/lib/types';
import { openStay, openTodo } from '../src/nav';
import { PushCard } from '../src/push';
import { todoWhen } from '../src/screens/NoticeList';
import { Button, CallButton, KennelBadge, Note, Panel, Screen, Text } from '../src/ui/components';
import { SwipeAway } from '../src/ui/SwipeAway';
import { useWide } from '../src/ui/hooks';
import { colors, weight } from '../src/ui/theme';

export default function Notifications() {
  const { db } = useStore();
  const n = useNotices();
  // usunięte podczas tej wizyty, ostatnie na końcu – do cofnięcia
  const [removed, setRemoved] = useState<{ id: string; text: string }[]>([]);
  if (useWide()) return <Redirect href="/" />;

  const remove = (id: string, text: string) => { n.hide(id); setRemoved(r => [...r, { id, text }]); };
  const last = removed[removed.length - 1];
  const undo = () => { n.unhide(last.id); setRemoved(r => r.slice(0, -1)); };

  const card = (b: Booking, what: 'Przyjazd' | 'Odjazd', time: string) => {
    const owner = db.owners.find(o => o.id === b.ownerId);
    const known = owner && !isOwnerIncomplete(owner);
    const id = noticeId(n.day, what === 'Przyjazd' ? 'przyjazd' : 'odjazd', b.id);
    return (
      <SwipeAway key={id} onRemove={() => remove(id, 'Pobyt zostaje w kalendarzu.')}>
      <Panel>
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
      </SwipeAway>
    );
  };

  const footer = last ? (
    <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontSize: 20, lineHeight: 25, fontWeight: weight.bold, color: colors.ink }}>Usunięto</Text>
        <Text style={{ fontSize: 18, lineHeight: 23, color: colors.muted }}>{last.text}</Text>
      </View>
      <Button kind="secondary" title="Cofnij" label="Cofnij usunięcie powiadomienia" onPress={undo} />
    </View>
  ) : undefined;

  return (
    <Screen title="Powiadomienia" subtitle={noticesTitle(n.all)} footer={footer}>
      {n.count ? <Note style={{ paddingHorizontal: 4 }}>Aby usunąć powiadomienie, przesuń je palcem w bok.</Note> : n.all.count ? <Note style={{ paddingHorizontal: 4 }}>Wszystkie powiadomienia na dziś są usunięte.</Note> : null}
      {n.arrivals.map(b => card(b, 'Przyjazd', b.arrival))}
      {n.departures.map(b => card(b, 'Odjazd', b.departure))}
      {n.todo.map(t => (
        <SwipeAway key={t.owner.id} onRemove={() => remove(noticeId(n.day, 'dane', t.owner.id), 'Przypomnimy znowu jutro.')}>
        <View style={{ padding: 18, borderRadius: 24, backgroundColor: colors.amberSoft, gap: 12 }}>
          <View>
            <Text style={{ fontSize: 23, lineHeight: 28, fontWeight: weight.bold, color: colors.ink }}>Uzupełnij dane: {t.dogs.map(d => d.name).join(', ') || t.owner.name}</Text>
            <Text style={{ fontSize: 19, lineHeight: 26, color: colors.ink }}>{todoWhen(t.next, n.day).replace(/^./, c => c.toUpperCase())}.</Text>
          </View>
          <Button kind="dark" title="Uzupełnij dane" label={`Uzupełnij dane: ${t.dogs.map(d => d.name).join(', ')}`} onPress={() => openTodo(t.owner.id)} />
        </View>
        </SwipeAway>
      ))}
      <PushCard />
    </Screen>
  );
}
