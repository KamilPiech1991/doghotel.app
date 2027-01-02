// Szczegóły pobytu: na telefonie osobny ekran, na komputerze panel obok kalendarza.
import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useStore } from '../store';
import { dogNamesAnd, freeKennels, isKennelFree, kennelNumbers, stayStarted, kennelText } from '../lib/booking';
import { Care, formatCare, parseCare } from '../lib/care';
import { displayDate, displayMoment, localDateKey, today, zl } from '../lib/dates';
import { bookingNeedsData, isOwnerIncomplete } from '../lib/incomplete';
import { applyDiscount, depositFor, discountOf, discountText, holidayNote, parseAmount, PENDING_PRICE } from '../lib/pricing';
import { dueOf } from '../lib/report';
import { smsNumber } from '../lib/sms';
import { Booking, BookingStatus, statusLabel } from '../lib/types';
import { confirm, notify } from '../ui/dialog';
import { Button, CallButton, Facts, Field, H2, KennelBadge, Note, Panel, Row, Text } from '../ui/components';
import { colors, weight } from '../ui/theme';
import { SmsCard, SmsButton } from './SmsConfirm';
import { CareInputs, CareView, fullPrice, KennelPicker, stayPrice } from './stayParts';

/** Najważniejszy następny krok: potwierdzenie przyjazdu albo odbioru. */
export function StayAction({ b }: { b: Booking }) {
  const { setStatus } = useStore();
  if (b.status === 'reserved') return <Button size="big" title="Potwierdź przyjazd" onPress={() => setStatus(b.id, 'checked_in')} />;
  if (b.status === 'checked_in') return <Button size="big" title="Potwierdź odbiór" onPress={() => setStatus(b.id, 'checked_out')} />;
  return null;
}

