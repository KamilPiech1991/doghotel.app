// Potwierdzenie pobytu SMS-em: gotowy numer i treść otwierają się w Wiadomościach telefonu.
import { useEffect, useRef } from 'react';
import { Linking, Platform, View } from 'react-native';
import { useStore } from '../store';
import { confirmText, phoneText, smsLink, smsNumber } from '../lib/sms';
import { Booking } from '../lib/types';
import { Button, H2, Note, Text } from '../ui/components';
import { useWide } from '../ui/hooks';
import { colors } from '../ui/theme';

type Props = { b: Booking; phone: string };

function useSms({ b, phone }: Props) {
  const { db } = useStore();
  const text = confirmText(db, b);
  const send = () => {
    const number = smsNumber(phone);
    if (!number) return;
    if (Platform.OS !== 'web') return void Linking.openURL(smsLink(number, text, Platform.OS === 'ios'));
    // w tym samym oknie: nowa karta zostawałaby na telefonie pusta
    window.location.href = smsLink(number, text, /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent));
  };
  return { text, send };
}

export function SmsButton(p: Props) {
  const { send } = useSms(p);
  return <Button kind="secondary" title="Wyślij SMS z potwierdzeniem" onPress={send} />;
}

/** Tuż po zapisie pobytu: podgląd treści i duży przycisk. */
export function SmsCard(p: Props) {
  const { text, send } = useSms(p);
  const wide = useWide();
  const ref = useRef<React.ComponentRef<typeof View>>(null);
  // na komputerze ekran zostaje przewinięty tam, gdzie był przycisk zapisu
  useEffect(() => { if (Platform.OS === 'web') (ref.current as unknown as HTMLElement | null)?.scrollIntoView({ block: 'center' }); }, []);
  return (
    <View ref={ref} accessibilityLabel="Potwierdzenie SMS" style={{ padding: 16, borderRadius: 20, backgroundColor: colors.secondary, gap: 12 }}>
      <H2>Pobyt zapisany. Wyślij potwierdzenie</H2>
      <Text style={{ fontSize: 18, lineHeight: 25, color: colors.ink }}>Do: {phoneText(p.phone).replace(/ /g, '\u00a0')}</Text>
      <View style={{ padding: 14, borderRadius: 16, backgroundColor: colors.white }}><Text style={{ fontSize: 18, lineHeight: 25, color: colors.ink }}>{text}</Text></View>
      {wide ? <Note>SMS wysyła się z telefonu. Otwórz ten pobyt na telefonie i naciśnij „Wyślij SMS z potwierdzeniem”.</Note> : (
        <>
          <Button size="big" title="Otwórz gotowy SMS" onPress={send} />
          <Note>Otworzą się Wiadomości. Tam naciśnij „Wyślij”.</Note>
        </>
      )}
    </View>
  );
}
