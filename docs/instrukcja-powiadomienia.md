# Instrukcja: codzienne powiadomienia

Po wykonaniu tych kroków telefony i komputery personelu **codziennie o 8:00** pokażą, które psy dziś przyjeżdżają i wyjeżdżają,
także przy zamkniętej aplikacji.

Czas: ok. 10 minut, jednorazowo, najlepiej na komputerze. Potrzebne jest konto Supabase, na którym działa baza.

## Krok 1. Dodaj funkcję wysyłającą

1. Otwórz [supabase/functions/powiadomienia/index.ts](../supabase/functions/powiadomienia/index.ts) i kliknij **Copy raw file**.
2. Wejdź do swojego projektu w **supabase.com** → **Edge Functions** → **Deploy a new function** → **Via Editor**.
3. Skasuj przykładowy kod i wklej skopiowany.
4. W polu z nazwą wpisz dokładnie: `powiadomienia` (małymi literami). Kliknij **Deploy function**.
5. Otwórz tę funkcję, przejdź do jej ustawień (**Details** lub **Settings**), wyłącz **Verify JWT** i zapisz.
   Funkcja sama sprawdza, kto ją wywołuje.

## Krok 2. Włącz harmonogram

1. Otwórz [supabase/powiadomienia.sql](../supabase/powiadomienia.sql) i kliknij **Copy raw file**.
2. W Supabase: **SQL Editor** → **New query**, wklej całość, kliknij **Run**. Przy pytaniu o potwierdzenie wybierz **Run this query**.
3. Na dole pojawi się napis „Gotowe”. Danych hotelu skrypt nie zmienia.

### Powiadomienia o zmianach w pobycie

Uruchom tak samo [supabase/powiadomienia-zmiany.sql](../supabase/powiadomienia-zmiany.sql). Od tej chwili każda zmiana terminu, godziny, boksu, psów, karmienia,
uwag lub ceny, a także potwierdzenie przyjazdu i odbioru albo odwołanie pobytu, od razu pojawi się na wszystkich telefonach. Sama wpłata nie wysyła powiadomienia.

## Krok 3. Włącz powiadomienia na każdym urządzeniu

**iPhone:** najpierw dodaj aplikację do ekranu początkowego (Safari → Udostępnij → Do ekranu początkowego) i otwórz ją z ikony.
Na Androidzie i komputerze użyj Chrome.

Na telefonie aplikacja sama poprosi o włączenie po zalogowaniu (najwyżej raz dziennie): dotknij **Włącz powiadomienia**, potem **Zezwól**.
Na komputerze, albo gdy prośba zniknęła:

1. Zaloguj się i otwórz **Ustawienia** (na pozostałych kontach: **Moje konto**).
2. Kliknij **Włącz powiadomienia** i wybierz **Zezwól**.
3. Kliknij **Wyślij próbne powiadomienie**. Powinno pojawić się po kilku sekundach.

## Gdy coś nie działa

- **Aplikacja pisze, że powiadomienia pojawiają się dopiero po otwarciu:** kroki 1 i 2 nie są skończone. Sprawdź nazwę funkcji
  i wyłączone „Verify JWT”, potem otwórz aplikację ponownie.
- **„Powiadomienia są zablokowane”:** w ustawieniach przeglądarki zezwól tej stronie na powiadomienia.
- **Rano nic nie przyszło:** gdy danego dnia nikt nie przyjeżdża ani nie wyjeżdża, powiadomienia nie ma. Sprawdź też,
  czy projekt Supabase nie jest uśpiony.
- **Chcę to wyłączyć wszędzie:** w SQL Editor uruchom `select cron.unschedule('psotelgracja-powiadomienia');`
