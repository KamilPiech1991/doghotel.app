import { describe, expect, it } from 'vitest';
import { spanOf } from '../calendar';
import { localTime, parseLocal } from '../dates';
import { canReschedule, momentsOf, shiftTerm, termOf } from '../reschedule';
import { Booking } from '../types';

const b: Booking = { id: 'b', ownerId: 'o', dogIds: ['d'], kennel: 1, arrival: parseLocal('2027-03-24', '18:00')!, departure: parseLocal('2027-03-27', '10:00')!, status: 'reserved', total: 300, deposit: 90, paid: 0, createdAt: '2027-03-01T10:00:00.000Z' };
const here: Booking = { ...b, status: 'checked_in' };
const t = termOf(b);

describe('zmiana dni w kalendarzu', () => {
  it('przesuwa cały pobyt, zachowując godziny także przez zmianę czasu', () => {
    const next = shiftTerm(b, t, 'move', 3);
    expect(next).toEqual({ from: '2027-03-27', to: '2027-03-30' });
    const m = momentsOf(b, next);
    expect([localTime(m.arrival), localTime(m.departure)]).toEqual(['18:00', '10:00']);
  });
  it('skraca i wydłuża, ale odbiór zawsze wypada po przyjeździe', () => {
    expect(shiftTerm(b, t, 'end', 2)).toEqual({ from: '2027-03-24', to: '2027-03-29' });
    expect(shiftTerm(b, t, 'start', -1)).toEqual({ from: '2027-03-23', to: '2027-03-27' });
    // przyjazd 18:00, odbiór 10:00 – tego samego dnia się nie da
    expect(shiftTerm(b, t, 'end', -9).to).toBe('2027-03-25');
    expect(shiftTerm(b, t, 'start', 9).from).toBe('2027-03-26');
    const daytime = { ...b, arrival: parseLocal('2027-03-24', '09:00')! };
    expect(shiftTerm(daytime, t, 'end', -9).to).toBe('2027-03-24');
  });
  it('psu, który już jest, zmienia się tylko dzień odbioru', () => {
    expect(shiftTerm(here, t, 'start', 1)).toEqual(t);
    expect(shiftTerm(here, t, 'move', 1)).toEqual({ from: '2027-03-24', to: '2027-03-28' });
    expect([b, here, { ...b, status: 'checked_out' as const }, { ...b, status: 'cancelled' as const }].map(canReschedule)).toEqual([true, true, false, false]);
  });
  it('niezmieniony dzień zostaje co do sekundy', () => {
    const odd = { ...b, arrival: '2027-03-24T17:00:33.000Z' };
    expect(momentsOf(odd, shiftTerm(odd, termOf(odd), 'end', 1)).arrival).toBe(odd.arrival);
  });
  it('pasek jednodniowego pobytu też ma szerokość', () => {
    expect(spanOf('2027-03-25', '2027-03-25', ['2027-03-24', '2027-03-25'])).toEqual({ from: 3, to: 4 });
  });
});
