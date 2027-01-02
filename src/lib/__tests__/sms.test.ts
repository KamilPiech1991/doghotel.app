import { describe, expect, it } from 'vitest';
import { demoDb } from '../data';
import { parseLocal } from '../dates';
import { confirmText, phoneText, smsLink, smsNumber } from '../sms';

describe('potwierdzenie SMS', () => {
  it('rozpoznaje numery wpisane na różne sposoby', () => {
    expect(['501 234 567', '501-234-567', '+48 501 234 567', '0048501234567', '48501234567'].map(smsNumber)).toEqual(Array(5).fill('+48501234567'));
    expect(smsNumber('+49 151 23456789')).toBe('+4915123456789');
    expect(['', '50123456', '5012345678', '+48 501', '501 234 567 / 602 111 222', 'brak'].map(smsNumber)).toEqual(Array(6).fill(null));
    expect([phoneText('+48501234567'), phoneText(' 12 ')]).toEqual(['501 234 567', '12']);
  });
  it('treść mieści się w jednym SMS-ie i nie ma polskich liter', () => {
    const db = demoDb();
    db.dogs[0].name = 'Łaciatek';
    const text = confirmText(db, { dogIds: [db.dogs[0].id], arrival: parseLocal('2027-02-08', '10:00')!, departure: parseLocal('2027-02-10', '15:30')! });
    expect(text).toBe('Psotel Gracja potwierdza pobyt: Laciatek. Przyjazd 8.02 godz. 10:00, odbior 10.02 godz. 15:30. Do zobaczenia!');
    expect(text.length).toBeLessThanOrEqual(160);
  });
  it('odnośnik dla iPhone’a i Androida', () => {
    expect(smsLink('+48501234567', 'Ala & kot', true)).toBe('sms:+48501234567&body=Ala%20%26%20kot');
    expect(smsLink('+48501234567', 'a', false)).toBe('sms:+48501234567?body=a');
  });
});
