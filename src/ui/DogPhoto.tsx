import { useState } from 'react';
import { Image, Platform, View } from 'react-native';
import { pickPhoto, useDogPhoto } from '../photos';
import { confirm, notify } from './dialog';
import { Button } from './components';
import { Icon } from './Icon';
import { colors } from './theme';

/** Zdjęcie na karcie psa, z dodawaniem i usuwaniem. */
export function DogPhoto({ dogId, name }: { dogId: string; name: string }) {
  const { photo, save } = useDogPhoto(dogId);
  const [busy, setBusy] = useState(false);
  if (Platform.OS !== 'web') return null;

  const pick = async () => {
    try {
      const data = await pickPhoto();
      if (!data) return;
      setBusy(true);
      await save(data);
    } catch {
      notify('Nie udało się otworzyć zdjęcia', 'Wybierz inne zdjęcie albo zrób nowe aparatem.');
    } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!(await confirm('Usunąć zdjęcie?', name, 'Usuń', true))) return;
    setBusy(true);
    await save(null);
    setBusy(false);
  };

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
      <View style={{ width: 128, height: 128, borderRadius: 24, overflow: 'hidden', backgroundColor: colors.secondary, alignItems: 'center', justifyContent: 'center' }}>
        {photo ? <Image source={{ uri: photo }} accessibilityLabel={`Zdjęcie: ${name}`} style={{ width: 128, height: 128 }} /> : <Icon name="paw" size={54} color={colors.green} />}
      </View>
      <View style={{ flex: 1, gap: 8 }}>
        <Button size="small" kind="secondary" title={busy ? 'Zapisuję…' : photo ? 'Zmień zdjęcie' : 'Dodaj zdjęcie'} label={`${photo ? 'Zmień' : 'Dodaj'} zdjęcie: ${name}`} disabled={busy || photo === undefined} onPress={pick} />
        {photo ? <Button size="small" kind="quiet" title="Usuń zdjęcie" label={`Usuń zdjęcie: ${name}`} disabled={busy} onPress={remove} /> : null}
      </View>
    </View>
  );
}
