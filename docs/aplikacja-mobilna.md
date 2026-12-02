# Aplikacja mobilna

Expo SDK 58, React Native 0.88, React 19, Expo Router z typowanymi ścieżkami i React Compilerem.
Jeden kod działa na iOS, Androidzie i w przeglądarce. Kod w [mobile/](../mobile/).

Expo zmienia API między wersjami SDK. Przed użyciem nowego API sprawdź dokumentację dla SDK 58:
https://docs.expo.dev/versions/v58.0.0/. Pakiety instaluj przez `npx expo install <pakiet>`,
żeby dostać wersję zgodną z SDK.

## Struktura

```
mobile/src/
├── app/            ekrany; każdy plik to ścieżka (Expo Router)
├── components/     komponenty współdzielone; ui/ to podstawowe kontrolki
├── constants/      kolory i odstępy (theme), teksty (content, shop-guides, panel-tasks), dane marki (brand), strony publiczne (pages)
├── context/        stan globalny: konto (auth) i powiadomienia (notifications)
├── hooks/          useApiQuery, useTheme, useWindowDimensions, useReducedMotion, usePlans, useFullBleed, usePushPermission
└── lib/            klient API, przechowywanie tokenów, typy, drobne narzędzia
```

Zasada: w `app/` są tylko ekrany. Komponenty, hooki i narzędzia są poza tym katalogiem.

## Ekrany i nawigacja

