import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../store';
import { arrivalsOn, bookingsOnDay, departuresOn, dogNamesAnd, kennelNumbers } from '../lib/booking';
import { freeOnDay } from '../lib/calendar';
import { kennelColor } from '../lib/colors';
import { displayDayBrief, localTime } from '../lib/dates';
import { capitalize } from '../lib/search';
import { Booking } from '../lib/types';
import { Bell } from '../ui/Bell';
import { Dock } from '../ui/Dock';
import { Icon, IconName } from '../ui/Icon';
import { KennelBadge, Note, Tap, Text } from '../ui/components';
import { useToday } from '../ui/hooks';
import { cardShadow, colors, weight } from '../ui/theme';
import { isEmpty, Welcome } from './Welcome';

const card = { backgroundColor: colors.white, borderRadius: 22, boxShadow: cardShadow };

/** Duży kafelek menu: ikona i jedno–dwa słowa. Każdy ma swój kolor, żeby łatwo go zapamiętać. */
function MenuTile({ icon, label, bg, accent, onPress }: { icon: IconName; label: string; bg: string; accent: string; onPress: () => void }) {
  return (
    <Tap onPress={onPress} label={label} bg={bg} style={{ flex: 1, minHeight: 136, borderRadius: 22, padding: 16, gap: 10, justifyContent: 'space-between', boxShadow: cardShadow }}>
      <Icon name={icon} size={46} color={accent} />
      <Text style={{ fontSize: 22, lineHeight: 26, fontWeight: weight.bold, color: colors.ink }}>{label}</Text>
    </Tap>
  );
}

const tileRow = { flexGrow: 1, flexDirection: 'row', gap: 12 } as const;

export function PhoneStart() {
  const { db } = useStore();
  const insets = useSafeAreaInsets();
  const t = useToday();
  const arrivals = arrivalsOn(db, t);
  const departures = departuresOn(db, t);
  const busy = new Set(bookingsOnDay(db, t).map(b => b.kennel));
  const [weekday, date] = capitalize(displayDayBrief(t)).split(', ');

  const row = (b: Booking, what: string) => (
    <Tap key={b.id + what} onPress={() => router.push(`/pobyt/${b.id}`)} label={`${dogNamesAnd(db, b)}, ${what}`} bg={colors.soft} hover={colors.softHover} style={{ minHeight: 52, paddingVertical: 6, paddingLeft: 8, paddingRight: 12, borderRadius: 15, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <KennelBadge n={b.kennel} size={36} />
      <Text numberOfLines={1} style={{ flex: 1, fontSize: 19, fontWeight: weight.bold, color: colors.ink }}>{dogNamesAnd(db, b)}</Text>
      <Text style={{ fontSize: 18, color: colors.muted }}>{what}</Text>
    </Tap>
  );

  const events = [
    ...arrivals.map(b => row(b, `przyjazd ${localTime(b.arrival)}`)),
    ...departures.map(b => row(b, `odjazd ${localTime(b.departure)}`)),
  ];
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingBottom: 18 }}>
        <View style={{ backgroundColor: colors.green, paddingTop: insets.top + 20, paddingHorizontal: 20, paddingBottom: 74, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, flexDirection: 'row', justifyContent: 'space-between', gap: 14 }}>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <Icon name="paw" size={24} color={colors.amber} />
              <Text style={{ fontSize: 19, lineHeight: 24, color: colors.white }}>Psotelgracja</Text>
            </View>
            <Text accessibilityRole="header" style={{ fontSize: 25, lineHeight: 29, fontWeight: weight.bold, letterSpacing: -0.5, color: colors.white }}>{`${weekday},\n${date}`}</Text>
          </View>
          <Bell size={68} onGreen />
        </View>

        <View style={{ flexGrow: 1, marginTop: -52, paddingHorizontal: 16, gap: 14 }}>
          <Tap onPress={() => router.navigate('/kalendarz')} label={`Boksy dzisiaj, wolne ${freeOnDay(db, t)} z ${db.settings.kennelCount}. Otwórz kalendarz`} bg={colors.white} style={[card, { padding: 14, paddingHorizontal: 16, gap: 11 }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 18, lineHeight: 23, fontWeight: weight.bold, color: colors.ink }}>Boksy dzisiaj</Text>
              <Text style={{ fontSize: 18, lineHeight: 23, color: colors.muted }}>wolne {freeOnDay(db, t)} z {db.settings.kennelCount}</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 5 }}>
              {kennelNumbers(db).map(k => (
                <View key={k} style={{ flex: 1, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: busy.has(k) ? kennelColor(k).strong : '#E6F0EA' }}>
                  <Text style={{ fontSize: 18, fontWeight: weight.medium, color: busy.has(k) ? colors.white : colors.muted }}>{k}</Text>
                </View>
              ))}
            </View>
          </Tap>

          {isEmpty(db) ? <Welcome /> : (
            <View style={[card, { paddingTop: 12, paddingHorizontal: 10, paddingBottom: 10, gap: 6 }]}>
              <Text accessibilityRole="header" style={{ marginHorizontal: 6, fontSize: 18, lineHeight: 24, fontWeight: weight.bold, color: colors.ink }}>Dzisiaj</Text>
              {/* najwyżej trzy wiersze, żeby kafelki zostały na widoku; reszta pod dzwonkiem */}
              {events.length > 3 ? events.slice(0, 2) : events}
              {events.length > 3 ? (
                <Tap onPress={() => router.push('/powiadomienia')} label={`Pokaż wszystkie: ${events.length}`} bg={colors.secondary} hover="#CFE2D7" style={{ minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ fontSize: 18, fontWeight: weight.medium, color: colors.green }}>Pokaż wszystkie: {events.length}</Text>
                </Tap>
              ) : null}
              {!arrivals.length && !departures.length ? <Note style={{ paddingHorizontal: 6, paddingBottom: 4 }}>Nikt nie przyjeżdża ani nie wyjeżdża.</Note> : null}
            </View>
          )}

          {/* kafelki wypełniają całe wolne miejsce, więc na wyższym telefonie są większe */}
          <View style={{ flexGrow: 1, maxHeight: 420, gap: 12 }}>
            <View style={tileRow}>
            <MenuTile icon="pencil" label="Dodaj ręcznie" bg="#FFF1CC" accent="#8A5A00" onPress={() => router.push('/pobyt/nowy')} />
            <MenuTile icon="people" label="Klienci i psy" bg="#EFE2FD" accent="#7E22CE" onPress={() => router.navigate('/klienci')} />
            </View>
            <View style={tileRow}>
            <MenuTile icon="history" label="Dawne pobyty" bg="#FFE0E9" accent="#B0174F" onPress={() => router.navigate('/historia')} />
            <MenuTile icon="settings" label="Ustawienia" bg="#DFE8E3" accent="#3F5248" onPress={() => router.navigate('/ustawienia')} />
            </View>
          </View>
        </View>
      </ScrollView>
      <Dock active="start" />
    </View>
  );
}
