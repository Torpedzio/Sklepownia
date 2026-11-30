# Wygląd „Zaplecze”, etap 2: szkielet aplikacji — plan wdrożenia

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Cel:** w sklepie stałe menu: na szerokim ekranie boczne (przełącznik sklepów, sekcje, Pomoc, cichy link do panelu,
konto), na telefonie górny pasek z przełącznikiem i dolny pasek sekcji. Znikają nagłówki z „wstecz” i podwójne tytuły.

**Architektura:** ekran sklepu przenosi się z `app/shops/[id].tsx` do `app/shops/[id]/index.tsx`, a nowy
`app/shops/[id]/_layout.tsx` owija zagnieżdżony `Stack` ramką `ShopShell`. Ramka czyta sklep z tej samej pamięci
zapytań co ekrany (`useApiQuery`), więc nie dokłada zapytań poza listą sklepów (po otwarciu przełącznika)
i licznikiem nowych zamówień. Jakie sekcje widać, mówi jedna czysta funkcja `shopSections` (rola, stan sklepu).

**Technologie:** Expo SDK 58, expo-router (`Stack`, `unstable_settings.anchor`, `expo-router/testing-library`),
react-native-safe-area-context, jest-expo, RNTL v14.

**Spec:** [2026-11-30-wyglad-zaplecze-design.md](../specs/2026-11-30-wyglad-zaplecze-design.md), etap 2; wzór:
[aplikacja.html](../specs/wyglad-zaplecze/aplikacja.html) (`.side`, `.mtop`, `.tabs`).

## Ograniczenia globalne

- Sekcje i kolejność jak w specu: Pulpit, Zamówienia (licznik nowych), Produkty, Klienci, Rabaty, Sprzedaż, Zespół,
  Ustawienia; na dole Pomoc, cichy link do panelu (`panelTitle(shop.panel_name)`, np. „Panel WordPressa”) i konto.
- Boczne menu od `ShellBreakpoint = 1024` px szerokości okna (jak `@media (max-width:1023px)` we wzorze); węższe okno
  i telefon dostają górny i dolny pasek. Szerokość zawsze z `@/hooks/use-window-dimensions` (na webie zgodna
  z tym, co narysował serwer).
- Zespół, Ustawienia i link do panelu tylko dla właściciela (`role === 'owner'`). Sklep inny niż `active`
  (zakładany, z błędem, zawieszony): tylko Pulpit.
- Bez zmian w działaniu ekranów poza nawigacją (spec: „Czego nie robimy”). Bez wyszukiwarki i dzwonka ze szkicu:
  nie ma ich w etapie 2 specu ani w API.
- Kolory tylko z tokenów (`surfaceMuted` tło menu, `border` linie, `primaryMuted` wybrana sekcja, `accent`/`onAccent`
  licznik). Cele dotyku co najmniej 44 px. Tylko istniejące kroje i `Radius`.
- Każde zadanie kończy: z `mobile/` `npx expo lint`, `npx tsc --noEmit`, `npx jest --maxWorkers=2`; zrzuty
  `app-shot.mjs` na koncie testowym `claude-e2e-…` (sklep 99): `/shops/99`, `/shops/99/orders`,
  `/shops/99/orders/<id>`, `/shops/99/settings`, szerokość 1440 i 390, jasny i ciemny tryb. Potem krótka notatka
  do commita po polsku i stop; commit robi właściciel.
- Bez gołego `prettier` w `mobile/`, bez operacji na indeksie gita (pliki przenosi zwykłe `mv`); wiersze do 120 znaków.

## Na co uważać przy przeglądzie

1. **Wejście z powiadomienia prosto w zamówienie** (`/shops/7/orders/12`, zimny start): „wstecz” ma prowadzić
   na Pulpit tego sklepu, nie zamykać aplikacji. Zadanie 1 ma test z `renderRouter`.
2. **Przełączenie na sklep bez bieżącej sekcji** (z Zespołu na sklep, w którym ktoś jest obsługą, albo na sklep
   zakładany): ląduje na Pulpicie, nie na ekranie bez dostępu. Zadanie 2 ma test przełącznika.
3. **Sklep jeszcze się wczytuje albo zniknął (404)**: menu rysuje się bez sklepu (sam Pulpit, bez licznika
   i bez panelu), ekran pokazuje swój błąd. Zadanie 2 ma test.
