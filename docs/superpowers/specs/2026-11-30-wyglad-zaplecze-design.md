# Nowy wygląd aplikacji: wariant „Zaplecze”

## Po co

Aplikacja wygląda generycznie i staro: blado-niebieskie tło z granatem i zielenią, identyczne białe karty,
markiza w paski na każdej stronie i karcie, zdjęcia ze stocku. Ma wyglądać jak nowoczesne narzędzie do
prowadzenia sklepu, w którym widać prawdziwy produkt. Panel sklepu (WordPress, PrestaShop, Magento) ma być
potrzebny tylko awaryjnie, więc aplikacja musi wyglądać i działać jak główne miejsce pracy sprzedawcy.

Właściciel wybrał wariant B „Zaplecze” z trzech szkiców, z krojem **Instrument Sans w pełnej szerokości**
(bez zwężania; zwężony wyglądał kanciasto). Animacje będą osobnym, późniejszym etapem.

Wzór: [strona-glowna.html](wyglad-zaplecze/strona-glowna.html) i [aplikacja.html](wyglad-zaplecze/aplikacja.html)
(otwórz w przeglądarce; działają w jasnym i ciemnym trybie i na wąskim ekranie). Dane w szkicach (Ola, zamówienia,
kwoty) są przykładowe.

## Cele

- Spokojny, precyzyjny wygląd: grafit i biel, kolor tylko na statusy, dane i jeden akcent marki.
- Produkt na pierwszym planie: strona główna pokazuje aplikację i telefon, nie zdjęcia ze stocku.
- Aplikacja jak narzędzie: stałe menu sklepu, pulpit odpowiadający na „co dziś?”, tabele z liniami zamiast kart.
- Te same zasady na telefonie, w przeglądarce, w jasnym i ciemnym trybie.

## Czego nie robimy

- Wymyślonych liczb klientów, logotypów i opinii; przekreślonych cen, liczników promocji, gwiazdek.
- Ludzi ze stocku, udawanego czatu z AI, ciemnego tła tylko dlatego, że jest modne.
- Markizy: znika całkiem, znakiem jest logo ShopBuilder.
- Zmian w działaniu aplikacji przy okazji zmian wyglądu (poza nowym układem nawigacji w etapie 2).

## Język wizualny

### Kolory

Nazwy to tokeny z [constants/theme.ts](../../../mobile/src/constants/theme.ts). Pary tekst/tło mają kontrast
co najmniej 4,5:1 w obu trybach.

| Token | Jasny | Ciemny | Do czego |
|---|---|---|---|
| `background` | `#FFFFFF` | `#0F0F11` | tło stron |
| `surface` | `#FFFFFF` | `#0F0F11` | pola i okna; od tła dzieli je linia |
| `surfaceMuted` | `#F6F6F4` | `#18181B` | boczne menu, wyróżnione pasy, nieaktywne znaczniki |
| `text` | `#17171A` | `#EDEDEF` | tekst |
| `textSecondary` | `#62636B` | `#A1A1AA` | opisy, etykiety, daty |
| `border` | `#E6E6E1` | `#26262B` | linie podziału |
| `borderStrong` | `#D6D6D0` | `#34343A` | ramki pól i przycisków drugorzędnych |
| `primary` / `onPrimary` | `#17171A` / `#FFFFFF` | `#EDEDEF` / `#0F0F11` | główne przyciski (grafit) |
| `primaryMuted` | `#EFEFEC` | `#1F1F23` | zaznaczenie (wybrana opcja, aktywna zakładka) |
| `accent` / `onAccent` | `#FFCC00` / `#17171A` | `#FFCC00` / `#17171A` | znak marki, nowe zamówienie, dziś na wykresie |
| `accentMuted` | `#FFFAE6` | `#201C10` | wiersz lub uwaga wymagająca działania |
| `success` / `successMuted` | `#15803D` / `#ECF8F1` | `#4ADE80` / `#10271A` | działa, opłacone, aktywne |
| `warning` / `warningMuted` | `#B45309` / `#FCF4EB` | `#FBBF24` / `#33220F` | w toku, mało w magazynie |
| `danger` / `dangerMuted` / `onDanger` | `#B91C1C` / `#FCEEEE` / `#FFFFFF` | `#F87171` / `#301314` / `#0F0F11` | błąd, brak, anulowane |
| `chart` | `#3B3B41` | `#C9C9CF` | słupki wykresu |

Paragon (`receipt`, `receiptInk`, `receiptMuted`) zostaje papierowo-biały w obu trybach, z tuszem `#17171A`.

### Kroje

