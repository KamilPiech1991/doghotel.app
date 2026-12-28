import { router } from 'expo-router';
import { Button, Note, Screen } from '../src/ui/components';

export default function NotFound() {
  return (
    <Screen title="Nie ma takiej strony">
      <Note>Ten adres nie istnieje.</Note>
      <Button title="Wróć na początek" onPress={() => router.replace('/')} />
    </Screen>
  );
}
