import { DesktopHome } from '../../src/screens/DesktopHome';
import { PhoneStart } from '../../src/screens/PhoneStart';
import { useWide } from '../../src/ui/hooks';

export default function Start() {
  return useWide() ? <DesktopHome /> : <PhoneStart />;
}
