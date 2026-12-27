import { useLocalSearchParams } from 'expo-router';
import { CompleteData } from '../../src/screens/CompleteData';

export default function Complete() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <CompleteData key={id} ownerId={id} />;
}
