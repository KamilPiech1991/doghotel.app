import { Image, View } from 'react-native';
import { colors } from './theme';
import { baseUrl } from './web';

const ratio = 309 / 296;

/** Logo hotelu ze strony psotelgracja.pl. Plik ma białe tło, więc poza białymi miejscami używaj LogoTile. */
export function Logo({ height }: { height: number }) {
  return <Image source={{ uri: `${baseUrl}/logo.png` }} accessibilityLabel="Psotel Gracja, hotel dla psów" resizeMode="contain" style={{ height, width: height * ratio }} />;
}

/** Logo na białym, zaokrąglonym kafelku. */
export function LogoTile({ size }: { size: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: Math.round(size * 0.27), overflow: 'hidden', backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' }}>
      <Logo height={Math.round(size * 0.86)} />
    </View>
  );
}
