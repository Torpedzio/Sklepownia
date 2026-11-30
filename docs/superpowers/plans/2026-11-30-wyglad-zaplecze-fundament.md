# Wygląd „Zaplecze”, etap 1: fundament — plan wdrożenia

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Cel:** cała aplikacja dostaje paletę, kroje, kontrolki i znak marki wariantu „Zaplecze”, bez zmiany układu ekranów.

**Architektura:** wszystko idzie przez istniejące tokeny (`Colors`, `Fonts`, `Radius` w `constants/theme.ts`)
i kontrolki z `components/ui/`, więc ekrany zmieniają się same. Nazwy tokenów zostają (mniej zmian w ekranach);
dochodzą trzy nowe: `borderStrong`, `successMuted`, `warningMuted`. Markiza znika, logo dostaje znak paragonu.

**Technologie:** Expo SDK 58, React Native 0.88, expo-router, expo-font, expo-image, jest-expo,
`@expo-google-fonts/instrument-sans`, `@expo-google-fonts/spline-sans-mono`.

**Spec:** [2026-11-30-wyglad-zaplecze-design.md](../specs/2026-11-30-wyglad-zaplecze-design.md)

## Ograniczenia globalne

- Wartości kolorów dokładnie jak w tabeli „Kolory” w specu (jasny i ciemny tryb).
- Pary tekst/tło co najmniej 4,5:1 w obu trybach.
- Kroje: Instrument Sans 400/500/600/700 (pełna szerokość), Spline Sans Mono 400; żadnych innych.
- Każde zadanie kończy: `npx expo lint`, `npx tsc --noEmit`, `npx jest --maxWorkers=2` (z `mobile/`), zrzuty
  ekranów i krótka notatka do commita po polsku. Commit robi właściciel; po zadaniu stop.
- Bez gołego `prettier` w `mobile/`; wiersze do 120 znaków; komentarze i teksty jak w reszcie kodu.
- Zrzuty: `app-shot.mjs` ze scratchpada sesji, konto testowe `claude-e2e-…` ze sklepem testowym (nie konta
  właściciela). Ekrany: `/`, `/sign-in`, `/shops`, `/shops/<id>`, `/shops/<id>/orders`, `/shops/<id>/settings`,
  `/account`; szerokość 1440 i 390; jasny i ciemny tryb (`Emulation.setEmulatedMedia`, `prefers-color-scheme`).

## Na co uważać przy przeglądzie

1. **Ciemny tryb na grafitowych panelach.** `primary` w ciemnym trybie jest jasny (`#EDEDEF`), więc tekst i ikony
   na tle `primary` muszą używać `onPrimary`, nie bieli ani `receipt` (panel logowania, pas „Załóż sklep”,
   awatar, numerki w poradniku logowania, ikona po płatności, przycisk „do góry”). Zadanie 1 to sprawdza
   i ma na to test logo.
2. **Strona z serwera przed wczytaniem JS.** Kolory idą przez zmienne CSS; nowy token bez wartości w jednym
   trybie dałby pusty kolor. Zadanie 1 ma test zgodności kluczy obu trybów.
3. **Kroje, które się nie wczytały.** Telefon pokazuje wtedy czcionkę systemową; żaden token nie może
   wskazywać kroju, którego nie ładujemy. Zadanie 2 ma na to test.
4. **Polskie znaki w Spline Sans Mono** (paragon: „Zakładamy…”, „Gotowe”). Zadanie 2 sprawdza je w przeglądarce.
5. **Dłuższe słowa na wąskim ekranie.** Instrument Sans bez zwężania jest szerszy od Figtree; nazwy sklepów,
   przyciski obok siebie i znaczniki na 390 px nie mogą wychodzić poza ekran. Zadanie 3 ogląda to na zrzutach.

---

### Zadanie 1: Paleta „Zaplecze” i kolory statusów

**Pliki:**
- Zmień: `mobile/src/constants/theme.ts` (`Colors`, komentarz nad nim)
- Zmień: `mobile/src/components/status-badge.tsx` (mapa statusów, eksport)
- Zmień: `mobile/src/lib/sales.ts:36-42` (`ORDER_STATUS_COLORS`)
- Zmień: `mobile/src/app/billing/index.tsx:23-24`, `mobile/src/app/(tabs)/account.tsx:99`,
  `mobile/src/app/shops/[id]/history.tsx:142`, `mobile/src/app/shops/[id]/team.tsx:222`,
  `mobile/src/app/shops/[id]/products/[productId].tsx:124`