4. **Formularz na telefonie z klawiaturą** (nowy produkt, edycja): dolny pasek nie może jechać nad klawiaturą,
   więc na ekranach szczegółów go nie ma. Zadanie 3 ma test.
5. **Długa nazwa sklepu i ekran 320 px**: nazwa w przełączniku ucina się w jednej linii, cztery pozycje dolnego
   paska mieszczą się. Zadanie 3 ma test `numberOfLines` i zrzut na 320 px.

---

### Zadanie 1: Zagnieżdżony stos sklepu

Bez zmian w wyglądzie: przygotowanie miejsca na ramkę.

**Pliki:**
- Przenieś: `mobile/src/app/shops/[id].tsx` → `mobile/src/app/shops/[id]/index.tsx` (`mv`; importy `@/` bez zmian)
- Utwórz: `mobile/src/app/shops/[id]/_layout.tsx`
- Utwórz: `mobile/src/constants/shop-sections.ts`
- Zmień: `mobile/src/app/_layout.tsx:99-115` (zamiast 17 wpisów `shops/[id]…` jeden: `shops/[id]`,
  `headerShown: false`)
- Test: `mobile/src/__tests__/shop-layout.test.tsx` (nowy; nie w `app/`, bo tam każdy plik to trasa),
  `mobile/src/constants/__tests__/shop-sections.test.ts` (nowy)

**Interfejsy:**
- Daje: `export const unstable_settings = { anchor: 'index' }` w `_layout.tsx` (`initialRouteName` jest w dokumentacji
  oznaczony jako przestarzały); `export function isSectionRoute(name: string): boolean` w `shop-sections.ts` —
  `true` dla nazw tras w stosie sklepu: `index`, `orders`, `products`, `customers`, `discounts`, `sales`, `team`,
  `settings`, `panel`, `more`; `false` dla szczegółów: `orders/[orderId]`, `products/new`, `products/categories`,
  `products/[productId]`, `products/[productId]/edit`, `customers/[customerId]`, `discounts/[discountId]`, `history`.

- [ ] **Krok 1: Testy, które nie przechodzą**

`shop-layout.test.tsx` z prawdziwym routerem (bez `jest.mock('expo-router')`), trasy-zaślepki obok prawdziwego
`app/shops/[id]/_layout`:

```tsx
import { renderRouter, screen } from 'expo-router/testing-library';
import { router } from 'expo-router';
import { act } from '@testing-library/react-native';
import ShopLayout from '@/app/shops/[id]/_layout';

const stub = (label: string) => () => <Text>{label}</Text>;
const routes = {
  'shops/[id]/_layout': ShopLayout,
  'shops/[id]/index': stub('Pulpit'),
  'shops/[id]/orders': stub('Zamówienia'),
  'shops/[id]/orders/[orderId]': stub('Zamówienie'),
};

test('opened straight on an order, going back shows the shop dashboard', async () => {
  await renderRouter(routes, { initialUrl: '/shops/7/orders/12' });
  expect(screen.getByText('Zamówienie')).toBeOnTheScreen();

  act(() => router.back());

  expect(screen).toHavePathname('/shops/7');
  expect(screen.getByText('Pulpit')).toBeOnTheScreen();
});
```

`shop-sections.test.ts`: `test.each` po wszystkich 18 nazwach z bloku „Interfejsy” → oczekiwane `isSectionRoute`.

- [ ] **Krok 2: Uruchom, mają nie przejść**

Run (z `mobile/`): `npx jest --maxWorkers=2 src/__tests__/shop-layout.test.tsx src/constants/__tests__/shop-sections.test.ts`
Expected: FAIL — brak modułów `@/app/shops/[id]/_layout` i `@/constants/shop-sections`.

- [ ] **Krok 3: Przenieś ekran, dodaj układ i `isSectionRoute`**

`_layout.tsx` renderuje `<Stack screenOptions={…}>` z tymi samymi `screenOptions` co korzeń
(`headerBackButtonDisplayMode: 'minimal'`, `headerShadowVisible: false`, `headerTitleStyle`) i 18 wpisami
`<Stack.Screen name=… options={{ title }} />` przeniesionymi z korzenia (tytuły bez zmian; `index`: „Sklep”).
Wspólne `screenOptions` korzenia wydziel do `export const stackScreenOptions` w `constants/theme.ts`, żeby oba
stosy miały je z jednego miejsca.

