# Kto dodał pobyt, zdjęcia psów i zwalnianie boksu – włączenie w Supabase

Robi się to raz, najlepiej na komputerze, i trwa około 2 minut. Danych hotelu nie zmienia. Jeśli skrypt był już uruchomiony
w starszej wersji, uruchom go jeszcze raz – niczego nie zepsuje.

1. Otwórz [supabase/autor-i-zdjecia.sql](../supabase/autor-i-zdjecia.sql) i kliknij **Copy raw file** (ikona kopiowania nad treścią).
2. Wejdź na [supabase.com](https://supabase.com) do projektu hotelu i z menu po lewej wybierz **SQL Editor**, a potem **New query**.
3. Wklej treść i kliknij **Run**. Gdy pojawi się pytanie o potwierdzenie, zgódź się. Na dole powinno być „Success”.
4. Odśwież aplikację.

**Kto dodał pobyt:** widać to w szczegółach pobytu, na komputerze w **Cała baza → Pobyty** i w pliku Excel. Każda osoba musi
logować się na **własne konto**. Pobyty zapisane przed włączeniem nie mają autora, bo baza wtedy tego nie notowała.

**Zwalnianie boksu:** po kliknięciu **Potwierdź odbiór** boks jest od razu wolny, także gdy pies wyjechał wcześniej niż planowano.

**Zdjęcie psa:** **Klienci i psy** → klient → przy psie **Dodaj zdjęcie**. Telefon zapyta, czy zrobić zdjęcie, czy wybrać je z galerii.
Zdjęcia widzi tylko zalogowany personel. Nie wchodzą do pliku kopii zapasowej, ale po jej przywróceniu zostają w bazie.
