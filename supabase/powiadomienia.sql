-- Psotelgracja – codzienne powiadomienia o przyjazdach i odjazdach (8:00 czasu polskiego).
-- Najpierw wgraj funkcję „powiadomienia” (supabase/functions/powiadomienia/index.ts), potem:
-- Supabase: SQL Editor → New query → wklej całość → Run. Skrypt można uruchomić ponownie; danych hotelu nie zmienia.

create extension if not exists pg_cron;
create extension if not exists pg_net;

create table if not exists public.push_config (
  id int primary key default 1 check (id = 1),
  public_key text,
  private_key text,
  cron_key text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  last_day date
);
insert into public.push_config (id) values (1) on conflict (id) do nothing;

create table if not exists public.push_subscriptions (
  endpoint text primary key check (endpoint ~ '^https://'),
  p256dh text not null,
  auth text not null,
  email text not null,
  created_at timestamptz not null default now()
);

-- Do tabel nie ma dostępu nikt z internetu; aplikacja korzysta tylko z funkcji poniżej.
alter table public.push_config enable row level security;
alter table public.push_subscriptions enable row level security;
revoke all on public.push_config, public.push_subscriptions from public, anon, authenticated;

-- ---------- dla zalogowanego personelu ----------
create or replace function public.push_staff_email() returns text
language sql stable security definer set search_path = ''
as $$ select lower(auth.jwt() ->> 'email') where public.is_staff() $$;

create or replace function public.push_save(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_staff() then raise exception 'Brak uprawnień.' using errcode = '42501'; end if;
  insert into public.push_subscriptions (endpoint, p256dh, auth, email)
  values (p_endpoint, p_p256dh, p_auth, public.push_staff_email())
  on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, email = excluded.email;
end $$;

create or replace function public.push_remove(p_endpoint text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_staff() then raise exception 'Brak uprawnień.' using errcode = '42501'; end if;
  delete from public.push_subscriptions s where s.endpoint = p_endpoint;
end $$;

-- ---------- tylko dla funkcji wysyłającej ----------
create or replace function public.push_config_get() returns jsonb
language sql stable security definer set search_path = ''
as $$ select to_jsonb(c) from public.push_config c where c.id = 1 $$;

-- Klucze powstają raz; przy dwóch jednoczesnych próbach wygrywa pierwsza.
create or replace function public.push_config_keys(p_public text, p_private text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  update public.push_config set public_key = p_public, private_key = p_private where id = 1 and public_key is null;
  return public.push_config_get();
end $$;

-- Tylko urządzenia osób, które nadal są na liście personelu.
create or replace function public.push_list(p_email text default null) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]')
  from public.push_subscriptions s
  where exists (select 1 from public.staff x where x.email = s.email) and (p_email is null or s.email = p_email)
$$;

create or replace function public.push_forget(p_endpoint text) returns void
language sql security definer set search_path = ''
as $$ delete from public.push_subscriptions s where s.endpoint = p_endpoint $$;

-- Przyjazdy i odjazdy dnia, tak samo jak na ekranie Start (src/lib/booking.ts → arrivalsOn, departuresOn).
create or replace function public.push_day(p_day date default null) returns jsonb
language sql stable security definer set search_path = ''
as $$
  with d as (select coalesce(p_day, (now() at time zone 'Europe/Warsaw')::date) as day),
  b as (
    select x.*, x.arrival at time zone 'Europe/Warsaw' as a, x.departure at time zone 'Europe/Warsaw' as o,
      (select jsonb_agg(coalesce(g.name, '(usunięty pies)') order by i.n)
       from unnest(x.dog_ids) with ordinality i(id, n) left join public.dogs g on g.id = i.id) as psy
    from public.bookings x
  ),
  e as (
    select 1 as kolejnosc, b.a as czas, b.id, 'przyjazd' as rodzaj, b.psy, b.kennel from b, d
    where b.status = 'reserved' and b.a::date = d.day
    union all
    select 2, b.o, b.id, 'odjazd', b.psy, b.kennel from b, d
    where b.o::date = d.day and (b.status = 'checked_in' or (b.status = 'reserved' and b.a::date <> d.day))
  )
  select jsonb_build_object('dzien', (select day from d), 'zdarzenia', coalesce(
    (select jsonb_agg(jsonb_build_object('id', e.id, 'rodzaj', e.rodzaj, 'psy', e.psy, 'boks', e.kennel, 'godzina', to_char(e.czas, 'HH24:MI')) order by e.kolejnosc, e.czas, e.id) from e), '[]'))
$$;

-- Harmonogram działa co 15 minut, ale wysyła raz dziennie: o 8:00 (albo później rano, gdy baza była uśpiona).
create or replace function public.push_tick(p_now timestamptz default now()) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  local_now timestamp := p_now at time zone 'Europe/Warsaw';
  k text;
begin
  if extract(hour from local_now) not between 8 and 11 then return false; end if;
  update public.push_config set last_day = local_now::date
  where id = 1 and last_day is distinct from local_now::date
  returning cron_key into k;
  if k is null then return false; end if;
  perform net.http_post(
    url := 'https://boxxjxabrbfqngmnnhyb.supabase.co/functions/v1/powiadomienia',
    body := '{"akcja":"dzien"}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-klucz', k),
    timeout_milliseconds := 30000
  );
  return true;
end $$;

revoke all on function public.push_staff_email(), public.push_save(text, text, text), public.push_remove(text) from public, anon;
grant execute on function public.push_staff_email(), public.push_save(text, text, text), public.push_remove(text) to authenticated;
revoke all on function public.push_config_get(), public.push_config_keys(text, text), public.push_list(text), public.push_forget(text), public.push_day(date), public.push_tick(timestamptz) from public, anon, authenticated;
grant execute on function public.push_config_get(), public.push_config_keys(text, text), public.push_list(text), public.push_forget(text), public.push_day(date) to service_role;

select cron.schedule('psotelgracja-powiadomienia', '*/15 * * * *', 'select public.push_tick()');
select 'Gotowe. Włącz teraz powiadomienia w aplikacji: Ustawienia → Włącz powiadomienia.' as wynik;