| Ścieżka | Plik | Kto widzi |
|---|---|---|
| `/` | `app/index.tsx` | Wszyscy. Strona główna z ceną „od” (najtańszy plan), pokazem slajdów, czterema krokami (z wyborem planu), motywami, planami i FAQ. |
| `/about` | `app/about.tsx` | Wszyscy. „Jak to działa”, cała lista funkcji i pytań. |
| `/contact` | `app/contact.tsx` | Wszyscy. Dane kontaktowe i formularz. |
| `/pricing` | `app/pricing.tsx` | Wszyscy. Cennik z planami i przejściem do wyboru planu. |
| `/sign-in`, `/sign-up` | `app/sign-in.tsx`, `app/sign-up.tsx` | Tylko niezalogowani. Parametr `email` (z linku w zaproszeniu) wpisuje adres. Rejestracja zaczyna od wyboru „Zakładam sklep” albo „Dołączam do zespołu” (`purpose`; `?purpose=team` wybiera drugie, tak jak link z zaproszenia i przycisk na stronie głównej). |
| `/reset-password` | `app/reset-password.tsx` | Tylko niezalogowani. „Nie pamiętasz hasła?”: adres (podpowiedziany z logowania), potem kod z e-maila i nowe hasło; po zmianie od razu zalogowany |
| `/verify-email` | `app/verify-email.tsx` | Zalogowani bez potwierdzonego e-maila |
| `/shops` | `app/(tabs)/shops.tsx` | Zalogowani z potwierdzonym e-mailem. Lista sklepów (własnych i obsługiwanych) z zaproszeniami do zespołów nad nią (`Invitations`: „Dołącz”, „Odrzuć”). Konto zespołu bez planu nie widzi propozycji planu: bez sklepów ekran „Czekasz na zaproszenie” (co 15 s sprawdza zaproszenia, „Sprawdź teraz”), a zawsze „Chcę założyć własny sklep”, które zmienia `purpose` na `own_shop`. |
| `/help` | `app/(tabs)/help.tsx` | jw. Porady dotyczące prowadzenia sklepu, z wyborem systemu (na start system pierwszego sklepu). |
| `/account` | `app/(tabs)/account.tsx` | jw. Wizytówka konta (zdjęcie profilowe zmieniane kliknięciem, potwierdzony e-mail, plan, staż), konto w skrócie (sklepy względem limitu, a przy sklepie Magento też względem limitu Magento, plan z następną płatnością, dane do faktury), dane profilu, bezpieczeństwo (zmiana hasła, wylogowanie wszędzie, usunięcie konta), skróty i wylogowanie. |
| `/delete-account` | `app/delete-account.tsx` | jw. Usunięcie konta: co zniknie (własne sklepy z adresami i dostęp ich zespołów, miejsca w cudzych zespołach, plan, dane), co zostanie (płatności), anulowanie planu jako alternatywa; usuwa po wpisaniu hasła i potwierdzeniu. Zablokowane, gdy sklep jest zakładany. |
| `/notifications` | `app/notifications.tsx` | jw. Powiadomienia: stan na tym telefonie (włączenie, przejście do ustawień telefonu po odmowie, a w przeglądarce, Expo Go i symulatorze wyjaśnienie), przełączniki tematów (konto zespołu bez planu nie ma „Plan i płatności”) i lista telefonów, które je dostają. Link w „Na skróty” na koncie. |
| `/shops/new` | `app/shops/new.tsx` | jw. Formularz nowego sklepu (na telefonie jako okno modalne): najpierw system sklepu (WooCommerce, PrestaShop), pod nim motywy tej platformy. Bez planu zamiast formularza „Najpierw wybierz plan”. |
| `/billing` | `app/billing/index.tsx` | jw. Plan i płatności: stan planu, karta, anulowanie i wznowienie, dane do faktury, historia płatności z linkami do faktur (PDF w przeglądarce). |
| `/billing/change` | `app/billing/change.tsx` | jw. Zmiana planu: podgląd dopłaty albo kwoty na saldo, wybór sklepów, które zostają aktywne, potwierdzenie. |
| `/billing/checkout` | `app/billing/checkout.tsx` | jw. Wybór planu, dane do faktury, zgody i przejście do płatności. |
| `/billing/return` | `app/billing/return.tsx` | jw. Powrót ze strony płatności (`?payment=<id>`): czeka na wynik i prowadzi do zakładania sklepu. |
| `/shops/[id]` | `app/shops/[id]/index.tsx` | jw. Pulpit sklepu: w trakcie zakładania, po błędzie i w zawieszonym sklepie nazwa, adres i znaczniki, a przy zakładaniu postęp na paragonie. Działający sklep zaczyna się powitaniem (`components/dashboard/greeting.tsx`: „Dzień dobry, <imię z konta>”, dzisiejsza data i jedno zdanie o tym, co czeka, z linkiem do zamówień; przyciski „Otwórz sklep” i „Dodaj produkt”); czerwona karta „Sklep nie działa” z godziną (gdy API podaje `down_since`; ekran odświeża się wtedy co minutę) stoi zaraz pod nim. Od 1280 px szerokości okna pulpit ma dwie kolumny: po lewej sprzedaż i zamówienia, po prawej (320 px) „Do zrobienia”; węższy ekran ma jedną kolumnę z „Do zrobienia” na górze. Lista startowa to `ShopChecklist`, pasek sprzedaży (`components/dashboard/sales-strip.tsx`: dziś, 7 i 30 dni z kwotą, liczbą zamówień i zmianą względem wczoraj, poprzednich 7 dni — obie liczone z `daily` — i poprzednich 30 dni; na wąskim ekranie sam procent; pod nim wykres `SalesChart` z dzisiejszym słupkiem w kolorze `accent`; „Szczegóły sprzedaży” prowadzi do sekcji), ostatnie zamówienia (`components/dashboard/recent-orders.tsx`: 5 z `recent` w sprzedaży; od 1024 px tabela z numerem, klientem, kwotą, statusem i czasem względnym, wężej lista; nowe na tle `accentMuted` z żółtą krawędzią; wiersz otwiera zamówienie, „Wszystkie zamówienia” sekcję), pod nimi na całą szerokość karta stanu sklepu (ustawienia i panel sklepu nazwany jak na jego platformie), dalej „Ustawienia w skrócie” z kafelkami prowadzącymi do sekcji ustawień i paragon obok, dalej kartę zespołu (`TeamCard`), porady dla platformy sklepu (przycisk przy poradzie otwiera ekran aplikacji albo panel z `admin-access/`; „Panel WordPressa” prowadzi do `/shops/[id]/panel`) i usuwanie. Obsługa (`role: staff`) widzi tylko sklep, sprzedaż, zamówienia i produkty, bez paragonu zakładania, ze znacznikiem „Obsługujesz” i kartą z właścicielem i „Opuść zespół” (`LeaveTeam`); ekran nie pyta wtedy o ustawienia, panel, listę startową ani zespół. Sklep, którego nie ma już na liście (`404`, np. po usunięciu z zespołu), pokazuje wyjaśnienie i „Wróć do listy sklepów” także wtedy, gdy ekran pamięta jego dane. Usunięcie sklepu z zespołem mówi w potwierdzeniu, że zespół straci dostęp. |
| `/shops/[id]/sales` | `app/shops/[id]/sales.tsx` | jw. Sprzedaż działającego sklepu z kopii zamówień: kafelki (dziś, 7 dni, 30 dni ze zmianą względem 30 dni wcześniej), zamówienia do obsłużenia z przejściem do listy („Pokaż do obsłużenia”, filtr nowych albo w realizacji) i do listy „co w panelu” (obsługa ma tylko listę zamówień), przychód dzień po dniu (wykres albo tabela), 10 ostatnich zamówień ze statusem (`OrderRow`, otwiera szczegóły) i „Wszystkie zamówienia”. Gdy trwa odczyt ze sklepu (`refreshing`), co 2,5 s pyta ponownie, a poprzednie liczby są przygaszone. „Odśwież” zleca odczyt od razu. |
| `/shops/[id]/orders` | `app/shops/[id]/orders.tsx` | jw. Zamówienia z 90 dni z kopii: wyszukiwanie po numerze albo imieniu klienta (zapytanie po 0,4 s przerwy w pisaniu), przyciski statusów z liczbą zamówień (`?status=` w linku wybiera status na start), „Pokaż starsze” z tymi samymi filtrami, osobne puste stany dla braku zamówień, filtra i wyszukiwania. Co 2,5 s pyta ponownie, gdy trwa odczyt ze sklepu. |
| `/shops/[id]/orders/[orderId]` | `app/shops/[id]/orders/[orderId].tsx` | jw. Zamówienie odczytane ze sklepu przy otwarciu: status i data, produkty z sumami (rabat tylko, gdy jest), klient z „Napisz e-mail”, „Zadzwoń” i „Zobacz klienta”, uwagi klienta, dostawa z adresem, płatność z danymi do faktury (osobno tylko, gdy różnią się od adresu dostawy). Na górze „Obsługa zamówienia” (`OrderActions`) z przyciskami z `actions`: „Oznacz jako wysłane” rozwija numer przesyłki i przewoźnika (bez przewoźnika w PrestaShop), „Oznacz jako opłacone” i „Anuluj zamówienie” pytają o potwierdzenie; odpowiedź API (zamówienie po zmianie) trafia od razu do pamięci ekranu (`writeQuery`), bez ponownego odczytu sklepu. Numer przesyłki w karcie dostawy. Na dole „Notatki zespołu” (`OrderNotes`): dodawanie, usuwanie przez autora i właściciela. Błąd sklepu (`503`, `404`) z „Spróbuj ponownie”. |
| `/shops/[id]/customers` | `app/shops/[id]/customers.tsx` | jw. Konta klientów czytane ze sklepu przy każdym otwarciu: wyszukiwanie po imieniu, nazwisku i e-mailu (cały e-mail znajduje też kupującego bez konta), „Pokaż więcej”. |
| `/shops/[id]/customers/[customerId]` | `app/shops/[id]/customers/[customerId].tsx` | jw. Karta klienta: dane z „Napisz e-mail”, „Zadzwoń” i „Popraw dane” (`CustomerForm`), adresy, zamówienia, a dla właściciela „Wnioski RODO” (`CustomerRequests`). `customerId` to konto albo `order-<id>`; tu prowadzi „Zobacz klienta” z zamówienia. |
| `/shops/[id]/discounts` | `app/shops/[id]/discounts.tsx` | jw. Kody rabatowe czytane ze sklepu przy każdym otwarciu, ze zniżką, użyciami, terminem i stanem („Działa”, „Wyłączony”, „Zaplanowany”, „Po terminie”, „Wykorzystany”); wyszukiwanie, „Pokaż więcej”, „Dodaj kod”. W menu sklepu jako „Rabaty”. |
| `/shops/[id]/discounts/[discountId]` | `app/shops/[id]/discounts/[discountId].tsx` | jw. Kod: przełącznik (zapisuje od razu), ustawienia (`DiscountForm`) i dla właściciela „Usuń kod” po potwierdzeniu. Kod z warunkami z panelu (`advanced`) ma zamiast formularza wyjaśnienie. `new` to nowy kod, po dodaniu wraca do listy. |
| `/shops/[id]/products` | `app/shops/[id]/products.tsx` | jw. Produkty czytane ze sklepu przy każdym otwarciu, od najnowszych: wyszukiwanie po nazwie (w Magento też SKU, po 0,4 s przerwy w pisaniu), filtry „Kończy się” i „Brak w magazynie” (`?stock=low_stock` albo `?stock=out_of_stock` w linku wybiera filtr na start), „Pokaż więcej” z tymi samymi filtrami (kolejne `page`), wiersze `ProductRow` z miniaturą, ceną i stanem, „Dodaj produkt” przy tytule. Osobne puste stany dla braku produktów, każdego filtra i wyszukiwania; błąd sklepu z „Spróbuj ponownie”. |
| `/shops/[id]/products/new` | `app/shops/[id]/products/new.tsx` | jw. Nowy prosty produkt (`ProductForm`, także dla obsługi), potem jego ekran zamiast formularza. |
| `/shops/[id]/products/categories` | `app/shops/[id]/products/categories.tsx` | jw. Drzewo kategorii sklepu z liczbą produktów. Dotknięcie kategorii rozwija jej formularz (`CategoryForm`: nazwa i kategoria nadrzędna), „Dodaj kategorię” otwiera go na górze. Właściciel usuwa kategorię bez podkategorii, po potwierdzeniu. Każda odpowiedź to całe drzewo i trafia do pamięci ekranu (`writeQuery`). Prowadzą tu „Kategorie” na liście produktów i „Dodaj albo zmień kategorie” w formularzu produktu. |
| `/shops/[id]/products/[productId]` | `app/shops/[id]/products/[productId].tsx` | jw. Produkt odczytany ze sklepu: zdjęcie, stan i „Ukryty”, karta „Zdjęcia” (`ProductPhotos`), „Stan magazynowy” (`StockEditor`: −/+ i pole z liczbą sztuk, „Zapisz stan” aktywne po zmianie; odpowiedź trafia do pamięci ekranu przez `writeQuery`; produkt z wariantami ma tylko wyjaśnienie), „Cena i dane” (cena, cena przed promocją, SKU, kategorie, widoczność, „Zobacz w sklepie”), opis. Na górze „Edytuj” i „Ukryj przed klientami” / „Pokaż w sklepie” (zapis od razu). Właściciel ma kartę „Usuwanie” z potwierdzeniem (WooCommerce: do kosza na 30 dni, inne na stałe); po usunięciu produkt znika też z zapamiętanej listy. Warianty na razie w panelu. |
| `/shops/[id]/products/[productId]/edit` | `app/shops/[id]/products/[productId]/edit.tsx` | jw. Edycja w `ProductForm`; zapis wraca do produktu, a odpowiedź trafia do pamięci ekranu. |
| `/shops/[id]/history` | `app/shops/[id]/history.tsx` | jw., tylko właściciel. Historia działań: wpisy dzień po dniu („Dziś”, „Wczoraj”, data) z godziną, tym, co się stało, czego dotyczyło i kto to zrobił („Ty”, imię z dopiskiem „(obsługa)”, platforma, usunięte konto); nieudane zmiany z powodem. „Pokaż starsze” dociąga kolejne 30 wpisów. |
| `/shops/[id]/team` | `app/shops/[id]/team.tsx` | jw., tylko właściciel. Zespół sklepu: zaproszenie e-mailem (błąd pod polem, przy pełnym zespole pole wyłączone z uwagą i „Zmień plan”), zajęte miejsca względem limitu planu, właściciel i osoby z obsługi („Usuń” z potwierdzeniem), zaproszenia z terminem albo „Wygasło” („Wyślij ponownie” / „Zaproś ponownie”, „Cofnij” z potwierdzeniem). |
| `/shops/[id]/panel` | `app/shops/[id]/panel.tsx` | jw. Co robi się tylko w panelu sklepu: działy (`?section=zamowienia`, `produkty`, `klienci`, `rabaty`, `wyglad`, `ustawienia`, `wiadomosci`, `dostep`), w każdym najpierw to, co załatwia aplikacja, a potem sprawy z opisem i drogą w menu panelu. Właściciel ma „Otwórz panel sklepu”, „Login i hasło” (ustawienia ręczne) i przycisk przy każdej sprawie (WooCommerce: właściwa strona, PrestaShop i Magento: strona startowa). Obsługa widzi to samo bez przycisków, z uwagą, kto ma dostęp; ekran nie pyta wtedy o adres panelu. |
| `/shops/[id]/more` | `app/shops/[id]/more.tsx` | jw. „Więcej” z dolnego paska na telefonie: sekcje, na które pasek nie ma miejsca (Klienci, Rabaty, Sprzedaż, dla właściciela Zespół i Ustawienia), panel sklepu (właściciel, działający sklep), Pomoc, Konto i „Wszystkie sklepy”. |
| `/shops/[id]/settings` | `app/shops/[id]/settings.tsx` | jw. Ustawienia działającego sklepu: menu sekcji, które platforma sklepu pozwala zmieniać (`sections` z API), i jedna wybrana sekcja (`?section=platnosci`) bez pól ustawianych tylko w panelu (`panel_fields`, sprawdza `inApp`; w PrestaShop zamiast stawki VAT uwaga, że wybiera się ją przy produkcie, i ostrzeżenia, że przy włączaniu i wyłączaniu VAT zmieniają się ceny, a po zmianie kraju produkty zachowują stawki), w tym dane firmy (`CompanySettings`) i wygląd z logo i ikoną (`ShopPictures`), regulamin i polityka prywatności (`?section=regulamin`), nowe hasło, usunięcie produktów przykładowych, kopie zapasowe (`?section=kopie`), ustawienia ręczne (logowanie do panelu sklepu), ostatnie zmiany. |

