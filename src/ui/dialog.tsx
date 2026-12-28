import { useEffect, useState } from 'react';
import { Modal, View } from 'react-native';
import { Button } from './components';
import { Text } from './Text';
import { colors, popShadow, weight } from './theme';

// Własne okna zamiast systemowych: duży tekst i przyciski, które mówią, co się stanie
// („Zapisz”, „Usuń”), zamiast drobnego „OK / Anuluj” przeglądarki.

type Dialog = { title: string; message: string; okLabel: string; cancelLabel?: string; destructive?: boolean; resolve: (ok: boolean) => void };

let queue: Dialog[] = [];
let render: (() => void) | null = null;

const open = (d: Omit<Dialog, 'resolve'>) =>
  new Promise<boolean>(resolve => {
    queue = [...queue, { ...d, resolve }];
    render?.();
  });

export const notify = (title: string, message = '') => open({ title, message, okLabel: 'Dobrze' });

export const confirm = (title: string, message: string, okLabel = 'Potwierdź', destructive = false, cancelLabel = 'Nie, wróć') =>
  open({ title, message, okLabel, cancelLabel, destructive });

/** Umieszczone raz, w głównym układzie aplikacji. */
export function DialogHost() {
  const [, tick] = useState(0);
  useEffect(() => {
    render = () => tick(n => n + 1);
    render();
    return () => { render = null; };
  }, []);

  const d = queue[0];
  if (!d) return null;
  const close = (ok: boolean) => {
    queue = queue.slice(1);
    tick(n => n + 1);
    d.resolve(ok);
  };

  return (
    <Modal transparent visible animationType="none" onRequestClose={() => close(false)}>
      <View style={{ flex: 1, backgroundColor: 'rgba(12,28,20,0.5)', justifyContent: 'center', padding: 18 }}>
        <View accessibilityRole="alert" style={{ backgroundColor: colors.white, borderRadius: 24, padding: 22, gap: 14, width: '100%', maxWidth: 520, alignSelf: 'center', boxShadow: popShadow }}>
          <Text accessibilityRole="header" style={{ fontSize: 24, lineHeight: 30, fontWeight: weight.bold, color: colors.ink }}>{d.title}</Text>
          {d.message ? <Text style={{ fontSize: 19, lineHeight: 28, color: colors.ink }}>{d.message}</Text> : null}
          <View style={{ gap: 12, marginTop: 6 }}>
            <Button title={d.okLabel} kind={d.destructive ? 'danger' : 'primary'} onPress={() => close(true)} />
            {d.cancelLabel ? <Button title={d.cancelLabel} kind="secondary" onPress={() => close(false)} /> : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}
