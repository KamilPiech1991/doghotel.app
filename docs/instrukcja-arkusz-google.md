# Instrukcja: automatyczna kopia w Arkuszu Google

Po wykonaniu tych kroków wszystkie psy, klienci i pobyty z aplikacji same pojawią się w Arkuszu Google
i będą odświeżane **co godzinę**. Raz dziennie na Dysku zapisze się też plik z kopią zapasową.

Czas: ok. 10–15 minut, jednorazowo. Potrzebny jest **komputer** (w aplikacji Arkusze na telefonie nie ma menu „Rozszerzenia”).

> Dane płyną tylko w jedną stronę: **z aplikacji do arkusza**. Poprawki rób w aplikacji. To, co wpiszesz w arkuszu
> w zakładkach Klienci, Psy i Pobyty, zniknie przy najbliższym odświeżeniu.

## Krok 1. Pobierz kod z Supabase

1. Otwórz [supabase/arkusz-google.sql](../supabase/arkusz-google.sql) i kliknij **Copy raw file** (ikona kopiowania nad treścią).
2. Wejdź do swojego projektu w **supabase.com** → **SQL Editor** → **New query**.
3. Wklej całość i kliknij **Run**. Jeśli pojawi się pytanie o potwierdzenie, wybierz **Run this query**.
   Skrypt nie zmienia danych hotelu.
4. Na dole pojawi się tabelka **KOD_DO_ARKUSZA** z jednym długim kodem. Skopiuj go i zostaw tę kartę otwartą.
   Kod widać tylko teraz.

> Kod pozwala wyłącznie **czytać** dane. Nie wysyłaj go na czacie ani w mailu.

## Krok 2. Wklej skrypt do arkusza

1. Otwórz arkusz na Dysku Google: **Psotel Gracja → 2027 → Psotel Gracja – psy i pobyty**.
2. Wybierz w menu **Rozszerzenia → Apps Script**. Otworzy się nowa karta.
3. Skasuj wszystko, co jest w oknie z kodem.
4. Otwórz [google-arkusz/psotelgracja.gs](../google-arkusz/psotelgracja.gs), kliknij **Copy raw file** i wklej do tego okna.
5. Kliknij ikonę **dyskietki** (Zapisz) i zamknij kartę Apps Script.

## Krok 3. Włącz kopię

1. W karcie z arkuszem **odśwież stronę** (F5). Po kilku sekundach obok „Pomoc” pojawi się menu **Psotelgracja**.
2. Wybierz **Psotelgracja → Włącz automatyczną kopię**.
3. Za pierwszym razem Google poprosi o zgodę:
   - wybierz swoje konto Google,
   - przy napisie „Google nie zweryfikował tej aplikacji” kliknij **Zaawansowane**, a potem **Otwórz: …**
     (to Twój własny skrypt, dlatego Google go nie zna),
   - zaznacz wszystkie zgody i kliknij **Zezwól**. Dostęp do Dysku jest potrzebny do zapisywania kopii dziennych.
4. Jeśli okienko na kod się nie pojawiło, wybierz jeszcze raz **Psotelgracja → Włącz automatyczną kopię**.
5. Wklej kod z kroku 1 i kliknij **OK**. Po chwili zobaczysz „Gotowe” i liczbę klientów, psów i pobytów.

## Co będzie w arkuszu

| Zakładka | Zawartość |
|---|---|
| **Klienci** | telefon, psy, liczba pobytów, suma, wpłaty, ile zostało do zapłaty |
| **Psy** | właściciel, wielkość, waga, rasa, uwagi, ostatni pobyt |
| **Pobyty** | przyjazd, odbiór, boks, status, cena i wpłaty, karmienie, leki i informacje od właściciela; najnowsze na górze, także anulowane |
| **Informacje** | kiedy ostatnio odświeżono i link do kopii dziennych |

Menu **Psotelgracja → Odśwież teraz** pobiera dane od razu, bez czekania na pełną godzinę.

## Kopie dzienne

W folderze **2027 → Kopie zapasowe** codziennie przybywa plik, np. `psotelgracja-kopia-2027-01-15.json`.
Zostaje 60 najnowszych, starsze trafiają do kosza. Żeby wrócić do kopii: pobierz plik i w aplikacji wybierz
**Ustawienia → Przywróć z pliku**. Uwaga: przywrócenie zastępuje wszystkie obecne dane.

## Gdy coś nie działa

- **Google przysłał e-mail o nieudanym uruchomieniu:** zajrzyj do zakładki **Informacje**, jest tam powód.
- **„Baza nie odpowiada”:** wejdź do Supabase i, jeśli projekt jest uśpiony, kliknij **Restore project**.
- **„Kod jest nieprawidłowy”:** powtórz krok 1 (powstanie nowy kod, stary przestanie działać), a potem krok 3.
- **Chcę to wyłączyć:** **Psotelgracja → Wyłącz automatyczną kopię**, a w Supabase uruchom `delete from public.sheet_access;`.

## Kto widzi dane

Arkusz jest prywatny, dopóki go nie udostępnisz. Są w nim telefony klientów, więc udostępniaj go tylko konkretnym osobom
(nie „każdemu, kto ma link”). Do samego oglądania wystarczy rola **Wyświetlający**. Kto ma prawo edycji, może też zajrzeć do skryptu.
