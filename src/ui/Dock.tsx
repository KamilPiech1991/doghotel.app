import { View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, IconName } from './Icon';
import { Tap, Text } from './components';
import { colors, footerShadow, weight } from './theme';

/** Dolny pasek telefonu: Start, duży przycisk głosu, Kalendarz – zawsze pod kciukiem. */
export function Dock({ active }: { active?: 'start' | 'kalendarz' }) {
  const insets = useSafeAreaInsets();
  const side = (id: 'start' | 'kalendarz', name: string, icon: IconName, go: () => void) => (
    <Tap onPress={go} label={name} selected={active === id} bg={active === id ? colors.secondary : 'transparent'} hover={colors.soft} style={{ width: 88, height: 78, borderRadius: 20, alignItems: 'center', justifyContent: 'center', gap: 4 }}>
      <Icon name={icon} size={29} color={colors.green} />
      <Text style={{ fontSize: 17, lineHeight: 22, fontWeight: weight.medium, color: colors.green }}>{name}</Text>
    </Tap>
  );
  return (
    <View accessibilityRole="menubar" style={{ flexDirection: 'row', gap: 6, paddingTop: 10, paddingHorizontal: 10, paddingBottom: insets.bottom + 12, backgroundColor: colors.white, borderTopLeftRadius: 26, borderTopRightRadius: 26, boxShadow: footerShadow }}>
      {side('start', 'Start', 'home', () => router.dismissTo('/'))}
      <Tap onPress={() => router.push('/glos')} label="Dodaj głosem" bg={colors.green} hover={colors.greenDark} style={{ flex: 1, height: 78, borderRadius: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
        <View style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' }}><Icon name="mic" size={34} color={colors.green} /></View>
        <Text style={{ fontSize: 20, lineHeight: 24, fontWeight: weight.medium, color: colors.white }}>{'Dodaj\ngłosem'}</Text>
      </Tap>
      {side('kalendarz', 'Kalendarz', 'calendar', () => active !== 'kalendarz' && router.navigate('/kalendarz'))}
    </View>
  );
}
