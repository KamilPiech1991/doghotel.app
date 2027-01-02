import { Booking, DB } from './types';
import { dayRange, hourOptions, parseLocal } from './dates';

/** Od przyjazdu (potwierdzonego albo według godziny) pies jest w boksie i zmiana boksu jest przeniesieniem. */
export const stayStarted = (b: Booking, now = Date.now()) => b.status !== 'reserved' || Date.parse(b.arrival) <= now;

/** Pobyt w innym boksie, z zapamiętanym boksem pierwotnym. Ta sama reguła co w bazie: supabase/boks-i-rabat.sql. */
export const withKennel = (b: Booking, kennel: number, now = Date.now()): Booking => {
  if (kennel === b.kennel) return b;
  const original = stayStarted(b, now) ? b.originalKennel ?? b.kennel : kennel;
  return { ...b, kennel, originalKennel: original === kennel ? undefined : original };
};

const active = (b: Booking) => b.status !== 'cancelled';

/** Po potwierdzeniu odbioru boks jest od razu wolny, bez czekania na planowaną godzinę i na sprzątanie. */
const released = (b: Booking) => b.status === 'checked_out' && !!b.pickedUpAt;

/** Faktyczny koniec pobytu: planowany odbiór albo wcześniejsze potwierdzenie. Spóźnione kliknięcie nie wydłuża pobytu. */
export const endOf = (b: Booking) => (released(b) && Date.parse(b.pickedUpAt!) < Date.parse(b.departure) ? b.pickedUpAt! : b.departure);

/**
 * Czy dwa pobyty kolidują, wliczając czas na sprzątanie boksu.
 * Bufor działa w OBIE strony: po każdym pobycie boks musi mieć czas na sprzątanie,
 * niezależnie od tego, który pobyt jest wcześniejszy.
 */
export const conflicts = (
  aArrival: string,
  aDeparture: string,
  bArrival: string,
  bDeparture: string,
  bufferMinutes: number,
) => {
  const buf = Math.max(0, bufferMinutes) * 60_000;
  return Date.parse(aArrival) < Date.parse(bDeparture) + buf && Date.parse(bArrival) < Date.parse(aDeparture) + buf;
};

export const validInterval = (arrival: string | null, departure: string | null): boolean =>
  !!arrival && !!departure && Number.isFinite(Date.parse(arrival)) && Number.isFinite(Date.parse(departure)) &&
  Date.parse(departure) > Date.parse(arrival);

/** Boks rezerwowy: łazienka hotelowa. Ma najwyższy numer, więc aplikacja proponuje go dopiero, gdy pozostałe są zajęte. */
export const SPARE_KENNEL = 11;
/** „7” albo „11 (łazienka)” */
export const kennelText = (k: number | null) => (k === SPARE_KENNEL ? `${k} (łazienka)` : `${k}`);

export const kennelNumbers = (db: DB) => Array.from({ length: db.settings.kennelCount }, (_, i) => i + 1);

export const conflictingBookings = (db: DB, kennel: number, arrival: string, departure: string, excludeId?: string) =>
  db.bookings.filter(
    b => b.id !== excludeId && b.kennel === kennel && active(b) && !released(b) &&
      conflicts(arrival, departure, b.arrival, b.departure, db.settings.cleaningMinutes),
  );

export const isKennelFree = (db: DB, kennel: number, arrival: string | null, departure: string | null, excludeId?: string) =>
  validInterval(arrival, departure) && conflictingBookings(db, kennel, arrival!, departure!, excludeId).length === 0;

export const freeKennels = (db: DB, arrival: string | null, departure: string | null, excludeId?: string) =>
  kennelNumbers(db).filter(k => isKennelFree(db, k, arrival, departure, excludeId));

/** Godzina przyjazdu do wskazanego boksu: podana, a gdy boks jest wtedy zajęty – pierwsza późniejsza wolna tego dnia. */
export const freeHour = (db: DB, kennel: number, key: string, hour: string) =>
  hourOptions.filter(h => h >= hour).find(h => {
    const at = parseLocal(key, h);
    return isKennelFree(db, kennel, at, at && new Date(Date.parse(at) + 60_000).toISOString());
  }) ?? hour;

/** Pobyty, które choć częściowo przypadają na dany LOKALNY dzień. */
export const bookingsOnDay = (db: DB, key: string) => {
  const [start, end] = dayRange(key);
  return db.bookings.filter(b => active(b) && Date.parse(b.arrival) < end && Date.parse(endOf(b)) > start);
};

/** Boksy zajęte danego dnia. W dniu odbioru boks przestaje się liczyć, gdy odbiór jest potwierdzony. */
export const busyKennelsOn = (db: DB, key: string) =>
  new Set(bookingsOnDay(db, key).filter(b => !(b.status === 'checked_out' && startsOn(endOf(b), key))).map(b => b.kennel));