- Zmień: `mobile/src/components/feature-slides.tsx:70`
- Zmień: `docs/aplikacja-mobilna.md` (sekcja „Wygląd”: zamiast „zielony szyld” — grafit i biel z żółtym akcentem)
- Test: `mobile/src/constants/__tests__/theme.test.ts` (nowy)

**Interfejsy:**
- Daje: tokeny `borderStrong`, `successMuted`, `warningMuted` w `ThemeColor`;
  `export const SHOP_STATUS_COLORS: Record<ShopStatus, readonly [ThemeColor, ThemeColor]>` w `status-badge.tsx`.

- [ ] **Krok 1: Napisz test** `theme.test.ts` z pomocnikiem `contrast(a, b)` (luminancja względna WCAG 2.x z hex):
  - `light and dark define the same tokens`: `Object.keys(Colors.dark).sort()` równe `Object.keys(Colors.light).sort()`.
  - `text pairs reach 4.5:1 in both modes`: dla `light` i `dark` pary `text/background`, `textSecondary/background`,
    `textSecondary/surfaceMuted`, `textSecondary/primaryMuted`, `onPrimary/primary`, `onAccent/accent`,
    `text/accentMuted`, `onDanger/danger`, `danger/background`, `success/background`, `warning/background`
    mają `contrast >= 4.5`.
  - `status labels reach 4.5:1 on their backgrounds`: każda para z `Object.values(SHOP_STATUS_COLORS)` i
    `Object.values(ORDER_STATUS_COLORS)` w obu trybach ma `contrast >= 4.5`.
- [ ] **Krok 2: Uruchom i zobacz porażkę**
  `npx jest src/constants/__tests__/theme.test.ts` → FAIL (`SHOP_STATUS_COLORS` nie istnieje, brak `successMuted`).
- [ ] **Krok 3: Wpisz kolory** z tabeli w specu do `Colors.light` i `Colors.dark`. `receipt` `#FFFFFF`/`#F7F7F2`,
  `receiptInk` `#17171A`, `receiptMuted` `#6B6C73` w obu trybach.
- [ ] **Krok 4: Przemapuj statusy.** Sklep: `pending`/`provisioning` → `['warning','warningMuted']`,
  `active` → `['success','successMuted']`, `failed` → `['danger','dangerMuted']`, `suspended`/`deleted` →
  `['textSecondary','surfaceMuted']`. Zamówienia: `new` → `['onAccent','accent']`, `processing` →
  `['warning','warningMuted']`, `completed`/`unfinished` → `['textSecondary','surfaceMuted']`, `cancelled` →
  `['danger','dangerMuted']`. Pozostałe pary `success`+`primaryMuted` → `successMuted`, `warning`+`accentMuted` →
  `warningMuted` (pliki z listy wyżej). `drawnTones` w `feature-slides.tsx`:
  `[Colors.light.primary, Colors.light.chart, theme.primaryMuted]` (rysowane tła zostają ciemne w obu trybach).
- [ ] **Krok 5: Sprawdź grafitowe tła.** `grep -rn "backgroundColor: theme.primary\b" mobile/src` — tekst i ikony
  na tych tłach mają kolor `onPrimary`; popraw, gdzie jest inaczej (logo poprawia zadanie 4).
- [ ] **Krok 6: Testy i zrzuty** — test z kroku 1 PASS, potem lint, tsc, cały jest; zrzuty ekranów z listy
  w obu trybach. Szukaj: niewidocznych ramek, tekstu bez kontrastu, zielonych resztek.
- [ ] **Krok 7: Stop.** Notatka: „Paleta Zaplecza: grafit, biel i żółty akcent; nowe tła statusów”.

Decyzje podjęte przy wykonaniu:
- `accent` to żółty z logo właściciela (`#FFCC00`, z `images/logo_jasne.png`), nie `#FFB800` ze szkicu;
  `accentMuted` `#FFFAE6` / `#201C10`. Kontrast `onAccent` na nim rośnie.
