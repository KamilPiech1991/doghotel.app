-- Psotelgracja – kopia psów i pobytów w Notion, od razu po każdym zapisie w aplikacji.
-- Wymaga wcześniejszego uruchomienia autor-i-zdjecia.sql i boks-i-rabat.sql.
-- Najpierw wgraj funkcję „notion” (supabase/functions/notion/index.ts) i dodaj jej sekret NOTION_TOKEN, potem:
-- Supabase: SQL Editor → New query → wklej całość → Run. Skrypt można uruchomić ponownie; danych hotelu nie zmienia.
-- Na koniec wskaż bazy w Notion (numery „data source”):
--   update public.notion_config set psy = '…', pobyty = '…'; select public.notion_wyslij_wszystko();

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create table if not exists public.notion_config (
  id int primary key default 1 check (id = 1),
  psy text,
  pobyty text,
  klucz text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  zajete_do timestamptz,
  ostatnio_ok timestamptz,
  blad text
);
insert into public.notion_config (id) values (1) on conflict (id) do nothing;

-- Lista „co jeszcze wysłać”: gdy Notion chwilowo nie działa, nic nie ginie, tylko czeka na kolejną próbę.
create table if not exists public.notion_sync (
  rodzaj text not null check (rodzaj in ('pies', 'pobyt')),
  id text not null,
  strona text,
  wersja bigint not null default 1,
  brudny boolean not null default true,
  usuniety boolean not null default false,
  proby int not null default 0,
  kolejna timestamptz,
  blad text,
  primary key (rodzaj, id)
);

-- Do tabel nie ma dostępu nikt z internetu.
alter table public.notion_config enable row level security;
alter table public.notion_sync enable row level security;
revoke all on public.notion_config, public.notion_sync from public, anon, authenticated;

create or replace function public.notion_oznacz(p_rodzaj text, p_ids text[], p_usuniety boolean default false) returns void
language sql security definer set search_path = ''
as $$
  insert into public.notion_sync as s (rodzaj, id, usuniety)
  select p_rodzaj, x, p_usuniety from unnest(p_ids) x order by x
  on conflict (rodzaj, id) do update set usuniety = excluded.usuniety, brudny = true, wersja = s.wersja + 1, proby = 0, kolejna = null
$$;

create or replace function public.notion_wywolaj() returns void
language plpgsql security definer set search_path = ''
as $$
declare k text;
begin
  select c.klucz into k from public.notion_config c where c.id = 1 and c.psy is not null and c.pobyty is not null;
  if k is null then return; end if;
  perform net.http_post(
    url := 'https://boxxjxabrbfqngmnnhyb.supabase.co/functions/v1/notion',
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-klucz', k),
    timeout_milliseconds := 10000
  );
end $$;

-- Wyzwalacz. Kłopot z kopią nigdy nie może zablokować zapisu pobytu, dlatego błędy są tylko odnotowywane.
create or replace function public.notion_zmiana() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_id text := case when tg_op = 'DELETE' then old.id else new.id end;
begin
  begin
    if tg_table_name = 'bookings' then
      perform public.notion_oznacz('pobyt', array[v_id], tg_op = 'DELETE');
    elsif tg_table_name = 'dogs' then
      perform public.notion_oznacz('pies', array[v_id], tg_op = 'DELETE');
      if tg_op = 'UPDATE' then
        perform public.notion_oznacz('pobyt', array(select b.id from public.bookings b where v_id = any (b.dog_ids)));
      end if;
    else
      perform public.notion_oznacz('pies', array(select d.id from public.dogs d where d.owner_id = v_id));
      perform public.notion_oznacz('pobyt', array(select b.id from public.bookings b where b.owner_id = v_id));
    end if;
    -- jedno wywołanie na cały zapis, nawet gdy zmienia się wiele wierszy
    if coalesce(current_setting('psotelgracja.notion', true), '') <> '1' then
      perform set_config('psotelgracja.notion', '1', true);
      perform public.notion_wywolaj();
    end if;
  exception when others then
    raise warning 'Kopia w Notion: %', sqlerrm;
  end;
  return null;
end $$;

drop trigger if exists bookings_notion on public.bookings;
create trigger bookings_notion after insert or update or delete on public.bookings for each row execute function public.notion_zmiana();
drop trigger if exists dogs_notion on public.dogs;
create trigger dogs_notion after insert or update or delete on public.dogs for each row execute function public.notion_zmiana();
drop trigger if exists owners_notion on public.owners;
create trigger owners_notion after update on public.owners for each row execute function public.notion_zmiana();

