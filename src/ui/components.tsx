import React, { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Bell } from './Bell';
import { Icon, IconName } from './Icon';
import { LogoTile } from './Logo';
import { fontFamily, Text, TextInput } from './Text';
import { useWide } from './hooks';
import { buttonShadow, cardShadow, colors, footerShadow, weight } from './theme';
import { kennelColor } from '../lib/colors';
import { hourOptions } from '../lib/dates';

export { Text, TextInput };

/** Podstawowe pole do dotknięcia/kliknięcia: tło, tło po najechaniu myszką, opis dla czytnika ekranu. */
export function Tap({ onPress, label, bg = 'transparent', hover, disabled, selected, style, children, tabStop = true }: {
  onPress: () => void; label?: string; bg?: string; hover?: string; disabled?: boolean; selected?: boolean; style?: StyleProp<ViewStyle>; children?: React.ReactNode;
  /** false – pomijane przy chodzeniu klawiszem Tab (puste pola kalendarza) */
  tabStop?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, ...(selected === undefined ? {} : { selected }) }}
      aria-pressed={selected}
      disabled={disabled}
      focusable={tabStop}
      onPress={onPress}
      style={state => [{ backgroundColor: hover && (state as { hovered?: boolean }).hovered && !disabled ? hover : bg }, style, state.pressed && { opacity: 0.8 }]}
    >
      {children}
    </Pressable>
  );
}

export const goBack = () => (router.canGoBack() ? router.back() : router.dismissTo('/'));

export function BackButton({ onPress = goBack }: { onPress?: () => void }) {
  return (
    <Tap onPress={onPress} label="Wróć" bg={colors.white} hover={colors.soft} style={st.back}>
      <Icon name="back" size={24} color={colors.green} />
      <Text style={st.backText}>Wróć</Text>
    </Tap>
  );
}

/**
 * Ekran. Telefon: strzałka „Wróć” w lewym górnym rogu, pod nią tytuł. Komputer: „Wróć” i tytuł w jednym rzędzie, dzwonek po prawej.
 * `right` – np. przełącznik widoku, `footer` – przypięte do dołu, zawsze pod kciukiem, `full` – cała szerokość na komputerze.
 */
export function Screen({ children, title, subtitle, back = true, onBack, right, footer, full, plain, logo }: {
  children: React.ReactNode; title?: string; subtitle?: string; back?: boolean; onBack?: () => void; right?: React.ReactNode; footer?: React.ReactNode; full?: boolean;
  /** bez „Wróć” i dzwonka (logowanie, błędy) */
  plain?: boolean;
  /** logo hotelu nad tytułem */
  logo?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const wide = useWide();
  const heading = title ? (
    <View style={{ flexShrink: 1, paddingHorizontal: wide ? 0 : 4 }}>
      <H1>{title}</H1>
      {subtitle ? <Text style={{ fontSize: 18, lineHeight: 25, color: colors.muted, marginTop: 2 }}>{subtitle}</Text> : null}
    </View>
  ) : null;
  const inner = [st.inner, { maxWidth: full && wide ? undefined : 760 }, !wide && { alignSelf: 'center' as const }];
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {/* pasek stanu telefonu (biały zegar i bateria) zawsze na zielonym */}
      <View style={{ height: insets.top, backgroundColor: colors.green }} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[wide ? st.bodyWide : st.body, plain && wide && { width: 520, maxWidth: '100%', alignSelf: 'center', paddingTop: logo ? 48 : 96 }]}>
        {logo ? <View style={{ alignItems: 'center' }}><LogoTile size={wide ? 190 : 160} /></View> : null}
        {wide ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16, zIndex: 5 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18, flex: 1, minWidth: 0 }}>{back && !plain ? <BackButton onPress={onBack} /> : null}{heading}</View>
            {plain ? null : <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>{right}<Bell /></View>}
          </View>
        ) : (
          <>
            {(back || right) && !plain ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>{back ? <BackButton onPress={onBack} /> : <View />}{right}</View>
            ) : null}
            {heading}
          </>
        )}
        <View style={inner}>{children}</View>
      </ScrollView>
      {footer ? <View style={[st.footer, wide && { paddingHorizontal: 28 }, { paddingBottom: insets.bottom + 14 }]}><View style={inner}>{footer}</View></View> : null}
    </View>
  );
}

