import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useStore } from '../src/store';
import { dogNamesAnd, ownerName } from '../src/lib/booking';
import { displayDate, plural, zl } from '../src/lib/dates';
import { monthLabel, monthOf, plusMonths } from '../src/lib/history';
import { buildReportExport, dueOf, lastMonths, monthReport } from '../src/lib/report';
import { openStay } from '../src/nav';
import { saveExcel } from '../src/excel';
import { ArrowButton, Button, H2, KennelBadge, Note, Panel, Screen, Tap, Text } from '../src/ui/components';
import { useToday, useWide } from '../src/ui/hooks';
import { Due, Table } from '../src/ui/Table';
import { colors, weight } from '../src/ui/theme';

const shortDate = (iso: string) => displayDate(iso).slice(0, 10);

export default function ReportScreen() {
  const { db } = useStore();
  const wide = useWide();
  const now = monthOf(useToday());
  const [month, setMonth] = useState(now);
  const r = useMemo(() => monthReport(db, month), [db, month]);
  const end = month > now ? month : month < plusMonths(now, -5) ? month : now;
  const months = useMemo(() => lastMonths(end).map(m => ({ m, value: monthReport(db, m).revenue })), [db, end]);
  if (!wide) return <Screen title="Raport"><Panel><Note>Raport miesięczny jest w wersji na komputer. Otwórz ten sam adres na komputerze i zaloguj się tak jak tutaj.</Note></Panel></Screen>;

  const max = Math.max(1, ...months.map(x => x.value));
  const share = r.revenue ? r.paid / r.revenue : 0;
  const legend = (color: string, name: string, value: number) => (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <View style={{ width: 16, height: 16, borderRadius: 5, marginTop: 5, backgroundColor: color }} />
      <View>
        <Text style={{ fontSize: 18, lineHeight: 25, color: colors.muted }}>{name}</Text>
        <Text style={{ fontSize: 24, lineHeight: 29, fontWeight: weight.bold, color: colors.ink }}>{zl(value)}</Text>
      </View>
    </View>
  );
  const fact = (name: string, value: number) => (
    <View style={{ flex: 1 }}>
      <Text style={{ fontSize: 18, lineHeight: 25, color: colors.muted }}>{name}</Text>
      <Text style={{ fontSize: 28, lineHeight: 34, fontWeight: weight.bold, color: colors.ink }}>{value}</Text>
    </View>
  );

  return (
    <Screen
      full
      title={`Raport: ${monthLabel(month)}`}
      subtitle={month > now ? 'Ten miesiąc dopiero będzie. Liczą się pobyty już zapisane.' : month === now ? 'Miesiąc jeszcze trwa. Kwoty zmieniają się same po każdym pobycie i wpłacie.' : 'Miesiąc zakończony'}
      right={(
        <>
          <ArrowButton dir="back" label="Poprzedni miesiąc" onPress={() => setMonth(plusMonths(month, -1))} />
          <Button size="small" kind="secondary" title="Ten miesiąc" onPress={() => setMonth(now)} style={{ minHeight: 54 }} />
          <ArrowButton dir="forward" label="Następny miesiąc" onPress={() => setMonth(plusMonths(month, 1))} />
          <Button size="small" title="Pobierz do Excela" onPress={() => saveExcel(() => buildReportExport(db, r), `psotelgracja-raport-${month}.xlsx`)} style={{ minHeight: 54 }} />
        </>
      )}
    >
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 22 }}>
        <Panel style={{ flexGrow: 1, flexShrink: 1, flexBasis: 420, borderRadius: 24, paddingVertical: 26, paddingHorizontal: 28, justifyContent: 'space-between', gap: 24 }}>
          <View>
            <Text style={{ fontSize: 19, lineHeight: 26, color: colors.muted }}>Przychód z pobytów</Text>
            <Text style={{ fontSize: 58, lineHeight: 66, fontWeight: weight.bold, letterSpacing: -1.7, color: colors.ink }}>{zl(r.revenue)}</Text>
          </View>
          <View style={{ gap: 12 }}>
            <View role="img" accessibilityLabel={`Wpłacono ${zl(r.paid)}, zostało ${zl(r.unpaid)}`} style={{ flexDirection: 'row', gap: 2, height: 18 }}>
              {r.revenue ? (
                <>
                  {share > 0 ? <View style={{ flex: share, borderRadius: 6, backgroundColor: colors.green }} /> : null}
                  {share < 1 ? <View style={{ flex: 1 - share, borderRadius: 6, backgroundColor: colors.amberDark }} /> : null}
                </>
              ) : <View style={{ flex: 1, borderRadius: 6, backgroundColor: colors.line }} />}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12 }}>{legend(colors.green, 'Wpłacono', r.paid)}{legend(colors.amberDark, 'Zostało do zapłaty', r.unpaid)}</View>
          </View>
          <View style={{ flexDirection: 'row', gap: 12, paddingTop: 20, borderTopWidth: 1, borderColor: colors.line }}>{fact('Pobyty', r.stays.length)}{fact('Psy', r.dogs)}{fact('Doby', r.days)}</View>
        </Panel>

        <Panel style={{ flexGrow: 2, flexShrink: 1, flexBasis: 520, borderRadius: 24, paddingTop: 26, paddingHorizontal: 28, paddingBottom: 20 }}>
          <H2>Przychód w kolejnych miesiącach</H2>
          <View style={{ flexGrow: 1, minHeight: 280, flexDirection: 'row', gap: 6 }}>
            {months.map(({ m, value }) => {
              const on = m === month;
              return (
                <Tap key={m} onPress={() => setMonth(m)} selected={on} label={`${monthLabel(m)}: ${zl(value)}`} bg={on ? colors.soft : 'transparent'} hover={colors.soft} style={{ flex: 1, minWidth: 0, borderRadius: 16, paddingVertical: 8, paddingHorizontal: 2, alignItems: 'center', justifyContent: 'flex-end' }}>
                  <Text numberOfLines={1} style={{ fontSize: 17, lineHeight: 28, fontWeight: weight.medium, color: colors.ink }}>{zl(value)}</Text>
                  <View style={{ width: '54%', maxWidth: 56, height: value ? Math.max(4, Math.round((value / max) * 190)) : 0, borderTopLeftRadius: 6, borderTopRightRadius: 6, backgroundColor: on ? colors.green : '#8CC0A2' }} />
                  <View style={{ alignSelf: 'stretch', borderTopWidth: 1, borderColor: '#C5D5CB', paddingTop: 8, alignItems: 'center' }}><Text style={{ fontSize: 17, lineHeight: 22, color: colors.ink, fontWeight: weight.medium }}>{monthLabel(m).split(' ')[0]}</Text></View>
                </Tap>
              );
            })}
          </View>
          <Text style={{ fontSize: 16, lineHeight: 22, color: colors.muted }}>Kliknij miesiąc, aby zobaczyć jego raport.</Text>
        </Panel>
      </View>

      <Panel style={{ borderRadius: 24, paddingTop: 24, paddingHorizontal: 28, marginTop: 8 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 20, rowGap: 6 }}>
          <H2>Z czego składa się ta kwota</H2>
          <Text style={{ fontSize: 16, lineHeight: 22, color: colors.muted }}>Pobyt liczy się w miesiącu, w którym pies jest odbierany.</Text>
        </View>
        {r.unpriced ? <Note>{r.unpriced} {plural(r.unpriced, 'pobyt nie ma', 'pobyty nie mają', 'pobytów nie ma')} jeszcze ceny, bo brakuje danych psa.</Note> : null}
        {r.stays.length ? (
          <Table
            strong={1}
            columns={[{ title: 'Boks', width: 58 }, { title: 'Pies', flex: 1.3 }, { title: 'Klient', flex: 1.6 }, { title: 'Przyjazd' }, { title: 'Odbiór' }, { title: 'Cena', right: true }, { title: 'Do zapłaty', right: true }]}
            rows={r.stays.map(b => ({
              id: b.id, label: `${dogNamesAnd(db, b)}, ${ownerName(db, b.ownerId)}`, onPress: () => openStay(b.id, true),
              cells: [<KennelBadge n={b.kennel} size={36} />, dogNamesAnd(db, b), ownerName(db, b.ownerId), shortDate(b.arrival), shortDate(b.departure), b.total === null ? 'później' : zl(b.total), <Due open={dueOf(b) > 0} text={b.total === null ? 'później' : dueOf(b) ? zl(dueOf(b)) : 'zapłacone'} />],
            }))}
            footer={['Razem', '', '', '', '', zl(r.revenue), zl(r.unpaid)]}
          />
        ) : <Note>W tym miesiącu nie ma żadnych pobytów.</Note>}
      </Panel>
    </Screen>
  );
}
