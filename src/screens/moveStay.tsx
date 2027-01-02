// Zmiana dni pobytu w kalendarzu: przytrzymanie paska podświetla pobyt, potem można go przesunąć, skrócić albo wydłużyć.
import { useEffect, useRef, useState } from 'react';
import { Platform, StyleProp, View, ViewStyle } from 'react-native';
import { useStore } from '../store';
import { dogNamesAnd, isKennelFree, kennelText } from '../lib/booking';
import { displayMid, localTime, plural, today, zl } from '../lib/dates';
import { applyDiscount, stayDays } from '../lib/pricing';
import { Grip, momentsOf, shiftTerm, Term, termOf } from '../lib/reschedule';
import { Booking } from '../lib/types';
import { Button, H2, Note, Row, Tap, Text, Warning } from '../ui/components';
import { colors, popShadow, weight } from '../ui/theme';
import { fullPrice, keepsPrice, stayPrice, useSaveStay } from './stayParts';

const HOLD_MS = 450;

export function useMoveStay() {
  const { db } = useStore();
  const { save, saving } = useSaveStay();
  const [edit, setEdit] = useState<{ id: string; term: Term; grip: Grip | null; settled: boolean } | null>(null);
  const base = useRef<{ id: string; term: Term; grip: Grip } | null>(null);
  const stay = edit ? db.bookings.find(b => b.id === edit.id) : undefined;
  const term = edit?.term ?? { from: '', to: '' };
  const when = stay ? momentsOf(stay, term) : null;
  const old = stay ? termOf(stay) : null;

  const put = (b: Booking, next: Term, grip: Grip | null) => setEdit(e => ({ id: b.id, term: next, grip, settled: e?.id === b.id && e.settled }));
  const cancel = () => { base.current = null; setEdit(null); };

  return {
    stay, term, saving, cancel,
    when: when ?? { arrival: '', departure: '' },
    grip: edit?.grip ?? null,
    /** pierwszy raz puszczono palec: pokazujemy panel z przyciskami (nie wcześniej, żeby nic się nie przesunęło pod palcem) */
    settled: !!stay && !!edit?.settled,
    changed: !!old && (old.from !== term.from || old.to !== term.to),
    taken: !!stay && !!when && !isKennelFree(db, stay.kennel, when.arrival, when.departure, stay.id),
    start: (id: string, grip: Grip) => {
      const b = db.bookings.find(x => x.id === id);
      if (!b || saving) return;
      const from = edit?.id === id ? edit.term : termOf(b);
      base.current = { id, term: from, grip };
      put(b, from, grip);
    },
    drag: (days: number) => {
      const s = base.current;
      const b = s && db.bookings.find(x => x.id === s.id);
      if (s && b) put(b, shiftTerm(b, s.term, s.grip, days), s.grip);
    },
    end: () => { base.current = null; setEdit(e => e && { ...e, grip: null, settled: true }); },
    nudge: (grip: 'start' | 'end', n: number) => {
      if (!stay) return term;
      const next = shiftTerm(stay, term, grip, n);
      put(stay, next, null);
      return next;
    },
    save: async () => {
      if (!stay || !when) return;
      const same = keepsPrice(stay, { dogIds: stay.dogIds, ...when });
      // bez ceny z cennika (np. brak danych psa) zostaje cena wpisana ręcznie
      const ownTotal = !same && stayPrice(db, { dogIds: stay.dogIds, ...when }).total === null ? fullPrice(stay) : null;
      if (await save({ ownerId: stay.ownerId, dogIds: stay.dogIds, kennel: stay.kennel, ...when, notes: stay.notes, discount: stay.discount, ownTotal }, stay)) cancel();
    },
  };
}
export type MoveState = ReturnType<typeof useMoveStay>;

/**
 * Element, który można chwycić i przesuwać w poziomie. Palec: po przytrzymaniu (zwykły ruch nadal przewija ekran), mysz: od razu.
 * `instant` – bez przytrzymania, dla już podświetlonego pobytu. Przesunięcie liczone jest w pełnych dniach.
 */
