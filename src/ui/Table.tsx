import { View } from 'react-native';
import { Pressable } from 'react-native';
import { Text } from './Text';
import { colors, weight } from './theme';

export type Column = { title: string; flex?: number; width?: number; right?: boolean };
export type TableRow = { id: string; label: string; cells: React.ReactNode[]; onPress?: () => void; selected?: boolean };

const cellStyle = (c: Column) => ({ flexGrow: c.width ? 0 : c.flex ?? 1, flexShrink: c.width ? 0 : 1, flexBasis: c.width ?? 0, minWidth: 0, alignItems: c.right ? 'flex-end' as const : 'flex-start' as const, justifyContent: 'center' as const });

/** Czytelna tabela na komputer: pierwsza kolumna tekstu mocniejsza, cały wiersz można kliknąć. */
export function Table({ columns, rows, footer, minWidth = 860, strong = 0 }: { columns: Column[]; rows: TableRow[]; footer?: React.ReactNode[]; minWidth?: number; strong?: number }) {
  const cell = (v: React.ReactNode, i: number, bold = false) => (
    <View key={i} role="cell" style={cellStyle(columns[i])}>
      {typeof v === 'string' || typeof v === 'number'
        ? <Text style={{ fontSize: 18, lineHeight: 24, color: colors.ink, fontWeight: bold || i === strong ? weight.bold : weight.regular, textAlign: columns[i].right ? 'right' : 'left' }}>{v}</Text>
        : v}
    </View>
  );
  const line = { flexDirection: 'row' as const, gap: 16, paddingLeft: 7, paddingRight: 18 };
  return (
    <View style={{ overflow: 'auto' as 'scroll' }}>
      <View role="table" style={{ minWidth }}>
        <View role="row" style={[line, { paddingBottom: 9 }]}>
          {columns.map((c, i) => <View key={i} role="columnheader" style={cellStyle(c)}><Text style={{ fontSize: 16, lineHeight: 22, color: colors.muted, fontWeight: weight.medium }}>{c.title}</Text></View>)}
        </View>
        {rows.map(r => (
          <Pressable
            key={r.id}
            role="row"
            accessibilityLabel={r.label}
            focusable={!!r.onPress}
            disabled={!r.onPress}
            onPress={r.onPress}
            style={s => [line, { minHeight: 60, paddingVertical: 11, borderTopWidth: 1, borderColor: colors.line, backgroundColor: r.selected ? colors.secondary : (s as { hovered?: boolean }).hovered && r.onPress ? '#F4F9F6' : 'transparent' }]}
          >
            {r.cells.map((v, i) => cell(v, i))}
          </Pressable>
        ))}
        {footer ? <View role="row" style={[line, { minHeight: 60, paddingVertical: 11, borderTopWidth: 2, borderColor: '#C5D5CB' }]}>{footer.map((v, i) => cell(v, i, true))}</View> : null}
      </View>
    </View>
  );
}

/** Kwota do zapłaty: „zapłacone” albo wyróżniona suma. */
export const Due = ({ text, open }: { text: string; open: boolean }) => (
  <View style={{ paddingVertical: 4, paddingHorizontal: 11, borderRadius: 10, backgroundColor: open ? colors.amberSoft : 'transparent', marginRight: -11 }}>
    <Text style={{ fontSize: 18, lineHeight: 24, fontWeight: weight.medium, color: colors.ink }}>{text}</Text>
  </View>
);