- Test `inverted logo stays readable on the dark-mode panel` i poprawka koloru słowa w `logo.tsx`
  (`onPrimary` zamiast `receipt`) przeszły z zadania 4 tutaj: po zmianie palety słowo „Sklepownia” na
  panelu logowania znikało w ciemnym trybie, a commit z paletą nie może tego psuć.
- `seo.test.tsx` czyta ciemne tło z `Colors` zamiast wpisanego na sztywno `#0E1526`.

### Zadanie 2: Kroje Instrument Sans i Spline Sans Mono

**Pliki:**
- Zmień: `mobile/package.json`, `mobile/package-lock.json` (`npx expo install @expo-google-fonts/instrument-sans
  @expo-google-fonts/spline-sans-mono`, `npm uninstall @expo-google-fonts/bricolage-grotesque
  @expo-google-fonts/figtree`)
- Utwórz: `mobile/src/constants/fonts.ts`
- Zmień: `mobile/src/constants/theme.ts` (`Fonts`), `mobile/src/app/_layout.tsx:1-38`,
  `mobile/src/components/themed-text.tsx`
- Zmień: `docs/aplikacja-mobilna.md` (zdanie o czcionkach w „Wygląd”); `transformIgnorePatterns` w jest
  obejmuje już `@expo-google-fonts/.*`
- Test: `mobile/src/constants/__tests__/fonts.test.ts`, `mobile/src/components/__tests__/themed-text.test.tsx` (nowe)

**Interfejsy:**
- Daje: `export const FontFiles: Record<string, number>` w `fonts.ts` — klucze `InstrumentSans_400Regular`,
  `InstrumentSans_500Medium`, `InstrumentSans_600SemiBold`, `InstrumentSans_700Bold`, `SplineSansMono_400Regular`.
- `Fonts` zachowuje klucze: `display`, `displayMedium`, `bodySemiBold` → `InstrumentSans_600SemiBold`;
  `body` → `InstrumentSans_400Regular`; `bodyMedium` → `InstrumentSans_500Medium`; `bodyBold` →
  `InstrumentSans_700Bold`; `mono` → `SplineSansMono_400Regular` (w przeglądarce z zapasowymi krojami jak dziś).

- [ ] **Krok 1: Napisz testy.**
  - `fonts.test.ts` — `every font the theme names is loaded at start`: każda wartość `Fonts` jest kluczem
    `FontFiles`; `only Instrument Sans and Spline Sans Mono`: każda wartość pasuje do
    `/^(InstrumentSans|SplineSansMono)_/`.
  - `themed-text.test.tsx` — `links are underlined in the text color`: `<ThemedText type="link">Cennik</ThemedText>`
    ma styl `{ textDecorationLine: 'underline', color: Colors.light.text }`.
- [ ] **Krok 2: Uruchom i zobacz porażkę** — FAIL (brak `fonts.ts`, link bez podkreślenia).
- [ ] **Krok 3: Zainstaluj pakiety i utwórz `FontFiles`**; `_layout.tsx` ładuje
  `Object.fromEntries(Object.entries(FontFiles).map(([name, file]) => [name, font(file)]))`.
- [ ] **Krok 4: Przepisz `Fonts` i skalę w `ThemedText`:** `display` 52/56, odstęp liter −1.6; `title` 34/40, −0.9;
  `subtitle` 24/30, −0.5; `heading` 18/24, −0.2 (`displayMedium`); `lead` 19/29; `default` 16/24; `small` 14/20;
  `smallBold` 14/20 (`bodySemiBold`); `link` 16/24 (`bodySemiBold`, kolor `text`, podkreślenie); `mono` 13/20.
- [ ] **Krok 5: Testy PASS**, lint, tsc, cały jest.
- [ ] **Krok 6: Polskie znaki.** W przeglądarce: zrzut paragonu na `/` i `/shops/new` (kroki zakładania) oraz
  `document.fonts.check('13px "SplineSansMono_400Regular"', 'ąęłżźćńóś')` → `true`.
- [ ] **Krok 7: Zrzuty** ekranów z listy; nagłówki natywne (iOS/Android) dostają krój z `headerTitleStyle`.
- [ ] **Krok 8: Stop.** Notatka: „Kroje Instrument Sans i Spline Sans Mono zamiast Bricolage i Figtree”.