- **Instrument Sans** (400, 500, 600, 700; pełna szerokość) do wszystkiego. Nagłówki 600 z lekko ujemnym
  odstępem liter, tekst 400.
- **Spline Sans Mono** (400; 600 na tytule i sumie paragonu) tylko dla numerów zamówień, adresów sklepów,
  godzin i zapisu na paragonie.
- Kwoty w tabelach i liczby w pasku sprzedaży cyframi równej szerokości (`fontVariant: ['tabular-nums']`).
- Linki w tekście podkreślone, w kolorze tekstu.

### Kształty i ruch

- Zaokrąglenia mniejsze niż dziś: znaczniki 6, przyciski i pola 10, panele i okna 14 (`Radius`).
- Treść dzielona liniami (`border`), nie kartami w kartach. Cień tylko pod pływającymi elementami (menu, okno).
- Najechanie myszą zmienia przezroczystość, nic się nie powiększa. Animacje poza tym dopiero w etapie 8.
- Cele dotyku co najmniej 44 px; `prefers-reduced-motion` szanowane jak dziś.

### Znak marki

Marka to **ShopBuilder**. Logo właściciela (`images/logo_jasne.png`, `images/logo_ciemne.png`): koszyk z literami „SB”
i słowo „ShopBuilder”, granat `#00133A` i żółty `#FFCC00`; na ciemnym tle granat zmienia się w biel. Dopisek „powered
by DCODE.expert” jest celowy: pełne logo stoi w stopce i na panelu logowania. W nagłówkach, gdzie logo ma 32 px i
dopisek byłby nieczytelny, logo jest bez niego, a na wąskim ekranie aplikacji sam koszyk. Granat jest tylko w logo,
interfejs zostaje grafitowy. Zastępuje znak paragonu ze szkicu i markizę, która znika ze wszystkich stron i kart.

Nazwa „ShopBuilder” zastąpiła „Sklepownię” wszędzie, gdzie ją widać: aplikacja i jej nazwa na telefonie, tytuły
stron, e-maile i faktury (`PLATFORM_NAME`), nazwy naszych wtyczek w panelach sklepów. Pod starą nazwą zostają
identyfikatory zapisane w działających sklepach (moduły i klucze `sklepownia_*`, przewoźnik `sklepowniapickup`,
klucz API „Sklepownia”, po którym ponowne łączenie znajduje poprzedni) oraz domena `sklepownia.pl` do czasu
decyzji o nowej.

## Etapy

Każdy etap ma osobny plan w `docs/superpowers/plans/` i kończy się działającą aplikacją. Każde zadanie w planie
to jeden commit właściciela.

1. **Fundament**: paleta, kroje, skala tekstu, kontrolki (`ui/`), znaczniki statusów, znak marki, usunięcie
   markizy. Cała aplikacja zmienia wygląd naraz, bez zmian układu ekranów.
2. **Szkielet aplikacji**: na szerokim ekranie stałe boczne menu sklepu (przełącznik sklepów z nazwą i statusem,
   Pulpit, Zamówienia z licznikiem nowych, Produkty, Klienci, Rabaty, Sprzedaż, Zespół, Ustawienia; na dole Pomoc,
   cichy link „Panel WordPressa” i konto). Na telefonie sekcje sklepu w dolnym pasku albo na liście pod pulpitem.
   Znikają ekrany z przyciskiem „wstecz” i podwójnym tytułem.
3. **Pulpit sklepu**: powitanie z datą i jednym zdaniem o tym, co czeka; pasek sprzedaży (dziś, 7 i 30 dni ze
   zmianą); wykres z dzisiejszym słupkiem w kolorze `accent`; „Do zrobienia” z paskiem postępu i jednym
   wyróżnionym krokiem; ostatnie zamówienia; kończące się produkty; oś zdarzeń „Ostatnio w sklepie”.
   Tylko dane, które API już daje; brakujące trafią do planu tego etapu jako zadania backendu.
4. **Listy**: zamówienia jako tabela ze znacznikami statusu i czasem względnym („12 min temu”), nowe
   zamówienia podświetlone; lista sklepów jako wiersze (system, nazwa, adres, status, dzisiejsza sprzedaż);
   produkty i klienci w tym samym stylu.
5. **Formularze i ustawienia**: etykieta po lewej, pole po prawej na szerokim ekranie, sekcje oddzielone liniami,
   „Panel WordPressa” jako cichy link.
6. **Strony publiczne**: strona główna według szkicu (nagłówek z obrazem aplikacji i telefonu, linia faktów,
   zegar 0:00→1:45 z zapisem kroków, kafelki funkcji, systemy, tabela planów, pytania, przyklejony przycisk
   „Załóż sklep” na telefonie), cennik, „Jak to działa”, kontakt, logowanie i rejestracja.