-- ---------- tylko dla funkcji wysyłającej ----------
-- Naraz działa jedno wysyłanie, dzięki temu nic nie zapisze się w Notion podwójnie.
create or replace function public.notion_start(p_klucz text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare c public.notion_config;
begin
  if not exists (select 1 from public.notion_config x where x.id = 1 and x.klucz = p_klucz) then return '{"stan":"brak uprawnień"}'; end if;
  update public.notion_config x set zajete_do = now() + interval '3 minutes'
  where x.id = 1 and (x.zajete_do is null or x.zajete_do < now()) returning * into c;
  if not found then return '{"stan":"zajęte"}'; end if;
  return jsonb_build_object('stan', 'ok', 'psy', c.psy, 'pobyty', c.pobyty);
end $$;

-- Najpierw psy, potem pobyty (pobyt wskazuje kartę psa), na końcu usunięte. W paczce jest zawsze jeden rodzaj.
create or replace function public.notion_paczka(p_ile int default 20) returns jsonb
language sql stable security definer set search_path = ''
as $$
  with czeka as (
    select * from public.notion_sync x where x.brudny and (x.kolejna is null or x.kolejna <= now())
  ), pierwszy as (
    select x.usuniety, x.rodzaj from czeka x order by x.usuniety, x.rodzaj limit 1
  ), s as (
    select x.* from czeka x join pierwszy using (usuniety, rodzaj) order by x.id limit p_ile
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'rodzaj', s.rodzaj, 'id', s.id, 'wersja', s.wersja, 'strona', s.strona, 'usuniety', s.usuniety,
    'dane', case s.rodzaj
      when 'pies' then (
        select jsonb_build_object('imie', d.name, 'wlasciciel', o.name, 'telefon', o.phone, 'wielkosc', d.size, 'rasa', d.breed, 'waga', d.weight, 'uwagi', d.notes)
        from public.dogs d join public.owners o on o.id = d.owner_id where d.id = s.id)
      else (
        select jsonb_build_object(
          'psy', (select coalesce(jsonb_agg(jsonb_build_object('imie', d.name, 'strona', n.strona) order by i.nr), '[]')
                  from unnest(b.dog_ids) with ordinality i(id, nr) join public.dogs d on d.id = i.id
                  left join public.notion_sync n on n.rodzaj = 'pies' and n.id = d.id),
          'od', to_char(b.arrival at time zone 'Europe/Warsaw', 'YYYY-MM-DD"T"HH24:MI:SS'),
          'do', to_char(b.departure at time zone 'Europe/Warsaw', 'YYYY-MM-DD"T"HH24:MI:SS'),
          'odebrano', to_char(b.picked_up_at at time zone 'Europe/Warsaw', 'YYYY-MM-DD"T"HH24:MI:SS'),
          'boks', b.kennel, 'boks_pierwotny', b.original_kennel, 'rabat', b.discount, 'status', b.status, 'cena', b.total, 'wplacono', b.paid,
          'wlasciciel', o.name, 'telefon', o.phone, 'uwagi', b.notes, 'dodane_przez', b.created_by)
        from public.bookings b join public.owners o on o.id = b.owner_id where b.id = s.id)
    end) order by s.id), '[]')
  from s
$$;

create or replace function public.notion_zapisane(p_rodzaj text, p_id text, p_wersja bigint, p_strona text, p_blad text default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare poprzednia text;
begin
  if p_blad is not null then
    update public.notion_sync s set proby = s.proby + 1, blad = left(p_blad, 500),
      kolejna = now() + make_interval(mins => least(power(2, least(s.proby, 9))::int, 360))
    where s.rodzaj = p_rodzaj and s.id = p_id and s.wersja = p_wersja;
    return;
  end if;
  delete from public.notion_sync s where s.rodzaj = p_rodzaj and s.id = p_id and s.wersja = p_wersja and s.usuniety;
  if found then return; end if;
  select s.strona into poprzednia from public.notion_sync s where s.rodzaj = p_rodzaj and s.id = p_id;
  -- zmiana zapisana w trakcie wysyłania ma nowszą wersję i pójdzie jeszcze raz
  update public.notion_sync s set strona = p_strona, brudny = (s.wersja <> p_wersja), proby = 0, blad = null, kolejna = null
  where s.rodzaj = p_rodzaj and s.id = p_id;
  if p_rodzaj = 'pies' and p_strona is distinct from poprzednia then
    perform public.notion_oznacz('pobyt', array(select b.id from public.bookings b where p_id = any (b.dog_ids)));
  end if;
end $$;

-- Zwraca true, gdy w trakcie wysyłania doszło coś nowego i trzeba działać dalej.
create or replace function public.notion_koniec(p_blad text default null, p_przerwij boolean default false) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  update public.notion_config c set zajete_do = now() + interval '3 minutes', blad = left(p_blad, 500),
    ostatnio_ok = case when p_blad is null then now() else c.ostatnio_ok end where c.id = 1;
  if p_blad is null and not p_przerwij
     and exists (select 1 from public.notion_sync s where s.brudny and (s.kolejna is null or s.kolejna <= now())) then return true; end if;
  update public.notion_config c set zajete_do = null where c.id = 1;
  return false;
end $$;

-- Co 5 minut: ponowienie tego, co się nie udało.
create or replace function public.notion_ponow() returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.notion_sync s where s.brudny and (s.kolejna is null or s.kolejna <= now())) then
    perform public.notion_wywolaj();
  end if;
end $$;

create or replace function public.notion_wyslij_wszystko() returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.notion_oznacz('pies', array(select d.id from public.dogs d));
  perform public.notion_oznacz('pobyt', array(select b.id from public.bookings b));
  perform public.notion_wywolaj();
end $$;

revoke all on function public.notion_oznacz(text, text[], boolean), public.notion_wywolaj(), public.notion_zmiana(), public.notion_start(text),
  public.notion_paczka(int), public.notion_zapisane(text, text, bigint, text, text), public.notion_koniec(text, boolean),
  public.notion_ponow(), public.notion_wyslij_wszystko() from public, anon, authenticated;
grant execute on function public.notion_start(text), public.notion_paczka(int),
  public.notion_zapisane(text, text, bigint, text, text), public.notion_koniec(text, boolean) to service_role;

select cron.schedule('psotelgracja-notion', '*/5 * * * *', 'select public.notion_ponow()');
notify pgrst, 'reload schema';
