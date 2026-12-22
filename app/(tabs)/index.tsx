import { useCallback } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useStore } from '../../src/store';
import { arrivalsOn, departuresOn, dogNames, occupiedKennelsAt } from '../../src/lib/booking';
import { displayDay, localTime, plural, today } from '../../src/lib/dates';
import { bookingNeedsData, incompleteList, reminder } from '../../src/lib/incomplete';
import { Booking } from '../../src/lib/types';
import { confirm } from '../../src/ui/dialog';
import { Button, H2, KennelBadge, Note, Panel, Screen, Tile } from '../../src/ui/components';
import { Icon, IconName } from '../../src/ui/Icon';
import { colors, softShadow } from '../../src/ui/theme';

/** Duży kafelek menu: ikona, jedno-dwa słowa i krótka podpowiedź. Każdy ma swój kolor, żeby łatwo go zapamiętać. */
function MenuTile({ icon, label, sub, bg, accent, onPress }: { icon: IconName; label: string; sub: string; bg: string; accent: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}. ${sub}`}
      onPress={onPress}
      style={({ pressed }) => ({ flexGrow: 1, flexBasis: '46%', minHeight: 132, borderRadius: 22, padding: 14, gap: 6, justifyContent: 'space-between', backgroundColor: bg, boxShadow: softShadow, opacity: pressed ? 0.8 : 1 })}
    >
      <Icon name={icon} size={44} color={accent} />
      <View>
        <Text style={{ fontSize: 22, lineHeight: 28, fontWeight: '900', color: colors.ink }}>{label}</Text>
        <Text style={{ fontSize: 17, lineHeight: 23, fontWeight: '600', color: colors.muted }}>{sub}</Text>
      </View>
    </Pressable>
  );
}

export default function Start() {
  const { db, loadDemo, mode } = useStore();
  const t = today();
  const arrivals = arrivalsOn(db, t);
  const departures = departuresOn(db, t);
  const todo = incompleteList(db);
  const todoNames = todo.flatMap(x => x.dogs.map(d => d.name)).join(', ');

  // okno z przypomnieniem: raz dziennie, przy pierwszym wejściu na Start
  useFocusEffect(useCallback(() => {
    if (reminder.shownOn === t) return;
    reminder.shownOn = t;
    if (!todo.length) return;
    confirm('Brakuje danych psa', `${todoNames}: pobyt jest zapisany, ale trzeba uzupełnić dane.`, 'Uzupełnij teraz', false, 'Później')
      .then(yes => { if (yes) router.push(`/uzupelnij/${todo[0].owner.id}`); });
  }, [t, todo, todoNames]));

  const empty = !db.owners.length && !db.bookings.length;
  const row = (b: Booking, what: string, time: string) => (
    <Tile key={b.id} leading={<KennelBadge n={b.kennel} size={48} />} label={dogNames(db, b)} sub={`${what} o ${localTime(time)}${bookingNeedsData(db, b) ? '\nBrakuje danych psa' : ''}`} onPress={() => router.push(`/pobyt/${b.id}`)} />
  );

  // Dwie najczęstsze czynności na dole, zawsze widoczne i pod kciukiem.
  const underThumb = (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Kalendarz pobytów"
        onPress={() => router.navigate('/kalendarz')}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 78, borderRadius: 22, paddingVertical: 10, paddingHorizontal: 18, backgroundColor: '#E4F0FF', boxShadow: softShadow, opacity: pressed ? 0.8 : 1 })}
      >
        <Icon name="calendar" size={44} color="#1D4ED8" />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 23, lineHeight: 29, fontWeight: '900', color: colors.ink }}>Kalendarz pobytów</Text>
          <Text style={{ fontSize: 17, lineHeight: 23, fontWeight: '600', color: colors.muted }}>Dziś zajęte {occupiedKennelsAt(db)} z {db.settings.kennelCount} boksów</Text>
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Dodaj psa głosem. Powiedz imię i termin"
        onPress={() => router.push('/glos')}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 96, borderRadius: 24, paddingVertical: 12, paddingHorizontal: 14, backgroundColor: colors.green, opacity: pressed ? 0.85 : 1 })}
      >
        <View style={{ width: 68, height: 68, borderRadius: 34, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="mic" size={44} color={colors.green} />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={{ fontSize: 25, lineHeight: 31, fontWeight: '900', color: colors.white }}>Dodaj psa głosem</Text>
          <Text style={{ fontSize: 19, lineHeight: 25, fontWeight: '600', color: '#E3F1E8' }}>Powiedz imię i termin</Text>
        </View>
      </Pressable>
    </>
  );

  return (
    <Screen footer={underThumb}>
      {todo.map(({ owner, dogs }) => (
        <Pressable
          key={owner.id}
          accessibilityRole="button"
          accessibilityLabel={`Uzupełnij dane: ${dogs.map(d => d.name).join(', ')}`}
          onPress={() => router.push(`/uzupelnij/${owner.id}`)}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 78, borderRadius: 22, paddingVertical: 10, paddingHorizontal: 16, backgroundColor: '#FFD66B', boxShadow: softShadow, opacity: pressed ? 0.8 : 1 })}
        >
          <Icon name="bell" size={38} color={colors.ink} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 22, lineHeight: 28, fontWeight: '900', color: colors.ink }}>Uzupełnij dane</Text>
            <Text style={{ fontSize: 18, lineHeight: 24, fontWeight: '700', color: colors.ink }}>{dogs.map(d => d.name).join(', ')}</Text>
          </View>
        </Pressable>
      ))}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
        <MenuTile icon="pencil" label="Dodaj ręcznie" sub="Krok po kroku" bg="#FFF6DD" accent="#8A5A00" onPress={() => router.push('/pobyt/nowy')} />
        <MenuTile icon="people" label="Klienci" sub={`${db.dogs.length} ${plural(db.dogs.length, 'pies', 'psy', 'psów')}`} bg="#F4E9FF" accent="#7E22CE" onPress={() => router.navigate('/klienci')} />
        <MenuTile icon="history" label="Dawne pobyty" sub="Historia i kwoty" bg="#FFE9EF" accent="#B0174F" onPress={() => router.navigate('/historia')} />
        <MenuTile icon="settings" label="Ustawienia" sub="Cennik i kopia" bg="#E9EEEB" accent="#3F5248" onPress={() => router.navigate('/ustawienia')} />
      </View>

      {empty ? (
        <Panel>
          <H2>Zaczynamy</H2>
          <Note>Najpierw dodaj pierwszego klienta i jego psa.</Note>
          <Button title="Dodaj klienta" onPress={() => router.push('/klient/nowy')} />
          <Button title="Pokaż na przykładzie" kind="outline" onPress={loadDemo} />
        </Panel>
      ) : (
        <Panel>
          <H2>Dzisiaj</H2>
          <Note>{displayDay(t)}</Note>
          {arrivals.map(b => row(b, 'Przyjeżdża', b.arrival))}
          {departures.map(b => row(b, 'Wyjeżdża', b.departure))}
          {!arrivals.length && !departures.length ? <Note>Nikt dziś nie przyjeżdża ani nie wyjeżdża.</Note> : null}
        </Panel>
      )}

      {mode === 'local' ? <Note>Dane są zapisane tylko na tym telefonie. Kopię zrobisz w Ustawieniach.</Note> : null}
    </Screen>
  );
}
