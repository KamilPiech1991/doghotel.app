import { router, useLocalSearchParams } from 'expo-router';
import { useStore } from '../../../src/store';
import { StayFields, StaySave, useStayForm } from '../../../src/screens/StayForm';
import { goBack, Note, Screen } from '../../../src/ui/components';

export default function EditBooking() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { db } = useStore();
  if (!db.bookings.some(b => b.id === id)) return <Screen title="Zmień pobyt"><Note>Nie znaleziono pobytu.</Note></Screen>;
  return <Form key={id} id={id} />;
}

function Form({ id }: { id: string }) {
  const f = useStayForm({ bookingId: id, onSaved: (_, sms) => (sms ? router.dismissTo(`/pobyt/${id}?sms=1`) : goBack()) });
  return <Screen title="Zmień pobyt" footer={<StaySave f={f} />}><StayFields f={f} /></Screen>;
}
