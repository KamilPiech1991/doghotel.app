import { View } from 'react-native';
import { router, usePathname } from 'expo-router';
import { Icon, IconName } from './Icon';
import { Tap, Text } from './components';
import { Logo } from './Logo';
import { useStore } from '../store';
import { cardShadow, colors, weight } from './theme';

const items: { path: string; name: string; icon: IconName; also: string[] }[] = [
  { path: '/', name: 'Kalendarz', icon: 'calendar', also: ['/pobyt'] },
  { path: '/baza', name: 'Cała baza', icon: 'database', also: ['/klient', '/uzupelnij'] },
  { path: '/raport', name: 'Raport', icon: 'report', also: [] },
  { path: '/ustawienia', name: 'Ustawienia', icon: 'settings', also: [] },
];

/** Menu po lewej stronie – wersja na komputer. */
export function SideMenu() {
  const path = usePathname();
  const { admin } = useStore();
  return (
    <View role="navigation" accessibilityLabel="Menu" style={{ width: 236, paddingVertical: 28, paddingHorizontal: 14, gap: 26, backgroundColor: colors.white, boxShadow: cardShadow, zIndex: 2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 8 }}>
        <Logo height={70} />
        <Text style={{ flex: 1, fontSize: 20, lineHeight: 25, fontWeight: weight.bold, color: colors.green }}>Panel kontrolny</Text>
      </View>
      <View style={{ gap: 6 }}>
        {items.map(item => {
          const i = item.path === '/ustawienia' && !admin ? { ...item, name: 'Moje konto' } : item;
          const on = path === i.path || i.also.some(p => path.startsWith(p));
          return (
            <Tap key={i.path} onPress={() => router.dismissTo(i.path as '/')} label={i.name} selected={on} bg={on ? colors.green : 'transparent'} hover={on ? colors.green : colors.soft} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, height: 56, borderRadius: 15, paddingHorizontal: 16 }}>
              <Icon name={i.icon} size={24} color={on ? colors.white : colors.ink} />
              <Text style={{ fontSize: 18, fontWeight: weight.medium, color: on ? colors.white : colors.ink }}>{i.name}</Text>
            </Tap>
          );
        })}
      </View>
    </View>
  );
}
