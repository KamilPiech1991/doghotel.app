import { useState } from 'react';
import { Platform } from 'react-native';
import { router } from 'expo-router';
import { useStore } from '../../src/store';
import { dogSizeText, incompleteList } from '../../src/lib/incomplete';
import { Button, DogAvatars, Field, Note, Screen, Tile } from '../../src/ui/components';
import { buildClientExport, exportFileName } from '../../src/lib/exportClients';
import { today } from '../../src/lib/dates';
import { notify } from '../../src/ui/dialog';

export default function Clients() {
  const { db } = useStore();
  const [search, setSearch] = useState('');
  const [exporting, setExporting] = useState(false);

  const exportExcel = async () => {
    setExporting(true);
    try {
      const { downloadClientsXlsx } = await import('../../src/lib/backupWeb');
      await downloadClientsXlsx(buildClientExport(db), exportFileName(today()));
    } catch {
      notify('Nie udało się utworzyć pliku', 'Spróbuj ponownie. Jeśli błąd się powtarza, użyj kopii zapasowej w Ustawieniach.');
    } finally {
      setExporting(false);
    }
  };
  const q = search.trim().toLowerCase();
  const todo = new Set(incompleteList(db).map(x => x.owner.id));
  const list = db.owners
    .filter(o => `${o.name} ${o.phone} ${db.dogs.filter(d => d.ownerId === o.id).map(d => d.name).join(' ')}`.toLowerCase().includes(q))
    .sort((a, b) => Number(todo.has(b.id)) - Number(todo.has(a.id)) || a.name.localeCompare(b.name, 'pl'));

  return (
    <Screen home title="Klienci i psy">
      <Button title="＋ Nowy klient" onPress={() => router.push('/klient/nowy')} />
      {Platform.OS === 'web' && db.owners.length ? (
        <Button title={exporting ? 'Tworzenie pliku…' : '⬇ Eksportuj do Excela'} kind="outline" disabled={exporting} onPress={exportExcel} />
      ) : null}
      <Field label="Szukaj po nazwisku, telefonie lub imieniu psa" value={search} onChange={setSearch} placeholder="np. Kowalska albo Luna" />
      {list.map(o => {
        const dogs = db.dogs.filter(d => d.ownerId === o.id);
        return (
          <Tile
            key={o.id}
            leading={dogs.length ? <DogAvatars dogs={dogs} size={38} /> : undefined}
            label={o.name}
            tint={todo.has(o.id) ? '#FFE9AE' : undefined}
            sub={`${o.phone || 'brak telefonu'} · ${dogs.length ? dogs.map(d => `${d.name} (${dogSizeText(d)})`).join(', ') : 'brak psów'}`}
            onPress={() => router.push(`/klient/${o.id}`)}
          />
        );
      })}
      {!list.length ? <Note>{db.owners.length ? 'Nikogo nie znaleziono.' : 'Nie ma jeszcze klientów.'}</Note> : null}
    </Screen>
  );
}