Dostęp do ekranów pilnuje `Stack.Protected` w [app/_layout.tsx](../mobile/src/app/_layout.tsx):
- niezalogowany trafia na stronę główną, zalogowany bez potwierdzonego e-maila na `/verify-email`;
- po zalogowaniu `/sign-in` przekierowuje na `/shops` (albo `/verify-email`).

Strony publiczne (`PublicPages` w [constants/pages.ts](../mobile/src/constants/pages.ts)) nie czekają na sprawdzenie
konta: do jego końca wyglądają jak dla niezalogowanego. Reszta aplikacji czeka, żeby zalogowanego nie odesłać
najpierw do logowania.

Zakładki Sklepy, Pomoc i Konto ([app/(tabs)/_layout.tsx](../mobile/src/app/%28tabs%29/_layout.tsx)):
na telefonie są natywnym paskiem zakładek (`app-tabs.tsx`), a w przeglądarce górnym menu (`app-tabs.web.tsx`).

### Menu sklepu

Ekrany sklepu mają własny stos ([app/shops/[id]/_layout.tsx](../mobile/src/app/shops/%5Bid%5D/_layout.tsx)), owinięty
w `ShopShell`. Link prosto do ekranu sklepu (np. zamówienie z powiadomienia) otwiera go z pulpitem pod spodem
(`unstable_settings.anchor`), więc „wstecz” prowadzi na pulpit, nie zamyka aplikacji.

- Od 1024 px szerokości okna (`ShellBreakpoint`) obok ekranów stoi boczne menu (`ShopSidebar`): logo, „Moje sklepy”,
  przełącznik sklepów (`ShopSwitcher`: nazwa i status; lista sklepów pobierana dopiero po otwarciu), adres sklepu,
  sekcje z licznikiem nowych zamówień przy Zamówieniach, a na dole Pomoc, cichy link do panelu sklepu i konto.
- Węższe okno i telefon mają górny pasek z przełącznikiem (`ShopTopBar`) i dolny pasek (`ShopTabBar`): Pulpit,
  Zamówienia, Produkty, Więcej. Z pulpitu sekcja otwiera się na nim, a między sekcjami jedna zastępuje drugą
  (`router.dismissTo`), więc „wstecz” zawsze kończy na pulpicie. Szczegóły i formularze nie mają dolnego paska,
  żeby nie jechał nad klawiaturą.
