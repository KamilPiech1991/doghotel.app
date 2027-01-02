-- Psotelgracja – natychmiastowe powiadomienie na wszystkich telefonach, gdy ktoś zmieni pobyt.
-- Uruchom po powiadomienia.sql i boks-i-rabat.sql, z aktualną funkcją „powiadomienia” (supabase/functions/powiadomienia/index.ts).
-- Supabase: SQL Editor → New query → wklej całość → Run. Skrypt można uruchomić ponownie; danych hotelu nie zmienia.

-- „pon. 4.01 o 18:00”, czas polski
create or replace function public.push_czas(t timestamptz) returns text
language sql stable set search_path = ''
as $$
  select (array['pon.', 'wt.', 'śr.', 'czw.', 'pt.', 'sob.', 'niedz.'])[extract(isodow from x)::int] || to_char(x, ' FMDD.MM "o" HH24:MI')
  from (select t at time zone 'Europe/Warsaw' as x) s
$$;

create or replace function public.push_zmiana() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  psy text;
  tytul text := 'Zmiana w pobycie';
  co text[] := '{}';
  k text;
begin
  -- poprawki w zakończonych i odwołanych pobytach nikogo już nie zaskoczą
  if old.status = new.status and new.status in ('checked_out', 'cancelled') then return null; end if;
  if not exists (select 1 from public.push_subscriptions) then return null; end if;

  if old.status is distinct from new.status then
    tytul := case
      when new.status = 'cancelled' then 'Odwołany pobyt'
      when new.status = 'checked_in' and old.status = 'reserved' then 'Przyjazd potwierdzony'
      when new.status = 'checked_out' then 'Odbiór potwierdzony'
      else 'Przywrócony pobyt' end;
  end if;
  if old.arrival <> new.arrival then co := co || ('Przyjazd: ' || public.push_czas(new.arrival) || ' (było ' || public.push_czas(old.arrival) || ')'); end if;
  if old.departure <> new.departure then co := co || ('Odbiór: ' || public.push_czas(new.departure) || ' (było ' || public.push_czas(old.departure) || ')'); end if;
  if old.kennel <> new.kennel then co := co || ('Boks: ' || new.kennel || ' (był ' || old.kennel || ')'); end if;
  if old.dog_ids is distinct from new.dog_ids or old.owner_id is distinct from new.owner_id then co := co || 'Zmienione psy lub właściciel'::text; end if;
  if coalesce(old.notes, '') <> coalesce(new.notes, '') then co := co || 'Zmienione karmienie, leki lub uwagi'::text; end if;
  if old.total is distinct from new.total then co := co || ('Cena: ' || coalesce(replace(replace(round(new.total, 2)::text, '.00', ''), '.', ',') || ' zł', 'do ustalenia')); end if;
  if old.status = new.status and co = '{}' then return null; end if; -- np. sama wpłata

  -- o który pobyt chodzi, gdy nie widać tego z treści
  if old.arrival = new.arrival and old.departure = new.departure then
    co := co || ('Pobyt: ' || public.push_czas(new.arrival) || ' – ' || public.push_czas(new.departure));
  end if;
  select string_agg(coalesce(g.name, '(usunięty pies)'), ', ' order by i.n) into psy
  from unnest(new.dog_ids) with ordinality i(id, n) left join public.dogs g on g.id = i.id;
  select cron_key into k from public.push_config where id = 1;

  perform net.http_post(
    url := 'https://boxxjxabrbfqngmnnhyb.supabase.co/functions/v1/powiadomienia',
    body := jsonb_build_object('akcja', 'zmiana', 'wiadomosc', jsonb_build_object(
      'title', tytul || ': ' || coalesce(psy, 'pies'), 'body', array_to_string(co, '. '), 'tag', 'zmiana:' || gen_random_uuid(), 'strona', 'pobyt/' || new.id)),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-klucz', k),
    timeout_milliseconds := 30000
  );
  return null;
exception when others then
  raise warning 'Powiadomienie o zmianie: %', sqlerrm; -- kłopot z powiadomieniem nie może zablokować zapisu pobytu
  return null;
end $$;
revoke all on function public.push_zmiana(), public.push_czas(timestamptz) from public, anon, authenticated;

drop trigger if exists bookings_push on public.bookings;
create trigger bookings_push after update on public.bookings for each row execute function public.push_zmiana();
