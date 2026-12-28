import { Platform, Text as RNText, TextInput as RNTextInput, TextInputProps, TextProps } from 'react-native';
import { colors, weight } from './theme';

export const fontFamily = Platform.OS === 'web' ? "Figtree, 'Segoe UI', system-ui, -apple-system, Roboto, sans-serif" : undefined;

/** Tekst w kroju aplikacji. Używaj zamiast Text z react-native. */
export const Text = ({ style, ...p }: TextProps) => <RNText {...p} style={[{ fontFamily, fontWeight: weight.regular }, style]} />;
export const TextInput = ({ style, ...p }: TextInputProps) => <RNTextInput {...p} style={[{ fontFamily, fontWeight: weight.regular, color: colors.ink }, style]} />;
