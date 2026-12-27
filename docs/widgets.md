# Widgety Home i przynależność do playlist (7.1.0)

## Jak widget zajmuje miejsce
- Układ wybiera CSS (container queries na treści karty). Odtwarzacz ma pięć wariantów: micro, compact, standard, expanded, vertical.
- Listy i siatki (`src/dashboard/fit.ts`) pokazują tylko pozycje, które mieszczą się w całości; „Pokaż wszystkie” otwiera resztę.
  Ustawienie „Gdy nie wszystko się mieści”: dopasuj (domyślnie), przewijanie, karuzela.
- „Liczba pozycji” 0 = automatycznie (pobierane do 96). Zapisane wcześniej liczby nadal obowiązują jako górny limit.
- Najmniejszy rozmiar: 2 kolumny × 1 wiersz (wykresy, teksty i wideo: 2 wiersze).

## Przynależność do playlist (`src/playlists/membership.ts`)
- Przy starcie nie są czytane żadne playlisty. Widoczne utwory: jedno zbiorcze `CurationAPI.isCurated`, plus `LibraryAPI.contains` dla zapisanych.
- Panel playlist: `CurationAPI.getCurationContexts`; zawartość czytana tylko dla playlist, na których jest utwór, i przed zmianą.
- Bez `CurationAPI`: status Polubionych, reszta „nieznana” (nigdy „brak”); playlisty czytane dopiero po otwarciu panelu.
- Trwały indeks biblioteki nie powstał: natywne API go zastępuje.

## Pomiary (atrapa: 200 playlist po 200–300 utworów, opóźnienie 60 ms)
`node tests/harness/bench-membership.mjs`, wyniki w `benchmarks/7.0.4/`.

| | przed | po |
|---|---|---|
| zapytania przy starcie widoku | 206 | 8 |
| dane z playlist (JSON atrapy) | 18,9 MB | 141 kB |
| zapytania po otwarciu panelu | 201 | 2 |
| czas skryptów / sterta | 275 ms / 8 MB | 227 ms / 7 MB |

## Niesprawdzone na prawdziwym kliencie
Sygnatury `CurationAPI` i kształt zdarzenia `operation_complete` pochodzą ze statycznej analizy paczki klienta 1.3.14.

## Testy
`node tests/harness/sweep.mjs` (każdy widget w 10 rozmiarach; `W=2200` szerokie okno), grupa `widgets` w `npm run test:ui`.

## Stan po testach z 2026-12-27

- Układ: moduły stoją tam, gdzie zostały upuszczone; kolizja odrzuca upuszczenie; „Uporządkuj” w pasku edycji upakowuje na żądanie.
- Karty: format (auto, kwadrat, poziomy, kompakt) niezależny od rozmiaru; limit 0 pobiera do 96 pozycji.
- Menu i panele: ten sam przycisk otwiera i zamyka; nawigacja zamyka menu i okna dialogowe.
- Prawdziwy klient: sprawdzone CurationAPI (dodanie i usunięcie na playliście testowej), ładowanie rekomendacji, górny pasek w skalach 100–200%.
- Niesprawdzone na prawdziwym kliencie: płynność przeciągania, wiele monitorów, benchmark requestów, CPU, RAM i transferu przed/po, przełączanie menu i nowy edytor paska.

