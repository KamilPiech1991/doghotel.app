import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useStore } from '../../src/store';
import { arrivalsOn, departuresOn, dogNames, occupiedKennelsAt } from '../../src/lib/booking';
import { displayDay, localTime, plural, today } from '../../src/lib/dates';
import { Booking } from '../../src/lib/types';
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
      style={({ pressed }) => ({ flexGrow: 1, flexBasis: '46%', minHeight: 148, borderRadius: 22, padding: 16, gap: 6, justifyContent: 'space-between', backgroundColor: bg, boxShadow: softShadow, opacity: pressed ? 0.8 : 1 })}
    >
      <Icon name={icon} size={44} color={accent} />
      <View>
        <Text style={{ fontSize: 23, lineHeight: 29, fontWeight: '900', color: colors.ink }}>{label}</Text>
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
  const empty = !db.owners.length && !db.bookings.length;
  const row = (b: Booking, what: string, time: string) => (
    <Tile key={b.id} leading={<KennelBadge n={b.kennel} size={48} />} label={dogNames(db, b)} sub={`${what} o ${localTime(time)}`} onPress={() => router.push(`/pobyt/${b.id}`)} />
  );

  // Najważniejsza czynność na dole, zawsze widoczna i pod kciukiem.
  const voice = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Dodaj psa głosem. Powiedz imię i termin"
      onPress={() => router.push('/glos')}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 112, borderRadius: 24, paddingVertical: 12, paddingHorizontal: 18, backgroundColor: colors.green, opacity: pressed ? 0.85 : 1 })}
    >
      <View style={{ width: 80, height: 80, borderRadius: 40, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="mic" size={50} color={colors.green} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={{ fontSize: 27, lineHeight: 33, fontWeight: '900', color: colors.white }}>Dodaj psa głosem</Text>
        <Text style={{ fontSize: 19, lineHeight: 25, fontWeight: '600', color: '#E3F1E8' }}>Powiedz imię i termin</Text>
      </View>
    </Pressable>
  );

  return (
    <Screen footer={voice}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
        <MenuTile icon="pencil" label="Dodaj ręcznie" sub="Krok po kroku" bg="#FFF6DD" accent="#8A5A00" onPress={() => router.push('/pobyt/nowy')} />
        <MenuTile icon="kennel" label="Boksy" sub={`Zajęte ${occupiedKennelsAt(db)} z ${db.settings.kennelCount}`} bg="#E4F0FF" accent="#1D4ED8" onPress={() => router.navigate('/kalendarz')} />
        <MenuTile icon="people" label="Klienci" sub={`${db.dogs.length} ${plural(db.dogs.length, 'pies', 'psy', 'psów')} w kartotece`} bg="#F4E9FF" accent="#7E22CE" onPress={() => router.navigate('/klienci')} />
        <MenuTile icon="history" label="Dawne pobyty" sub="Historia i kwoty" bg="#FFE9EF" accent="#B0174F" onPress={() => router.navigate('/historia')} />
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

      <Pressable accessibilityRole="button" accessibilityLabel="Ustawienia" onPress={() => router.navigate('/ustawienia')} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, minHeight: 60 }}>
        <Icon name="settings" size={28} color={colors.muted} />
        <Text style={{ fontSize: 20, fontWeight: '700', color: colors.muted }}>Ustawienia</Text>
      </Pressable>
      {mode === 'local' ? <Note>Dane są zapisane tylko na tym telefonie. Kopię zrobisz w Ustawieniach.</Note> : null}
    </Screen>
  );
}
