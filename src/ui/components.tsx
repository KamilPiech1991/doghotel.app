import React, { useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Icon } from './Icon';
import { colors, softShadow } from './theme';
import { dogColor, kennelColor } from '../lib/colors';
import { hourOptions } from '../lib/dates';
import { Dog } from '../lib/types';

/**
 * Nagłówek. Na Starcie: nazwa hotelu. Na każdym innym ekranie: jeden duży przycisk powrotu i tytuł.
 * `home` – wraca zawsze na Start (ekrany otwierane z kafelków), `back` – o jeden krok.
 */
export function AppHeader({ title, back, home, onBack }: { title?: string; back?: boolean; home?: boolean; onBack?: () => void }) {
  const insets = useSafeAreaInsets();
  const label = home ? 'Start' : 'Wróć';
  const go = onBack ?? (() => (home || !router.canGoBack() ? router.dismissTo('/') : router.back()));
  return (
    <View style={[st.header, { paddingTop: insets.top + 12 }]}>
      {back || home ? (
        <Pressable accessibilityRole="button" accessibilityLabel={label === 'Start' ? 'Wróć na Start' : 'Wróć'} onPress={go} style={({ pressed }) => [st.back, pressed && { opacity: 0.8 }]}>
          <Icon name="back" size={24} color={colors.green} />
          <Text style={st.backText}>{label}</Text>
        </Pressable>
      ) : <Icon name="paw" size={34} color={colors.white} />}
      <Text accessibilityRole="header" style={st.headerTitle}>{title ?? 'Psotelgracja'}</Text>
    </View>
  );
}

export function Screen({ children, title, back, home, onBack, footer }: { children: React.ReactNode; footer?: React.ReactNode; title?: string; back?: boolean; home?: boolean; onBack?: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppHeader title={title} back={back} home={home} onBack={onBack} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={st.body}>
        <View style={st.inner}>{children}</View>
      </ScrollView>
      {/* footer: przypięty do dołu, zawsze pod kciukiem */}
      {footer ? <View style={[st.footer, { paddingBottom: insets.bottom + 14 }]}><View style={st.inner}>{footer}</View></View> : null}
    </View>
  );
}

type BtnKind = 'primary' | 'outline' | 'danger';
export function Button({ title, onPress, kind = 'primary', disabled = false, style, label }: { title: string; onPress: () => void; kind?: BtnKind; disabled?: boolean; style?: ViewStyle; label?: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [st.btn, kind === 'outline' && st.btnOutline, kind === 'danger' && st.btnDanger, disabled && { opacity: 0.45 }, pressed && { opacity: 0.75 }, style]}
    >
      <Text style={[st.btnText, kind === 'outline' && { color: colors.green }]}>{title}</Text>
    </Pressable>
  );
}

export function Field({ label, value, onChange, placeholder, keyboardType, multiline, onBlur }: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string;
  keyboardType?: 'default' | 'phone-pad' | 'numeric' | 'decimal-pad' | 'email-address'; multiline?: boolean; onBlur?: () => void;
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
        placeholderTextColor="#66776D"
        keyboardType={keyboardType ?? 'default'}
        autoCapitalize={keyboardType === 'email-address' ? 'none' : undefined}
        autoCorrect={keyboardType === 'email-address' ? false : undefined}
        multiline={multiline}
        style={[st.input, multiline && { minHeight: 96, paddingTop: 14, textAlignVertical: 'top' }]}
      />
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

/** Pole daty/godziny. W przeglądarce używa natywnego wyboru daty telefonu (input type=date/time). */
function WebPicker({ label, value, onChange, type }: { label: string; value: string; onChange: (v: string) => void; type: 'date' | 'time' }) {
  return (
    <View style={st.field}>
      <Text style={st.label}>{label}</Text>
      {React.createElement('input', {
        type,
        value,
        lang: 'pl',
        'aria-label': label,
        onChange: (e: { target: { value: string } }) => onChange(e.target.value),
        style: { minHeight: 64, fontSize: 21, padding: '0 15px', borderRadius: 13, border: `1.5px solid ${colors.inputBorder}`, color: colors.ink, background: '#FFF', fontFamily: 'system-ui, -apple-system, Roboto, sans-serif', boxSizing: 'border-box', width: '100%' },
      })}
    </View>
  );
}

export function DateField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  if (Platform.OS === 'web') return <WebPicker type="date" label={label} value={value} onChange={onChange} />;
  return <Field label={`${label} (RRRR-MM-DD)`} value={value} onChange={onChange} placeholder="2026-12-24" />;
}

