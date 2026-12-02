# Wygląd „Zaplecze”, etap 3: pulpit sklepu — plan wdrożenia

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Cel:** pulpit działającego sklepu odpowiada na „co dziś?”: powitanie z datą i jednym zdaniem o tym, co czeka;
pasek sprzedaży (dziś, 7 i 30 dni ze zmianą); wykres z dzisiejszym słupkiem w `accent`; „Do zrobienia” z paskiem
postępu; ostatnie zamówienia; kończące się produkty; kod rabatowy; „Ostatnio w sklepie”. Stare części pulpitu
(„Twój sklep działa”, „Ustawienia w skrócie” z paragonem, zespół, poradniki, „Usuń sklep”) zostają pod spodem bez
zmian; porządek w nich to etap 5.

**Architektura:** każda nowa część pulpitu to osobny komponent w `components/dashboard/`, który sam pobiera swoje dane
przez `useApiQuery` (wspólna pamięć zapytań: sprzedaż, sklep i lista startowa nie są pobierane drugi raz)
i znika, gdy danych nie ma albo zapytanie się nie udało — pulpit działa bez każdej z nich. Czyste funkcje (zdania,
zmiany procentowe, czas względny, oś zdarzeń) w `lib/dashboard.ts` i `lib/format.ts`, testowane bez renderowania.
Backend dostaje filtr produktów `stock=low_stock` (1…próg sztuk) w WooCommerce, PrestaShopie i Magento.

**Technologie:** Expo SDK 58, expo-router, expo-clipboard (nowa zależność, zadanie 4), jest-expo, RNTL v14; Django,
DRF, pytest z podmienionym HTTP (`responses`/fixture `platform_shop` jak w `shops/tests/test_products.py`).

**Spec:** [2026-11-30-wyglad-zaplecze-design.md](../specs/2026-11-30-wyglad-zaplecze-design.md), etap 3; wzór:
[aplikacja.html](../specs/wyglad-zaplecze/aplikacja.html) (pulpit: `.hello`, `.kpis`, `.chart`, `.orders`, `.stock`,
`.todo`, `.code`, `.feed`).

## Ograniczenia globalne

- Tylko sklep `active`. Zakładany, z błędem i zawieszony wyglądają jak dziś (nagłówek z nazwą, ich karty).
- Tylko dane, które API daje; brakujące przez zadanie backendu (tu: filtr „mało”). Bez kolumny „Płatność” ze szkicu:
  `ShopOrder` jej nie ma, a dla jednej kolumny nie dokładam zadania backendu (zapisane w „Decyzjach wykonawcy”).
- Kolory tylko z tokenów: `accent` dzisiejszy słupek i licznik nowych, `accentMuted` wiersz nowego zamówienia
  i wyróżniony krok, `warning`/`warningMuted` „mało”, `danger`/`dangerMuted` „brak”, `success`/`successMuted`
  działający kod. Kwoty i liczby `fontVariant: ['tabular-nums']`; numery zamówień i kod rabatowy krojem `mono`.
- Treść dzielona liniami (`border`), nie kartami w kartach; `Radius` i kroje bez zmian.
- Szerokości: dwie kolumny pulpitu (główna + prawa 320 px) od `DashboardColumnsBreakpoint = 1280` px okna; tabela
  zamówień od `ShellBreakpoint = 1024`, poniżej lista. Szerokość z `@/hooks/use-window-dimensions`.
- Teksty bez rodzaju gramatycznego tam, gdzie mowa o osobie („Dzień dobry, Ola” — imię z konta; bez imienia samo
  „Dzień dobry”).
- Każde zadanie kończy: z `mobile/` `npx expo lint`, `npx tsc --noEmit`, `npx jest --maxWorkers=2`; zadanie 1 także
  `docker compose exec -T backend pytest -q -p no:cacheprovider --create-db shops/tests/test_products.py`. Zrzuty
  `app-shot.mjs` sklepu 99 (konto `claude-e2e-…`) na 1440, 1100 i 390 px, jasny i ciemny tryb. Potem krótka notatka
  do commita po polsku i stop; commit robi właściciel.
- Bez gołego `prettier` w `mobile/`, bez operacji na indeksie gita; wiersze do 120 znaków.

## Na co uważać przy przeglądzie

1. **Sklep bez sprzedaży i bez odczytu** (`synced_at === null`, `daily` puste, wszystko 0): powitanie bez zdania
   o zamówieniach albo „Odczytujemy zamówienia…”, pasek z zerami bez „NaN%”, wykres pusty z napisem. Zadanie 2
   ma test.
