import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type IconName = 'mic' | 'bell' | 'calendar' | 'stop' | 'pencil' | 'people' | 'history' | 'settings' | 'back' | 'paw';

/** Proste, grube ikony – na każdym telefonie wyglądają tak samo (emoji się różnią). */
export function Icon({ name, size = 32, color }: { name: IconName; size?: number; color: string }) {
  const p = { stroke: color, strokeWidth: 2.2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'mic' ? <><Rect x="8.5" y="2" width="7" height="12.5" rx="3.5" fill={color} /><Path d="M5 11.5a7 7 0 0 0 14 0M12 18.5V22M8.5 22h7" {...p} /></> : null}
      {name === 'bell' ? <Path d="M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 2h-15zM10 21.500h4" {...p} /> : null}
      {name === 'calendar' ? <><Rect x="3.5" y="5" width="17" height="15.5" rx="2.5" {...p} /><Path d="M3.5 10h17M8 2.800v4M16 2.800v4M7.500 14h5M11.500 17h5" {...p} /></> : null}
      {name === 'stop' ? <Rect x="5" y="5" width="14" height="14" rx="2.5" fill={color} /> : null}
      {name === 'pencil' ? <Path d="M4 20l1-4.5L16.2 4.3a2 2 0 0 1 2.8 0l.7.7a2 2 0 0 1 0 2.8L8.5 19 4 20zM14 6.5l3.5 3.5" {...p} /> : null}
      {name === 'people' ? <><Circle cx="9" cy="8" r="3.6" {...p} /><Path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.8a3.6 3.6 0 0 1 0 6.6M18 14.5a6.5 6.5 0 0 1 3.5 5.5" {...p} /></> : null}
      {name === 'history' ? <><Path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.3M3.5 3.8v4.5H8" {...p} /><Path d="M12 7.5V12l3.2 2" {...p} /></> : null}
      {name === 'settings' ? <><Path d="M4 7h9M18 7h2M4 17h2M11 17h9" {...p} /><Circle cx="15.5" cy="7" r="2.5" {...p} /><Circle cx="8.5" cy="17" r="2.5" {...p} /></> : null}
      {name === 'back' ? <Path d="M14.5 5l-7 7 7 7" {...p} strokeWidth={3} /> : null}
      {name === 'paw' ? <><Path d="M12 12c-3 0-5.5 3-5.5 5.4 0 1.8 1.4 2.6 2.9 2.6 1 0 1.7-.5 2.6-.5s1.600.5 2.600.5c1.500 0 2.900-.8 2.900-2.600C17.500 15 15 12 12 12z" fill={color} /><Circle cx="5" cy="11" r="2" fill={color} /><Circle cx="9" cy="6.500" r="2.200" fill={color} /><Circle cx="15" cy="6.500" r="2.200" fill={color} /><Circle cx="19" cy="11" r="2" fill={color} /></> : null}
    </Svg>
  );
}
