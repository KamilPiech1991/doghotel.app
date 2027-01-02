import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { StayFields, StayPreset, StaySave, useStayForm } from '../../src/screens/StayForm';
import { Screen } from '../../src/ui/components';
import { useWide } from '../../src/ui/hooks';

type Params = { ownerId?: string; kennel?: string; date?: string; dogIds?: string; arrivalTime?: string; departureDate?: string; departureTime?: string; newDog?: string };

export default function NewBooking() {
  const p = useLocalSearchParams<Params>();
  const kennel = p.kennel ? Number(p.kennel) : undefined;
  // na komputerze formularz otwiera się obok kalendarza
  if (useWide()) return <Redirect href={{ pathname: '/', params: { nowy: '1', ...(p.ownerId ? { ownerId: p.ownerId } : {}), ...(p.dogIds ? { dogIds: p.dogIds } : {}), ...(p.date ? { date: p.date } : {}), ...(p.kennel ? { kennel: p.kennel } : {}) } }} />;
  return <Form key={JSON.stringify(p)} preset={{ ...p, kennel: Number.isInteger(kennel) ? kennel : undefined, dogIds: p.dogIds ? p.dogIds.split(',') : undefined }} />;
}

function Form({ preset }: { preset: StayPreset }) {
  const f = useStayForm({ preset, onSaved: (id, sms) => router.replace(`/pobyt/${id}${sms ? '?sms=1' : ''}`) });
  return <Screen title="Nowy pobyt" footer={<StaySave f={f} />}><StayFields f={f} /></Screen>;
}