2. **Obsługa sklepu (nie właściciel)**: historia (`/history/`) daje 403, lista startowa jej nie dotyczy — oś
   „Ostatnio w sklepie” ma same zamówienia, bez błędu na ekranie i bez zapytania o historię. Zadanie 5 ma test.
3. **Sklep nie liczy sztuk** (produkty bez `manage_stock`, jak sklep 99): obie listy magazynu puste, sekcja znika;
   błąd odczytu produktów (sklep chwilowo nie odpowiada) też tylko chowa sekcję. Zadanie 4 ma test.
4. **Wąski telefon 320 px i długie wartości** (kwota „12 345,67 zł”, długi kod rabatowy, długi klient): pasek sprzedaży
   łamie się w kolumnę, kod ucina się w jednej linii, wiersz zamówienia nie wychodzi poza ekran. Zadania 2–4 mają
   `numberOfLines` w testach i zrzut 320 px.
5. **Kopiowanie kodu na webie bez uprawnień do schowka** (http, stara przeglądarka): `setStringAsync` odrzuca —
   komunikat „Nie udało się skopiować”, kod zostaje zaznaczalny. Zadanie 4 ma test.

---

### Zadanie 1: Filtr „kończy się” w produktach

**Pliki:**
- Zmień: `backend/shops/products.py` (`Filter`, nowa `low_stock_threshold`), `backend/shops/remote/woocommerce.py`
- Zmień: `backend/shops/platforms/woocommerce_products.py`, `prestashop_products.py`, `magento_products.py`,
  `backend/shops/provisioning/fake.py`
- Zmień: `backend/shops/views.py:794` (enum i opis parametru `stock`)
- Zmień: `mobile/src/app/shops/[id]/products.tsx` (chip „Kończy się”, `?stock=low_stock`)
- Test: `backend/shops/tests/test_products.py`, `mobile/src/__tests__/shop-products.test.tsx` (istniejący; jeśli
  ekran ma test pod inną nazwą — w nim)

**Interfejsy:**
- Daje: `Filter.LOW_STOCK = "low_stock"`, `Filter.VALUES = (ALL, OUT_OF_STOCK, LOW_STOCK)`;
  `def low_stock_threshold(shop) -> int` w `shops/products.py` —
  `ShopSettings.values["shopping"]["low_stock_threshold"]`
  z pamięci ustawień (bez zapytania do sklepu), domyślnie 2, gdy ustawień jeszcze nie odczytano.
- Daje: `GET /shops/{id}/products/?stock=low_stock` — produkty, które sklep liczy i mają od 1 do progu sztuk
  (wyprzedane nie: mają swój filtr), najnowsze pierwsze, ta sama strona `PAGE = 30`.

- [ ] **Krok 1: Testy backendu (czerwone)** w `test_products.py`, wzorem istniejących testów „sold out”:
  - `test_low_stock_threshold_from_the_settings`: `ShopSettings` z `{"shopping": {"low_stock_threshold": 5}}` → 5;
    bez `ShopSettings` → 2.
  - `test_woocommerce_low_stock_reads_the_stock_report`: pierwsze zapytanie
    `GET {url}/wp-json/wc-analytics/reports/stock?type=lowstock&per_page=31&page=1&orderby=date&order=desc`
    (dokładne parametry: `per_page = limit + 1`, `page = offset // limit + 1`) zwraca `[{"id": 12}, {"id": 9}]`,
    drugie `GET products?include=12,9&per_page=2&status=any&orderby=include` — wynik w kolejności raportu.
  - `test_woocommerce_nothing_low`: pusty raport → `ProductPage((), False)` i brak drugiego zapytania.
  - `test_prestashop_low_stock_uses_the_threshold`: `stock_availables` z `filter[quantity]=[1,5]` przy progu 5.
  - `test_magento_low_stock_between_one_and_the_threshold`: `inventory/source-items` z warunkami `quantity gt 0`
    i `quantity lteq 2` (dwie grupy filtrów `searchCriteria[filter_groups][…]`, jak buduje `Criteria().where`).
  - `test_fake_low_stock`: sklep testowy (`provisioning/fake.py`) zwraca produkty z `1 <= stock <= próg`.
  - `test_products_view_accepts_low_stock` i istniejący test 400 dla nieznanego filtra bez zmian.
