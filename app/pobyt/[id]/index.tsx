import { Redirect, useLocalSearchParams } from 'expo-router';
import { useStore } from '../../../src/store';
import { StayAction, StayDetails } from '../../../src/screens/StayDetails';
import { Note, Screen } from '../../../src/ui/components';
import { useWide } from '../../../src/ui/hooks';

export default function BookingDetails() {
  const { id, sms } = useLocalSearchParams<{ id: string; sms?: string }>();
  const { db } = useStore();
  if (useWide()) return <Redirect href={{ pathname: '/', params: { pobyt: id, ...(sms ? { sms } : {}) } }} />;
  const b = db.bookings.find(x => x.id === id);
  if (!b) return <Screen title="Pobyt"><Note>Nie znaleziono pobytu.</Note></Screen>;
  const action = b.status === 'reserved' || b.status === 'checked_in';
  return <Screen footer={action ? <StayAction b={b} /> : undefined}><StayDetails key={b.id} b={b} sms={!!sms} /></Screen>;
}
