# Dodawanie pobytu głosem

Aplikacja nagrywa jedno zdanie (np. „Felek od piątku do niedzieli”), zamienia je na tekst i zapisuje pobyt.
Nagranie idzie przez funkcję `glos` w Supabase do usługi Groq (model Whisper). Razem z nim wysyłane są imiona psów, żeby dobrze je zapisać.
Aplikacja nie przechowuje nagrań. Bez klucza działa stary sposób: dyktowanie wbudowane w przeglądarkę.

## 1. Klucz Groq (darmowy plan)

1. Otwórz <https://console.groq.com/keys> i zaloguj się, np. kontem Google.
2. Kliknij **Create API Key**, nazwij go `Psotelgracja` i skopiuj. To hasło: nie wysyłaj go nikomu i nie wklejaj do kodu.
3. Zalecane: w ustawieniach **Data Controls** włącz **Zero Data Retention**, wtedy Groq nie zachowuje nagrań.

Darmowy plan ma dzienny limit nagrań (w styczniu 2027: 100 dziennie i 10 na minutę).

## 2. Supabase

1. **Edge Functions → Deploy a new function → Via Editor**, nazwa `glos`, treść z
   [`supabase/functions/glos/index.ts`](../supabase/functions/glos/index.ts). Wyłącz **Verify JWT** (funkcja sama sprawdza, czy to ktoś z obsługi).
2. **Edge Functions → Secrets**: dodaj `GROQ_API_KEY` i wklej klucz.

Potem zamknij i otwórz aplikację. Przy pierwszym nagraniu telefon zapyta o zgodę na mikrofon.
