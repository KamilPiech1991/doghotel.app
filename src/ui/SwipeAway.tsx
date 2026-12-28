// Karta, którą można usunąć przesunięciem palca w lewo albo w prawo.
import { useRef, useState } from 'react';
import { PointerEvent, StyleProp, View, ViewStyle } from 'react-native';
import { Text } from './Text';
import { colors, weight } from './theme';

/** Tyle pikseli ruchu w bok odróżnia przesuwanie od dotknięcia i od przewijania ekranu. */
const START = 12;
/** Część szerokości karty, po której puszczenie palca ją usuwa. */
const ENOUGH = 0.35;
const OUT_MS = 180;

export function SwipeAway({ onRemove, radius = 24, children }: { onRemove: () => void; radius?: number; children: React.ReactNode }) {
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const width = useRef(0);
  const from = useRef<{ x: number; y: number; active: boolean } | null>(null);
  const gone = useRef(false);

  const down = (e: PointerEvent) => {
    if (!gone.current && e.nativeEvent.isPrimary) from.current = { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY, active: false };
  };
  const move = (e: PointerEvent) => {
    const s = from.current;
    if (!s) return;
    const x = e.nativeEvent.clientX - s.x;
    const y = e.nativeEvent.clientY - s.y;
    if (!s.active) {
      if (Math.abs(y) > START && Math.abs(y) >= Math.abs(x)) { from.current = null; return; } // przewijanie
      if (Math.abs(x) < START) return;
      s.active = true;
      setDragging(true);
      // od teraz ruch należy do karty, więc puszczenie palca nad przyciskiem niczego nie otworzy
      (e.currentTarget as unknown as { setPointerCapture?: (id: number) => void }).setPointerCapture?.(e.nativeEvent.pointerId);
    }
    setDx(x);
  };
  const end = (x: number | null) => {
    const s = from.current;
    from.current = null;
    if (!s?.active) return;
    setDragging(false);
    const moved = x === null ? 0 : x - s.x;
    if (Math.abs(moved) < width.current * ENOUGH) return setDx(0);
    gone.current = true;
    setDx(Math.sign(moved) * (width.current + 40));
    setTimeout(onRemove, OUT_MS);
  };

  const slide = { transform: [{ translateX: dx }], ...(dragging ? {} : { transitionProperty: 'transform', transitionDuration: `${OUT_MS}ms`, transitionTimingFunction: 'ease-out' }) } as StyleProp<ViewStyle>;
  return (
    <View
      onLayout={e => { width.current = e.nativeEvent.layout.width; }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={e => end(e.nativeEvent.clientX)}
      onPointerCancel={() => end(null)}
      style={{ touchAction: 'pan-y', userSelect: 'none' } as ViewStyle}
    >
      {dx ? (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: radius, backgroundColor: colors.red, justifyContent: 'center', alignItems: dx > 0 ? 'flex-start' : 'flex-end', paddingHorizontal: 22 }}>
          <Text style={{ fontSize: 22, fontWeight: weight.bold, color: colors.white }}>Usuń</Text>
        </View>
      ) : null}
      <View style={slide}>{children}</View>
    </View>
  );
}