type BtnKind = 'primary' | 'secondary' | 'danger' | 'quiet' | 'dark';
const kinds: Record<BtnKind, { bg: string; hover: string; fg: string }> = {
  primary: { bg: colors.green, hover: colors.greenDark, fg: colors.white },
  secondary: { bg: colors.secondary, hover: '#CFE2D7', fg: colors.green },
  danger: { bg: colors.red, hover: colors.redDark, fg: colors.white },
  quiet: { bg: 'transparent', hover: colors.redSoft, fg: colors.red },
  dark: { bg: colors.ink, hover: '#2B4236', fg: colors.white },
};

export function Button({ title, onPress, kind = 'primary', disabled = false, style, label, icon, size = 'normal' }: {
  title: string; onPress: () => void; kind?: BtnKind; disabled?: boolean; style?: StyleProp<ViewStyle>; label?: string; icon?: IconName; size?: 'small' | 'normal' | 'big';
}) {
  const k = disabled ? { bg: colors.disabled, hover: colors.disabled, fg: colors.disabledText } : kinds[kind];
  return (
    <Tap onPress={onPress} label={label ?? title} disabled={disabled} bg={k.bg} hover={k.hover} style={[st.btn, size === 'small' && st.btnSmall, size === 'big' && st.btnBig, style]}>
      {icon ? <Icon name={icon} size={24} color={k.fg} /> : null}
      <Text style={{ color: k.fg, fontSize: size === 'big' ? 22 : size === 'small' ? 18 : 20, lineHeight: size === 'big' ? 27 : 25, fontWeight: weight.medium, textAlign: 'center' }}>{title}</Text>
    </Tap>
  );
}

/** Biały kwadratowy przycisk ze strzałką (poprzedni / następny). */
export function ArrowButton({ dir, label, onPress, disabled, soft, size = 54 }: { dir: 'back' | 'forward'; label: string; onPress: () => void; disabled?: boolean; soft?: boolean; size?: number }) {
  return (
    <Tap onPress={onPress} label={label} disabled={disabled} bg={soft ? colors.soft : colors.white} hover={colors.softHover} style={{ width: size, height: size, borderRadius: soft ? 13 : 16, alignItems: 'center', justifyContent: 'center', boxShadow: soft ? undefined : buttonShadow }}>
      <Icon name={dir} size={24} color={disabled ? '#A8BDB0' : colors.green} />
    </Tap>
  );
}

/** Przełącznik dwóch–trzech widoków. */
export function Switcher<T extends string>({ value, options, onChange, label, height = 46 }: { value: T; options: { id: T; name: string; count?: number }[]; onChange: (v: T) => void; label: string; height?: number }) {
  return (
    <View accessibilityLabel={label} style={{ flexDirection: 'row', gap: 4, padding: 4, borderRadius: 17, backgroundColor: colors.track }}>
      {options.map(o => (
        <Tap key={o.id} onPress={() => onChange(o.id)} selected={o.id === value} bg={o.id === value ? colors.white : 'transparent'} hover={o.id === value ? colors.white : colors.soft} style={{ height, paddingHorizontal: 15, borderRadius: 13, justifyContent: 'center' }}>
          <Text style={{ fontSize: 18, color: colors.green, fontWeight: weight.medium }}>{o.name}{o.count === undefined ? '' : <Text style={{ color: colors.muted }}>  {o.count}</Text>}</Text>
        </Tap>
      ))}
    </View>
  );
}

export function Field({ label, value, onChange, placeholder, keyboardType, multiline, onBlur, strong, hint }: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; hint?: string;
  keyboardType?: 'default' | 'phone-pad' | 'numeric' | 'decimal-pad' | 'email-address'; multiline?: boolean; onBlur?: () => void;
  /** zielona ramka – najważniejsze pole na ekranie */
  strong?: boolean;
}) {
  return (
    <View style={st.field}>
      <Text style={st.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        onBlur={onBlur}
        placeholder={placeholder}
        placeholderTextColor="#5F7167"
        keyboardType={keyboardType ?? 'default'}
        autoCapitalize={keyboardType === 'email-address' ? 'none' : undefined}
        autoCorrect={keyboardType === 'email-address' ? false : undefined}
        autoComplete={strong ? 'off' : undefined}
        multiline={multiline}
        numberOfLines={multiline ? 2 : undefined}
        style={[st.input, strong && { borderWidth: 2, borderColor: colors.green }, multiline && { minHeight: 82, paddingTop: 12, paddingBottom: 12, lineHeight: 27, textAlignVertical: 'top' }]}
      />
      {hint ? <Text style={st.hint}>{hint}</Text> : null}
    </View>
  );
}

/** Pole liczbowe: trzyma tekst lokalnie (można wpisać „7,5” albo wyczyścić pole), a liczbę oddaje przy wyjściu z pola. */
export function NumberField({ label, value, onChange, min = 0, max }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const n = Number(text.replace(',', '.').trim());
    if (text.trim() === '' || !Number.isFinite(n)) return setText(String(value));
    const clamped = Math.min(max ?? Infinity, Math.max(min, n));
    setText(String(clamped));
    if (clamped !== value) onChange(clamped);
  };
  return <Field label={label} value={text} onChange={setText} onBlur={commit} keyboardType="decimal-pad" />;
}