/** Wybór godziny kafelkami. Godzina spoza listy (np. ze starej rezerwacji) jest pokazana jako dodatkowy kafelek. */
export function TimeGrid({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const options = hourOptions.includes(value) || !value ? hourOptions : [value, ...hourOptions];
  return (
    <View style={{ gap: 7 }} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text style={st.label}>{label}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {options.map(h => (
          <Pressable
            key={h}
            accessibilityRole="radio"
            accessibilityLabel={`${label}: ${h}`}
            accessibilityState={{ checked: h === value }}
            onPress={() => onChange(h)}
            style={({ pressed }) => [st.hour, h === value && { backgroundColor: colors.green, borderColor: colors.green }, pressed && { opacity: 0.8 }]}
          >
            <Text style={[st.hourText, h === value && { color: colors.white }]}>{h}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function Tile({ label, sub, active, onPress, disabled = false, style, leading, activeColor, tint }: {
  label: string; sub?: string; active?: boolean; onPress: () => void; disabled?: boolean; style?: ViewStyle;
  /** element po lewej, np. kółko psa albo znaczek boksu */
  leading?: React.ReactNode;
  /** kolor tła po zaznaczeniu (domyślnie zielony) */
  activeColor?: string;
  /** kolor tła w stanie zwykłym */
  tint?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={sub ? `${label}, ${sub}` : label}
      accessibilityState={{ selected: !!active, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        st.tile,
        leading ? st.tileRow : null,
        tint ? { backgroundColor: tint } : null,
        active && st.tileActive,
        active && activeColor ? { backgroundColor: activeColor } : null,
        disabled && st.tileDisabled,
        pressed && { opacity: 0.8 },
        style,
      ]}
    >
      {leading}
      <View style={leading ? { flex: 1 } : null}>
        <Text style={[st.tileText, leading ? { textAlign: 'left' } : null, active && { color: colors.white }, disabled && { color: colors.disabledText }]}>{label}</Text>
        {sub ? <Text style={[st.tileSub, leading ? { textAlign: 'left' } : null, active && { color: '#F1F5F3' }, disabled && { color: colors.disabledText }]}>{sub}</Text> : null}
      </View>
    </Pressable>
  );
}

/** Kolorowy znaczek z numerem boksu. */
export function KennelBadge({ n, size = 40, muted = false }: { n: number; size?: number; muted?: boolean }) {
  const c = kennelColor(n);
  return (
    <View accessibilityLabel={`Boks ${n}, kolor ${c.name}`} style={{ width: size, height: size, borderRadius: size * 0.28, backgroundColor: muted ? '#9AA49D' : c.strong, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: colors.white, fontWeight: '900', fontSize: size * 0.48 }}>{n}</Text>
    </View>
  );
}

/** Kolorowe kółko z pierwszą literą imienia psa. */
export function DogAvatar({ dog, size = 36 }: { dog: Pick<Dog, 'id' | 'name' | 'color'>; size?: number }) {
  const c = dogColor(dog);
  return (
    <View accessibilityLabel={`${dog.name}, kolor ${c.name}`} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.hex, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.white }}>
      <Text style={{ color: colors.white, fontWeight: '900', fontSize: size * 0.46 }}>{dog.name.trim().charAt(0).toUpperCase() || '?'}</Text>
    </View>
  );
}

/** Kilka nakładających się kółek – psy w jednym pobycie. */
export function DogAvatars({ dogs, size = 36 }: { dogs: Pick<Dog, 'id' | 'name' | 'color'>[]; size?: number }) {
  return (
    <View style={{ flexDirection: 'row' }}>
      {dogs.map((d, i) => <View key={d.id} style={{ marginLeft: i ? -size * 0.3 : 0 }}><DogAvatar dog={d} size={size} /></View>)}
    </View>
  );
}

export const Panel = ({ children, style }: { children: React.ReactNode; style?: ViewStyle }) => <View style={[st.panel, style]}>{children}</View>;
export const H1 = ({ children }: { children: React.ReactNode }) => <Text style={st.h1} accessibilityRole="header">{children}</Text>;
export const H2 = ({ children }: { children: React.ReactNode }) => <Text style={st.h2} accessibilityRole="header">{children}</Text>;
export const H3 = ({ children }: { children: React.ReactNode }) => <Text style={st.h3}>{children}</Text>;
export const Note = ({ children }: { children: React.ReactNode }) => <Text style={st.note}>{children}</Text>;
export const Warning = ({ children }: { children: React.ReactNode }) => <Text style={st.warning}>{children}</Text>;
export const Row = ({ children, style }: { children: React.ReactNode; style?: ViewStyle }) => <View style={[st.row, style]}>{children}</View>;

export const st = StyleSheet.create({
  header: { backgroundColor: colors.green, paddingHorizontal: 16, paddingBottom: 12, flexDirection: 'row', alignItems: 'center', gap: 14 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 52, paddingLeft: 10, paddingRight: 16, borderRadius: 14, backgroundColor: colors.white },
  backText: { color: colors.green, fontSize: 20, fontWeight: '800' },
  headerTitle: { flex: 1, fontSize: 24, lineHeight: 30, fontWeight: '900', color: colors.white },
  body: { padding: 16, paddingBottom: 40 },
  inner: { gap: 14, width: '100%', maxWidth: 720, alignSelf: 'center' },
  h1: { fontSize: 30, lineHeight: 37, fontWeight: '900', color: colors.ink },
  h2: { fontSize: 24, lineHeight: 31, fontWeight: '800', color: colors.ink },
  h3: { fontSize: 21, lineHeight: 28, fontWeight: '800', color: colors.ink },
  note: { fontSize: 19, color: colors.muted, lineHeight: 28 },
  warning: { fontSize: 19, color: colors.warning, lineHeight: 28, fontWeight: '600' },
  footer: { paddingHorizontal: 16, paddingTop: 14, backgroundColor: colors.bg, boxShadow: '0 -3px 14px rgba(16,40,28,0.10)' },
  panel: { backgroundColor: colors.white, borderRadius: 20, boxShadow: softShadow, padding: 16, gap: 12 },
  btn: { backgroundColor: colors.green, borderRadius: 16, minHeight: 64, paddingHorizontal: 14, paddingVertical: 10, justifyContent: 'center', alignItems: 'center' },
  btnOutline: { backgroundColor: colors.white, borderColor: colors.green, borderWidth: 2 },
  btnDanger: { backgroundColor: colors.red },
  btnText: { color: colors.white, fontSize: 21, fontWeight: '800', textAlign: 'center' },
  field: { gap: 7 },
  label: { fontSize: 19, fontWeight: '700', color: colors.ink },
  input: { backgroundColor: colors.white, borderColor: colors.inputBorder, borderWidth: 1.5, borderRadius: 13, minHeight: 64, paddingHorizontal: 15, fontSize: 21, color: colors.ink },
  tile: { backgroundColor: colors.white, boxShadow: softShadow, borderRadius: 16, minHeight: 64, padding: 10, justifyContent: 'center', alignItems: 'center' },
  hour: { width: '23.5%', minHeight: 56, borderRadius: 12, borderWidth: 1.5, borderColor: '#9DB7A7', backgroundColor: colors.white, justifyContent: 'center', alignItems: 'center' },
  hourText: { fontSize: 20, fontWeight: '700', color: colors.ink },
  tileRow: { flexDirection: 'row', justifyContent: 'flex-start', gap: 12, paddingHorizontal: 12 },
  tileActive: { backgroundColor: colors.green },
  tileDisabled: { backgroundColor: colors.disabled, boxShadow: 'none' },
  tileText: { color: colors.ink, fontSize: 20, fontWeight: '700', textAlign: 'center' },
  tileSub: { color: colors.muted, fontSize: 17, lineHeight: 23, fontWeight: '600', textAlign: 'center', marginTop: 2 },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
});