- [ ] **Krok 2:**
  `docker compose exec -T backend pytest -q -p no:cacheprovider --create-db shops/tests/test_products.py`
  Oczekiwane: nowe testy FAIL (`AttributeError: LOW_STOCK` / 400 z widoku), reszta PASS.
- [ ] **Krok 3: Wdrożenie.**
  - WooCommerce: raport `wc-analytics/reports/stock?type=lowstock` (sprawdzony na sklepie 99: klucz aplikacji ma
    dostęp, zwraca `X-WP-Total`); próg bierze ze swojej opcji `woocommerce_notify_low_stock_amount`, którą aplikacja
    zapisuje z ustawienia `low_stock_threshold`, więc `low_stock_threshold(shop)` nie jest tu potrzebny. `has_more`
    z `limit + 1` wierszy raportu. `WooCommerceApi.address` (`shops/remote/woocommerce.py`) przepuszcza bez `wc/v3`
    tylko ścieżki `wp/`; dopisać tak samo `wc-analytics/` i wołać `api.get("wc-analytics/reports/stock", …)`.
  - PrestaShop: jak `OUT_OF_STOCK`, z zakresem `f"[1,{low_stock_threshold(shop)}]"`.
  - Magento: jak `OUT_OF_STOCK`, warunki `quantity gt 0` i `quantity lteq próg`, limit `MAX_SOLD_OUT`.
  - Widok: `enum=["out_of_stock", "low_stock"]`, opis „Tylko produkty, których brakuje albo zostało mało.”
- [ ] **Krok 4:** to samo polecenie co w kroku 2. Oczekiwane: wszystkie PASS.
- [ ] **Krok 5: Test ekranu produktów (czerwony):** `?stock=low_stock` w adresie zaznacza chip „Kończy się”
  i pyta `GET /shops/7/products/?stock=low_stock`; puste wyniki z tym filtrem mówią „Żaden produkt się nie kończy.”
- [ ] **Krok 6:** `STOCK_FILTERS` dostaje `{ value: 'low_stock', label: 'Kończy się' }` (między „Wszystkie”
  a „Brak w magazynie”); stan początkowy przyjmuje obie wartości z adresu. Test zielony.
- [ ] **Krok 7: Sprawdzenie na żywo (sklep 99, konto testowe).** W aplikacji włączyć liczenie sztuk jednemu
  produktowi i ustawić 1 szt. (zapis w sklepie testowym — dozwolone), potem
  `GET /api/shops/99/products/?stock=low_stock` zwraca ten produkt, a `?stock=out_of_stock` nie. PrestaShop
  i Magento na żywo wymagałyby nowych sklepów testowych — **przed** ich założeniem pytam właściciela; bez zgody
  zostają testy z podmienionym HTTP.
- [ ] **Krok 8:** lint, tsc, jest, pełny pytest w tle (~13 min). Notatka do commita, stop.

### Zadanie 2: Powitanie, pasek sprzedaży i wykres

**Pliki:**
- Utwórz: `mobile/src/lib/dashboard.ts`, `mobile/src/components/dashboard/greeting.tsx`,
  `mobile/src/components/dashboard/sales-strip.tsx`
- Zmień: `mobile/src/lib/format.ts` (`formatToday`, `formatAgo`), `mobile/src/lib/sales.ts` (`revenueChange`
  z porównaniem), `mobile/src/components/sales-chart.tsx` (dzisiejszy słupek), `mobile/src/constants/theme.ts`
  (`DashboardColumnsBreakpoint = 1280`), `mobile/src/app/shops/[id]/index.tsx`
- Usuń: `mobile/src/components/sales-summary.tsx` (zastępuje go pasek; nie jest używany gdzie indziej) i jego test
- Test: `mobile/src/lib/__tests__/dashboard.test.ts`, `mobile/src/lib/__tests__/format.test.ts`,
  `mobile/src/components/__tests__/dashboard-greeting.test.tsx`, `…/sales-strip.test.tsx`, `…/sales-chart.test.tsx`,
  `mobile/src/__tests__/shop-screen.test.tsx`

**Interfejsy:**
- Daje (`lib/format.ts`): `formatToday(now = new Date()): string` → „Poniedziałek, 30 listopada”;
  `formatAgo(iso: string, now = new Date()): string` → „przed chwilą” (< 1 min), „12 min temu”, „3 godz. temu”
  (ten sam dzień), „wczoraj, 10:42”, dalej jak `formatMoment`.