- Kto widzi które sekcje, mówi `shopSections` w [constants/shop-sections.ts](../mobile/src/constants/shop-sections.ts):
  Zespół, Ustawienia i panel tylko właściciel, a sklep zakładany, z błędem albo zawieszony ma sam Pulpit.
  Przełączenie sklepu zostaje w tej samej sekcji, jeśli drugi sklep ją ma, inaczej otwiera pulpit.
- Sekcje nie mają nagłówka stosu (zastępuje go menu albo górny pasek). Szczegół ma nagłówek tylko w aplikacji na
  telefonie, sam ze strzałką (tytuł jest na stronie); w przeglądarce i obok menu bocznego wraca się linkiem
  `BackLink` nad tytułem strony (np. „‹ Zamówienia”), który po odświeżeniu strony prowadzi do sekcji
  (`shopHeaderShown`).

## Dane i komunikacja z API

- **[lib/api.ts](../mobile/src/lib/api.ts)** zawiera funkcję `api<T>(ścieżka, {method, body, auth})`.
  - Dodaje token. Przy odpowiedzi `401` raz odświeża parę tokenów i ponawia zapytanie. Jednoczesne odświeżenia współdzielą jedno zapytanie, bo backend rotuje tokeny.
  - Gdy odświeżenie się nie uda, wylogowuje i pokazuje komunikat o wygaśnięciu sesji.
  - Błędy rzuca jako `ApiError` z polskim komunikatem (`message`) i błędami pól (`fieldErrors`).
- **Adres API** to `http://<host Metro>:8000/api`, więc na telefonie w tej samej sieci działa bez konfiguracji. Inny adres można wymusić przez `EXPO_PUBLIC_API_URL`.
- **Pliki** (zdjęcia) `api` wysyła jako `FormData`, bez nagłówka JSON. Wybiera je `expo-image-picker`: zdjęcie profilowe z kadrowaniem do kwadratu ([lib/avatar.ts](../mobile/src/lib/avatar.ts), wgrywa `useAuth().changeAvatar()`), zdjęcia produktu po kilka z galerii albo z aparatu ([lib/photos.ts](../mobile/src/lib/photos.ts)). Teksty zgód na zdjęcia i aparat są w `app.json` (wtyczka `expo-image-picker`), więc ich zmiana wymaga nowej wersji natywnej.
- **[lib/token-storage.ts](../mobile/src/lib/token-storage.ts):** tokeny trzyma w `expo-secure-store` na telefonie i w `localStorage` w przeglądarce.
- **[hooks/use-api-query.ts](../mobile/src/hooks/use-api-query.ts)** to `useApiQuery<T>(ścieżka, {refetchInterval, enabled})`.
  - Przy błędzie z `code: connecting` (sklep dostaje nowy klucz) sam pyta ponownie co 4 s.
  - Pobiera dane przy każdym wejściu na ekran i odświeża je w odstępach zależnych od danych. Tak lista i szczegóły śledzą zakładanie sklepu.
  - Zwraca `{data, error, isLoading, isStale, isRefreshing, refresh}`.
  - Dane trzyma w pamięci podręcznej ([lib/query-cache.ts](../mobile/src/lib/query-cache.ts)) według ścieżki, wspólnej dla wszystkich ekranów. Ekran otwarty ponownie od razu pokazuje ostatnie dane, a świeże podmienia, gdy przyjdą. Ekrany pytające o tę samą ścieżkę jednocześnie dzielą jedno zapytanie.
  - `isStale` mówi, że dane są kopią z wcześniejszej wizyty. Ekran, który na pierwsze dane reaguje (np. ogłasza koniec zakładania sklepu albo czyta ustawienia ze sklepu), czeka na świeże.
  - `refresh()` po zmianie zawsze wysyła nowe zapytanie, a odpowiedź na wcześniejsze, jeszcze trwające, przepada.
  - `writeQuery(path, data)` wpisuje dane, gdy odpowiedź na zmianę już je zawiera (np. zamówienie po zmianie statusu); trwające zapytanie o tę ścieżkę też przepada.
  - Zalogowanie i wylogowanie (także wygaśnięcie sesji) czyści pamięć w `setTokens`, a odpowiedzi na zapytania wysłane wcześniej przepadają. Nowe tokeny tej samej sesji (po zmianie hasła) jej nie czyszczą.
  - Testy zaczynają z pustą pamięcią ([jest.setup.ts](../mobile/jest.setup.ts)).
- **[context/auth.tsx](../mobile/src/context/auth.tsx)** to `useAuth()`: `user`, `signIn`, `signUp`, `signOut`, `verifyEmail`, `resendCode`, `updateProfile`.
- **[context/notifications.tsx](../mobile/src/context/notifications.tsx)** to `useNotify()` z metodami `success(tekst)` i `error(tekst)`.
  - Pokazuje pasek na górze ekranu: zielony na 4 s albo czerwony na 7 s.
  - Wynik każdej operacji (zapis, wysłanie, usunięcie, błąd serwera) zgłaszaj przez ten pasek. Błędy konkretnych pól pokazuj pod polami.

- **[lib/push.ts](../mobile/src/lib/push.ts)** obsługuje powiadomienia push na telefonie.
  - `pushBlocker()` mówi, dlaczego telefon ich nie dostanie: przeglądarka, Expo Go (moduł `expo-notifications` nie jest tam nawet ładowany, bo ostrzega przy imporcie), symulator, brak projektu EAS.
  - `enablePush()` tworzy kanały Androida (po jednym na temat), pyta o zgodę i zgłasza token. `registerDevice()` zgłasza go po cichu, gdy zgoda już jest; `forgetDevice()` przy wylogowaniu.
  - W `app/_layout.tsx` hook `usePushNotifications` zgłasza telefon po zalogowaniu, po powrocie do aplikacji i po zmianie tokenu, a dotknięte powiadomienie otwiera ekran z `data.url` (tylko ścieżki aplikacji).
  - Zachęta `PushPrompt` na ekranie sprzedaży pojawia się, dopóki telefon nie był pytany o zgodę („Nie teraz” do zamknięcia aplikacji).

Typy odpowiedzi API są w [lib/types.ts](../mobile/src/lib/types.ts). Po zmianie API zaktualizuj je ręcznie.

## Wygląd

Wygląd to wariant „Zaplecze”
([opis i etapy wdrożenia](superpowers/specs/2026-11-30-wyglad-zaplecze-design.md)): grafit i biel, kolor tylko
na statusy i dane, żółty z logo (`accent`) jako jedyny akcent. Elementy motywu:
- logo ShopBuilder (`Logo`): koszyk „SB” i słowo „ShopBuilder”;
- grafitowe przyciski (`primary`); żółty tylko na nowe zamówienie i w znaku marki;
- paragon z kasy (`Receipt`) wszędzie tam, gdzie pokazujemy postęp.