Decyzje podjęte przy wykonaniu:
- Paragon ma pogrubiony tytuł i sumę (`fontWeight: '700'` na kroju maszynowym), a z samą grubością 400
  przeglądarka podrabia pogrubienie, a Android może pokazać zwykły krój. Doszedł `Fonts.monoBold` →
  `SplineSansMono_600SemiBold` (też w `FontFiles`), paragon używa go zamiast `fontWeight`.
- Kroje importowane z podścieżek (`@expo-google-fonts/instrument-sans/400Regular`), żeby do aplikacji trafiały
  tylko używane grubości, nie wszystkie 8–14 plików pakietu.
- Strona `/docs/` w backendzie i szablony e-maili też mają stare kroje i kolory; dopisane do etapu 7 w specu.
- Instrument Sans ma ciasną kropkę przy cyfrach („34293.192”), więc adresy sklepów (nagłówek sklepu, lista
  sklepów, usuwanie konta) przeszły na `type="mono"` już teraz, jak przewiduje spec. Test w `shop-screen.test.tsx`.
- Instrument Sans ma wąską spację (0,17–0,2 em); w półgrubych nagłówkach 18 px wyrazy stoją ciasno
  („1 z 3 w planie”). To cecha kroju; zostaje, właściciel wie.

### Zadanie 3: Kontrolki i znaczniki w stylu „Zaplecza”

**Pliki:**
- Zmień: `mobile/src/constants/theme.ts` (`Radius`: `small` 6, `medium` 10, `large` 14, `pill` 999)
- Zmień: `mobile/src/components/ui/button.tsx`, `ui/text-field.tsx`, `ui/code-field.tsx`, `ui/chip-select.tsx`,
  `ui/switch-row.tsx`, `ui/note.tsx`, `ui/tooltip.tsx`
- Zmień: `mobile/src/components/status-badge.tsx` (`Badge`)
- Zmień: `mobile/src/app/index.tsx:210,217`, `mobile/src/app/about.tsx:36` (`variant="accent"` → domyślny)
- Zmień: `docs/aplikacja-mobilna.md` (wiersz `ui/Button…`, jeśli opisuje warianty)
- Test: istniejące testy ekranów i kontrolek; ten krok zmienia tylko wygląd

**Interfejsy:**
- `ButtonProps['variant']`: `'primary' | 'secondary' | 'ghost' | 'danger'` (bez `accent`; każde pozostałe użycie
  to błąd tsc).

- [ ] **Krok 1: Przyciski.** `primary` tło `primary`, tekst `onPrimary`; `secondary` tło `surface`, ramka
  `borderStrong`, tekst `text`; `ghost` tekst `text`; `danger` ramka i tekst `danger`. Ramka 1 px,
  `minHeight` 44 (zwykły) i 52 (duży), `borderRadius: Radius.medium`. Najechanie: przezroczystość 0.88,
  wciśnięcie 0.8, wyłączony 0.45; bez skalowania (usuń Reanimated z przycisku).
- [ ] **Krok 2: Pola i przełączniki.** Spoczynkowa ramka `borderStrong`, aktywna `primary`, błąd `danger`;
  zaznaczony chip: tło `primaryMuted`, ramka `primary`; `Radius.medium` w polach.
- [ ] **Krok 3: Znacznik.** `Badge`: `borderRadius: Radius.small`, wysokość ok. 24, kropka 6 px, etykieta `smallBold`.
- [ ] **Krok 4: Usuń `variant="accent"`** z `index.tsx` i `about.tsx`; lint, tsc, cały jest PASS.
  Decyzja z zadania 1: te przyciski stoją na grafitowym `CtaBand`, więc grafitowy przycisk byłby na nim
  niewidoczny. `CtaBand` dostaje wygląd ze szkicu (sekcja `.final`): tło `background`, linia `border` u góry,
  tytuł w kolorze `text`; przyciski `primary` i `secondary`.
- [ ] **Krok 5: Zrzuty** z listy, szczególnie 390 px: przyciski obok siebie, nazwy sklepów, znaczniki.
- [ ] **Krok 6: Stop.** Notatka: „Spokojniejsze przyciski, pola i znaczniki w stylu Zaplecza”.

