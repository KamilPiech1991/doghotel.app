import { useState } from 'react';
import { View } from 'react-native';
import { Screen, Text } from '../src/ui/components';
import { ReviewQr } from '../src/ui/ReviewQr';
import { cardShadow, colors, weight } from '../src/ui/theme';

/** Ekran do pokazania klientowi: duży kod, który od razu otwiera wystawianie opinii w Google. */
export default function Review() {
  const [width, setWidth] = useState(0);
  return (
    <Screen title="Poproś o opinię">
      <View onLayout={e => setWidth(e.nativeEvent.layout.width)} style={{ backgroundColor: colors.white, borderRadius: 24, boxShadow: cardShadow, paddingVertical: 22, alignItems: 'center', gap: 8 }}>
        <Text style={{ paddingHorizontal: 18, fontSize: 25, lineHeight: 31, fontWeight: weight.bold, color: colors.ink, textAlign: 'center' }}>Prosimy o opinię w Google</Text>
        {width ? <ReviewQr max={Math.min(width, 420)} /> : null}
        <Text style={{ paddingHorizontal: 18, fontSize: 20, lineHeight: 27, color: colors.muted, textAlign: 'center' }}>Otwórz aparat w swoim telefonie i skieruj go na kod.</Text>
      </View>
    </Screen>
  );
}
