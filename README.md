# 🐾 Psotelgracja – aplikacja hotelu dla psów

Aplikacja do obsługi hotelu dla psów: rezerwacje 11 boksów (w tym rezerwowy w łazience), klienci i ich psy, przyjazdy i odbiory, wpłaty, cennik.
Na tym etapie działa **jako aplikacja webowa (PWA)** otwierana w przeglądarce telefonu i dodawana do ekranu głównego.
Kod jest napisany w Expo (React Native), więc później można z niego zbudować aplikację na Androida/iPhone'a bez przepisywania.

## Jak korzystać na telefonie

1. Otwórz adres aplikacji (GitHub Pages, np. `https://kamilpiech1991.github.io/doghotel.app/`).
2. Dodaj do ekranu głównego:
   - **Android (Chrome):** menu ⋮ → *Dodaj do ekranu głównego* / *Zainstaluj aplikację*.
   - **iPhone (Safari):** przycisk *Udostępnij* → *Do ekranu początkowego*.
3. Uruchamiaj aplikację z ikony 🐾 – działa wtedy na pełnym ekranie, jak zwykła aplikacja.

Dane są zapisywane w **bazie Supabase** – wspólne dla wszystkich telefonów personelu, zmiany z innych urządzeń
pojawiają się automatycznie. Każda osoba loguje się swoim e-mailem i hasłem.

> Jeśli baza nie jest skonfigurowana (brak zmiennych `SUPABASE_URL` / `SUPABASE_KEY`), aplikacja działa w **trybie
> lokalnym**: dane zostają tylko w przeglądarce tego telefonu. Po podłączeniu bazy w **Ustawieniach** pojawi się przycisk
> **„Prześlij dane z tego telefonu do bazy”**.

## Podłączenie bazy Supabase (jednorazowo, ok. 15 minut)

📄 **Szczegółowa instrukcja krok po kroku: [docs/instrukcja-supabase.md](docs/instrukcja-supabase.md)** (także: przeglądanie starych danych, kopie zapasowe, nowi pracownicy).

