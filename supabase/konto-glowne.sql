-- Psotelgracja – konto główne: tylko ono zmienia ustawienia (cennik, boksy) i wczytuje albo usuwa całą bazę.
-- Uruchom jako ostatni ze skryptów (po boks-i-rabat.sql i notion.sql).
-- Supabase: SQL Editor → New query → wklej całość → Run. Skrypt można uruchomić ponownie; danych hotelu nie zmienia.

alter table public.staff add column if not exists admin boolean not null default false;

-- Dopóki nikogo nie wyznaczono, ustawienia zmienia każda osoba z obsługi, żeby nikt nie odciął się od nich przypadkiem.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.staff s
    where s.email = lower(coalesce(auth.jwt() ->> 'email', ''))
      and (s.admin or not exists (select 1 from public.staff a where a.admin))
  );
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

drop policy if exists staff_update on public.settings;
create policy staff_update on public.settings for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- wczytanie kopii zastępuje całą bazę; reszta funkcji zostaje bez zmian
do $$
begin
  execute replace(pg_get_functiondef('public.replace_all(jsonb)'::regprocedure), 'public.is_staff()', 'public.is_admin()');
end;
$$;

-- Wyznaczenie konta głównego (małymi literami, adres z listy personelu):
--   update public.staff set admin = (email = 'adres@email.pl');