Decyzje podjęte przy wykonaniu:
- Test `ui-look.test.tsx`: ramka pola w spoczynku, w skupieniu i przy błędzie; przycisk `secondary`; wygląd
  `CtaBand` (`testID="cta-band"`). Pozostałe zmiany sprawdzają istniejące testy i zrzuty.
- Przycisk ma styl bezpośrednio na `Pressable` (bez wewnętrznego `Animated.View`), a najechanie śledzi
  `onHoverIn`/`onHoverOut`, przekazując je dalej. `ghost` ma kolor `text`, nie `primary` (ten sam w obu trybach).
- „Napisz do nas” w „Jak to działa”: dla zalogowanych `primary` (jedyny przycisk), dla gości `secondary` obok
  „Załóż konto” (`primary`). Markiza w `CtaBand` zniknęła już teraz, bo pas nie ma grafitowego tła.
- Spec mówi „znaczniki 6, przyciski i pola 10” dla całej aplikacji, więc poza `Badge` promień 6 dostały też
  znaczniki na koncie, w planach i cenniku oraz napis na szyldzie sklepu; zakładki (górne menu, poradniki,
  menu ustawień) i krokomierz liczby sklepów `Radius.medium`. Kółka (ikony, awatary, numery kroków) zostają.
- Wszystkie ramki 1,5 px w aplikacji mają teraz 1 px, żeby panele nie były cięższe od pól. Kółko w liście
  startowej i ramka wybranego zdjęcia zostają przy 2 px (znaczą zaznaczenie; lista startowa zmieni się w etapie 3).
- Chipy menu ustawień i krokomierz mają ramkę `borderStrong` jak pola; wyłączony krokomierz 0.45 jak przycisk.

### Zadanie 4: Znak paragonu zamiast markizy

**Pliki:**
- Utwórz: `mobile/assets/images/logo-mark.svg` (viewBox `0 0 18 22`: paragon `#FFB800` z ząbkami u dołu, dwie
  linie `#17171A`; ścieżki z symbolu `#logo` w
  [strona-glowna.html](../specs/wyglad-zaplecze/strona-glowna.html))
- Zmień: `mobile/src/components/logo.tsx` (znak przez `expo-image`, 19×23; słowo w `onPrimary`, gdy `inverted`)
- Usuń: `mobile/src/components/awning.tsx`
- Zmień (usuń markizę): `components/site-header.tsx:22`, `components/app-tabs.web.tsx:41`,
  `components/auth-layout.tsx:27,49`, `components/cta-band.tsx:13`, `components/shop-sign.tsx:28`,
  `app/(tabs)/shops.tsx:85,148`, `app/(tabs)/account.tsx:85`, `components/feature-slides.tsx:33-34,149-152,172`
  (bez przesunięcia o `AWNING_HEIGHT`)
- Zmień: `docs/aplikacja-mobilna.md` (punkt i akapit o markizie w „Wygląd”, „górnym menu z markizą”, wiersz
  `FeatureSlides`; zdanie o ikonie strony zostaje do etapu 7)
- Test: `mobile/src/components/__tests__/logo.test.tsx` (nowy)

- [ ] **Krok 1: Napisz test** w `logo.test.tsx` (test koloru słowa na ciemnym panelu już tam jest, z zadania 1):
  `compact logo keeps the brand name for screen readers` — `<Logo compact />` ma etykietę „Sklepownia”
  i nie ma widocznego słowa; `the mark is the receipt image, not the awning` — znak to obraz `logo-mark.svg`.
- [ ] **Krok 2: Uruchom i zobacz porażkę** — FAIL (znak to jeszcze paski markizy).
- [ ] **Krok 3: Znak i logo**; sprawdź, że jest renderuje `.svg` (jeśli nie, dodaj `svg` do mapowania zasobów
  w konfiguracji jest i zapisz to w kroku).
- [ ] **Krok 4: Usuń markizę** z plików z listy i plik `awning.tsx`; `grep -rn "Awning\|AWNING" mobile/src` pusty.
- [ ] **Krok 5: Testy PASS**, lint, tsc, cały jest; zrzuty z listy w obu trybach (logo na jasnym i grafitowym tle).
- [ ] **Krok 6: Stop.** Notatka: „Znak paragonu w logo zamiast markizy”.
