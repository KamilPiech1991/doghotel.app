import { useState } from 'react';
import { View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { useStore } from '../../src/store';
import { incompleteList } from '../../src/lib/incomplete';
import { plain } from '../../src/lib/search';
import { Button, CallButton, Field, Note, Screen, Tap, Text } from '../../src/ui/components';
import { Dock } from '../../src/ui/Dock';
import { useWide } from '../../src/ui/hooks';
import { cardShadow, colors, weight } from '../../src/ui/theme';

export default function Clients() {
  const { db } = useStore();
  const [search, setSearch] = useState('');
  if (useWide()) return <Redirect href="/baza" />;

  const words = plain(search).split(/\s+/).filter(Boolean);
  const todo = new Set(incompleteList(db).map(x => x.owner.id));
  const list = db.owners
    .map(o => ({ o, dogs: db.dogs.filter(d => d.ownerId === o.id) }))
    .filter(({ o, dogs }) => { const text = plain(`${o.name} ${o.phone} ${o.phone.replace(/\s/g, '')} ${dogs.map(d => d.name).join(' ')}`); return words.every(w => text.includes(w)); })
    .sort((a, b) => Number(todo.has(b.o.id)) - Number(todo.has(a.o.id)) || a.o.name.localeCompare(b.o.name, 'pl'));

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ flex: 1 }}>
        <Screen title="Klienci i psy" right={<Button size="small" icon="plus" title="Dodaj klienta" onPress={() => router.push('/klient/nowy')} />}>
          <Field label="Szukaj: pies, klient lub telefon" value={search} onChange={setSearch} />
          <Button kind="secondary" icon="history" title="Dawne pobyty" onPress={() => router.push('/historia')} />
          {list.map(({ o, dogs }) => (
            <View key={o.id} style={{ flexDirection: 'row', borderRadius: 20, backgroundColor: todo.has(o.id) ? colors.amberSoft : colors.white, boxShadow: todo.has(o.id) ? undefined : cardShadow }}>
              <Tap onPress={() => router.push(`/klient/${o.id}`)} label={`${o.name}, psy: ${dogs.map(d => d.name).join(', ') || 'brak'}`} style={{ flex: 1, minWidth: 0, borderRadius: 20, paddingVertical: 14, paddingLeft: 18, paddingRight: 8, justifyContent: 'center' }}>
                <Text style={{ fontSize: 21, lineHeight: 27, fontWeight: weight.bold, color: colors.ink }}>{dogs.map(d => d.name).join(', ') || 'Bez psa'}</Text>
                <Text style={{ fontSize: 18, lineHeight: 25, color: todo.has(o.id) ? colors.ink : colors.muted }}>{todo.has(o.id) ? 'dane do uzupełnienia' : o.name}</Text>
              </Tap>
              {o.phone ? <CallButton phone={o.phone} name={o.name} title="" style={{ width: 66, minHeight: 66, borderRadius: 18, margin: 8, alignSelf: 'center', paddingHorizontal: 0 }} /> : null}
            </View>
          ))}
          {!list.length ? <Note>{db.owners.length ? 'Nikogo nie znaleziono.' : 'Nie ma jeszcze klientów.'}</Note> : null}
        </Screen>
      </View>
      <Dock />
    </View>
  );
}