1. **Projekt:** wejdź na [supabase.com](https://supabase.com) → *New project*. Region: **Central EU (Frankfurt)**
   (dane klientów zostają w UE). Zapisz hasło do bazy w bezpiecznym miejscu.
2. **Tabele:** w projekcie otwórz *SQL Editor* → *New query*, wklej całą zawartość pliku
   [`supabase/migrations/20261116000000_init.sql`](supabase/migrations/20261116000000_init.sql) i kliknij *Run*.
3. **Personel:** w tym samym SQL Editorze dodaj adresy e-mail osób, które mogą korzystać z aplikacji:
   ```sql
   insert into public.staff (email) values ('twoj@email.pl'), ('pracownik@email.pl');
   ```
   (małymi literami). Tylko te osoby zobaczą dane – nawet jeśli ktoś inny założy konto.
4. **Konta:** *Authentication → Users → Add user → Create new user*: e-mail + hasło, zaznacz *Auto Confirm User*.
   Zalecane: *Authentication → Sign In / Providers* → wyłącz *Allow new users to sign up*
   (konta zakłada tylko właściciel).
5. **Klucze:** *Project Settings → API Keys* – skopiuj **Project URL** i klucz **publishable** (lub *anon*).
   Ten klucz może być jawny – dostęp do danych chronią reguły w bazie (RLS + lista personelu).
6. **GitHub:** repozytorium → *Settings → Secrets and variables → Actions → zakładka Variables → New repository variable*:
   - `SUPABASE_URL` = Project URL
   - `SUPABASE_KEY` = klucz publishable / anon

   Następnie *Actions → Testy i publikacja na GitHub Pages → Run workflow* (albo dowolny push na `main`).

Co pilnuje baza (niezależnie od telefonu, z którego ktoś zapisuje):
- od potwierdzenia odbioru boks jest od razu wolny (w bazie po uruchomieniu `supabase/autor-i-zdjecia.sql`),
- boks nie może być zajęty dwa razy w tym samym czasie (z czasem na sprzątanie w obie strony) – gdy dwie osoby
  rezerwują ten sam boks jednocześnie, druga dostaje komunikat „Boks jest zajęty”;
- psy w rezerwacji muszą należeć do tego klienta;
- nie da się usunąć klienta ani psa, który ma historię pobytów;
- wpłaty są dopisywane bez ryzyka nadpisania przez drugą osobę.

Kopia zapasowa: Supabase w planie darmowym nie robi kopii do pobrania – co jakiś czas użyj
**Ustawienia → Pobierz kopię zapasową**. Uwaga: darmowy projekt jest usypiany po tygodniu bez żadnego użycia
(budzi się z panelu Supabase).

### Kopia w Notion (od razu po zapisie)

📄 **[docs/instrukcja-notion.md](docs/instrukcja-notion.md)**: bazy Psy i Pobyty w Notion uzupełniają się po każdym zapisie w aplikacji.
Wyzwalacze i kolejka z [`supabase/notion.sql`](supabase/notion.sql) wywołują funkcję [`supabase/functions/notion`](supabase/functions/notion/index.ts);
awaria Notion nie blokuje zapisu pobytu, a wysłanie jest ponawiane co 5 minut.

### Inna możliwość: kopia w Arkuszu Google (co godzinę)

📄 **[docs/instrukcja-arkusz-google.md](docs/instrukcja-arkusz-google.md)**: arkusz z zakładkami Klienci, Psy i Pobyty oraz dzienne pliki
z kopią na Dysku. Skrypt [`google-arkusz/psotelgracja.gs`](google-arkusz/psotelgracja.gs) czyta dane przez funkcję
`sheet_export` z [`supabase/arkusz-google.sql`](supabase/arkusz-google.sql); jego kod daje dostęp tylko do odczytu.

### Powiadomienia push (codziennie o 8:00)

📄 **[docs/instrukcja-powiadomienia.md](docs/instrukcja-powiadomienia.md)**: funkcja [`supabase/functions/powiadomienia`](supabase/functions/powiadomienia/index.ts)
i harmonogram [`supabase/powiadomienia.sql`](supabase/powiadomienia.sql). Bez nich aplikacja pokazuje powiadomienia dopiero po otwarciu.

## Funkcje

Telefon i komputer mają osobne układy (granica: 1000 px szerokości). Projekt dla osób 65+: tekst min. ok. 16 px, przyciski min. 48 px,
strzałka „Wróć” w lewym górnym rogu każdego widoku poza startowym.

**Telefon**
- **Start:** dzwonek z liczbą dzisiejszych przyjazdów i odjazdów, zajętość boksów, lista na dziś i cztery duże kafelki.
  Na dole, pod kciukiem: Start, „Dodaj głosem”, Kalendarz.
- **Poproś o opinię:** kod QR do pokazania klientowi, otwiera stronę wystawiania opinii w Google (`src/ui/ReviewQr.tsx`).
- **Dodaj głosem:** „Luna od piątku do niedzieli”. Zrozumiany pobyt zapisuje się od razu i można go cofnąć jednym przyciskiem;
  przy niejasności aplikacja pyta. Działa w Chrome (Android) i Safari (iPhone). Rozumienie zdania: `src/lib/voice.ts`.
- **Kalendarz:** tydzień (boks × dzień) albo miesiąc. **Klienci i psy** (stąd też **Dawne pobyty**), **Ustawienia**.

**Komputer** (bez dodawania głosem)
- **Kalendarz:** 2 tygodnie albo miesiąc, panel boczny z pobytem i nowym pobytem; kliknięcie pustego pola wybiera boks i dzień.
- **Cała baza:** klienci, psy i pobyty jak w arkuszu, wyszukiwanie, filtry, karta klienta, Excel, link do Arkusza Google.
- **Raport:** automatyczne podsumowanie miesiąca; pobyt liczy się w miesiącu odbioru psa.

**Wspólne**
- **Nowy pobyt:** pole psa wyszukuje w bazie od pierwszej litery. Karmienie, leki i informacje od właściciela są przy każdym pobycie
  (zapis w `bookings.notes`, `src/lib/care.ts` – bez zmian w bazie).
- **Nowy pies bez kartoteki:** wystarczy imię, pobyt od razu trafia do kalendarza, a o brakujących danych przypomina widok powiadomień
  (`src/lib/incomplete.ts`).
- **Cena:** liczy się sama z cennika, a w pobycie można wpisać własną; drugi pies tego samego właściciela w jednym boksie ma 50% rabatu.
- **Rabat:** pole „Rabat” przy pobycie, w procentach albo w złotych; liczy się od ceny z cennika albo własnej.
- **Zmiana boksu w trakcie pobytu:** „Zmień boks” w szczegółach pobytu. Baza zapamiętuje boks pierwotny. Obie funkcje wymagają uruchomienia [`supabase/boks-i-rabat.sql`](supabase/boks-i-rabat.sql) (po `autor-i-zdjecia.sql`).
- **Kto dodał pobyt i zdjęcia psów:** działają po uruchomieniu [`supabase/autor-i-zdjecia.sql`](supabase/autor-i-zdjecia.sql) ([instrukcja](docs/instrukcja-autor-i-zdjecia.md)). Autora wpisuje baza; zdjęcia nie wchodzą do kopii zapasowej.
- **Powiadomienia:** dzwonek kołysze się, gdy są nowe; na telefonie usuwa się je przesunięciem palca w bok (tylko na tym urządzeniu i na dany dzień, pobyt zostaje); push na telefon i komputer.

### Zasady do zatwierdzenia z hotelem

Doba = rozpoczęte 24 h od przyjazdu z 2 godzinami na odbiór bez dopłaty; doba zaczynająca się w święto ustawowe (także w Wigilię): +50%
(`src/lib/pricing.ts`, `src/lib/holidays.ts`) – zgodnie z cennikiem hotelu.

Do zatwierdzenia: −50% na mniejszego z dwóch psów, brak reguły dla 3+ psów, 60 min na sprzątanie. Cennik hotelu ma też zasady,
których aplikacja nie liczy: opieka indywidualna, dwa psy w osobnych boksach, pobyt do 4 godzin.

## Dla programisty

Wymagany Node.js 20+.

```bash
npm install
npm run web          # podgląd w przeglądarce (http://localhost:8081)
npm test             # testy logiki, wyceny i schematu bazy (PostgreSQL w pamięci – PGlite)
npm run typecheck
npm run build:web    # statyczna strona do katalogu dist/
```

Struktura:

```
app/                 ekrany (expo-router, każdy plik = adres URL)
  (tabs)/            Start (na komputerze kalendarz), Kalendarz, Klienci, Dawne pobyty, Ustawienia
  opinia             kod QR do opinii w Google
  baza, raport       widoki tylko na komputer
  pobyt/             nowy pobyt, szczegóły, edycja
  klient/            nowy klient, karta klienta
src/lib/             logika bez interfejsu (daty, dostępność boksów, wycena, dane) + testy
src/screens/         większe ekrany współdzielone przez kilka adresów
src/ui/              komponenty, kolory, okna dialogowe
src/store.tsx        stan aplikacji: tryb bazy (Supabase) albo lokalny, logowanie, odświeżanie na żywo
src/backend/         klient Supabase i tłumaczenie wierszy bazy na model aplikacji
supabase/migrations/ schemat bazy: tabele, reguły (triggery), RLS, funkcje
supabase/functions/  funkcje: powiadomienia push i kopia w Notion
google-arkusz/       skrypt kopii w Arkuszu Google (Apps Script)
supabase/__tests__/  testy schematu na prawdziwym PostgreSQL (PGlite)
scripts/             uzupełnienie strony o dane PWA po buildzie
```

### Publikacja

Workflow `.github/workflows/deploy.yml` przy każdym pushu na `main` uruchamia testy, buduje stronę i publikuje ją
na GitHub Pages. Jednorazowo trzeba włączyć: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

## Kolejne etapy

1. Własne stawki w wybranych okresach, przypomnienia SMS, raport na telefonie.
2. Aplikacja na Androida/iPhone'a z tego samego kodu (EAS Build).
