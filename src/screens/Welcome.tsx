import { router } from 'expo-router';
import { useStore } from '../store';
import { Button, H2, Note, Panel } from '../ui/components';

/** Pusta baza: od czego zacząć. */
export function Welcome() {
  const { loadDemo, mode } = useStore();
  return (
    <Panel>
      <H2>Zaczynamy</H2>
      <Note>Najpierw dodaj pierwszego klienta i jego psa.{mode === 'local' ? ' Dane są zapisane tylko na tym urządzeniu.' : ''}</Note>
      <Button title="Dodaj klienta" onPress={() => router.push('/klient/nowy')} />
      {mode === 'local' ? <Button title="Pokaż na przykładzie" kind="secondary" onPress={loadDemo} /> : null}
    </Panel>
  );
}
export const isEmpty = (db: { owners: unknown[]; bookings: unknown[] }) => !db.owners.length && !db.bookings.length;