- [ ] **Krok 4: Uruchom, mają przejść; potem całość**

Run: to samo co w kroku 2, potem `npx jest --maxWorkers=2`.
Expected: PASS; stare testy ekranu sklepu (`import ShopScreen from '@/app/shops/[id]'`) dalej przechodzą, bo import
trafia w `index.tsx`.

- [ ] **Krok 5: Sprawdź w przeglądarce i notatka**

`npx expo lint`, `npx tsc --noEmit`, zrzuty jak w „Ograniczeniach”: wygląd bez zmian, strzałka wstecz z zamówienia
prowadzi do listy zamówień, z sklepu do listy sklepów. Notatka, np. „Ekrany sklepu we własnym stosie”. Stop.

---

### Zadanie 2: Boczne menu sklepu

**Pliki:**
- Zmień: `mobile/src/constants/shop-sections.ts` (sekcje, `sectionOf`)
- Zmień: `mobile/src/constants/theme.ts` (`ShellBreakpoint = 1024`, `SidebarWidth = 248`)
- Zmień: `mobile/src/components/icon.tsx` (nowe ikony, niżej)
- Zmień: `mobile/src/components/status-badge.tsx` (wydziel `shopStatusLook`)
- Utwórz: `mobile/src/components/shop-shell.tsx`, `mobile/src/components/shop-sidebar.tsx`,
  `mobile/src/components/shop-switcher.tsx`
- Zmień: `mobile/src/app/shops/[id]/_layout.tsx` (ramka, nagłówki zależne od szerokości)
- Zmień: `mobile/src/components/back-link.tsx` (nowy `BackLink`)
- Zmień: 8 ekranów szczegółów (lista w `isSectionRoute`): `backArrowOptions` → `<BackLink>`
- Test: `mobile/src/constants/__tests__/shop-sections.test.ts`, `mobile/src/components/__tests__/shop-sidebar.test.tsx`,
  `mobile/src/components/__tests__/shop-switcher.test.tsx` (nowe)

**Interfejsy:**
- Konsumuje: `isSectionRoute` z zadania 1.
- Daje:
  - `type ShopSectionKey = 'index' | 'orders' | 'products' | 'customers' | 'discounts' | 'sales' | 'team' | 'settings'`
  - `type ShopSection = { key: ShopSectionKey; title: string; icon: IconName }`
  - `shopSections(shop: Pick<Shop, 'status' | 'role'> | undefined): ShopSection[]` — kolejność i tytuły ze specu
    („Rabaty”, nie „Kody rabatowe”); `undefined` (wczytywanie) i sklep nieaktywny → tylko Pulpit
  - `sectionHref(shopId: number | string, key: ShopSectionKey): Href` — `index` → `/shops/[id]`
  - `sectionOf(pathname: string): ShopSectionKey | 'panel' | 'more'` — `/shops/7` → `index`,
    `/shops/7/orders/12` → `orders`, `/shops/7/products/categories` → `products`, `/shops/7/history` → `team`,
    `/shops/7/panel` → `panel`, `/shops/7/more` → `more`
  - `shopStatusLook(shop: Shop): { label: string; color: ThemeColor }` w `status-badge.tsx` (ten sam opis i kolor
    co `ShopStatusBadge`, łącznie z „nie działa” przy `down_since`)
  - `useShellWide(): boolean` w `shop-shell.tsx` (`width >= ShellBreakpoint`)
  - `<ShopSwitcher shop={ShopDetail | undefined} />`, `<BackLink fallback={Href} label={string} />`
- Ikony (`[SF Symbol, Material]`): `dashboard: ['square.grid.2x2', 'space_dashboard']`,
  `orders: ['bag', 'receipt_long']`, `products: ['tag', 'sell']`, `customers: ['person.2', 'group']`,
  `team: ['person.badge.key', 'badge']`, `updown: ['chevron.up.chevron.down', 'unfold_more']`,
  `more: ['ellipsis', 'more_horiz']`; Rabaty `percent`, Sprzedaż `chart`, Ustawienia `admin`, Pomoc `help` już są.

- [ ] **Krok 1: Testy, które nie przechodzą**

