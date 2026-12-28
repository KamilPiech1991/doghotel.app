import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { useStore } from '../../src/store';
import { dogNamesAnd, ownerName } from '../../src/lib/booking';
import { displayDate, zl } from '../../src/lib/dates';
import { filterHistory, monthLabel, monthOf, plusMonths } from '../../src/lib/history';
import { dueOf } from '../../src/lib/report';
import { capitalize } from '../../src/lib/search';
import { ArrowButton, Button, Field, H2, KennelBadge, Note, Screen, Tap, Text } from '../../src/ui/components';
import { useToday, useWide } from '../../src/ui/hooks';
import { cardShadow, colors, weight } from '../../src/ui/theme';

const PAGE = 30;

export default function History() {
  const { db } = useStore();
  const now = monthOf(useToday());
  const [query, setQuery] = useState('');
  const [month, setMonth] = useState(now);
  const [limit, setLimit] = useState(PAGE);
  const searching = !!query.trim();
  // szukanie obejmuje wszystkie lata, bez szukania przeglądamy miesiąc po miesiącu
  const list = useMemo(() => filterHistory(db, { query, phase: 'all', month: searching ? null : month }), [db, query, month, searching]);
  if (useWide()) return <Redirect href="/baza?tab=pobyty" />;

  return (
    <Screen title="Dawne pobyty">
      <Field label="Szukaj: pies, klient lub telefon" value={query} onChange={v => { setQuery(v); setLimit(PAGE); }} />
      {searching ? <H2>Znalezione pobyty</H2> : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1, paddingLeft: 4 }}><H2>{capitalize(monthLabel(month))}</H2></View>
          <ArrowButton dir="back" label="Poprzedni miesiąc" onPress={() => { setMonth(plusMonths(month, -1)); setLimit(PAGE); }} />
          <ArrowButton dir="forward" label="Następny miesiąc" onPress={() => { setMonth(plusMonths(month, 1)); setLimit(PAGE); }} />
        </View>
      )}
      {list.slice(0, limit).map(b => (
        <Tap key={b.id} onPress={() => router.push(`/pobyt/${b.id}`)} label={`${dogNamesAnd(db, b)}, od ${displayDate(b.arrival).slice(0, 10)}`} bg={b.status === 'cancelled' ? '#E7ECE9' : colors.white} hover={colors.soft} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: 20, boxShadow: b.status === 'cancelled' ? undefined : cardShadow }}>
          <KennelBadge n={b.kennel} size={46} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ fontSize: 21, lineHeight: 27, fontWeight: weight.bold, color: colors.ink }}>{dogNamesAnd(db, b)}</Text>
            <Text style={{ fontSize: 18, lineHeight: 25, color: colors.muted }}>{ownerName(db, b.ownerId)}</Text>
            <Text style={{ fontSize: 18, lineHeight: 25, color: colors.muted }}>{displayDate(b.arrival).slice(0, 10)} – {displayDate(b.departure).slice(0, 10)}</Text>
            <Text style={{ fontSize: 18, lineHeight: 25, color: colors.ink }}>{b.status === 'cancelled' ? 'anulowany' : b.total === null ? 'cena później' : `${zl(b.total)}${dueOf(b) ? `, do zapłaty ${zl(dueOf(b))}` : ', zapłacone'}`}</Text>
          </View>
        </Tap>
      ))}
      {list.length > limit ? <Button title={`Pokaż więcej (${list.length - limit})`} kind="secondary" onPress={() => setLimit(l => l + PAGE)} /> : null}
      {!list.length ? <Note>{searching ? 'Nic nie znaleziono. Wpisz krótsze słowo.' : 'W tym miesiącu nie było pobytów.'}</Note> : null}
    </Screen>
  );
}