export function StayDetails({ b, panel, sms, onClose }: {
  b: Booking; panel?: boolean; onClose?: () => void;
  /** tuż po zapisie z zaznaczonym „Potwierdzenie SMS” */
  sms?: boolean;
}) {
  const { db, setStatus, moveKennel, addPayment, saveBooking } = useStore();
  const [amount, setAmount] = useState<string | null>(null);
  const [newPrice, setNewPrice] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [draft, setDraft] = useState<Care | null>(null);
  const [saving, setSaving] = useState(false);
  const owner = db.owners.find(o => o.id === b.ownerId);
  const names = dogNamesAnd(db, b);
  const due = dueOf(b);
  const price = stayPrice(db, b);
  const before = fullPrice(b);
  const extra = holidayNote(price, before, !!b.discount);
  // cena zapisana może być inna niż w cenniku: wpisana ręcznie albo sprzed zmiany zasad; dawno zakończonych pobytów nie porównujemy
  const current = b.status !== 'cancelled' && (b.status !== 'checked_out' || localDateKey(b.departure) >= today());
  const listed = current && price.total !== null && applyDiscount(price.total, b.discount).total !== b.total ? price.total : null;
  const listedNote = listed === null ? null : [`Według cennika: ${zl(listed)}`, holidayNote(price, listed)].filter(Boolean).join('. ');
  const care = parseCare(b.notes);
  const canSms = b.status === 'reserved' && !!owner && !!smsNumber(owner.phone);
  const known = owner && !isOwnerIncomplete(owner);
  const dogNotes = db.dogs.filter(d => b.dogIds.includes(d.id) && d.notes && !bookingNeedsData(db, b));

  const change = async (status: BookingStatus, question: string, okLabel: string, destructive = false) => {
    if ((status === 'reserved' || b.status === 'checked_out') && !isKennelFree(db, b.kennel, b.arrival, b.departure, b.id))
      return notify(status === 'reserved' ? 'Nie można przywrócić' : 'Nie można cofnąć odbioru', `Boks ${kennelText(b.kennel)} jest już zajęty w tym terminie. ${status === 'reserved' ? 'Dodaj nowy pobyt w innym boksie.' : 'Najpierw przenieś kolejny pobyt do innego boksu.'}`);
    if (await confirm(question, `${names}, boks ${kennelText(b.kennel)}`, okLabel, destructive)) await setStatus(b.id, status);
  };

  const pay = async () => {
    const n = Number((amount ?? '').replace(/\s/g, '').replace(',', '.'));
    if (!Number.isFinite(n) || n === 0) return notify('Wpisz kwotę wpłaty', 'Np. 120 albo 120,50. Kwota z minusem oznacza zwrot.');
    if (await confirm(n > 0 ? 'Zapisać wpłatę?' : 'Zapisać zwrot?', zl(Math.abs(n)), 'Zapisz')) if (await addPayment(b.id, n)) setAmount(null);
  };

  const move = async (kennel: number) => {
    if (!(await confirm(`Przenieść do boksu ${kennelText(kennel)}?`, `${names}: teraz boks ${kennelText(b.kennel)}, będzie boks ${kennelText(kennel)}.`, 'Przenieś'))) return;
    setSaving(true);
    if (await moveKennel(b.id, kennel)) setMoving(false);
    setSaving(false);
  };

  const savePrice = async () => {
    const n = parseAmount(newPrice ?? '');
    if (n === null || !(n >= 0)) return notify('Wpisz cenę pobytu', 'Sama kwota, np. 320 albo 320,50.');
    if (n === b.total) return setNewPrice(null);
    if (!(await confirm('Zmienić cenę pobytu?', b.total === null ? `${names}: ${zl(n)}.` : `${names}: było ${zl(b.total)}, będzie ${zl(n)}.${b.discount ? ` Rabat ${discountText(b.discount)} zostanie usunięty.` : ''}`, 'Zmień cenę'))) return;
    setSaving(true);
    // wpłaconej już zaliczki nie zmieniamy
    const paidDeposit = b.total !== null && b.paid >= b.deposit;
    if (await saveBooking({ ...b, total: n, discount: undefined, deposit: paidDeposit ? b.deposit : depositFor(n, db.settings.depositPercent) })) setNewPrice(null);
    setSaving(false);
  };

  const saveCare = async () => {
    if (!draft) return setDraft(care);
    setSaving(true);
    if (await saveBooking({ ...b, notes: formatCare(draft) })) setDraft(null);
    setSaving(false);
  };

  const Box = panel ? View : Panel;
  const line = panel ? { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 18, gap: 14 } : undefined;

  return (
    <View style={{ gap: panel ? 18 : 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: panel ? 0 : 4 }}>
        <KennelBadge n={b.kennel} size={panel ? 54 : 64} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontSize: panel ? 24 : 26, lineHeight: panel ? 29 : 31, fontWeight: weight.bold, letterSpacing: -0.4, color: colors.ink }}>{names}</Text>
          <Text style={{ fontSize: 19, lineHeight: 26, color: b.status === 'cancelled' ? colors.red : colors.green, fontWeight: weight.medium }}>{statusLabel[b.status]}, boks {kennelText(b.kennel)}</Text>
        </View>
        {onClose ? <Button size="small" kind="secondary" title="Zamknij" onPress={onClose} style={{ alignSelf: 'flex-start', backgroundColor: colors.soft }} /> : null}
      </View>

      {sms && canSms ? <SmsCard b={b} phone={owner.phone} /> : null}

      {bookingNeedsData(db, b) ? (
        <View style={{ padding: 16, borderRadius: 20, backgroundColor: colors.amberSoft, gap: 12 }}>
          <Text style={{ fontSize: 19, lineHeight: 26, color: colors.ink }}>{b.total === null ? 'Nie znamy jeszcze wszystkich danych psa. Cena policzy się po ich uzupełnieniu.' : 'Nie znamy jeszcze wszystkich danych psa.'}</Text>
          <Button kind="dark" title="Uzupełnij dane" onPress={() => router.push(`/uzupelnij/${b.ownerId}`)} />
        </View>
      ) : null}

      <Box>
        <Facts rows={[
          ['Przyjazd', displayMoment(b.arrival)],
          ['Odbiór', displayMoment(b.departure)],
          b.status === 'checked_out' && !!b.pickedUpAt && ['Odebrany', displayMoment(b.pickedUpAt)],
          ['Klient', known ? owner.name : 'do uzupełnienia'],
          ['Telefon', owner?.phone || 'brak'],
          !!b.originalKennel && ['Boks', `${b.kennel}, na początku ${b.originalKennel}`],
          !!b.discount && before !== null && ['Bez rabatu', zl(before)],
          !!b.discount && ['Rabat', b.discount.type === 'percent' && before !== null ? `${discountText(b.discount)}, czyli ${zl(discountOf(b.discount, before))}` : discountText(b.discount)],
          ['Cena', b.total === null ? PENDING_PRICE : zl(b.total)],
          ['Wpłacono', zl(b.paid)],
          due > 0 && ['Do zapłaty', zl(due)],
          b.status === 'reserved' && b.paid < b.deposit && ['Zaliczka', `${zl(b.deposit)}, jeszcze niewpłacona`],
        ]} labelWidth={106} />
        {extra || listedNote ? <Note>{extra ?? listedNote}</Note> : null}
        {b.createdBy ? <View style={{ marginTop: 10 }}><Note>{`Dodane przez: ${b.createdBy}\n${displayDate(b.createdAt)}`}</Note></View> : null}
      </Box>

      <Box style={line}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <H2>Karmienie i leki</H2>
          <Button size="small" kind={draft ? 'primary' : 'secondary'} title={saving ? 'Zapisuję…' : draft ? 'Zapisz' : 'Zmień'} label={draft ? 'Zapisz karmienie i leki' : 'Zmień karmienie i leki'} disabled={saving} onPress={saveCare} />
        </View>
        {draft ? <CareInputs value={draft} onChange={(key, text) => setDraft({ ...draft, [key]: text })} /> : <CareView care={care} />}
        {!draft && dogNotes.length ? <Note>{dogNotes.map(d => `Z karty psa ${d.name}: ${d.notes}`).join('\n')}</Note> : null}
      </Box>

      {panel ? <StayAction b={b} /> : null}
      {!panel && known && owner.phone ? <CallButton phone={owner.phone} name={owner.name} title={`Zadzwoń: ${owner.phone}`} /> : null}

      {canSms && !sms && !panel ? <SmsButton b={b} phone={owner.phone} /> : null}

      {b.status !== 'cancelled' ? (
        <>
          <Row>
            {b.status !== 'checked_out' ? <Button kind="secondary" title="Zmień pobyt" onPress={() => router.push(`/pobyt/${b.id}/edytuj`)} style={{ flex: 1 }} /> : null}
            <Button kind="secondary" title={amount === null ? 'Dodaj wpłatę' : 'Zamknij wpłatę'} onPress={() => setAmount(amount === null ? '' : null)} style={{ flex: 1 }} />
          </Row>
          {b.status !== 'checked_out' && stayStarted(b) ? <Button kind="secondary" title={moving ? 'Zamknij zmianę boksu' : 'Zmień boks'} onPress={() => setMoving(!moving)} /> : null}
          {moving && b.status !== 'checked_out' ? (
            <Panel style={panel ? { backgroundColor: colors.soft, boxShadow: undefined } : undefined}>
              <KennelPicker label="Do którego boksu przenieść?" hint="Przekreślone są zajęte w terminie tego pobytu. Jeśli pies już z nich wyjechał, najpierw potwierdź jego odbiór." value={b.kennel} free={freeKennels(db, b.arrival, b.departure, b.id)} all={kennelNumbers(db)} onChange={k => { if (k !== b.kennel && !saving) move(k); }} />
            </Panel>
          ) : null}
          <Button kind="secondary" title={newPrice === null ? 'Zmień cenę' : 'Zamknij zmianę ceny'} onPress={() => setNewPrice(newPrice !== null ? null : b.total === null ? '' : String(b.total).replace('.', ','))} />
          {newPrice !== null ? (
            <Panel style={panel ? { backgroundColor: colors.soft, boxShadow: undefined } : undefined}>
              <Field label="Cena za cały pobyt (zł)" value={newPrice} onChange={setNewPrice} keyboardType="decimal-pad" />
              {listed !== null ? <Button kind="secondary" title={`Wstaw z cennika: ${zl(listed)}`} onPress={() => setNewPrice(String(listed).replace('.', ','))} /> : null}
              <Button title="Zapisz cenę" disabled={saving} onPress={savePrice} />
            </Panel>
          ) : null}
          {amount !== null ? (
            <Panel style={panel ? { backgroundColor: colors.soft, boxShadow: undefined } : undefined}>
              <Field label="Kwota wpłaty (zł)" value={amount} onChange={setAmount} keyboardType="decimal-pad" />
              <Row>
                {due > 0 ? <Button kind="secondary" title={`Całość: ${zl(due)}`} onPress={() => setAmount(String(due).replace('.', ','))} style={{ flexGrow: 1 }} /> : null}
                <Button title="Zapisz wpłatę" onPress={pay} style={{ flexGrow: 1 }} />
              </Row>
            </Panel>
          ) : null}
        </>
      ) : null}
      {owner ? <Button kind="secondary" title="Karta klienta" onPress={() => router.push(`/klient/${owner.id}`)} /> : null}
      {b.status === 'reserved' ? <Button kind="quiet" title="Anuluj rezerwację" onPress={() => change('cancelled', 'Anulować rezerwację?', 'Anuluj rezerwację', true)} /> : null}
      {b.status === 'cancelled' ? <Button kind="secondary" title="Przywróć rezerwację" onPress={() => change('reserved', 'Przywrócić rezerwację?', 'Przywróć')} /> : null}
      {b.status === 'checked_in' ? <Button kind="quiet" title="To pomyłka, pies jeszcze nie przyjechał" onPress={() => change('reserved', 'Cofnąć potwierdzenie przyjazdu?', 'Cofnij')} /> : null}
      {b.status === 'checked_out' ? <Button kind="quiet" title="To pomyłka, pies jeszcze tu jest" onPress={() => change('checked_in', 'Cofnąć potwierdzenie odbioru?', 'Cofnij')} /> : null}
    </View>
  );
}
