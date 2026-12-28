import { describe, expect, it } from 'vitest';
import { careFields, emptyCare, formatCare, lastCare, parseCare } from '../care';
import { demoDb } from '../data';

describe('karmienie, leki i informacje od właściciela', () => {
  it('zapis i odczyt nie gubi niczego', () => {
    const care = { food: 'Karma własna\n8:00 i 18:00', meds: 'Tabletka rano: w jedzeniu', info: 'Boi się burzy' };
    expect(parseCare(formatCare(care))).toEqual(care);
    expect(formatCare(care)).toBe('Karmienie: Karma własna\n8:00 i 18:00\nLeki: Tabletka rano: w jedzeniu\nInformacje od właściciela: Boi się burzy');
    expect(formatCare(emptyCare())).toBeUndefined();
    for (const f of careFields) { const one = { ...emptyCare(), [f.key]: 'x' }; expect(parseCare(formatCare(one))).toEqual(one); }
  });

  it('stare uwagi to informacje od właściciela, a zdanie z dodawania głosem jest pomijane', () => {
    expect(parseCare('Śpi z kocem')).toEqual({ food: '', meds: '', info: 'Śpi z kocem' });
    expect(parseCare('Dodano głosem: „Luna od piątku”')).toEqual(emptyCare());
    expect(parseCare(undefined)).toEqual(emptyCare());
  });

  it('podpowiada dane z ostatniego pobytu, osobno dla każdego psa', () => {
    const db = demoDb();
    const both = db.bookings.find(b => b.id === 'b1')!;
    both.notes = formatCare({ food: 'Luna: pół miski\nBorys: cała miska', meds: 'Borys: tabletka\nz wodą', info: 'Dzwonić po 16' });
    expect(lastCare(db, ['d1'])).toEqual({ food: 'pół miski', meds: '', info: 'Dzwonić po 16' });
    expect(lastCare(db, ['d2']).meds).toBe('tabletka\nz wodą');
    expect(lastCare(db, ['d1', 'd2'])).toEqual({ food: 'Luna: pół miski\nBorys: cała miska', meds: 'Borys: tabletka\nz wodą', info: 'Dzwonić po 16' });
    both.status = 'cancelled';
    expect(lastCare(db, ['d1'])).toEqual(emptyCare());
  });

  it('gdy psa jeszcze nie było, bierze uwagi z jego karty', () => {
    expect(lastCare(demoDb(), ['d4']).info).toBe('Karma własna, 2× dziennie');
  });
});
