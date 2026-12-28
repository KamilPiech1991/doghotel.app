-- Psotelgracja – dostęp TYLKO DO ODCZYTU dla Arkusza Google.
-- Supabase: SQL Editor → New query → wklej całość → Run. Na dole pojawi się KOD do wklejenia w arkuszu.
--
-- Skrypt nie zmienia ani nie usuwa danych hotelu. Można go uruchomić ponownie: wtedy powstaje nowy kod,
-- a poprzedni przestaje działać. Odebranie dostępu:  delete from public.sheet_access;

-- W bazie zostaje tylko skrót kodu; samego kodu nie da się z niej odczytać.
create table if not exists public.sheet_access (
  id int primary key default 1 check (id = 1),
  code_hash text not null,
  created_at timestamptz not null default now()
);
alter table public.sheet_access add column if not exists url text; -- adres arkusza, podaje go sam skrypt
alter table public.sheet_access enable row level security; -- bez reguł: nikt z internetu nie zajrzy do tej tabeli
revoke all on public.sheet_access from public, anon, authenticated;

-- Komplet danych w formacie kopii zapasowej aplikacji (src/lib/types.ts → DB).
drop function if exists public.sheet_export(text);
create or replace function public.sheet_export(p_code text, p_url text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.sheet_access a
    where a.code_hash = encode(sha256(convert_to(coalesce(p_code, ''), 'UTF8')), 'hex')
  ) then
    raise exception 'Nieprawidłowy kod arkusza.' using errcode = '42501', hint = 'SHEET_CODE';
  end if;

  if p_url ~ '^https://docs\.google\.com/spreadsheets/' then
    update public.sheet_access a set url = p_url where a.url is distinct from p_url;
  end if;

  return jsonb_build_object(
    'version', 2,
    'owners', (
      select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', o.id, 'name', o.name, 'phone', o.phone, 'notes', o.notes)) order by o.created_at, o.id), '[]')
      from public.owners o),
    'dogs', (
      select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', d.id, 'ownerId', d.owner_id, 'name', d.name, 'size', d.size, 'weight', d.weight,
        'breed', d.breed, 'notes', d.notes, 'color', d.color)) order by d.created_at, d.id), '[]')
      from public.dogs d),
    'bookings', (
      select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', b.id, 'ownerId', b.owner_id, 'dogIds', to_jsonb(b.dog_ids), 'kennel', b.kennel,
        'arrival', to_char(b.arrival at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'departure', to_char(b.departure at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'status', b.status, 'deposit', b.deposit, 'paid', b.paid, 'notes', b.notes,
        'createdBy', to_jsonb(b) ->> 'created_by', -- kolumna jest dopiero po uruchomieniu autor-i-zdjecia.sql
        'createdAt', to_char(b.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      )) || jsonb_build_object('total', b.total) order by b.arrival, b.id), '[]')
      from public.bookings b),
    'settings', (
      select jsonb_build_object(
        'kennelCount', s.kennel_count, 'rates', s.rates, 'depositPercent', s.deposit_percent,
        'cleaningMinutes', s.cleaning_minutes, 'specialPeriods', s.special_periods)
      from public.settings s where s.id = 1)
  );
end;
$$;

revoke all on function public.sheet_export(text, text) from public;
grant execute on function public.sheet_export(text, text) to anon;

-- Adres arkusza dla przycisku „Otwórz Arkusz Google” w aplikacji – tylko dla personelu.
create or replace function public.sheet_url()
returns text
language sql
stable
security definer
set search_path = ''
as $$ select a.url from public.sheet_access a where public.is_staff() $$;
revoke all on function public.sheet_url() from public, anon;
grant execute on function public.sheet_url() to authenticated;

-- Nowy kod: widać go tylko teraz, w wyniku tego zapytania.
with nowy as materialized (
  select replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '') as kod
), zapis as (
  insert into public.sheet_access (id, code_hash)
  select 1, encode(sha256(convert_to(kod, 'UTF8')), 'hex') from nowy
  on conflict (id) do update set code_hash = excluded.code_hash, created_at = now()
)
select kod as "KOD_DO_ARKUSZA" from nowy;
