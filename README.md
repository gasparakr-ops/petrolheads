# Petrolheads – rodzinny dziennik napraw

Aplikacja internetowa do prowadzenia historii napraw i serwisów samochodów, wspólna dla całej rodziny.
Działa w telefonie (Android, iPhone) i na komputerze z Windows 7 lub nowszym, w przeglądarce
(na Windows 7: Chrome 109 albo Firefox 115 ESR). Można ją „zainstalować” jak zwykłą aplikację.

## Co potrafi

- historia napraw każdego pojazdu (data, przebieg, co było zrobione, uwagi),
- po wejściu w pojazd pyta o aktualny przebieg i ostrzega, gdy zbliża się serwis
  (domyślnie 1500 km / 10 motogodzin przed terminem),
- przypomnienia o serwisie według przebiegu albo daty oraz o OC i badaniu technicznym (30 dni wcześniej),
- lista „Do zrobienia” z kolorami statusów (pilne, do kupienia, do montażu…),
- kolor szczegółów w aplikacji = kolor pojazdu,
- synchronizacja przez internet między wszystkimi telefonami i komputerami,
  działa też bez internetu (zmiany wyślą się same, gdy połączenie wróci),
- terminy można dodać do kalendarza w telefonie (plik .ics z alarmem tydzień wcześniej).

## Gdzie są dane

To repozytorium zawiera tylko **kod** aplikacji (jest publiczne, żeby działało przez GitHub Pages).
Dane dziennika leżą w pliku `dane.json` w osobnym, **prywatnym** repozytorium
(domyślnie `gasparakr-ops/petrolheads-dane`). Aplikacja czyta je i zapisuje przez GitHub API,
używając klucza dostępu (fine-grained personal access token) wpisanego raz na każdym urządzeniu.
Każda zmiana to osobny commit w repozytorium z danymi – widać, kto i kiedy coś zmienił,
i zawsze można wrócić do starszej wersji.

## Konfiguracja (raz)

1. **Prywatne repozytorium na dane** – utwórz repozytorium `petrolheads-dane` (Private)
   i wgraj do niego plik `dane.json`.
2. **Klucz dostępu** – <https://github.com/settings/personal-access-tokens/new>
   - Token name: np. `petrolheads-rodzina`
   - Expiration: najdłużej, jak się da (albo „No expiration”)
   - Repository access: *Only select repositories* → `petrolheads-dane`
   - Permissions → Repository permissions → **Contents: Read and write**
   - Generate token i skopiuj go (zaczyna się od `github_pat_`).
3. **GitHub Pages** – w tym repozytorium: Settings → Pages → Source: *Deploy from a branch*,
   Branch: `main`, folder `/ (root)`. Aplikacja będzie pod adresem
   `https://gasparakr-ops.github.io/petrolheads/`.

## Na telefonie / komputerze rodziców

1. Otwórz adres aplikacji.
2. Wpisz swoje imię (np. „Mama”) i klucz dostępu → **Połącz**.
3. Dodaj do ekranu głównego:
   - Android (Chrome): menu ⋮ → „Zainstaluj aplikację” / „Dodaj do ekranu głównego”,
   - iPhone (Safari): Udostępnij → „Do ekranu początkowego”,
   - Windows (Chrome/Edge): ikona instalacji na pasku adresu.

Klucz daje dostęp tylko do repozytorium z danymi. Jeśli telefon zginie, wystarczy usunąć klucz
na GitHubie i wygenerować nowy.

## Dla programisty

Czysty HTML/CSS/JS bez budowania i bez zależności. Tryb testowy bez GitHuba:
`index.html?test=ścieżka/do/dane.json` – „serwer” udawany w localStorage przeglądarki.
