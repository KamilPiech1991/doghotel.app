// Psy dodane „na szybko” (głosem albo samym imieniem): pobyt jest już w kalendarzu,
// a dane właściciela i psa trzeba uzupełnić później.
// Znacznik jest zwykłym tekstem w istniejących polach, więc nie wymaga zmian w bazie
// i jest zrozumiały także w Excelu czy w panelu Supabase.
import { Booking, DB, Dog, Owner, sizeLabel } from './types';

const OWNER_MARK = ' – do uzupełnienia';
const DOG_MARK = 'Do uzupełnienia: wielkość psa';

export const placeholderOwnerName = (dogNames: string[]) => `Właściciel psa ${dogNames.join(', ')}${OWNER_MARK}`;
export const placeholderDogNotes = DOG_MARK;

export const isOwnerIncomplete = (o: Pick<Owner, 'name'>) => o.name.endsWith(OWNER_MARK);
export const isDogIncomplete = (d: Pick<Dog, 'notes'>) => !!d.notes?.startsWith(DOG_MARK);

/** „duży”, a dla psa bez danych – „wielkość nieznana” (w bazie wielkość jest wymagana, więc stoi tam wartość zastępcza). */
export const dogSizeText = (d: Dog) => (isDogIncomplete(d) ? 'wielkość nieznana' : sizeLabel[d.size].toLowerCase());

/** Dzień, w którym okno z przypomnieniem już się pokazało (raz dziennie, bez powtarzania zaraz po zapisie pobytu). */
export const reminder = { shownOn: '' };

export type Todo = { owner: Owner; dogs: Dog[] };

/** Co trzeba uzupełnić. Pomijamy przypadki, w których wszystkie pobyty anulowano (np. źle usłyszane imię). */
export const incompleteList = (db: DB): Todo[] =>
  db.owners
    .map(owner => ({ owner, dogs: db.dogs.filter(d => d.ownerId === owner.id && (isDogIncomplete(d) || isOwnerIncomplete(owner))) }))
    .filter(({ owner, dogs }) => dogs.length > 0 && db.bookings.some(b => b.ownerId === owner.id && b.status !== 'cancelled' && b.dogIds.some(id => dogs.some(d => d.id === id))));

export const bookingNeedsData = (db: DB, b: Booking) =>
  incompleteList(db).some(t => t.owner.id === b.ownerId && t.dogs.some(d => b.dogIds.includes(d.id)));

/** „Burek i Azor” → ['Burek', 'Azor'] */
export const splitDogNames = (text: string) =>
  text.split(/\s*,\s*|\s+(?:i|oraz)\s+/i).map(n => n.trim()).filter(Boolean).map(n => n[0].toLocaleUpperCase('pl') + n.slice(1));