const startsOn = (iso: string, key: string) => {
  const [start, end] = dayRange(key);
  const t = Date.parse(iso);
  return t >= start && t < end;
};

export const arrivalsOn = (db: DB, key: string) =>
  db.bookings.filter(b => b.status === 'reserved' && startsOn(b.arrival, key)).sort((a, b) => a.arrival.localeCompare(b.arrival));

/** Odjazdy dnia – także wtedy, gdy ktoś zapomniał wcześniej potwierdzić przyjazd. */
export const departuresOn = (db: DB, key: string) =>
  db.bookings.filter(b => startsOn(b.departure, key) && (b.status === 'checked_in' || (b.status === 'reserved' && !startsOn(b.arrival, key)))).sort((a, b) => a.departure.localeCompare(b.departure));

/** Liczba różnych boksów zajętych w danym momencie. */
export const occupiedKennelsAt = (db: DB, at = Date.now()) =>
  new Set(db.bookings.filter(b => active(b) && b.status !== 'checked_out' && Date.parse(b.arrival) <= at && Date.parse(b.departure) > at).map(b => b.kennel)).size;

/** Psy, które teraz są w hotelu (bez tych, które dziś wyjeżdżają – te są na liście odjazdów). */
export const stayingNow = (db: DB, day: string, at = Date.now()) =>
  db.bookings
    .filter(b => !startsOn(b.departure, day) && (b.status === 'checked_in' || (b.status === 'reserved' && !startsOn(b.arrival, day) && Date.parse(b.arrival) <= at && Date.parse(b.departure) > at)))
    .sort((a, b) => a.kennel - b.kennel);

export const upcoming = (db: DB, from = Date.now(), limit = 5) =>
  db.bookings
    .filter(b => b.status === 'reserved' && Date.parse(b.departure) > from)
    .sort((a, b) => a.arrival.localeCompare(b.arrival))
    .slice(0, limit);

export const dogNames = (db: DB, b: Booking) =>
  b.dogIds.map(id => db.dogs.find(d => d.id === id)?.name ?? '(usunięty pies)').join(', ');

/** „Luna i Borys” */
export const dogNamesAnd = (db: DB, b: Booking) => dogNames(db, b).replace(/, ([^,]*)$/, ' i $1');

export const ownerName = (db: DB, ownerId: string) => db.owners.find(o => o.id === ownerId)?.name ?? '(nieznany klient)';

export type BookingDraft = {
  id?: string;
  ownerId: string;
  dogIds: string[];
  kennel: number | null;
  arrival: string | null;
  departure: string | null;
};

/** Pełna walidacja przed zapisem. Zwraca listę błędów po polsku (pusta = OK). */
export const validateBooking = (db: DB, d: BookingDraft): string[] => {
  const errors: string[] = [];
  if (!db.owners.some(o => o.id === d.ownerId)) errors.push('Wybierz klienta.');
  if (!d.dogIds.length) errors.push('Wybierz co najmniej jednego psa.');
  if (d.dogIds.some(id => db.dogs.find(x => x.id === id)?.ownerId !== d.ownerId))
    errors.push('Wszystkie psy muszą należeć do wybranego klienta.');
  if (!validInterval(d.arrival, d.departure)) errors.push('Podaj poprawny termin – odbiór musi być później niż przyjazd.');
  else if (!d.kennel) errors.push('Wybierz boks.');
  else if (!isKennelFree(db, d.kennel, d.arrival, d.departure, d.id))
    errors.push(`Boks ${kennelText(d.kennel)} jest zajęty w tym terminie (z uwzględnieniem ${db.settings.cleaningMinutes} min na sprzątanie).`);
  return errors;
};

export const canDeleteOwner = (db: DB, ownerId: string) => !db.bookings.some(b => b.ownerId === ownerId);
export const canDeleteDog = (db: DB, dogId: string) => !db.bookings.some(b => b.dogIds.includes(dogId));

export type Segment = { from: string; days: number; booking: Booking | null };

/**
 * Harmonogram jednego boksu: kolejne dni złączone w paski (pobyt przez kilka dni = jeden pasek),
 * wolne dni osobno. Gdy jednego dnia jeden pies wyjeżdża, a drugi przyjeżdża, dzień należy do przyjeżdżającego.
 */
export const kennelSchedule = (db: DB, kennel: number, days: string[]): Segment[] => {
  const out: Segment[] = [];
  for (const day of days) {
    const booking = bookingsOnDay(db, day).filter(b => b.kennel === kennel).sort((a, b) => b.arrival.localeCompare(a.arrival))[0] ?? null;
    const last = out[out.length - 1];
    if (booking && last?.booking?.id === booking.id) last.days++;
    else out.push({ from: day, days: 1, booking });
  }
  return out;
};
