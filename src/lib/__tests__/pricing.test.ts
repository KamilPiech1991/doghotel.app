import { describe, expect, it } from 'vitest';
import { defaultSettings } from '../data';
import { parseLocal } from '../dates';
import { easter, holidayName } from '../holidays';
import { depositFor, holidayNote, parseAmount, quote } from '../pricing';
import { Dog } from '../types';

const small: Dog = { id: 's', ownerId: 'o', name: 'S', size: 'small' };
const large: Dog = { id: 'l', ownerId: 'o', name: 'L', size: 'large' };
const at = (d: string, t: string) => parseLocal(d, t)!;

describe('wycena', () => {
  it('liczy rozpoczęte doby 24-godzinne', () => {
    expect(quote(defaultSettings, [small], at('2026-12-01', '10:00'), at('2026-12-02', '10:00')).total).toBe(70);
    expect(quote(defaultSettings, [small], at('2026-12-01', '10:00'), at('2026-12-02', '15:00')).total).toBe(140);
  });

  it('pierwsza doba trwa od przyjazdu o 18:00 do 18:00 następnego dnia', () => {
    const q = (d: string, t: string) => quote(defaultSettings, [small], at('2027-02-01', '18:00'), at(d, t)).days;
    expect([q('2027-02-02', '18:00'), q('2027-02-03', '18:00'), q('2027-02-03', '10:00'), q('2027-02-02', '20:30')]).toEqual([1, 2, 2, 2]);
  });

  it('daje 2 godziny na odbiór bez dopłaty', () => {
    const until = (d: string, t: string) => quote(defaultSettings, [small], at('2026-12-01', '10:00'), at(d, t)).total;
    expect([until('2026-12-02', '12:00'), until('2026-12-02', '12:30'), until('2026-12-03', '12:00'), until('2026-12-01', '11:00')]).toEqual([70, 140, 140, 70]);
  });

  it('dolicza 50% do doby w każdy dzień świąteczny', () => {
    const q = quote(defaultSettings, [small], at('2026-12-23', '10:00'), at('2026-12-27', '10:00'));
    expect(q).toMatchObject({ total: 385, days: 4, extra: { amount: 105, days: ['2026-12-24', '2026-12-25', '2026-12-26'] } });
    expect(holidayNote(q, 385)?.replace(/\u00a0/g, ' ')).toBe('W tym za święta: 105 zł (24.12, 25.12, 26.12)');
    expect(holidayNote(q, 280)).toBeNull(); // cena zapisana przed wprowadzeniem dopłaty
    // duży pies, 6 dób, w tym 3 świąteczne
    expect(quote(defaultSettings, [large], at('2026-12-24', '10:00'), at('2026-12-30', '10:00')).total).toBe(750);
    // dwa psy: dopłata od ceny doby po rabacie
    expect(quote(defaultSettings, [small, large], at('2027-01-01', '10:00'), at('2027-01-02', '10:00')).total).toBe(202.5);
    expect(quote(defaultSettings, [small], at('2026-12-28', '10:00'), at('2026-12-30', '10:00')).extra).toBeUndefined();
  });

  it('zna święta stałe i ruchome', () => {
    expect([2024, 2025, 2026, 2027, 2028, 2038].map(easter)).toEqual(['2024-03-31', '2025-04-20', '2026-04-05', '2027-03-28', '2028-04-16', '2038-04-25']);
    const inYear = Array.from({ length: 365 }, (_, i) => new Date(2027, 0, 1 + i, 12)).map(d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`).filter(holidayName);
    expect(inYear.map(k => k.slice(5))).toEqual(['01-01', '01-06', '03-28', '03-29', '05-01', '05-03', '05-16', '05-27', '08-15', '11-01', '11-11', '12-24', '12-25', '12-26']);
  });

  it('daje 50% rabatu na mniejszego z dwóch psów', () => {
    expect(quote(defaultSettings, [small, large], at('2026-12-01', '10:00'), at('2026-12-02', '10:00')).total).toBe(135);
  });

  it('blokuje wycenę dla 3 psów', () => {
    const q = quote(defaultSettings, [small, large, small], at('2026-12-01', '10:00'), at('2026-12-02', '10:00'));
    expect(q.total).toBeNull();
    expect(q.missing[0]).toMatch(/3 lub więcej/);
  });

  it('stosuje okres specjalny', () => {
    const settings = { ...defaultSettings, specialPeriods: [{ id: 'x', name: 'Święta', from: '2026-12-24', to: '2026-12-26', rates: { small: 100, medium: 120, large: 150 } }] };
    expect(quote(settings, [small], at('2026-12-23', '10:00'), at('2026-12-25', '10:00')).total).toBe(170);
  });

  it('rozumie wpisaną kwotę', () => {
    expect(['1 200', '120,50 zł', '80', '', ' ', '0'].map(parseAmount)).toEqual([1200, 120.5, 80, null, null, 0]);
    expect(['abc', '12,345', '1.2.3'].map(parseAmount)).toEqual([NaN, NaN, NaN]);
  });

  it('wylicza zaliczkę', () => {
    expect(depositFor(135, 30)).toBe(40.5);
  });
});