- Daje (`lib/sales.ts`): `revenueChange(current, previous, against: Comparison = LAST_30)`, gdzie
  `type Comparison = { versus: string; same: string; none: string }` i stałe
  `YESTERDAY = { versus: 'względem wczoraj', same: 'Tyle samo co wczoraj', none: 'Wczoraj bez sprzedaży' }`,
  `LAST_7 = { versus: 'względem poprzednich 7 dni', same: 'Tyle samo co w poprzednich 7 dniach',
  none: 'W poprzednich 7 dniach bez sprzedaży' }`, `LAST_30` (dzisiejsze teksty). Wywołania bez trzeciego
  argumentu działają jak dziś.
- Daje (`lib/dashboard.ts`): `sumDays(days: SalesDay[]): SalesPeriod`; `trailing(days, length): [SalesPeriod,
  SalesPeriod]` — ostatnie `length` dni i tyle samo przed nimi z `daily` (dziś to ostatni dzień);
  `waitingSentence(toHandle: ShopSales['to_handle']): string`; `greeting(firstName: string): string`.
- Daje: `<Greeting shop={ShopDetail} />`, `<SalesStrip shopId={number} />` (sam pobiera `/shops/{id}/sales/`
  z tym samym `refetchInterval` co dawne `SalesSummary`).

- [ ] **Krok 1: Testy czystych funkcji (czerwone).**
  - `waitingSentence`: `{new: 1, processing: 0}` → „Jedno nowe zamówienie czeka na potwierdzenie.”;
    `{new: 3, …}` → „3 nowe zamówienia czekają na potwierdzenie.”; `{new: 5, …}` → „5 nowych zamówień czeka na
    potwierdzenie.”; `{new: 0, processing: 2}` → „2 zamówienia w realizacji.”; zera → „Nic nie czeka na obsłużenie.”
  - `greeting('Ola')` → „Dzień dobry, Ola”; `greeting('')` → „Dzień dobry”.
  - `trailing(days30, 7)` sumuje dni 24–30 i 17–23; przy mniej niż `2 × length` dniach brakujące liczą się jako 0.
  - `formatToday(new Date(2026, 10, 30))` → „Poniedziałek, 30 listopada”; `formatAgo` na pięć przypadków wyżej.
  - `revenueChange(...YESTERDAY)`: 100 → 112 daje `{direction: 'up', text: '+12% względem wczoraj'}`; 0 → 0 daje
    `null` (bez „NaN%”).
- [ ] **Krok 2:** `npx jest --maxWorkers=2 src/lib` — nowe FAIL.
- [ ] **Krok 3:** wdrożenie funkcji; `npx jest --maxWorkers=2 src/lib` — PASS.
- [ ] **Krok 4: Testy komponentów (czerwone).**
  - Greeting: „Dzień dobry, Ola” (imię z `useAuth().user.first_name`), dzisiejsza data, zdanie z `to_handle`,
    przyciski „Otwórz sklep” (otwiera `shop.url`) i „Dodaj produkt” (`/shops/7/products/new`, tylko gdy sklep ma
    sekcję produktów); znaczniki „Sklep testowy” i „Obsługa” jak w dzisiejszym nagłówku; przy
    `synced_at === null` zamiast zdania „Odczytujemy zamówienia ze sklepu…”.
  - SalesStrip: trzy liczby „Dziś”, „7 dni”, „30 dni” z kwotą, liczbą zamówień i zmianą (strzałka + tekst, etykieta
    dostępności całym zdaniem), link „Szczegóły sprzedaży” → `sectionHref(7, 'sales')`; pod nimi `SalesChart`
    z `daily`. Sprzedaż `available: false` → nic.
  - SalesChart: ostatni słupek ma tło `accent`, pozostałe `chart` (test po `testID="bar-<date>"`).
- [ ] **Krok 5:** wdrożenie. Pulpit sklepu `active`: zamiast nagłówka z nazwą `Greeting`, potem `SalesStrip`, potem
  dotychczasowe części (bez `SalesSummary`). Nagłówek z nazwą zostaje dla pozostałych stanów. Na wąskim ekranie
  pasek to kolumna trzech wierszy (etykieta po lewej, kwota po prawej); od 640 px trzy kolumny.
  `shop-screen.test.tsx`: dotychczasowe testy nagłówka przenieść na stany nieaktywne, nowy test „działający sklep
  wita i pokazuje sprzedaż”.
- [ ] **Krok 6:** lint, tsc, jest; zrzuty `/shops/99` (1440, 1100, 390, 320; jasny, ciemny). Notatka, stop.