Zaokrąglenia (`Radius`): znaczniki `small` (6), przyciski, pola, chipy i zakładki `medium` (10), panele i okna
`large` (14). Ramki mają 1 px; pola, chipy i przyciski drugorzędne mają ramkę `borderStrong`, linie podziału `border`.

| Plik | Zawartość |
|---|---|
| [constants/theme.ts](../mobile/src/constants/theme.ts) | `Colors` (jasny i ciemny motyw), `Fonts`, `Spacing`, `Radius`, `MaxContentWidth`, `WideBreakpoint` |
| [constants/brand.ts](../mobile/src/constants/brand.ts) | Nazwa i dane kontaktowe. **To wartości tymczasowe do podmiany przed startem.** |
| [constants/content.ts](../mobile/src/constants/content.ts) | Teksty strony głównej: kroki na paragonie, funkcje (slajdy), systemy sklepu (`Platforms`, z planami, w których są), kolory motywów do formularza, FAQ o sklepach (`Faq`) i o planach (`PricingFaq`, też w cenniku, „Jak to działa” i Pomocy). Liczby sklepów i ceny w odpowiedziach trzeba poprawić przy zmianie planów. |
| [constants/shop-guides.ts](../mobile/src/constants/shop-guides.ts) | Porady w szczegółach sklepu i w zakładce Pomoc: to, co robi się w aplikacji (`InApp`, wspólne dla platform), i to, co w panelu |
| [constants/panel-tasks.ts](../mobile/src/constants/panel-tasks.ts) | Co robi się tylko w panelu sklepu, działami i platformami (`/shops/[id]/panel`). Gdy aplikacja przejmie którąś z tych spraw, usuń ją stąd |

Logo (`Logo`) to obrazy z [assets/images/logo/](../mobile/assets/images/logo/), wycięte z plików marki: `full`
(stopka, panel logowania) to całe logo z „powered by DCODE.expert” (`logo-full*.png`, 64 px, na wąskim telefonie
mniejsze, żeby zmieściło się w marginesach); zwykłe (nagłówki, 32 px) jest bez dopisku, który w tej wielkości byłby
nieczytelny (`logo*.png`); `compact` pokazuje sam koszyk (`mark*.png`). Wersje `*-dark.png` są na ciemne tło.
`inverted` (na panelu `primary`, który ma jasność drugiego trybu) bierze grafikę drugiego trybu. W przeglądarce strona
z serwera nie zna trybu, więc ma obie grafiki (`data-scheme`), a CSS z `schemeArtCss()` w
[theme.ts](../mobile/src/constants/theme.ts) pokazuje właściwą. Strona `/docs/` w backendzie ma jeszcze markizę
([page.html](../backend/handbook/templates/handbook/page.html)); zmieni się w etapie 7 wraz z ikoną aplikacji.

Kolory pobieraj przez `useTheme()`, nie wpisuj ich na sztywno. Wyjątek to zdjęcia i podglądy.
Pary tekst/tło i kolory statusów mają kontrast co najmniej 4,5:1 w obu trybach; pilnuje tego
[theme.test.ts](../mobile/src/constants/__tests__/theme.test.ts), więc nową parę albo status dopisz też tam.
Status to para: kolor napisu i tło (`success`/`successMuted`, `warning`/`warningMuted`, `danger`/`dangerMuted`,
nowe zamówienie `onAccent`/`accent`). Na tle `primary` tekst i ikony mają kolor `onPrimary`: w ciemnym trybie
`primary` jest jasny.
W przeglądarce `useTheme()` daje zmienne CSS (`WebColors`, np. `var(--color-background)`), więc z kolorem nie wolno
robić operacji na tekście (dopisywanie przezroczystości do `#RRGGBB`); przejście do przezroczystości daje `clearOf(kolor)`.
Czcionki: Instrument Sans (w pełnej szerokości) wszędzie, Spline Sans Mono tylko na numery zamówień, adresy,
godziny i paragon. Pliki krojów wymienia [constants/fonts.ts](../mobile/src/constants/fonts.ts) (tylko używane
grubości); każdy krój z `Fonts` musi tam być, inaczej telefon pokaże czcionkę systemową (pilnuje tego test).
Na telefonie aplikacja czeka na nie pod ekranem startowym (to pliki w aplikacji), a gdy się nie wczytają, zostaje
czcionka systemowa. W przeglądarce strona nie czeka: do czasu pobrania czcionek tekst jest w czcionce systemowej
(`font-display: swap` i zapasowe kroje w `Fonts`).
Ikony: `Icon` z nazwami z listy w [components/icon.tsx](../mobile/src/components/icon.tsx).
Na iOS to symbole SF, na Androidzie i w przeglądarce Material Symbols.

