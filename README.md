# Petrolheads – dziennik napraw

**Otwórz aplikację: <https://gasparakr-ops.github.io/petrolheads/>**

Aplikacja internetowa do prowadzenia historii napraw, przeglądów i terminów pojazdów: dla majsterkowiczów,
rodzin i małych warsztatów. Działa w telefonie (Android, iPhone) i na komputerze z Windows 7 lub nowszym,
w przeglądarce (na Windows 7: Chrome 109 albo Firefox 115 ESR). Można ją zainstalować jak zwykłą aplikację.

## Co potrafi

- historia napraw każdego pojazdu (data, przebieg, co było zrobione, uwagi) i lista „Do zrobienia”,
- przypomnienia o serwisie według przebiegu albo daty oraz o OC i badaniu technicznym,
- prywatne konta z hasłem i dwie role: **serwis** (wszystkie pojazdy, osoby i role) oraz zwykły użytkownik
  (tylko swoje pojazdy),
- łączenie dowolnej liczby urządzeń jednorazowym kodem QR albo linkiem i osobnym hasłem kodu,
- dodawanie pojazdu przez zeskanowanie dowodu rejestracyjnego; odczyt odbywa się tylko na urządzeniu,
  a imię, nazwisko, PESEL i adres są od razu odrzucane,
- telefon i e-mail wpisane raz na koncie, wspólne dla wszystkich pojazdów tej osoby; SMS-y i e-maile o terminach
  wysyła i włącza tylko serwis,
- praca bez internetu: zmiany wyślą się same, gdy połączenie wróci,
- kopia do pliku oraz, po włączeniu, co tydzień e-mail z całym dziennikiem w Excelu i krótkim podsumowaniem,
- terminy do kalendarza (.ics), aktualizacja jednym przyciskiem.

## Gdzie są dane

To repozytorium zawiera tylko **kod** aplikacji. Dziennik może być zapisany w dwóch miejscach:

- **tylko na urządzeniu** – tak działa „Załóż nowy dziennik”; dane nie wychodzą do internetu,
- **w osobnym, prywatnym repozytorium GitHuba** (plik `dane.json`) – wtedy ten sam dziennik widać na wielu
  urządzeniach. Każda zmiana to osobny commit, więc zawsze można wrócić do starszej wersji.

Kont i ról wewnątrz jednego dziennika pilnuje aplikacja, a nie serwer. To dobre rozwiązanie dla osób, które
sobie ufają. Kto ma klucz do repozytorium i wiedzę techniczną, może zobaczyć cały dziennik. Osobne dzienniki
są od siebie naprawdę oddzielone, bo mają osobne repozytoria i klucze.

## Nowy dziennik wspólny dla kilku urządzeń

1. Utwórz na GitHubie **prywatne** repozytorium na dane, np. `moj-dziennik`, z dowolnym plikiem (choćby README).
2. Utwórz klucz: <https://github.com/settings/personal-access-tokens/new>
   - Repository access: *Only select repositories* → tylko to repozytorium,
   - Permissions → Repository permissions → **Contents: Read and write**.
3. W aplikacji: **Zaloguj się** → wpisz repozytorium i klucz → załóż pierwsze konto (dostaje rolę serwis).
4. Kolejne urządzenia i osoby dodawaj już kodem: **Konto** → „Dodaj moje urządzenie” albo **Osoby** → „Zaproś osobę”.

Zgubiony telefon odłącz na liście urządzeń i dodatkowo usuń klucz na GitHubie, bo był zapisany na tym telefonie.

## Instalacja na telefonie i komputerze

- Android (Chrome): menu ⋮ → „Zainstaluj aplikację”,
- iPhone (Safari): Udostępnij → „Do ekranu początkowego”,
- Windows (Chrome, Edge): ikona instalacji na pasku adresu.

## Dla programisty

Czysty HTML, CSS i JavaScript bez budowania. Biblioteki innych autorów (odczyt i rysowanie kodów, czcionki)
i ich licencje są w pliku [LICENCJE.txt](LICENCJE.txt).
Tryb testowy bez GitHuba: `index.html?test=ścieżka/do/dane.json` – „serwer” udawany w pamięci przeglądarki.
