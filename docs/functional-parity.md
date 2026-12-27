# Macierz zgodności funkcjonalnej: Obsidian 7.1.0 i Spotify desktop

Źródła: kod Obsidiana, statyczna analiza paczek klienta (`Apps/xpui`) i testy na atrapie Spotify.
**Żadna pozycja nie została jeszcze potwierdzona na prawdziwym koncie.** Zrzuty ekranu z audytu nie były dostępne.

Status: **K** kompletne w kodzie · **C** częściowe · **B** brakuje · **N** niedostępne przez istniejące interfejsy lub niezbadane · **F** natywny ekran Spotify jako zapas · **N!** wymaga naprawy lub ustalenia.
Dowód: **T** test automatyczny na atrapie · **S** tylko kod.

## Playlisty
| Funkcja | Status | Dowód | Uwagi |
|---|---|---|---|
| Przynależność utworu, dodawanie i usuwanie z wielu | K | T | |
| Nazwa i opis | K | T | |
| Okładka: wybór, upuszczenie, kadr, wysłanie | K | T | Spotify nie podaje postępu w procentach, widać tylko etapy |
| Przywrócenie automatycznej okładki (= usunięcie własnej) | K | S | |
| Publiczna/prywatna, widoczność na profilu | K | S | dwa osobne przełączniki, stan czytany ze Spotify |
| Zaproszenie, lista współtwórców, rola, usuwanie | K | T | zmiany innych ról Spotify nie udostępnia |
| Opuszczenie cudzej wspólnej playlisty jako współtwórca | C | S | działa „usuń z biblioteki”, bez osobnej akcji |
| Kto dodał utwór | K | S | kolumna „Dodane przez”, domyślnie wyłączona, bez awatara |
| Wykluczenie z profilu gustu | K | S | menu i oznaczenie w nagłówku |
| Foldery: zmiana nazwy, przenoszenie | C | S | przenieść można tylko do niepustego folderu |
| Kolejność przeciąganiem, sortowanie, filtry, kolumny | K | S/T | zmiana kolejności kolumn bez testu w przeglądarce |
| Rekomendowane utwory pod playlistą | C | S | „Ulepsz” z własnej logiki, natywne rekomendacje nie |
| Ulepszone tasowanie (Smart Shuffle) | K | T | |
| Opisy z linkami | C | S | linki są zamieniane na zwykły tekst |
| Zgłoszenie playlisty, kod Spotify, osadzenie | B | S | dostępne po przełączeniu na natywny widok (F) |

## Albumy
| Funkcja | Status | Dowód | Uwagi |
|---|---|---|---|
| Lista, płyty, odtwarzanie, zapis, pobieranie | K | T/S | |
| Więcej od wykonawcy, prawa autorskie | K | S | |
| Inne wydania, „zamów przed premierą”, merch | B | S | natywny widok (F) |

## Wykonawcy
| Funkcja | Status | Dowód | Uwagi |
|---|---|---|---|
| Popularne, dyskografia, podobni, biografia, obserwowanie | K | S | |
| Wybór spośród wielu wykonawców | K | T | |
| Koncerty, merch, „wybór artysty” | B | S | natywny widok (F) |

## Biblioteka
| Funkcja | Status | Dowód | Uwagi |
|---|---|---|---|
| Filtry, sortowanie, szukanie, foldery, przypięcie w Spotify | K | S | przypięcia i kolekcje Obsidiana są lokalne i tak opisane |
| Nowa playlista, wspólna playlista, folder | K | S | |
| Blend: link zaproszenia | K | S | link od Spotify; przyjęcie i playlista po stronie Spotify, strona Blend jako zapas (F) |
| Jam z menu tworzenia | B | S | |
| Playlisty generowane (np. AI) zależne od konta | N | S | nie zbadane |

## Polubione utwory
| Funkcja | Status | Dowód | Uwagi |
|---|---|---|---|
| Lista, odtwarzanie, usuwanie, pobieranie | K | T/S | |
| Okładka w kolorze motywu | K | T | nagłówek strony; miniatury w bibliotece bez zmian |
| Licznik (Spotify 684, Obsidian 683) | N! | S | patrz niżej |
| Filtry nastroju i gatunku | B | S | natywny widok (F) |

## Odtwarzacz
| Funkcja | Status | Dowód | Uwagi |
|---|---|---|---|
| Play, poprzedni, następny, przewijanie, tasowanie, powtarzanie, głośność | K | T | |
| Polubienie, playlisty, klikalni wykonawcy | K | T | |
| Teksty, wideo, miniodtwarzacz, pełny ekran, wyłącznik czasowy | K | T/S | |
| Crossfade, normalizacja, jakość | C | S | tylko to, co klient wystawia w ustawieniach |

## Kolejka
| Funkcja | Status | Dowód | Uwagi |
|---|---|---|---|
| Podgląd, dodawanie, usuwanie, czyszczenie, kolejność | K | T | zależnie od możliwości klienta |
| Ostatnio odtwarzane | K | S | |

## Wyszukiwanie
| Funkcja | Status | Dowód | Uwagi |
|---|---|---|---|
| Utwory, albumy, wykonawcy, playlisty, historia | K | T/S | |
| Podcasty, odcinki, audiobooki, profile, gatunki | C | S | strona „Przeglądaj” jest, nie wszystkie rodzaje wyników |

## Spotify Connect
| Funkcja | Status | Dowód | Uwagi |
|---|---|---|---|
| Lista urządzeń, przeniesienie odtwarzania, stan | K | T | |
| Jam / sesja grupowa | B | S | przyciski Spotify są ukryte przez panele Obsidiana; do zbadania |

## Funkcje społecznościowe
| Funkcja | Status | Dowód | Uwagi |
|---|---|---|---|
| Aktywność znajomych, powiadomienia, profil, sesja prywatna | K | S | |
| Współtworzenie, zaproszenia, Blend | K | T/S | |
| Obserwowanie użytkowników, wiadomości | C | S | niezweryfikowane |

## Menu kontekstowe
| Funkcja | Status | Dowód | Uwagi |
|---|---|---|---|
| Wspólny system, podmenu, skróty z rejestru | K | T | |
| Twórcy utworu, radio, udostępnianie, kopiowanie linku | K | S | |
| „Nie interesuje mnie”, blokowanie wykonawcy, zgłoszenie | B | S | |

## Ustawienia
| Funkcja | Status | Dowód | Uwagi |
|---|---|---|---|
| Ustawienia Obsidiana, Theme Studio, skróty | K | T | |
| Preferencje Spotify w Obsidianie + pełna strona Spotify | K | S | strona Spotify dostępna z menu konta (F) |

## Górny pasek
| Funkcja | Status | Dowód | Uwagi |
|---|---|---|---|
| Brak nakładania, miejsce na przyciski okna, menu przepełnienia | K | T | 800–3840 px przy 100–200 %, emulacja; przenoszenie między monitorami i maksymalizacja tylko na prawdziwym oknie |
| Wskaźnik pobierania | K | T | |

## Licznik Polubionych (nierozstrzygnięte)
Obsidian pokazuje liczbę wierszy zwróconych przez `LibraryAPI.getTracks` i żadnego nie odrzuca (każdy ma adres `spotify:`).
Klient ma osobno `totalLength` i `unfilteredTotalLength`. Różnica o 1 może więc wynikać z pozycji liczonej, ale niezwracanej
(np. niedostępnej) albo z nieodświeżonej listy. Bez pomiaru na prawdziwym koncie nie da się tego rozstrzygnąć, dlatego licznika nie zmieniano.