7. **Znaki marki poza aplikacją**: ikona aplikacji, `favicon`, `apple-touch-icon`, `og.png`, ekran startowy,
   kolor powiadomień (`app.json`, `lib/push.ts`), strona `/docs/` w backendzie (kroje i kolory) i szablony
   e-maili (kolory, logo).
8. **Animacje**: po uzgodnieniu z właścicielem, jeden moment ruchu na stronę.

## Ograniczenia

- Expo SDK 58, iOS, Android i przeglądarka (z renderowaniem po stronie serwera). Kolory w przeglądarce idą
  przez zmienne CSS (`WebColors`), więc każdy nowy token musi istnieć w obu trybach.
- Kroje z pakietów `@expo-google-fonts/*` (licencja OFL), wczytywane jak dziś przez `useFonts`.
- Przed oddaniem zadania: `npx expo lint`, `npx tsc --noEmit`, `npx jest --maxWorkers=2` i zrzuty ekranów
  w jasnym i ciemnym trybie, na szerokim i wąskim ekranie.
- Bez zmian w CORS backendu; bez gołego `prettier` w `mobile/`.

## Decyzje wykonawcy (do sprawdzenia przez właściciela)

- Wartości kolorów pochodzą ze szkicu B; tła statusów sukcesu i ostrzeżenia rozjaśniłem, żeby tekst miał
  kontrast 4,5:1.
- Wariant przycisku `accent` (żółty) znika: w szkicu żółty jest tylko akcentem marki i statusów, a główne
  przyciski są grafitowe.
- Przyciski przestają się powiększać przy najechaniu (spokojniejszy wygląd); zmienia się tylko przezroczystość.
- Rozmiary tekstu na telefonie zostają przy 16 px dla treści (szkic na komputerze ma 15 px).
- `accent` to żółty z logo (`#FFCC00`, tło `#FFFAE6` / `#201C10`), nie `#FFB800` ze szkicu.
- Logo w aplikacji to obrazy PNG wycięte z pliku właściciela (nie wektor): bez pakietu do SVG i bez ręcznego
  przerysowywania liter. Gdy powstanie wersja wektorowa logo, wystarczy podmienić pliki w `assets/images/logo/`.
- Etap 2: na telefonie sekcje sklepu są w dolnym pasku jak w szkicu (Pulpit, Zamówienia, Produkty, Więcej), nie na
  liście pod pulpitem. Boczne menu od 1024 px szerokości okna, jak w szkicu.
- Etap 2: z karty sprzedaży na pulpicie zniknęły przyciski do sekcji („Zobacz sprzedaż”, „Zamówienia”, „Produkty”,
  „Klienci”, „Kody rabatowe”); prowadzi do nich menu. Liczby zostały.
- Etap 2: bez wyszukiwarki („Szukaj”, Ctrl K) i dzwonka ze szkicu: nie ma ich w tym etapie ani w API.
- Etap 2: między sekcjami na telefonie jedna zastępuje drugą, więc „wstecz” zawsze kończy na pulpicie sklepu.
- Etap 3: zmiana „dziś” (względem wczoraj) i „7 dni” (względem poprzednich 7 dni) liczona w aplikacji z dziennej
  sprzedaży (`daily`); API podaje porównanie tylko dla 30 dni. Na wąskim ekranie sam procent, całe zdanie w etykiecie
  dla czytnika ekranu. Kwoty w pasku bez groszy, jak w szkicu.
- Etap 3: poniżej 360 px szerokości okna trzy liczby paska sprzedaży stoją jedna pod drugą (w trzech kolumnach kwoty
  by się nie mieściły).
- Etap 3: „Otwórz sklep” jest w powitaniu, więc zniknął z karty stanu sklepu pod spodem; jej teksty mówią „powyżej”
  zamiast „poniżej”. Czerwona karta „Sklep nie działa” stoi zaraz pod powitaniem, nad sprzedażą.
- Etap 3: dzisiejszy słupek w kolorze `accent` także na wykresie ekranu Sprzedaż (ten sam komponent).
- Etap 3: bieżący krok „Do zrobienia” w ramce na tle `surfaceMuted`, jak w szkicu, a jego odcinek paska w `accent`;
  zrobione kroki ciemne zamiast zielonych. „Ukryj” to cichy link przy tytule.
- Etap 3: ostatnie zamówienia bez kolumny „Płatność” ze szkicu: API nie podaje, jak klient zapłacił.
