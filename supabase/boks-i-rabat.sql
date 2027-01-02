-- Psotelgracja – zmiana boksu w trakcie pobytu (baza pamięta boks pierwotny) i rabat na pobyt.
-- Uruchom po autor-i-zdjecia.sql, a przed notion.sql.
-- Supabase: SQL Editor → New query → wklej całość → Run. Skrypt można uruchomić ponownie; danych hotelu nie zmienia.

-- ---------- boks pierwotny ----------
alter table public.bookings add column if not exists original_kennel int;

-- Wpisuje go tylko baza. Przed przyjazdem zmiana boksu to zwykła poprawka rezerwacji, więc boks pierwotny idzie za nią.
-- Od przyjazdu (potwierdzonego albo według godziny) zostaje już ten, w którym pies zaczął pobyt.
create or replace function public.keep_original_kennel()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.original_kennel := coalesce(new.original_kennel, new.kennel); -- podany jest tylko przy wczytaniu kopii zapasowej
  elsif new.kennel is distinct from old.kennel and old.status = 'reserved' and old.arrival > now() then
    new.original_kennel := new.kennel;
  else
    new.original_kennel := coalesce(old.original_kennel, old.kennel);
  end if;
  return new;
end;
$$;
revoke all on function public.keep_original_kennel() from public, anon, authenticated;

drop trigger if exists bookings_original_kennel on public.bookings;
create trigger bookings_original_kennel before insert or update on public.bookings
  for each row execute function public.keep_original_kennel();
update public.bookings set original_kennel = kennel where original_kennel is null;

-- ---------- rabat ----------
-- {"type": "percent" albo "amount", "value": ile, "before": cena przed rabatem}. Kolumna total to cena już po rabacie.
alter table public.bookings add column if not exists discount jsonb;
alter table public.bookings drop constraint if exists bookings_discount_check;
alter table public.bookings add constraint bookings_discount_check check (
  discount is null or coalesce(
    discount ->> 'type' in ('percent', 'amount') and (discount ->> 'value')::numeric > 0
    and (discount ->> 'type' = 'amount' or (discount ->> 'value')::numeric <= 100), false)
);

-- ---------- kopia zapasowa ----------
-- To samo co w pliku startowym; nowe są tylko boks pierwotny i rabat.
create or replace function public.replace_all(p_data jsonb)
returns void
language plpgsql
as $$
begin
  if not public.is_staff() then
    raise exception 'Brak uprawnień.' using errcode = '42501';
  end if;

  delete from public.bookings where true;
  delete from public.dogs where true;
  delete from public.owners where true;

  if p_data ? 'settings' then
    update public.settings set
      kennel_count = coalesce((p_data #>> '{settings,kennelCount}')::int, kennel_count),
      rates = coalesce(p_data #> '{settings,rates}', rates),
      deposit_percent = coalesce((p_data #>> '{settings,depositPercent}')::numeric, deposit_percent),
      cleaning_minutes = coalesce((p_data #>> '{settings,cleaningMinutes}')::int, cleaning_minutes),
      special_periods = coalesce(p_data #> '{settings,specialPeriods}', special_periods)
    where id = 1;
  end if;

  insert into public.owners (id, name, phone, notes)
  select o.id, o.name, coalesce(o.phone, ''), o.notes
  from jsonb_to_recordset(coalesce(p_data -> 'owners', '[]')) as o(id text, name text, phone text, notes text);

  insert into public.dogs (id, owner_id, name, size, weight, breed, notes, color)
  select d.id, d."ownerId", d.name, d.size, d.weight, d.breed, d.notes, d.color
  from jsonb_to_recordset(coalesce(p_data -> 'dogs', '[]'))
    as d(id text, "ownerId" text, name text, size text, weight text, breed text, notes text, color text);

  -- najpierw anulowane (nie blokują boksów), potem reszta w kolejności przyjazdu
  insert into public.bookings (id, owner_id, dog_ids, kennel, arrival, departure, status, total, deposit, paid, notes, created_at, original_kennel, discount)
  select b.id, b."ownerId", array(select jsonb_array_elements_text(b."dogIds")), b.kennel, b.arrival, b.departure,
         b.status, b.total, coalesce(b.deposit, 0), coalesce(b.paid, 0), b.notes, coalesce(b."createdAt", now()), b."originalKennel", nullif(b.discount, 'null')
  from jsonb_to_recordset(coalesce(p_data -> 'bookings', '[]'))
    as b(id text, "ownerId" text, "dogIds" jsonb, kennel int, arrival timestamptz, departure timestamptz,
         status text, total numeric, deposit numeric, paid numeric, notes text, "createdAt" timestamptz, "originalKennel" int, discount jsonb)
  order by (b.status = 'cancelled') desc, b.arrival;
end;
$$;

notify pgrst, 'reload schema';
