// Wyszukiwanie psa podczas wpisywania imienia: od pierwszej litery, bez względu na polskie znaki.
import { DB, Dog, Owner } from './types';

export const plain = (s: string) => s.toLocaleLowerCase('pl').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l');
const digits = (s: string) => s.replace(/\D/g, '');

export type DogMatch = { dog: Dog; owner: Owner | undefined };

/** Każde wpisane słowo musi zaczynać imię psa albo imię/nazwisko właściciela; od 3 cyfr szukamy też w telefonie. */
export function searchDogs(db: DB, query: string, limit = 5): DogMatch[] {
  const words = plain(query.trim()).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const phone = /^[\d\s+-]+$/.test(query.trim()) ? digits(query) : '';
  const lastStay = (id: string) => db.bookings.reduce((m, b) => (b.dogIds.includes(id) && b.arrival > m ? b.arrival : m), '');
  return db.dogs
    .map(dog => ({ dog, owner: db.owners.find(o => o.id === dog.ownerId) }))
    .filter(({ dog, owner }) => {
      if (phone.length >= 3 && digits(owner?.phone ?? '').includes(phone)) return true;
      const text = plain(`${dog.name} ${owner?.name ?? ''}`).split(/[\s-]+/);
      return words.every(w => text.some(t => t.startsWith(w)));
    })
    // najpierw pasujące imię psa, potem ten, kto był u nas ostatnio
    .sort((a, b) => Number(plain(b.dog.name).startsWith(words[0])) - Number(plain(a.dog.name).startsWith(words[0]))
      || lastStay(b.dog.id).localeCompare(lastStay(a.dog.id)) || a.dog.name.localeCompare(b.dog.name, 'pl'))
    .slice(0, limit);
}

export const capitalize = (s: string) => (s ? s[0].toLocaleUpperCase('pl') + s.slice(1) : s);
