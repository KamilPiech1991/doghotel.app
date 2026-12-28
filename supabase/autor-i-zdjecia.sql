-- Psotelgracja – kto dodał pobyt (e-mail zalogowanego konta), zdjęcia psów i boks wolny od potwierdzenia odbioru.
-- Supabase: SQL Editor → New query → wklej całość → Run. Skrypt można uruchomić ponownie; danych hotelu nie zmienia.

-- ---------- kto dodał pobyt i kiedy potwierdzono odbiór ----------
-- Pobyty zapisane przed uruchomieniem skryptu nie mają autora, bo baza go wtedy nie notowała.

alter table public.bookings add column if not exists created_by text;
alter table public.bookings add column if not exists picked_up_at timestamptz;

-- Pamięć autorów osobno od pobytów: przywrócenie kopii zapasowej zapisuje pobyty od nowa, a autor ma zostać ten sam.
create table if not exists public.booking_authors (
  booking_id text primary key,
  email text
);
alter table public.booking_authors add column if not exists picked_up_at timestamptz;
alter table public.booking_authors enable row level security;
revoke all on public.booking_authors from public, anon, authenticated;

insert into public.booking_authors (booking_id, email) select id, created_by from public.bookings
on conflict (booking_id) do nothing;
-- Odbiory potwierdzone przed uruchomieniem skryptu: dokładnej chwili nie znamy, ale boks ma być wolny.
update public.booking_authors a set picked_up_at = least(b.departure, now())
from public.bookings b
where b.id = a.booking_id and b.status = 'checked_out' and a.picked_up_at is null;

-- Autora wpisuje baza na podstawie logowania; z aplikacji nie da się go podać ani zmienić.
create or replace function public.set_booking_author()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.booking_authors (booking_id, email) values (new.id, lower(auth.jwt() ->> 'email'))
    on conflict (booking_id) do nothing;
  elsif new.status is distinct from old.status then
    update public.booking_authors a set picked_up_at = case when new.status = 'checked_out' then now() end
    where a.booking_id = new.id;
  end if;
  select a.email, case when new.status = 'checked_out' then a.picked_up_at end into new.created_by, new.picked_up_at
  from public.booking_authors a where a.booking_id = new.id;
  return new;
end;
$$;
revoke all on function public.set_booking_author() from public, anon, authenticated;

drop trigger if exists bookings_author on public.bookings;
create trigger bookings_author before insert or update on public.bookings
  for each row execute function public.set_booking_author();
update public.bookings set picked_up_at = null where status = 'checked_out' and picked_up_at is null; -- wyzwalacz wpisze chwilę odbioru

-- ---------- boks wolny od potwierdzenia odbioru ----------
-- Ta sama reguła co w pliku startowym; nowe jest tylko to, że pobyt z potwierdzonym odbiorem nie zajmuje boksu.
create or replace function public.check_booking()
returns trigger
language plpgsql
as $$
declare
  buffer interval;
  clash record;
begin
  if exists (
    select 1 from unnest(new.dog_ids) as d(id)
    where not exists (select 1 from public.dogs g where g.id = d.id and g.owner_id = new.owner_id)
  ) then
    raise exception 'Wszystkie psy muszą należeć do wybranego klienta.' using errcode = 'P0001', hint = 'DOG_OWNER';
  end if;

  if new.status = 'cancelled' then
    return new;
  end if;

  if new.kennel > (select kennel_count from public.settings where id = 1) then
    raise exception 'Boks % nie istnieje.', new.kennel using errcode = 'P0001', hint = 'KENNEL_RANGE';
  end if;

  if new.status = 'checked_out' then
    return new;
  end if;

  -- blokada na numer boksu: dwie równoległe rezerwacje tego samego boksu czekają na siebie
  perform pg_advisory_xact_lock(hashtext('psotelgracja-kennel'), new.kennel);

  select make_interval(mins => cleaning_minutes) into buffer from public.settings where id = 1;

  select b.id, b.arrival, b.departure into clash
  from public.bookings b
  where b.kennel = new.kennel
    and b.id <> new.id
    and b.status not in ('cancelled', 'checked_out')
    and new.arrival < b.departure + buffer
    and b.arrival < new.departure + buffer
  limit 1;

  if found then
    raise exception 'Boks % jest zajęty w tym terminie (z uwzględnieniem czasu na sprzątanie).', new.kennel
      using errcode = 'P0001', hint = 'KENNEL_TAKEN';
  end if;

  return new;
end;
$$;

-- ---------- zdjęcia psów ----------
-- Osobna tabela: aplikacja pobiera zdjęcie dopiero na karcie psa. Bez klucza obcego, żeby przywrócenie kopii
-- zapasowej (dane zapisywane od nowa) nie kasowało zdjęć; przy usuwaniu psa zdjęcie usuwa aplikacja.
create table if not exists public.dog_photos (
  dog_id text primary key,
  data text not null check (data like 'data:image/jpeg;base64,%' and length(data) <= 400000),
  updated_at timestamptz not null default now()
);
alter table public.dog_photos enable row level security;
revoke all on public.dog_photos from public, anon;
grant select, insert, update, delete on public.dog_photos to authenticated;
drop policy if exists staff_all on public.dog_photos;
create policy staff_all on public.dog_photos for all to authenticated using (public.is_staff()) with check (public.is_staff());

notify pgrst, 'reload schema';
