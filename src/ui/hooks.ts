import { useEffect, useState } from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import { today } from '../lib/dates';

/** Czy jest miejsce na wersję komputerową (menu po lewej, kalendarz z panelem). */
export const useWide = () => useWindowDimensions().width >= 1000;

/** Dzisiejszy dzień; zmienia się sam po północy i po powrocie do aplikacji. */
export function useToday() {
  const [day, setDay] = useState(today());
  useEffect(() => {
    const check = () => setDay(today());
    const timer = setInterval(check, 60_000);
    const web = Platform.OS === 'web' && typeof document !== 'undefined';
    if (web) document.addEventListener('visibilitychange', check);
    return () => { clearInterval(timer); if (web) document.removeEventListener('visibilitychange', check); };
  }, []);
  return day;
}