`shop-sections.test.ts`:
- `shopSections({ status: 'active', role: 'owner' })` → klucze `['index','orders','products','customers','discounts','sales','team','settings']`
- `role: 'staff'` → bez `team` i `settings`
- `status: 'provisioning'`, `'failed'`, `'suspended'` i `undefined` → `['index']`
- `sectionOf` dla sześciu ścieżek z bloku „Interfejsy”

`shop-sidebar.test.tsx` (mock routera z `@/testing/router`, `mockApi` z `@/testing/api`, `shopDetail`/`shopSales`
z `@/testing/fixtures`; `usePathname` → `/shops/7/orders/12`):
- `the current section is marked`: wiersz „Zamówienia” ma `accessibilityState.selected === true`, „Pulpit” nie
- `new orders are counted`: `to_handle.new = 3` → tekst „3” z etykietą „3 nowe”; `5` → „5 nowych”; `0` → brak licznika
- `the staff sees no team, settings or panel`: brak „Zespół”, „Ustawienia”, „Panel WordPressa”
- `the owner gets a quiet link to the panel`: „Panel WordPressa” prowadzi do `/shops/[id]/panel`
- `while the shop loads, only the dashboard`: `GET /shops/7/` nie odpowiedziało → tylko „Pulpit”, bez `GET …/sales/`
- `the account row names the person and their plan`: imię (albo e-mail, gdy brak imienia), `user.plan`
  albo „Bez planu”; naciśnięcie → `/account`
- naciśnięcie „Produkty” → `router.push(sectionHref(7, 'products'))`

`shop-switcher.test.tsx`:
- otwarcie pobiera `GET /shops/` (dopiero po naciśnięciu, nie wcześniej) i pokazuje nazwy z bieżącym zaznaczonym
- wybór innego aktywnego sklepu (właściciel) na `/shops/7/team` → `router.replace(sectionHref(9, 'team'))`
- wybór sklepu, w którym ktoś jest obsługą, na `/shops/7/team` → `router.replace(sectionHref(9, 'index'))`;
  to samo dla sklepu `provisioning`
- „Wszystkie sklepy” → `router.replace('/shops')`
- nazwa w przycisku ma `numberOfLines={1}`

- [ ] **Krok 2: Uruchom, mają nie przejść**

Run: `npx jest --maxWorkers=2 src/constants/__tests__/shop-sections.test.ts src/components/__tests__/shop-sidebar.test.tsx src/components/__tests__/shop-switcher.test.tsx`
Expected: FAIL — brak `shopSections`, `ShopSidebar`, `ShopSwitcher`.

- [ ] **Krok 3: `shopSections`, `sectionOf`, `shopStatusLook`, ikony**

- [ ] **Krok 4: `ShopSidebar` i `ShopSwitcher`**

Układ jak `.side` we wzorze: `Logo` (link do `/`), „Moje sklepy /” (link do `/shops`), przełącznik (kwadrat
z pierwszą literą nazwy na `primaryMuted`, nazwa, kropka i opis z `shopStatusLook`, ikona `updown`), adres sklepu
fontem `mono` (otwiera sklep, ikona `external`), sekcje, a przy dole Pomoc (`/help`), link do panelu (tekst
`textSecondary`, rozmiar `small`) i wiersz konta. Wiersz sekcji: wysokość 44, `Radius.medium`, wybrany na
`primaryMuted`, licznik na `accent` z `onAccent`, `Radius.small`. Sklep z `useApiQuery<ShopDetail>('/shops/${id}/')`,
licznik z `useApiQuery<ShopSales>('/shops/${id}/sales/', { enabled: shop?.status === 'active' })`.
Przełącznik otwiera `Modal` (przezroczysty, zamyka go naciśnięcie tła i klawisz Esc na webie) z listą
`useApiQuery<Shop[]>('/shops/', { enabled: open })`; przy wyborze cel to bieżąca sekcja (`sectionOf`), jeśli
jest w `shopSections(cel)`, inaczej Pulpit; `more` i `panel` też prowadzą na Pulpit.

- [ ] **Krok 5: Ramka w układzie i `BackLink`**