### Zadanie 3: „Do zrobienia” i ostatnie zamówienia

**Pliki:**
- Zmień: `mobile/src/components/shop-checklist.tsx`
- Utwórz: `mobile/src/components/dashboard/recent-orders.tsx`
- Zmień: `mobile/src/app/shops/[id]/index.tsx` (układ dwóch kolumn)
- Test: `mobile/src/components/__tests__/shop-checklist.test.tsx`, `…/recent-orders.test.tsx`,
  `mobile/src/__tests__/shop-screen.test.tsx`

**Interfejsy:**
- Konsumuje: `formatAgo` (zadanie 2), `ORDER_STATUS_COLORS` i `Badge` (istniejące), `DashboardColumnsBreakpoint`.
- Daje: `<RecentOrders shopId={number} limit={5} />` (dane z tej samej pamięci `/shops/{id}/sales/`, pole `recent`);
  `ShopChecklist` z tym samym API (`shop`, `onOpenSettings`).
- Daje: układ pulpitu — główna kolumna (`SalesStrip`, `RecentOrders`, w zadaniu 4 `LowStock`) i prawa (`ShopChecklist`,
  w zadaniach 4–5 `DiscountCard`, `Activity`); poniżej `DashboardColumnsBreakpoint` jedna kolumna w kolejności:
  powitanie, „Do zrobienia”, sprzedaż, zamówienia, magazyn, kod, aktywność.

- [ ] **Krok 1: Testy (czerwone).**
  - Checklist: nagłówek „Do zrobienia”, „3 z 9 gotowe”, pasek z 9 odcinkami (`testID="step-segment"`, zrobione
    z `accessibilityState.checked`), pierwszy niezrobiony krok rozwinięty z opisem i przyciskiem na tle `accentMuted`,
    „Ukryj” pyta i wysyła `PATCH {hidden: true}` (dotychczasowe testy zachowania bez zmian).
  - RecentOrders: 5 z 10 zamówień; na ≥ 1024 px tabela z nagłówkami „Numer”, „Klient”, „Kwota”, „Status”, „Kiedy”,
    na 390 px lista (numer, klient i czas w jednym wierszu, kwota i status w drugim); nowe zamówienie ma tło
    `accentMuted`; wiersz prowadzi do `/shops/7/orders/<external_id>`; czas z `formatAgo`; link „Wszystkie
    zamówienia”; brak zamówień → „Nie ma jeszcze zamówień.”; klient i kwota `numberOfLines={1}`.
- [ ] **Krok 2:** `npx jest --maxWorkers=2 src/components/__tests__/shop-checklist.test.tsx
  src/components/__tests__/recent-orders.test.tsx` — nowe FAIL.
- [ ] **Krok 3:** wdrożenie; lista startowa traci kartę (linie zamiast tła i ramki), zachowuje kroki, akcje
  i odpytywanie. Ukończona lista („Sklep jest gotowy do sprzedaży”) bez zmian w treści.
- [ ] **Krok 4:** te same testy PASS, potem lint, tsc, jest; zrzuty jak w zadaniu 2. Notatka, stop.

### Zadanie 4: Kończące się produkty i kod rabatowy

**Pliki:**
- Utwórz: `mobile/src/components/dashboard/low-stock.tsx`, `mobile/src/components/dashboard/discount-card.tsx`
- Zmień: `mobile/package.json` (`npx expo install expo-clipboard` — **pobranie z npm, zgoda właściciela przy
  przeglądzie tego planu**; moduł jest w Expo Go, więc bez nowej wersji aplikacji),
  `mobile/src/app/shops/[id]/index.tsx`
- Test: `mobile/src/components/__tests__/low-stock.test.tsx`, `…/discount-card.test.tsx`

**Interfejsy:**
- Konsumuje: `GET /shops/{id}/products/?stock=out_of_stock|low_stock` (zadanie 1), `ProductImage` i `stockLabel`
  z `product-row.tsx`, `discountValue`, `discountUses`, `DISCOUNT_STATES` z `lib/discounts.ts`.
- Daje: `<LowStock shopId={number} limit={5} />` — najpierw wyprzedane, potem kończące się, razem najwyżej 5;
  `<DiscountCard shopId={number} />` — najnowszy kod ze `state === 'on'` (API zwraca najnowsze pierwsze).

