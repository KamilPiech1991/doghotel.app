import { Stack } from 'expo-router';

// Bez dolnego paska: z jednego miejsca (Start, duże kafelki) idzie się wszędzie,
// a na każdym innym ekranie jest jeden duży przycisk „Start”.
export default function MainLayout() {
  return <Stack screenOptions={{ headerShown: false, title: 'Psotelgracja' }} />;
}
