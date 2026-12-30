import { describe, expect, it } from 'vitest';
import { demoDb } from '../data';
import { bookingNeedsData, dogSizeText, incompleteList, placeholderDogNotes, placeholderOwnerName, splitDogNames } from '../incomplete';
import { quote } from '../pricing';
import { DB } from '../types';

const withNew = (): DB => {
  const db = demoDb();
  db.owners.push({ id: 'n', name: placeholderOwnerName(['Burek']), phone: '' });
  db.dogs.push({ id: 'nd', ownerId: 'n', name: 'Burek', size: 'medium', notes: placeholderDogNotes });
  db.bookings.push({ ...db.bookings[1], id: 'nb', ownerId: 'n', dogIds: ['nd'], kennel: 5, total: null, deposit: 0 });
  return db;
};

describe('dane do uzupełnienia', () => {
  it('wykrywa psa dodanego samym imieniem i tylko jego', () => {
    const db = withNew();
    expect(incompleteList(demoDb())).toEqual([]);
    expect(incompleteList(db).map(t => [t.owner.id, t.dogs.map(d => d.name)])).toEqual([['n', ['Burek']]]);
    expect(bookingNeedsData(db, db.bookings.at(-1)!)).toBe(true);
    expect(bookingNeedsData(db, db.bookings[0])).toBe(false);
    expect(dogSizeText(db.dogs.at(-1)!)).toBe('wielkość nieznana');
  });

  it('nie przypomina, gdy pobyt anulowano, ani po uzupełnieniu', () => {
    const cancelled = withNew();
    cancelled.bookings.at(-1)!.status = 'cancelled';
    expect(incompleteList(cancelled)).toEqual([]);
    const done = withNew();
    done.owners.at(-1)!.name = 'Adam Zieliński';
    done.dogs.at(-1)!.notes = undefined;
    expect(incompleteList(done)).toEqual([]);
  });

  it('nie podaje ceny, dopóki nie znamy wielkości psa', () => {
    const db = withNew();
    const dog = db.dogs.at(-1)!;
    // stały termin bez świąt, bo dni świąteczne są droższe
    const [from, to] = [new Date('2027-02-01T10:00').toISOString(), new Date('2027-02-04T10:00').toISOString()];
    expect(quote(db.settings, [dog], from, to)).toMatchObject({ total: null, pending: true });
    expect(quote(db.settings, [{ ...dog, notes: undefined }], from, to).total).toBe(240);
  });

  it('dzieli imiona', () => {
    expect(splitDogNames('burek i Azor, Imbir')).toEqual(['Burek', 'Azor', 'Imbir']);
    expect(splitDogNames('Iskra')).toEqual(['Iskra']);
  });
});