`ShopShell` (props `children` = stos): `useShellWide()` → wiersz: `ShopSidebar` (szerokość `SidebarWidth`, tło
`surfaceMuted`, prawa linia `border`, pełna wysokość, przewija się samo) + stos (`flex: 1`); węższe → sam stos
(paski w zadaniu 3). W `_layout.tsx` `screenOptions` zależne od trasy:
`headerShown: !wide && (isSectionRoute(route.name) || Platform.OS !== 'web')`, a na szczegółach
`headerTitle: ''` (tytuł jest na stronie; `title` zostaje dla karty przeglądarki).
`BackLink`: wiersz ze strzałką `chevronLeft` i podpisem nad tytułem strony, rysowany tylko gdy nagłówka stosu nie ma
(web albo szeroki ekran); `router.canGoBack() ? router.back() : router.replace(fallback)`. Na każdym z 8 ekranów
szczegółów: usuń `backArrowOptions`, wstaw `<BackLink>` z tym samym `fallback`, podpisem z nazwą rodzica
(„Zamówienia”, „Produkty”, „Produkt”, „Klienci”, „Rabaty”, „Zespół”) i sprawdź, że strona ma własny tytuł
`ThemedText type="title"`; gdzie go nie ma, dodaj ten z `options.title`.

- [ ] **Krok 6: Uruchom testy z kroku 2, potem całość**

Expected: PASS, cały `npx jest --maxWorkers=2` zielony.

- [ ] **Krok 7: Zrzuty i notatka**

1440 jasny i ciemny: menu jak `.side` we wzorze, zaznaczona bieżąca sekcja, licznik przy Zamówieniach (jeśli
sklep 99 ma nowe), szczegół zamówienia z „← Zamówienia” i bez nagłówka stosu; 390: jak dotąd (nagłówki stosu).
`expo lint`, `tsc`. Notatka: „Boczne menu sklepu z przełącznikiem sklepów”. Stop.

---

### Zadanie 3: Paski sklepu na telefonie i „Więcej”

**Pliki:**
- Utwórz: `mobile/src/components/shop-bars.tsx` (`ShopTopBar`, `ShopTabBar`)
- Utwórz: `mobile/src/app/shops/[id]/more.tsx` (+ wpis `more` w `_layout.tsx`, tytuł „Więcej”)
- Zmień: `mobile/src/components/shop-shell.tsx`, `mobile/src/app/shops/[id]/_layout.tsx`
- Zmień: 10 ekranów sekcji (`index`, `orders`, `products`, `customers`, `discounts`, `sales`, `team`, `settings`,
  `panel`, `more`): usuń `backArrowOptions`
- Test: `mobile/src/components/__tests__/shop-bars.test.tsx`, `mobile/src/__tests__/shop-more.test.tsx` (nowe)

**Interfejsy:**
- Konsumuje: `shopSections`, `sectionHref`, `sectionOf`, `isSectionRoute`, `ShopSwitcher`, `useShellWide` z zadania 2.
- Daje: `tabSections(sections: ShopSection[]): (ShopSectionKey | 'more')[]` w `shop-sections.ts` — `index`,
  `orders`, `products` (te z nich, które są w `sections`) i zawsze `more`.

- [ ] **Krok 1: Testy, które nie przechodzą**

`shop-bars.test.tsx`:
- właściciel, sklep aktywny: dolny pasek „Pulpit”, „Zamówienia”, „Produkty”, „Więcej”; licznik nowych przy Zamówieniach
- sklep zakładany: „Pulpit”, „Więcej”
- `usePathname` → `/shops/7/more`: zaznaczone „Więcej”; `/shops/7/customers`: też „Więcej” (sekcja spoza paska)
- `usePathname` → `/shops/7/products/new`: dolnego paska nie ma (`queryByRole('tablist')` → null)
- górny pasek ma przełącznik z nazwą sklepu
- `tabSections` z `shopSections` dla właściciela, obsługi i sklepu nieaktywnego

`shop-more.test.tsx` (ekran `@/app/shops/[id]/more`):
- właściciel: „Klienci”, „Rabaty”, „Sprzedaż”, „Zespół”, „Ustawienia”, potem „Panel WordPressa”, „Pomoc”, „Konto”,
  „Wszystkie sklepy”; naciśnięcie „Rabaty” → `router.push(sectionHref(7, 'discounts'))`
- obsługa: bez „Zespół”, „Ustawienia”, „Panel WordPressa”
- sklep zakładany: tylko „Pomoc”, „Konto”, „Wszystkie sklepy”

