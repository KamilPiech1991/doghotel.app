-- Psotelgracja – zapis, kto dodał pobyt (e-mail zalogowanego konta), i zdjęcia psów.
-- Supabase: SQL Editor → New query → wklej całość → Run. Skrypt można uruchomić ponownie; danych hotelu nie zmienia.

-- ---------- kto dodał pobyt ----------
-- Pobyty zapisane przed uruchomieniem skryptu nie mają autora, bo baza go wtedy nie notowała.

alter table public.bookings add column if not exists created_by text;

-- Pamięć autorów osobno od pobytów: przywrócenie kopii zapasowej zapisuje pobyty od nowa, a autor ma zostać ten sam.
create table if not exists public.booking_authors (
  booking_id text primary key,
  email text
);
alter table public.booking_authors enable row level security;
revoke all on public.booking_authors from public, anon, authenticated;

insert into public.booking_authors (booking_id, email) select id, created_by from public.bookings
on conflict (booking_id) do nothing;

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
  end if;
  select a.email into new.created_by from public.booking_authors a where a.booking_id = new.id;
  return new;
end;
$$;
revoke all on function public.set_booking_author() from public, anon, authenticated;

drop trigger if exists bookings_author on public.bookings;
create trigger bookings_author before insert or update on public.bookings
  for each row execute function public.set_booking_author();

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