export function Grab({ children, style, label, off, instant, shown = true, onStart, onDrag, onEnd }: {
  children: React.ReactNode; style?: StyleProp<ViewStyle>; label?: string; off?: boolean; instant?: boolean;
  /** false = ruch palca trafia do elementu pod spodem */
  shown?: boolean;
  onStart: () => void; onDrag: (days: number) => void; onEnd: () => void;
}) {
  const ref = useRef<React.ComponentRef<typeof View>>(null);
  const now = useRef({ off, instant, onStart, onDrag, onEnd });
  now.current = { off, instant, onStart, onDrag, onEnd };

  useEffect(() => {
    if (Platform.OS !== 'web' || !ref.current) return;
    const el = ref.current as unknown as HTMLElement;
    let down: { id: number; x: number; y: number; mouse: boolean; day: number } | null = null;
    let active = false;
    let skipClick = false;
    let last = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const begin = () => {
      if (!down) return;
      active = true;
      last = 0;
      if (!down.mouse) navigator.vibrate?.(30);
      now.current.onStart();
    };
    const finish = () => {
      clearTimeout(timer);
      if (active) {
        now.current.onEnd();
        // puszczenie paska nie jest kliknięciem, które otwiera pobyt
        skipClick = true;
        setTimeout(() => { skipClick = false; }, 350);
      }
      down = null;
      active = false;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    const up = (e: PointerEvent) => { if (down && e.pointerId === down.id) finish(); };
    const move = (e: PointerEvent) => {
      if (!down || e.pointerId !== down.id) return;
      const dx = e.clientX - down.x;
      if (!active) {
        const far = Math.hypot(dx, e.clientY - down.y);
        if (down.mouse && far > 6) begin();
        else if (!down.mouse && far > 10) finish();
        if (!active) return;
      }
      const days = Math.round(dx / down.day);
      if (days !== last) { last = days; now.current.onDrag(days); }
    };
    const press = (e: PointerEvent) => {
      if (now.current.off || down || e.button !== 0) return;
      const row = el.closest<HTMLElement>('[data-dni]');
      if (!row) return;
      down = { id: e.pointerId, x: e.clientX, y: e.clientY, mouse: e.pointerType === 'mouse', day: row.getBoundingClientRect().width / Number(row.dataset.dni) };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
      if (now.current.instant) begin();
      else if (!down.mouse) timer = setTimeout(begin, HOLD_MS);
    };
    // po podświetleniu palec przesuwa pobyt, a nie ekran; przed podświetleniem ekran przewija się zwyczajnie
    const noScroll = (e: TouchEvent) => { if (active && e.cancelable) e.preventDefault(); };
    const noMenu = (e: Event) => { if (down) e.preventDefault(); };
    const click = (e: Event) => { if (skipClick) { skipClick = false; e.stopPropagation(); e.preventDefault(); } };

    el.style.setProperty('-webkit-touch-callout', 'none');
    el.style.setProperty('-webkit-user-select', 'none');
    el.style.setProperty('user-select', 'none');
    el.addEventListener('pointerdown', press);
    el.addEventListener('touchmove', noScroll, { passive: false });
    el.addEventListener('contextmenu', noMenu);
    el.addEventListener('click', click, true);
    return () => {
      finish();
      el.removeEventListener('pointerdown', press);
      el.removeEventListener('touchmove', noScroll);
      el.removeEventListener('contextmenu', noMenu);
      el.removeEventListener('click', click, true);
    };
  }, []);

  // po pojawieniu się panelu podświetlony pobyt ma być widoczny nad nim
  useEffect(() => {
    if (Platform.OS === 'web' && instant && shown && !label?.startsWith('Zmień')) (ref.current as unknown as HTMLElement | null)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [shown]);

  return <View ref={ref} accessibilityLabel={label} style={[{ cursor: 'grab', scrollMarginVertical: 70, pointerEvents: shown ? 'auto' : 'none' } as unknown as ViewStyle, instant && ({ touchAction: 'none' } as ViewStyle), style]}>{children}</View>;
}

const days = (b: { arrival: string; departure: string }) => { const n = stayDays(b); return `${n} ${plural(n, 'doba', 'doby', 'dób')}`; };

/** Nowe daty nad kalendarzem w trakcie pierwszego przesuwania, zanim pojawi się panel. */
export function MovePill({ mover }: { mover: MoveState }) {
  if (!mover.stay || mover.settled) return null;
  return (
    <View style={{ position: 'fixed' as 'absolute', top: 14, left: 12, right: 12, zIndex: 50, alignItems: 'center', pointerEvents: 'none' }}>
      <View style={{ paddingVertical: 12, paddingHorizontal: 20, borderRadius: 18, backgroundColor: mover.taken ? colors.red : colors.ink, boxShadow: popShadow }}>
        <Text style={{ fontSize: 20, lineHeight: 26, textAlign: 'center', fontWeight: weight.medium, color: colors.white }}>{displayMid(mover.term.from)} – {displayMid(mover.term.to)}</Text>
        <Text style={{ fontSize: 17, lineHeight: 23, textAlign: 'center', color: colors.white }}>{mover.taken ? `Boks ${kennelText(mover.stay.kennel)} jest wtedy zajęty` : days(mover.when)}</Text>
      </View>
    </View>
  );
}

/** Podsumowanie zmiany z przyciskami − / + (gdy palcem trudno trafić) oraz zapisem. */
export function MovePanel({ mover, onView }: { mover: MoveState; onView: (day: string) => void }) {
  const { db } = useStore();
  const b = mover.stay;
  if (!b) return null;
  const here = b.status === 'checked_in';
  const listed = stayPrice(db, { dogIds: b.dogIds, ...mover.when }).total;
  const total = mover.changed ? applyDiscount(listed ?? fullPrice(b), b.discount).total : b.total;
  const wasOwn = mover.changed && b.total !== null && listed !== null && stayPrice(db, b).total !== fullPrice(b);

  const line = (grip: 'start' | 'end', title: string, day: string, hour: string) => {
    const sign = (text: string, n: number, label: string) => (
      <Tap onPress={() => { const t = mover.nudge(grip, n); onView(grip === 'start' ? t.from : t.to); }} label={`${title}: ${label}`} bg={colors.soft} hover={colors.softHover} style={{ width: 54, height: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: 29, lineHeight: 34, fontWeight: weight.medium, color: colors.green }}>{text}</Text>
      </Tap>
    );
    const fixed = here && grip === 'start';
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: fixed ? 30 : 50 }}>
        <Text style={{ width: 82, fontSize: 18, color: colors.muted }}>{title}</Text>
        {fixed ? null : sign('−', -1, 'dzień wcześniej')}
        <Text style={{ flex: 1, textAlign: fixed ? 'left' : 'center', fontSize: 19, lineHeight: 24, fontWeight: weight.medium, color: colors.ink }}>{displayMid(day)}{fixed ? ', ' : '\n'}{hour}</Text>
        {fixed ? null : sign('+', 1, 'dzień później')}
      </View>
    );
  };

  return (
    <View accessibilityLabel="Zmiana dni pobytu" style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 12 }}>
        <H2>{dogNamesAnd(db, b)}, boks {kennelText(b.kennel)}</H2>
        <Text style={{ fontSize: 18, lineHeight: 25, color: colors.muted }}>{days(mover.when)}</Text>
      </View>
      {line('start', 'Przyjazd', mover.term.from, localTime(b.arrival))}
      {line('end', 'Odbiór', mover.term.to, localTime(b.departure))}
      {mover.taken ? <Warning>Boks {kennelText(b.kennel)} jest wtedy zajęty. Wybierz inne dni.</Warning>
        : !mover.changed ? <Note>{here ? 'Pies jest już u nas: przesuń prawy uchwyt, aby zmienić dzień odbioru.' : 'Przesuń pasek na inne dni albo chwyć za jego koniec.'}</Note>
        : total !== null ? <Text style={{ fontSize: 19, lineHeight: 25, color: colors.ink }}>{total === b.total ? `Cena bez zmian: ${zl(total)}` : b.total === null ? `Cena: ${zl(total)}` : `Cena: było ${zl(b.total)}, będzie ${zl(total)}`}</Text> : null}
      {wasOwn && !mover.taken ? <Note>Poprzednia cena była inna niż w cenniku. Nowa jest policzona według cennika.</Note> : null}
      {mover.changed && !here && mover.term.from < today() ? <Warning>Uwaga: dzień przyjazdu już minął.</Warning> : null}
      <Row>
        <Button title="Anuluj" label="Anuluj zmianę dni" kind="secondary" disabled={mover.saving} onPress={mover.cancel} style={{ flex: 1 }} />
        <Button title={mover.saving ? 'Zapisuję…' : 'Zapisz'} label="Zapisz nowe dni" disabled={mover.saving || !mover.changed || mover.taken} onPress={mover.save} style={{ flex: 1.4 }} />
      </Row>
    </View>
  );
}