- [ ] **Krok 1: Testy (czerwone).**
  - LowStock: dwa zapytania; wiersz ma miniaturę, nazwę (`numberOfLines={1}`), cenę i znacznik „Brak” (`danger`)
    albo „3 szt., mało” (`warning`); wiersz prowadzi do produktu; link „Kończące się produkty” →
    `/shops/7/products?stock=low_stock`; oba puste → sekcji nie ma; błąd któregoś zapytania → pokazuje to, co
    przyszło, a przy obu błędach sekcji nie ma (bez komunikatu na pulpicie).
  - DiscountCard: kod krojem `mono`, „Kopiuj” woła `Clipboard.setStringAsync('ZIMA15')` i pokazuje „Skopiowano”;
    odrzucenie → `notify.error('Nie udało się skopiować kodu.')`; wartość z `discountValue` („−15%”), „Użyty 7 razy”
    z `discountUses`, znacznik „Aktywny”, link „Wszystkie rabaty” → `sectionHref(7, 'discounts')`. Bez działającego
    kodu: „Nie masz działającego kodu rabatowego.” i „Dodaj kod” → `/shops/7/discounts/new`. Błąd zapytania → nic.
- [ ] **Krok 2:** te testy FAIL (moduł `expo-clipboard` podmieniony w teście `jest.mock`).
- [ ] **Krok 3:** instalacja `expo-clipboard` (po zgodzie), wdrożenie, oba komponenty w układzie z zadania 3.
- [ ] **Krok 4:** testy PASS; lint, tsc, jest; zrzuty `/shops/99` z produktem na 1 szt. z zadania 1 i z kodem
  utworzonym w aplikacji na koncie testowym. Notatka, stop.

### Zadanie 5: „Ostatnio w sklepie” i dokumentacja

**Pliki:**
- Zmień: `mobile/src/lib/dashboard.ts` (`activityFeed`)
- Utwórz: `mobile/src/components/dashboard/activity.tsx`
- Zmień: `mobile/src/app/shops/[id]/index.tsx`, `docs/aplikacja-mobilna.md` (pulpit, komponenty `dashboard/`),
  spec — „Decyzje wykonawcy” (etap 3), `backend/README` lub opis API, jeśli wymienia filtry produktów
- Test: `mobile/src/lib/__tests__/dashboard.test.ts`, `mobile/src/components/__tests__/activity.test.tsx`

**Interfejsy:**
- Daje: `type ActivityItem = { key: string; title: string; detail: string; at: string; tone: ThemeColor }`;
  `activityFeed(recent: ShopOrder[], events: ShopEvent[] | undefined, limit = 6): ActivityItem[]` — zamówienia
  („Nowe zamówienie #1042”, szczegół: klient i kwota, czas `placed_at`, ton `accent` dla nowych, inaczej
  `textSecondary`) i zdarzenia historii (`title`, `detail`, `created_at`, ton `danger` przy `status === 'failed'`,
  inaczej `textSecondary`), od najnowszych, najwyżej `limit`.
- Daje: `<Activity shop={ShopDetail} />` — historia (`/shops/{id}/history/`) pobierana tylko dla właściciela
  (`useApiQuery(..., { enabled: shop.role === 'owner' })`); link „Cała historia” → `/shops/{id}/history`, tylko
  dla właściciela.

- [ ] **Krok 1: Testy (czerwone).** `activityFeed` łączy i sortuje dwa źródła, przycina do 6, bez historii daje same
  zamówienia; `Activity` dla obsługi nie pyta o `/history/` (sprawdzone w `mockApi` — brak wywołania) i nie
  pokazuje linku; czas z `formatAgo`; pusta oś → sekcji nie ma.
- [ ] **Krok 2:**
  `npx jest --maxWorkers=2 src/lib/__tests__/dashboard.test.ts src/components/__tests__/activity.test.tsx`
  — nowe FAIL.
- [ ] **Krok 3:** wdrożenie; sekcja w prawej kolumnie pod kodem rabatowym.
- [ ] **Krok 4:** testy PASS. Dokumentacja: opis pulpitu w `docs/aplikacja-mobilna.md`, w specu „Decyzje wykonawcy”:
  brak kolumny „Płatność”, zmiany dziś i 7 dni liczone z `daily`, puste sekcje znikają, dwie kolumny od 1280 px,
  dzisiejszy słupek w `accent` także na ekranie Sprzedaż.
- [ ] **Krok 5:** lint, tsc, jest; zrzuty całego pulpitu (1440, 1100, 390, 320; jasny, ciemny) jako właściciel;
  zrzut jako obsługa tylko z testów (bez drugiego konta na żywo). Notatka, stop.