- [ ] **Krok 2: Uruchom, mają nie przejść**

Run: `npx jest --maxWorkers=2 src/components/__tests__/shop-bars.test.tsx src/__tests__/shop-more.test.tsx`
Expected: FAIL — brak `shop-bars` i trasy `more`.

- [ ] **Krok 3: Paski i „Więcej”**

`ShopTopBar` jak `.mtop`: tło `background`, dolna linia `border`, górny margines `useSafeAreaInsets().top`,
przełącznik na całą szerokość. `ShopTabBar` jak `.tabs`: `accessibilityRole="tablist"`, cztery równe kolumny
(ikona 22, podpis 12 px), górna linia `border`, dolny margines `insets.bottom`, licznik jak w menu bocznym;
rysowany tylko gdy `isSectionRoute` dla bieżącej ścieżki (szczegóły i formularze go nie mają). „Więcej”: lista
wierszy (ikona, nazwa, `chevron`) dzielona liniami, z sekcjami spoza paska, a pod linią panel (właściciel, sklep
aktywny), Pomoc, Konto i „Wszystkie sklepy” (`router.replace('/shops')`).

- [ ] **Krok 4: Ramka i nagłówki na wąskim ekranie**

`ShopShell` na wąskim: kolumna `ShopTopBar` / stos (`flex: 1`) / `ShopTabBar`. Ostateczna reguła nagłówka w
`_layout.tsx`: `headerShown: !wide && !isSectionRoute(route.name) && Platform.OS !== 'web'` — sekcje bez nagłówka
wszędzie, szczegóły z natywnym nagłówkiem (sama strzałka) tylko w aplikacji na telefonie; `BackLink` z zadania 2
rysuje się dokładnie wtedy, gdy tego nagłówka nie ma. Usuń `backArrowOptions` z 10 ekranów sekcji (ich nagłówka
już nie widać); `exitArrowOptions` i użycia poza sklepem zostają.

- [ ] **Krok 5: Testy z kroku 2, potem całość**

Expected: PASS, cały `npx jest --maxWorkers=2` zielony.

- [ ] **Krok 6: Zrzuty i notatka**

390 i 320, jasny i ciemny: górny pasek z przełącznikiem, dolny pasek, „Więcej”, szczegół zamówienia z „← Zamówienia”
i bez dolnego paska; długa nazwa sklepu ucięta w jednej linii. 1440 bez zmian względem zadania 2. Notatka:
„Paski sklepu na telefonie i ekran Więcej”. Stop.

---

### Zadanie 4: Pulpit bez przycisków nawigacji, opis w dokumentacji

**Pliki:**
- Zmień: `mobile/src/components/sales-summary.tsx` (usuń pięć przycisków przejścia do sekcji; liczby zostają)
- Zmień: `mobile/src/components/__tests__/` — testy, które naciskały te przyciski
- Zmień: `docs/aplikacja-mobilna.md` (nawigacja: menu boczne od 1024 px, paski na telefonie, „Więcej”, reguła
  nagłówków i `BackLink`, `anchor` dla wejść z powiadomień)
- Zmień: `docs/superpowers/specs/2026-11-30-wyglad-zaplecze-design.md` (w „Decyzjach wykonawcy”: dolny pasek
  zamiast listy pod pulpitem; usunięte przyciski sekcji z pulpitu; bez wyszukiwarki i dzwonka)

- [ ] **Krok 1: Test, który nie przechodzi**

W teście `SalesSummary`: `expect(screen.queryByRole('button', { name: /Zamówienia/ })).toBeNull()` (i tak samo
Sprzedaż, Produkty, Klienci, Rabaty), a kwoty i liczba „do obsłużenia” dalej na ekranie.

- [ ] **Krok 2: Uruchom, ma nie przejść** — Expected: FAIL, przyciski są.

- [ ] **Krok 3: Usuń przyciski, popraw testy, które ich używały, dopisz dokumentację**

- [ ] **Krok 4: Całość** — `npx jest --maxWorkers=2`, `npx expo lint`, `npx tsc --noEmit`. Expected: zielone.

- [ ] **Krok 5: Zrzuty Pulpitu (1440, 390, oba tryby) i notatka**: „Sekcje sklepu tylko w menu; opis nawigacji”.
  Stop.
