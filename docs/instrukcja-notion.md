# Kopia psów i pobytów w Notion

Po każdym zapisie w aplikacji (nowy pobyt, potwierdzenie odbioru, wpłata, zmiana danych psa lub klienta) ten sam wpis
pojawia się w Notion, zwykle po kilku–kilkunastu sekundach. Gdy Notion chwilowo nie działa, pobyt i tak zapisuje się w aplikacji,
a kopia jest ponawiana co 5 minut.

Dane idą tylko w jedną stronę: **poprawki rób w aplikacji**. Zmiany wpisane w Notion zostaną nadpisane przy następnym zapisie.

## 1. Bazy w Notion

Na jednej prywatnej stronie potrzebne są dwie bazy. Nazwy kolumn muszą być dokładnie takie:

- **Psy:** Imię (tytuł), Właściciel (tekst), Telefon (telefon), Wielkość (wybór), Rasa, Waga, Uwagi (tekst),
  Do uzupełnienia (pole wyboru), Nr w aplikacji (tekst).
- **Pobyty:** Pies (tytuł), Termin (data), Boks, Boks pierwotny (liczby), Status (wybór), Rabat (tekst), Cena, Wpłacono, Do zapłaty (liczby), Właściciel (tekst),
  Telefon (telefon), Karmienie, Leki, Informacje od właściciela (tekst), Odebrano (data), Dodane przez (tekst),
  Karta psa (relacja do bazy Psy), Nr w aplikacji (tekst).

Kolumny „Nr w aplikacji” nie zmieniaj ani nie usuwaj: po niej wpisy są rozpoznawane. Kolejność kolumn i widoki można zmieniać dowolnie.

## 2. Połączenie w Notion

1. Otwórz <https://app.notion.com/developers/connections> i kliknij **New connection**.
2. Nazwa: `Psotelgracja`. W **Authentication method** wybierz **API token** i kliknij **Create connection**.
3. Zakładka **Content access** → **Edit access** → zaznacz stronę z bazami i zapisz.
4. Zakładka **Configuration** → skopiuj **API token**. To hasło do tej strony: nie wysyłaj go nikomu i nie wklejaj do kodu.

## 3. Supabase

1. **Edge Functions → Deploy a new function → Via Editor**, nazwa `notion`, treść z
   [`supabase/functions/notion/index.ts`](../supabase/functions/notion/index.ts). W ustawieniach funkcji wyłącz **Verify JWT**
   (funkcja sama sprawdza klucz, który zna tylko baza).
2. **Edge Functions → Secrets**: dodaj `NOTION_TOKEN` i wklej token.
3. **SQL Editor**: uruchom całość [`supabase/boks-i-rabat.sql`](../supabase/boks-i-rabat.sql), a potem [`supabase/notion.sql`](../supabase/notion.sql).
4. Wskaż bazy (numer „data source”: w Notion menu bazy → **Manage data sources** → **Copy data source ID**) i wyślij wszystko pierwszy raz:

```sql
update public.notion_config set psy = 'NUMER_BAZY_PSY', pobyty = 'NUMER_BAZY_POBYTY';
select public.notion_wyslij_wszystko();
```

## Gdy coś nie działa

```sql
select ostatnio_ok, blad from public.notion_config;
select rodzaj, id, proby, blad from public.notion_sync where brudny;
```

- **Brak sekretu NOTION_TOKEN** albo **Notion 401**: wpisz token jeszcze raz w Edge Functions → Secrets.
- **Połączenie nie ma dostępu do strony w Notion**: powtórz krok 2.3.
- **Notion 400** z nazwą kolumny: kolumna została usunięta albo ma zmienioną nazwę.

Wyłączenie kopii (aplikacja działa dalej bez zmian): `update public.notion_config set psy = null, pobyty = null;`

## Kto widzi dane

W Notion są imiona i telefony klientów. Strona jest prywatna, dopóki jej nie udostępnisz. Osobom z hotelu najlepiej dać dostęp
przez **Share** jako gościom. W darmowym planie Notion dodanie drugiego członka obszaru roboczego włącza limit 1000 bloków.
