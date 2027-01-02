import { describe, expect, it } from 'vitest';
import { withKennel } from '../booking';
import { kennelBars } from '../calendar';
import { emptyDb } from '../data';
import { applyDiscount, discountText, parseDiscount } from '../pricing';
import { Booking } from '../types';

const b: Booking = { id: 'b', ownerId: 'o', dogIds: ['d'], kennel: 7, arrival: '2027-02-02T10:00:00.000Z', departure: '2027-02-06T10:00:00.000Z', status: 'checked_in', total: 400, deposit: 120, paid: 0, createdAt: '2027-02-01T10:00:00.000Z' };

describe('rabat', () => {
  it('procent i kwota obniżają cenę, nigdy poniżej zera', () => {
    expect(applyDiscount(400, { type: 'percent', value: 10 })).toEqual({ total: 360, discount: { type: 'percent', value: 10, before: 400 } });
    expect(applyDiscount(99.99, { type: 'percent', value: 33 }).total).toBe(66.99);
    expect(applyDiscount(400, { type: 'amount', value: 50 }).total).toBe(350);
    expect(applyDiscount(40, { type: 'amount', value: 50 }).total).toBe(0);
    expect(applyDiscount(400)).toEqual({ total: 400 });
  });
  it('bez znanej ceny czeka na jej policzenie', () => {
    const waiting = applyDiscount(null, { type: 'amount', value: 50 });
    expect(waiting).toEqual({ total: null, discount: { type: 'amount', value: 50 } });
    expect(applyDiscount(300, waiting.discount)).toEqual({ total: 250, discount: { type: 'amount', value: 50, before: 300 } });
  });
  it('czyta wpisany tekst', () => {
    expect([parseDiscount('percent', '10%'), parseDiscount('percent', '12,5'), parseDiscount('amount', '1 200 zł'), parseDiscount('percent', ' ')]).toEqual([10, 12.5, 1200, null]);
    for (const [t, v] of [['percent', '101'], ['percent', '0'], ['amount', '-5'], ['amount', 'dużo']] as const) expect(parseDiscount(t, v)).toBeNaN();
    expect(discountText({ type: 'percent', value: 12.5 })).toBe('12,5%');
  });
});

describe('zmiana boksu', () => {
  it('w trakcie pobytu pamięta pierwszy boks, a powrót do niego kasuje różnicę', () => {
    const moved = withKennel(withKennel(b, 1), 2);
    expect([moved.kennel, moved.originalKennel]).toEqual([2, 7]);
    expect(withKennel(moved, 7).originalKennel).toBeUndefined();
  });
  it('przed przyjazdem to zwykła poprawka, po godzinie przyjazdu już przeniesienie', () => {
    const r = { ...b, status: 'reserved' as const };
    expect(withKennel(r, 1, Date.parse(r.arrival) - 1).originalKennel).toBeUndefined();
    expect(withKennel(r, 1, Date.parse(r.arrival)).originalKennel).toBe(7);
  });
  it('w kalendarzu nie zasłania psa, który wcześniej był w tym boksie', () => {
    const gone: Booking = { ...b, id: 'x', kennel: 1, arrival: '2027-02-01T10:00:00.000Z', departure: '2027-02-04T10:00:00.000Z', status: 'checked_out', pickedUpAt: '2027-02-04T10:00:00.000Z' };
    const bars = kennelBars({ ...emptyDb(), bookings: [gone, withKennel(b, 1)] }, 1, ['2027-02-01', '2027-02-02', '2027-02-03', '2027-02-04', '2027-02-05', '2027-02-06']);
    expect(bars.map(x => [x.booking.id, x.from, x.to])).toEqual([['x', 1, 7], ['b', 7, 11]]);
  });
});