/** Wybór godziny co 30 minut – zwykła lista telefonu. Godzina spoza listy (np. ze starego pobytu) też jest pokazana. */
export function HourSelect({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const options = hourOptions.includes(value) ? hourOptions : [value, ...hourOptions];
  if (Platform.OS !== 'web') {
    const i = options.indexOf(value);
    return <Tap label={`${label}: ${value}`} onPress={() => onChange(options[(i + 1) % options.length])} bg={colors.soft} style={{ width: 92, height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 19 }}>{value}</Text></Tap>;
  }
  return React.createElement(
    'select',
    {
      value,
      'aria-label': label,
      onChange: (e: { target: { value: string } }) => onChange(e.target.value),
      style: { flex: 'none', width: 94, height: 52, padding: '0 6px', border: 0, borderRadius: 14, background: colors.soft, color: colors.ink, fontFamily, fontSize: 19, fontWeight: 440, cursor: 'pointer' },
    },
    options.map(h => React.createElement('option', { key: h, value: h }, h)),
  );
}

/** Kafelek wyboru lub wiersz listy. */
export function Tile({ label, sub, active, onPress, disabled = false, style, leading, trailing, tint }: {
  label: string; sub?: string; active?: boolean; onPress: () => void; disabled?: boolean; style?: StyleProp<ViewStyle>;
  /** element po lewej, np. znaczek boksu */
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  /** kolor tła w stanie zwykłym */
  tint?: string;
}) {
  const row = !!leading || !!trailing;
  const align = row ? 'left' as const : 'center' as const;
  return (
    <Tap
      onPress={onPress}
      label={sub ? `${label}, ${sub}` : label}
      selected={active}
      disabled={disabled}
      bg={active ? colors.green : disabled ? colors.disabled : tint ?? colors.white}
      hover={active ? colors.greenDark : tint ?? colors.soft}
      style={[st.tile, row && st.tileRow, (disabled || (tint && tint !== colors.white)) && { boxShadow: undefined }, style]}
    >
      {leading}
      <View style={row ? { flex: 1, minWidth: 0 } : null}>
        <Text style={[st.tileText, { textAlign: align }, active && { color: colors.white }, disabled && { color: colors.disabledText }]}>{label}</Text>
        {sub ? <Text style={[st.tileSub, { textAlign: align }, active && { color: '#E3F1E8' }, disabled && { color: colors.disabledText }]}>{sub}</Text> : null}
      </View>
      {trailing}
    </Tap>
  );
}

/** Kolorowy znaczek z numerem boksu. */
export function KennelBadge({ n, size = 42 }: { n: number; size?: number }) {
  return (
    <View accessibilityLabel={`Boks ${n}`} style={{ width: size, height: size, borderRadius: size * 0.3, backgroundColor: kennelColor(n).strong, alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      <Text style={{ color: colors.white, fontWeight: weight.bold, fontSize: size * 0.47, lineHeight: size * 0.6 }}>{n}</Text>
    </View>
  );
}

export function CallButton({ phone, name, title = 'Zadzwoń', style }: { phone: string; name?: string; title?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <Tap onPress={() => Linking.openURL(`tel:${phone.replace(/[^\d+]/g, '')}`)} label={`Zadzwoń: ${name ?? phone}`} bg={colors.callBg} hover={colors.callHover} style={[st.btn, style]}>
      <Icon name="phone" size={24} color={colors.callInk} />
      {title ? <Text style={{ color: colors.callInk, fontSize: 20, fontWeight: weight.medium }}>{title}</Text> : null}
    </Tap>
  );
}

/** Lista „nazwa – wartość”. */
export function Facts({ rows, labelWidth = 96 }: { rows: ([string, string] | null | false)[]; labelWidth?: number }) {
  return (
    <View style={{ gap: 11 }}>
      {rows.filter((r): r is [string, string] => !!r).map(([k, v]) => (
        <View key={k} style={{ flexDirection: 'row', gap: 12 }}>
          <Text style={{ width: labelWidth, fontSize: 19, lineHeight: 26, color: colors.muted }}>{k}</Text>
          <Text style={{ flex: 1, fontSize: 19, lineHeight: 26, color: colors.ink, fontWeight: weight.medium }}>{v}</Text>
        </View>
      ))}
    </View>
  );
}

export const Panel = ({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) => <View style={[st.panel, style]}>{children}</View>;
export const H1 = ({ children }: { children: React.ReactNode }) => { const wide = useWide(); return <Text style={[st.h1, wide && { fontSize: 28, lineHeight: 33 }]} accessibilityRole="header">{children}</Text>; };
export const H2 = ({ children }: { children: React.ReactNode }) => <Text style={st.h2} accessibilityRole="header" aria-level={2}>{children}</Text>;
export const H3 = ({ children }: { children: React.ReactNode }) => <Text style={st.h3}>{children}</Text>;
export const Note = ({ children, style }: { children: React.ReactNode; style?: StyleProp<import('react-native').TextStyle> }) => <Text style={[st.note, style]}>{children}</Text>;
export const Warning = ({ children }: { children: React.ReactNode }) => <Text style={st.warning}>{children}</Text>;
export const Row = ({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) => <View style={[st.row, style]}>{children}</View>;

export const st = StyleSheet.create({
  back: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 52, paddingLeft: 12, paddingRight: 20, borderRadius: 16, boxShadow: buttonShadow },
  backText: { color: colors.green, fontSize: 19, fontWeight: weight.medium },
  body: { padding: 16, paddingBottom: 36, gap: 14 },
  bodyWide: { paddingTop: 26, paddingHorizontal: 28, paddingBottom: 30, gap: 22 },
  inner: { gap: 14, width: '100%' },
  h1: { fontSize: 25, lineHeight: 30, fontWeight: weight.bold, letterSpacing: -0.5, color: colors.ink },
  h2: { fontSize: 21, lineHeight: 27, fontWeight: weight.bold, letterSpacing: -0.2, color: colors.ink },
  h3: { fontSize: 20, lineHeight: 26, fontWeight: weight.bold, color: colors.ink },
  note: { fontSize: 18, color: colors.muted, lineHeight: 26 },
  hint: { fontSize: 17, lineHeight: 24, color: colors.muted, paddingHorizontal: 4 },
  warning: { fontSize: 18, color: colors.warning, lineHeight: 26, fontWeight: weight.medium },
  footer: { paddingHorizontal: 16, paddingTop: 12, backgroundColor: colors.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, boxShadow: footerShadow },
  panel: { backgroundColor: colors.white, borderRadius: 22, boxShadow: cardShadow, padding: 18, gap: 14 },
  btn: { borderRadius: 18, minHeight: 58, paddingHorizontal: 18, paddingVertical: 8, flexDirection: 'row', gap: 10, justifyContent: 'center', alignItems: 'center' },
  btnSmall: { minHeight: 50, borderRadius: 15, paddingHorizontal: 18 },
  btnBig: { minHeight: 70, borderRadius: 20 },
  field: { gap: 7 },
  label: { fontSize: 19, lineHeight: 25, fontWeight: weight.medium, color: colors.ink, paddingHorizontal: 4 },
  input: { backgroundColor: colors.white, borderColor: colors.inputBorder, borderWidth: 1.5, borderRadius: 16, minHeight: 58, paddingHorizontal: 15, fontSize: 20 },
  tile: { boxShadow: cardShadow, borderRadius: 16, minHeight: 58, paddingVertical: 9, paddingHorizontal: 12, justifyContent: 'center', alignItems: 'center' },
  tileRow: { flexDirection: 'row', justifyContent: 'flex-start', gap: 13 },
  tileText: { color: colors.ink, fontSize: 20, lineHeight: 26, fontWeight: weight.medium },
  tileSub: { color: colors.muted, fontSize: 18, lineHeight: 24 },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
});
