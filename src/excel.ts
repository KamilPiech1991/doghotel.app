import type { ExportSheet } from './lib/exportClients';
import { notify } from './ui/dialog';

/** Tworzy plik Excela i pobiera go na urządzenie. */
export async function saveExcel(build: () => ExportSheet[], filename: string) {
  try {
    const { downloadClientsXlsx } = await import('./lib/backupWeb');
    await downloadClientsXlsx(build(), filename);
  } catch {
    notify('Nie udało się utworzyć pliku', 'Spróbuj ponownie. Jeśli to się powtarza, pobierz kopię zapasową w Ustawieniach.');
  }
}
