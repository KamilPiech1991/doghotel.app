import '../src/ui/web';
import { View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PushHost } from '../src/push';
import { StoreProvider } from '../src/store';
import { DialogHost } from '../src/ui/dialog';
import { useWide } from '../src/ui/hooks';
import { SideMenu } from '../src/ui/SideMenu';

function Main() {
  const wide = useWide();
  return (
    <View style={{ flex: 1, flexDirection: 'row' }}>
      {wide ? <SideMenu /> : null}
      <View style={{ flex: 1, minWidth: 0 }}><Stack screenOptions={{ headerShown: false, title: 'Psotelgracja' }} /></View>
      <PushHost />
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <StoreProvider><Main /></StoreProvider>
      <DialogHost />
    </SafeAreaProvider>
  );
}