Szerokie ekrany (od `WideBreakpoint` = 900 px) dostają układ w kolumnach.
Ruch na ekranie (Reanimated) respektuje systemowe ograniczenie ruchu.
Szerokość okna bierz z `useWindowDimensions` z `@/hooks/use-window-dimensions`, a ograniczenie ruchu z `useReducedMotion`
z `@/hooks/use-reduced-motion`, nie z `react-native` i Reanimated (dlaczego: [Strona w przeglądarce](#strona-w-przeglądarce)).

## Strona w przeglądarce

Wersja web działa w trybie serwera (`web.output: "server"`): każdą stronę rysuje serwer Expo, a przeglądarka ją
przejmuje (hydratacja). Strony publiczne przychodzą więc z treścią, tytułem i opisem, które widzą wyszukiwarki
i podglądy linków. Ekrany za logowaniem serwer wysyła puste i z `noindex`, bo nie zna sesji (tokeny są w `localStorage`).

| Plik | Co robi |
|---|---|
| [constants/pages.ts](../mobile/src/constants/pages.ts) | Strony publiczne: ścieżka, tytuł, opis i czy trafia do wyszukiwarek (`indexed`; formularze logowania nie). Nowa strona publiczna musi tu trafić. |
| [app/+html.tsx](../mobile/src/app/+html.tsx) | Dokument wokół każdej strony, tylko na serwerze: `lang="pl"`, tytuł, opis, link kanoniczny, Open Graph, `noindex` dla reszty, ikony, dane strukturalne (Organization, WebSite) na stronie głównej, zmienne kolorów obu motywów. |
| [app/robots.txt+api.ts](../mobile/src/app/robots.txt+api.ts), [app/sitemap.xml+api.ts](../mobile/src/app/sitemap.xml+api.ts) | `robots.txt` (wszystko dozwolone, link do mapy) i mapa strony z publicznych stron z `indexed` ([lib/sitemap.ts](../mobile/src/lib/sitemap.ts)). Wbudowana strona `/_sitemap` Expo Router jest wyłączona (`sitemap: false` w `app.json`). |
| [lib/site.ts](../mobile/src/lib/site.ts) | Adres strony w linkach bezwzględnych: `SITE_URL` albo adres zapytania |
| [lib/plans.ts](../mobile/src/lib/plans.ts) | `loader` strony głównej i cennika: serwer pobiera plany z API, więc ceny są w stronie. `usePlans()` czyta je w przeglądarce z danych strony, a na telefonie z API. |
| `public/` | `og.png` (obrazek podglądu linku, 1200×630), `favicon.svg` i `apple-touch-icon.png` |

Pierwszy render w przeglądarce musi dać to samo co serwer, inaczej React wyrzuca stronę z serwera i rysuje ją od
nowa. Dlatego nic, czego serwer nie wie, nie wpływa na ten render:
- **motyw:** kolory to zmienne CSS ustawiane w `+html.tsx` dla `prefers-color-scheme`, więc strona z serwera ma
  od razu dobre kolory w obu motywach;
- **szerokość okna:** serwer zgaduje ją z nagłówków zapytania (`Sec-CH-UA-Mobile`, inaczej „Mobile” w User-Agent):
  telefon 390 px, reszta 1280 px ([lib/viewport.ts](../mobile/src/lib/viewport.ts)), i zapisuje w
  `<html data-viewport>`. `useWindowDimensions` w przeglądarce podczas hydratacji zwraca tę samą szerokość,
  a zaraz potem prawdziwą (`useSyncExternalStore` z `getServerSnapshot`);
- **ograniczenie ruchu:** `useReducedMotion` w przeglądarce zaczyna od `false` i zmienia się po hydratacji;
- **konto:** do końca sprawdzenia strona wygląda jak dla niezalogowanego, tak jak na serwerze.

Tytuł karty przy przejściach w przeglądarce ustawia układ główny (`documentTitle`): strony publiczne mają swój,
reszta nazwę serwisu.

Serwer deweloperski (`npx expo start`) ładuje ekrany leniwie, więc przeglądarka i tak rysuje stronę od nowa. Zgodność
hydratacji sprawdza się na wersji produkcyjnej: `npx expo export --platform web` tworzy `dist/client` (pliki
statyczne) i `dist/server` (renderowanie, `loader`, `robots.txt`, `sitemap.xml`). Na serwerze uruchamia je Node
z adapterem `expo-server/adapter/express` albo `expo-server/adapter/http` (`createRequestHandler({ build: 'dist/server' })`,
pliki z `dist/client` obok) albo EAS Hosting. Niezgodność widać jako błąd Reacta #418 w konsoli przeglądarki.

## Najważniejsze komponenty

| Komponent | Do czego |
|---|---|
| `Page` | Przewijana strona z wyśrodkowaną treścią, opcjonalnym nagłówkiem i stopką na całą szerokość; dba o klawiaturę. Na wąskich ekranach po przewinięciu o więcej niż ekran pokazuje okrągły przycisk, który od razu przenosi na górę strony. |
| `KeyboardArea` | Na Androidzie zmniejsza obszar, gdy otwiera się klawiatura (aplikacja zajmuje cały ekran, więc system tego nie robi) |
| `SiteHeader`, `SiteFooter` | Nagłówek i stopka stron publicznych w przeglądarce |
| `AuthLayout` | Układ logowania, rejestracji i potwierdzania e-maila |
| `ui/Button`, `ui/TextField`, `ui/CodeField`, `ui/ChipSelect`, `ui/ChipMultiSelect`, `ui/SwitchRow`, `ui/Tooltip` | Podstawowe kontrolki. `CodeField` to pole na 6-cyfrowy kod z e-maila (potwierdzenie adresu, nowe hasło). `SwitchRow` to ustawienie włącz/wyłącz z opisem; przełącza je cały wiersz. `ChipMultiSelect` wybiera kilka opcji naraz, w kolejności wyboru. `Button` ma warianty `primary`, `secondary`, `ghost` i `danger`; po najechaniu i przy wciśnięciu tylko lekko blednie. |
| `Receipt` | Paragon z wierszami, sumą i pieczątką; po najechaniu unosi się i obraca |
| `ShopSign`, `StatusBadge`, `ShopStatusBadge`, `TestBadge`, `StaffBadge` | Karta sklepu na liście (sklepy zawieszone przez plan wyszarzone i na końcu listy), znacznik statusu („Nie odpowiada” przy działającym sklepie z `down_since`), znacznik „Testowy” sklepów sprzed płatnych planów i „Obsługujesz” przy cudzych sklepach |
| `ShopShell`, `ShopSidebar`, `ShopSwitcher`, `ShopTopBar`, `ShopTabBar` | Menu sklepu: boczne na szerokim oknie, paski na wąskim (zob. „Menu sklepu”) |
| `BackLink` | Link powrotu nad tytułem ekranu szczegółów sklepu tam, gdzie stos nie rysuje nagłówka |
| `TeamCard`, `LeaveTeam` | Na ekranie sklepu: dla właściciela skrót zespołu (ile osób, ile zaproszeń czeka) z przejściem do `/shops/[id]/team` i do historii działań; dla obsługi właściciel sklepu i „Opuść zespół” (z potwierdzeniem, potem lista sklepów) |
| `NewShopButton` | Przycisk nowego sklepu; bez planu prowadzi do wyboru planu, po osiągnięciu limitu planu wyszarzony z dymkiem. Sklepy testowe i obsługiwane nie liczą się do limitu (`paidShopCount`). |
| `PlanCard`, `BillingProfileForm` | Plan z ceną brutto, korzyściami i znacznikiem „Polecany” (do wyboru albo z przyciskiem wyrównanym do dołu karty) i formularz danych do faktury (osoba albo firma z NIP) |
| `FeatureSlides` | „Co dostajesz” na całą szerokość, jako `Carousel`: zdjęcie z kartą opisu. Zdjęcia przechodzą po bokach gradientem w kolor strony (`SIDE_FADE_WIDE`, `SIDE_FADE_NARROW`). |
| `Showcase` | Pasy na całą szerokość (na stronie głównej systemy sklepu z `Platforms` w content.ts): zrzut sklepu przechodzący gradientem w tło, z opisem raz z lewej, raz z prawej. Też jako `Carousel`. |
| `Carousel`, `SectionHeader` | Wspólny mechanizm obu sekcji (z tytułem i wstępem sekcji w `SectionHeader`): slajdy na całą szerokość ułożone w rzędzie, co 7 s (`AUTOPLAY_MS`) następny wjeżdża z boku razem z opisem, a poprzedni wyjeżdża na drugą stronę (`SLIDE_MS`). Po ostatnim wraca pierwszy, wjeżdżając z tej samej strony. Pod sceną kropki. Gdy obok kolumny treści jest miejsce (`SIDE_ROOM`), strzałki są półprzezroczyste na bokach slajdu, a na węższych ekranach stoją pod slajdem obok kropek. Slajd zmienia też przesunięcie palcem. Najechanie myszą wstrzymuje pokaz, a ręczna zmiana liczy czas od nowa. Przy ograniczonym ruchu slajdy zmieniają się tylko ręcznie i bez przesuwania. Czytnik ekranu widzi tylko pokazany slajd. |
| `SettingsSection` | Karta jednej sekcji ustawień sklepu; po zmianie pokazuje „Zapisz” i „Cofnij”, każda sekcja zapisuje się osobno |
| `SettingsMenu`, `SettingsPane` | Menu sekcji ustawień: na szerokim ekranie lista z boku, na wąskim przewijany pasek nad treścią, z kropką przy sekcji z niezapisanymi zmianami. `SettingsPane` wsuwa nowo wybraną sekcję od strony ruchu w menu (z dołu lub góry obok listy, z boku pod paskiem). |
| `CtaBand` | Wezwanie do działania na końcu strony: na tle strony, z linią u góry |
| `FaqList` | Pytania i odpowiedzi; odpowiedź rozsuwa się płynnie, strzałka obraca się razem z nią, otwarte jest jedno pytanie naraz |
| `BackupsSettings` | Sekcja „Kopie zapasowe” w ustawieniach sklepu: „Zrób kopię” (bez potwierdzenia, z liczbą kopii, które zostały na dziś), lista kopii z czasem („Dziś, 03:00”, „16 listopada, 03:00”), rodzajem i rozmiarem, „Przywróć” przy każdej. Przywrócenie wymaga potwierdzenia, które mówi, co zniknie, że sklep będzie przez chwilę nieczynny i że obecny stan da się odzyskać. Pusta lista mówi, kiedy powstanie pierwsza kopia. Wynik obu operacji zgłasza pasek powiadomień ekranu ustawień, a lista odświeża się po nich. |
| `ShopLoginSteps`, `ShopGuidesPanel` | Kroki logowania do panelu sklepu w „Ustawieniach ręcznych”: przycisk do panelu, adres, na który wysłano login i hasło, i „Wyślij dane ponownie”. Danych logowania aplikacja nie pokazuje. Obok porady jako slajdy, osobne dla WooCommerce, PrestaShop i Magento: porada o tym, co robi aplikacja, ma przycisk do jej ekranu. Przy pozostałych w WooCommerce przycisk otwiera właściwą stronę panelu, a w PrestaShop i Magento stronę startową (ich adresy stron w panelu wymagają tokenu sesji), więc porada podaje drogę w menu. |
| `SalesChart` | Przychód z 30 dni jako cienkie słupki (kolor `chart`). Najechanie, dotknięcie albo fokus pokazuje dzień nad wykresem; skala kończy się na okrągłej kwocie (`scaleTop`). Przełącznik „Tabela” pokazuje te same liczby wierszami, od najnowszego dnia. |
| `ProductRow`, `ProductImage`, `StockEditor` | Wiersz produktu na liście (miniatura albo znak koszyka, cena, stan), zdjęcie produktu i zmiana stanu magazynowego |
| `ProductPhotos` | Zdjęcia produktu na jego ekranie: siatka ze znacznikiem „Główne”, „Zrób zdjęcie” (tylko na telefonie) i „Wybierz z galerii” (w przeglądarce „Dodaj zdjęcia”), do 10 naraz i 20 w produkcie. Wysyła po jednym z postępem; gdy któreś się nie uda, mówi, ile dodano i dlaczego reszta nie. Dotknięte zdjęcie można ustawić jako główne albo usunąć (z potwierdzeniem) |
| `ProductForm` | Formularz produktu: nazwa, cena brutto i promocyjna (przecinek albo kropka; promocja niższa od ceny), stan (tylko nowy), SKU, opis jako tekst (ostrzeżenie przy formatowanym opisie w sklepie), stawka VAT (`ChipSelect` z `products/taxes/`, tylko PrestaShop), kategorie (`ChipMultiSelect` z `products/categories/`, podkategorie ze ścieżką, np. „Dom › Kuchnia”), widoczność. Przy edycji wysyła tylko zmienione pola; produkt z wariantami nie ma pól cen ani stawki. Błędy API pod polami. |
| `CustomerForm` | Imię, nazwisko, e-mail i zgoda na newsletter (gdy sklep ją prowadzi); wysyła tylko zmienione pola, błędy API pod polami. |
| `CustomerRequests` | Wnioski RODO klienta: „Przygotuj kopię danych” wydaje przyciski „Otwórz PDF” i „Pobierz JSON” (osobne dotknięcie, bo przeglądarka blokuje okno otwarte po czekaniu), „Usuń konto klienta” po potwierdzeniu. Przy zamówieniach w toku podaje ich numery zamiast przycisku. |
| `DiscountForm` | Kod, rodzaj i wysokość zniżki, najmniejszy koszyk, termin (wpisany albo „Tydzień”, „Miesiąc”) i limity; przy zmianie wysyła tylko zmienione pola, błędy API pod polami. Opisy kodów i czytanie dat: [lib/discounts.ts](../mobile/src/lib/discounts.ts). |
| `CategoryForm` | Nazwa i kategoria nadrzędna (bez niej samej i jej podkategorii); wysyła tylko zmienione pola, błędy API pod polami. Ścieżki i poziomy drzewa: [lib/categories.ts](../mobile/src/lib/categories.ts). |
| `OrderActions`, `OrderNotes` | Obsługa zamówienia (zmiany z `actions`, formularz przesyłki) i notatki zespołu na ekranie zamówienia |
| `Badge` | Znacznik z kropką i nazwą stanu; `StatusBadge` (sklep) i statusy zamówień (`ORDER_STATUS_COLORS` w [lib/sales.ts](../mobile/src/lib/sales.ts)) go używają |
| `ShopChecklist` | Lista startowa nowego sklepu na pulpicie, „Do zrobienia” (`GET /shops/{id}/checklist/`): pasek z odcinkiem na każdy krok (zrobione ciemne, bieżący w kolorze `accent`), „N z M gotowe” i kroki, które platforma odhacza sama (płatności, wysyłka, dane firmy, regulamin, logo, własny produkt, bez produktów przykładowych, powiadomienia, próbne zamówienie). Rozwinięty jest jeden krok, w ramce na tle `surfaceMuted`: dotknięty albo następny do zrobienia, z opisem i przyciskiem (sekcja ustawień, nowy produkt, usunięcie przykładowych produktów, ekran powiadomień, sklep). Gdy trwa liczenie albo zmiana w sklepie (`refreshing`), co 2,5 s pyta ponownie. „Ukryj” przy tytule pyta o potwierdzenie, a po zrobieniu wszystkich kroków ukrywa ją od razu. |
| `ShopOverview` | Kafelki ze stanem ustawień sklepu; brak płatności lub wysyłki jest wyróżniony (`missingForSales`), kafelek otwiera swoją sekcję ustawień |
| `PanelLink` | Przycisk przy uwadze „zmienisz w panelu” (warianty, kategorie, kody z warunkami, zamknięte zamówienia, opinie, płatności, wygląd): otwiera odpowiedni dział `/shops/[id]/panel`. |
| `OnlinePayment` | Operator płatności online w sekcji „Płatności” (Przelewy24, PayU; tylko operatorzy z `payment_operators`): włącznik, tryb testowy, identyfikatory i klucze. Pola kluczy są ukryte; gdy sklep ma już klucze w tym trybie, są puste z kropkami i podpowiedzią, że nowy klucz wpisuje się tylko przy zmianie. Przy Przelewy24 adres IP serwera do wpisania w panelu operatora (`server_ip`). |
| `CompanySettings` | Sekcja „Dane firmy”: adres, telefon i NIP (poza Polską „Numer VAT”). Gdy wszystkie pola są puste, a regulamin ma adres, „Użyj danych z regulaminu” wpisuje je do zapisania. |
| `ShopPictures` | Logo i ikona sklepu w „Wyglądzie”: podgląd na białym tle, dodanie z galerii bez kompresji (`pickPhotos(1, { quality: 1 })`), zmiana i usunięcie z potwierdzeniem; każda zmiana to osobna operacja na sklepie. |
| `DocumentsSettings`, `DocumentText` | Sekcja „Regulamin” ustawień sklepu: włącznik dokumentów z aplikacji (z ostrzeżeniem, że zastąpią obecne strony sklepu, i wyłączony dla sklepów spoza Polski), dane sprzedawcy (pola NIP, KRS i REGON zależą od formy działalności), zwroty i czas wysyłki, uwaga o prawniku, linki do opublikowanych stron. „Podgląd dokumentów” wysyła niezapisane zmiany do `documents/preview/` i pokazuje regulamin albo politykę prywatności jako tekst (`DocumentText`: nagłówki, akapity, listy z jednym poziomem zagnieżdżenia); błędy trafiają pod pola. |
| `Note` | Szara (albo ostrzegawcza, `warning`) ramka z krótką uwagą pod polami formularza |

Hook `useFullBleed` pozwala sekcji wyjść z wyśrodkowanej kolumny na całą szerokość strony.

## Płatności w aplikacji

[lib/payment.ts](../mobile/src/lib/payment.ts): `goToPayment(checkout)` w przeglądarce przechodzi na stronę płatności
(powrót przekierowaniem), a na telefonie otwiera ją w systemowej przeglądarce (`expo-web-browser`,
`openAuthSessionAsync`) z powrotem przez `Linking.createURL('/billing/return')`. Po opłaceniu ekran powrotu
odświeża konto (`useAuth().refreshUser()`), bo plan i limit sklepów aplikacja czyta z użytkownika.

## Obrazy

| Katalog | Co | Skąd |
|---|---|---|
| `assets/images/features/` | Zdjęcia slajdów „Co dostajesz” | Zmniejszone zdjęcia; oryginały w pełnej rozdzielczości nie są przechowywane w repozytorium |
| `assets/images/themes/` | Podglądy motywów | Zrzuty ekranu sklepów założonych przez aplikację, 1200×750 |

Ikona strony (`public/favicon.svg`, `public/apple-touch-icon.png` i `assets/images/favicon.png`, z którego Expo robi
`favicon.ico`) to znak z logo: markiza nad drzwiami na zielonym tle. `public/og.png` powtarza górę strony głównej
(nagłówek i paragon z pieczątką „Otwarte”); przy zmianie hasła strony albo marki trzeba go narysować na nowo.

Proporcje zdjęć są zapisane obok nich w `content.ts` (`aspectRatio`). W przeglądarce `Image`
nie dopasowuje się sam do proporcji, więc po podmianie zdjęcia trzeba je poprawić.

## Uruchamianie i sprawdzanie

```bash
npx expo start          # w: przeglądarka, kod QR: Expo Go
npx tsc --noEmit        # typy
npx expo lint           # lint
npm test                # testy (Jest z jest-expo i React Native Testing Library)
npm run test:coverage   # testy z pokryciem kodu; raport w coverage/lcov-report/index.html
```

Podgląd na telefonie: [uruchomienie.md](uruchomienie.md#podgląd-na-telefonie). Powiadomienia push wymagają buildu aplikacji: [uruchomienie.md](uruchomienie.md#powiadomienia-push).

## Testy

Testy leżą w katalogach `__tests__` (testy ekranów w `src/__tests__/`), nigdy w `src/app/`, bo tam każdy plik
jest ekranem. Konfiguracja Jest jest w `package.json`. Resolver Reanimated ładuje webowe wersje Reanimated
i Worklets, więc animacje działają w testach bez natywnego środowiska.

Pomocnicze pliki w `src/testing/`:

| Plik | Do czego |
|---|---|
| `router.ts` | Atrapa `expo-router`: `jest.mock('expo-router', () => require('@/testing/router'))`. `Link` przy naciśnięciu woła `router.push(href)`, a parametry adresu ustawia się przez `useLocalSearchParams.mockReturnValue`. |
| `api.ts` | `mockApi({'GET /shops/7/': …})` odpowiada na `api()` według metody i ścieżki. Tablica to kolejne odpowiedzi, a `Error` jest rzucany. `sent(klucz)` zwraca wysłane treści. |
| `fixtures.ts` | `shopSettings()` i `shopDetail()`: przykładowe odpowiedzi API do nadpisania w teście |
| `react-dom-server.d.ts` | Typ `renderToStaticMarkup`, którym `seo.test.tsx` rysuje `+html.tsx` jak serwer |

Testy sprawdzają to, co widzi użytkownik: szukają elementów po roli i nazwie (`getByRole('button', {name: 'Zapisz'})`),
nie po identyfikatorach. Dlatego pola formularzy mają `accessibilityLabel` z widocznej etykiety.
React Native Testing Library 14 renderuje asynchronicznie: `await render(...)` i `await fireEvent.press(...)`.

Atrapa `Link` zgłasza błąd, gdy element owinięty przez `asChild` dostaje tablicę stylów, tak jak prawdziwy
Expo Router. Taki element dostaje jeden obiekt stylów (`StyleSheet.flatten`); funkcji stylu `asChild` też nie przekazuje.

Nawigację w sklepie z prawdziwym routerem sprawdza `shop-layout.test.tsx` (`renderRouter` z
`expo-router/testing-library`; dlatego `standard-navigation` jest w `transformIgnorePatterns`). Nietestowane zostają
głównie animacje strony głównej (sam ruch slajdów; ich kolejność, czas i przyciski sprawdza `carousel.test.tsx`),
pozostałe układy nawigacji i pliki tylko dla przeglądarki (`*.web.ts`; Jest uruchamia wersje na telefon). Opis strony dla wyszukiwarek
(`+html.tsx`, mapa strony, zgadywanie szerokości okna, zmienne kolorów) sprawdza `seo.test.tsx`.
