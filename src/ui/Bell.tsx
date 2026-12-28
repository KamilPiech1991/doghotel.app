import { useState } from 'react';
import { Pressable, View, ViewProps } from 'react-native';
import { router } from 'expo-router';
import { useNotices } from '../notices';
import { NoticeList } from '../screens/NoticeList';
import { Icon } from './Icon';
import { Text } from './Text';
import { useWide } from './hooks';
import { buttonShadow, colors, popShadow, weight } from './theme';

/** Dzwonek na białym tle: liczba powiadomień na dziś; delikatnie się kołysze, dopóki są nieprzeczytane. */
export function Bell({ size = 60, onGreen = false }: { size?: number; onGreen?: boolean }) {
  const n = useNotices();
  const wide = useWide();
  const [open, setOpen] = useState(false);
  const press = () => {
    n.markSeen();
    if (wide) setOpen(v => !v);
    else router.push('/powiadomienia');
  };
  return (
    <View style={{ zIndex: 20 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={n.count ? `Powiadomienia na dziś: ${n.count}` : 'Powiadomienia: brak nowych'}
        aria-expanded={wide ? open : undefined}
        onPress={press}
        style={({ pressed }) => ({ width: size, height: wide ? 56 : size, borderRadius: size * 0.31, backgroundColor: colors.white, boxShadow: onGreen ? undefined : buttonShadow, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1 })}
      >
        <View {...({ dataSet: { dzwoni: n.fresh ? '1' : '0' } } as ViewProps)}><Icon name="bell" size={size * 0.56} color={colors.ink} /></View>
        {n.count ? (
          <View style={{ position: 'absolute', top: -7, right: -7, minWidth: 30, height: 30, borderRadius: 15, borderWidth: 3, borderColor: onGreen ? colors.green : colors.bg, backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}>
            <Text style={{ color: colors.white, fontSize: 16, lineHeight: 20, fontWeight: weight.bold }}>{n.count}</Text>
          </View>
        ) : null}
      </Pressable>
      {wide && open ? (
        <>
          <Pressable accessibilityLabel="Zamknij powiadomienia" focusable={false} onPress={() => setOpen(false)} style={{ position: 'fixed' as 'absolute', top: 0, left: 0, right: 0, bottom: 0, cursor: 'auto' }} />
          <View accessibilityLabel="Powiadomienia na dziś" style={{ position: 'absolute', top: 68, right: 0, width: 420, maxHeight: 620, overflow: 'scroll', padding: 20, borderRadius: 24, backgroundColor: colors.white, boxShadow: popShadow }}>
            <NoticeList onOpen={() => setOpen(false)} />
          </View>
        </>
      ) : null}
    </View>
  );
}
