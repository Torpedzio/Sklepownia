# Ograniczenia i plan

Stan na listopad 2026. Gdy coś z tej listy zostanie zrobione, usuń to stąd w tym samym commicie.

## Czego brakuje w funkcjach

- **Hasło w e-mailu:** dane logowania do panelu przychodzą zwykłym e-mailem. Bezpieczniejsze będzie logowanie
  jednym kliknięciem z aplikacji, bez przesyłania hasła.
- **Logowanie do panelu sklepu jednym kliknięciem.** Teraz aplikacja pokazuje login i hasło administratora.
  Pomysł: wtyczka „must-use” w WordPressie i jednorazowe linki logowania wydawane przez backend.
- **Atrybuty produktów według branży** (rozmiar, kolor, materiał), żeby filtry w sklepie miały z czego filtrować.
- **Ustawienia sklepu w aplikacji** obejmują podstawy, zakupy, płatności (przelew, przy odbiorze, Przelewy24 i PayU),
  wysyłkę w kraju sklepu, jedną stawkę VAT, region, dane firmy, logo i ikonę, motyw oraz regulamin i politykę
  prywatności. Brakuje kolorów motywu i wysyłki za granicę. W PrestaShop stawkę VAT wybiera się przy produkcie.
  Zmiana języka nie tłumaczy nazw produktów i kategorii.
- **Logo i dane firmy:** PrestaShop pokazuje NIP na fakturach, a nie w stopce, i bez logo pokazuje własne.
  Nowa stawka VAT produktu działa tylko dla produktów bez wariantów.
- **Regulamin i polityka prywatności sklepu** ([backend.md](backend.md#regulamin-i-polityka-prywatności)):
  - wzory napisaliśmy sami według ustawy o prawach konsumenta, ustawy o świadczeniu usług drogą elektroniczną i RODO;
    **przed udostępnieniem właścicielom musi je przejrzeć prawnik** (po poprawkach: nowe `VERSION`
    i `publish_shop_documents`);
  - tylko po polsku i tylko dla sklepów sprzedających z Polski, dla sprzedaży towarów; nie opisują żywności, leków,
    usług, treści cyfrowych, subskrypcji ani sprzedaży firmom na innych zasadach;
  - przycisk odstąpienia od umowy w sklepie, którego wymaga dyrektywa (UE) 2023/2673 (art. 11a dyrektywy
    2011/83/UE, od 19 czerwca 2026), nie jest zrobiony; do sprawdzenia z prawnikiem, czy i jak go dodać;
  - polityka prywatności wskazuje platformę (`INVOICE_SELLER_*`) jako podmiot przetwarzający dane klientów sklepu,
    więc platforma potrzebuje umowy powierzenia z właścicielami (np. w regulaminie usługi). Zdanie o braku
    przekazywania danych poza EOG zakłada hosting i poczta w EOG;
  - opisujemy tylko płatności i dostawy ustawione w aplikacji; metody dodane w panelu sklepu (np. Tpay, paczkomaty)
    nie trafiają do regulaminu;
  - dokumentów nie czytamy ze sklepu: zmiany zrobione w panelu nadpisze następna publikacja, a wyłączenie dokumentów
    z aplikacji tylko zatrzymuje aktualizacje (strony zostają);
  - starszy regulamin nie jest archiwizowany: klient widzi tylko aktualną wersję, a e-mail z zamówieniem nie ma
    dokumentów w załączniku (trwały nośnik).
- **Płatności online w sklepach** (Przelewy24, PayU):
  - tylko WooCommerce i PrestaShop; w Magento właściciel podłączy w panelu tylko wbudowany PayPal, bo Magento 2.4
    nie instaluje modułów z panelu (Extension Directory w Mage-OS pokazuje tylko polecenia `composer`), a moduł
    operatora wymaga dostępu do serwera;
  - wtyczki i moduły instalujemy w wersji przypiętej w kodzie i nie aktualizujemy ich z aplikacji (aktualizacja to
    nowa wersja w `ONLINE_PAYMENTS`, sprawdzona na sklepie; właściciel może też zaktualizować wtyczkę w panelu);
  - konto Przelewy24 w PrestaShop i punkt PayU ustawiamy dla domyślnej waluty sklepu; inne waluty są w panelu;
  - przy pierwszej instalacji włączamy tylko główną płatność operatora: raty, „Kup teraz, zapłać później”
    i widżety kredytowe PayU są wyłączone, a osobne metody (np. BLIK jako osobny przycisk) włącza się w panelu;
  - aplikacja nie sprawdza kluczy u operatora: błędny klucz wyjdzie dopiero przy pierwszej płatności.
    Sprawdzenie kluczy w API operatora (sandbox) i płatność testowa z aplikacji to następny krok;
  - adres IP serwera dla panelu Przelewy24 trzeba wpisać ręcznie w panelu admina (`Server.public_ip`);
  - inni operatorzy (Tpay, Stripe, PayPal) tylko w panelu sklepu.
- **Płatności, dalsze etapy** ([platnosci.md](platnosci.md)):
  - zawieszanie sklepów (stan `suspended`), gdy plan wygaśnie lub zostanie anulowany, i usuwanie po okresie przechowania;
  - zmiana karty z aplikacji (nowa płatność z zapisaniem karty);
  - faktury korygujące (np. przy zwrocie) i własne połączenie z KSeF bez Fakturowni;
  - regulamin i polityka prywatności jako strony, do których prowadzą zgody przy płatności;
  - zniżki, okresy próbne, plany roczne, inne metody płatności (BLIK, przelew), wypłata salda przy rezygnacji.
- **Zamówienia w aplikacji** można oznaczyć jako opłacone, wysłane (z numerem przesyłki) albo anulować. Zwroty,
  edycja pozycji i adresów, faktury oraz anulowanie zamówienia z fakturą w Magento zostają w panelu sklepu.
  W PrestaShop przesyłka idzie przewoźnikiem wybranym w zamówieniu (aplikacja nie zmienia przewoźnika), a numer
  przesyłki nie trafia do e-maila o wysyłce (klient widzi go w szczegółach zamówienia na koncie); numer
  przesyłki w WooCommerce widać w notatce dla klienta, bo sklep nie ma pola na niego bez wtyczki. Lista zamówień
  i sumy pochodzą z kopii z 90 dni (starsze są tylko w panelu), sumy liczą tylko walutę sklepu, a nowe zamówienie
  pojawia się w aplikacji z opóźnieniem do 15 minut (od razu po „Odśwież”). Szczegóły zamówienia są czytane ze
  sklepu przy otwarciu, więc nie otworzą się, gdy sklep nie działa. Brakuje zestawień dłuższych niż 30 dni.
- **Produkty w aplikacji**: lista, szczegóły, stan magazynowy, edycja (nazwa, ceny, promocja, SKU, opis,
  kategorie, widoczność), dodawanie prostych produktów, usuwanie i zdjęcia; warianty zmienia się w panelu.
  Produkty z wariantami (i zestawy) mają ceny i stany w wariantach, więc tych aplikacja nie zmienia. Opis jest
  zwykłym tekstem: zapisanie zmienionego opisu usuwa formatowanie ze sklepu (aplikacja o tym ostrzega). Promocja
  nie ma dat. W PrestaShop nowy produkt nie ma grupy podatkowej, a aplikacja zmienia tylko domyślny język.
  Wyszukiwanie w WooCommerce i PrestaShop przeszukuje tylko nazwy (Magento także SKU), a filtr braków w Magento
  bierze do 1000 brakujących produktów. Zdjęć nie da się przestawiać (poza wyborem głównego) ani kadrować, a usunięte
  z produktu WooCommerce zostaje w bibliotece mediów sklepu. Ceny w WooCommerce i Magento są takie, jak wpisane w sklepie (brutto przy
  ustawieniu platformy). Lista jest czytana ze sklepu, więc nie otworzy się, gdy sklep nie działa.
- **Kategorie w aplikacji**: nazwa i miejsce w drzewie, dodawanie i usuwanie. Opis, zdjęcie, kolejność i widoczność
  zostają w panelu, a aplikacja zmienia tylko domyślny język. W PrestaShop nowa kategoria nie ma filtrów na swojej
  stronie (szablon filtrów obejmuje kategorie z założenia sklepu). Domyślnej kategorii WooCommerce nie da się usunąć.
- **Klienci w aplikacji**: lista kont, karta z zamówieniami, sprostowanie danych i wnioski RODO (kopia danych, usunięcie
  konta). Adresy klienta, grupy i hasło zostają w panelu. Usunięcie konta zostawia zamówienia z danymi; po terminie
  przechowywania dokumentów trzeba je usunąć w panelu. Dane znikają z kopii zapasowych razem z nimi. Opinii
  w PrestaShop i Magento nie sięga API: aplikacja przypomina, żeby sprawdzić je w panelu. W WooCommerce opinia
  zanonimizowanego klienta zachowuje adres IP komentarza. Zapisu na newsletter bez konta (PrestaShop, Magento) ani
  danych we wtyczkach aplikacja nie widzi. W PrestaShop konto z zamówieniami staje się gościem z imieniem i e-mailem,
  bo trzyma je tylko tam. Kopia danych obejmuje 100 najnowszych zamówień i przy wielu zamówieniach składa się
  kilkanaście sekund. Terminu wniosku aplikacja nie pilnuje.
- **Kody rabatowe w aplikacji**: procent albo kwota od całego koszyka, z najmniejszym koszykiem, terminem i limitami.
  Wybrane produkty i kategorie, darmowa dostawa, gratis, grupy klientów, data startu, generowane listy kodów
  i promocje bez kodu zostają w panelu. Limit na klienta działa w PrestaShop i Magento tylko dla kupujących z kontem,
  a w WooCommerce także po e-mailu. W PrestaShop kod z aplikacji może połączyć się z kodem z panelu, który nie ma
  ograniczenia łączenia; liczba użyć obejmuje też anulowane zamówienia. Kod bez terminu ma w panelu PrestaShop rok 2099,
  a bez limitu milion użyć. W WooCommerce panel pokazuje jako termin dzień po ostatnim dniu kodu.
- **Klucz API sklepu** odnawia się sam, ale odrzucony dopiero wtedy, gdy ktoś otworzy w aplikacji coś, co czyta sklep.
  Nowy klucz nie pomoże, gdy API blokuje wtyczka albo administrator sklepu jest usunięty: worker próbuje do kilku razy
  dziennie, a błąd widać w historii sklepu i w logu, bez alarmu do obsługi platformy. W Magento przy tej okazji sklep
  z nieaktualnego obrazu dostaje nowy kontener i nie odpowiada przez kilkanaście sekund.
- **Powiadomienia push** o nowym zamówieniu przychodzą przy odczycie sklepu, więc do 15 minut po złożeniu. Tematy
  wybiera się dla wszystkich sklepów naraz, nie osobno dla każdego. E-maile o awarii dostaje tylko właściciel.
  Od razu dawałby je webhook sklepu (WooCommerce `order.created`) wołający platformę. Aplikacja nie ma jeszcze
  projektu EAS ani kluczy FCM i APNs, więc powiadomienia działają dopiero po ich dodaniu i w buildzie, nie w Expo Go.
  Brakuje powiadomień o niskim stanie magazynu.
- **Lista startowa** odhacza tylko to, co platforma widzi: ustawień robionych tylko w panelu sklepu nie sprawdza
  i ich nie pokazuje. Ustawienia zmienione w panelu odhaczają się po
  otwarciu ustawień w aplikacji, które czyta je ze sklepu. Krok powiadomień wymaga buildu aplikacji (patrz niżej).
  Ukrytej listy nie da się jeszcze przywrócić z aplikacji (API to umie: `PATCH … {hidden: false}`).
- **Usunięcie konta zaraz po usunięciu sklepu:** gdy trwa jeszcze kopia sprzed usunięcia sklepu, drugie zadanie
  `teardown_shop` kończy się błędem (wolumen w użyciu) i nikt go nie ponawia, więc wiersz sklepu i jego kopie zostają.
  Pomaga ponowne zlecenie zadania. Do zrobienia: ponawianie zadania albo czekanie na koniec kopii.
- **Testy na urządzeniu:** testy aplikacji działają w Jest; zachowania zależne od urządzenia (przewijanie,
  klawiatura, animacje) sprawdza się ręcznie w Expo Go.
- **Pamięć podręczna danych** w aplikacji jest tylko w pamięci: po ponownym uruchomieniu aplikacji albo odświeżeniu
  strony ekrany zaczynają od ładowania, a bez sieci aplikacja nie pokaże ostatnich danych.
- **Strona w przeglądarce** ([aplikacja-mobilna.md](aplikacja-mobilna.md#strona-w-przeglądarce)):
  - jeden obrazek podglądu linku dla wszystkich stron; dane strukturalne mówią tylko, kto prowadzi serwis (bez cen
    planów i pytań);
  - serwer zgaduje szerokość okna po urządzeniu, więc na komputerze z wąskim oknem układ zmienia się na wąski
    zaraz po załadowaniu;
  - ekrany za logowaniem mają w karcie przeglądarki tylko nazwę serwisu;
  - plany w stronie z serwera przeglądarka trzyma do przeładowania strony (dane `loader` są zapamiętywane na sesję).
- **Monitorowanie** ([architektura.md](architektura.md#monitorowanie)): monitor nie ma historii dostępności ani
  strony stanu dla właścicieli (tylko awarie w panelu admina), nie alarmuje o wolnych sklepach (czas odpowiedzi
  zapisuje bez progu) ani o błędach zakładania sklepów. Sprawdza sklep od środka serwera sklepów, więc nie widzi
  problemów z DNS, HTTPS i certyfikatem; to wymaga sprawdzania z zewnątrz. Kontenery sprzed healthchecka trzeba
  raz odtworzyć (`update_shop_containers`).
- **Zdjęcia w przykładowych produktach.** Produkty przykładowe nie mają zdjęć, więc nowy sklep pokazuje szare zaślepki.
- **Porady w innych językach.** Instrukcja logowania i porady podają polskie nazwy z paneli WordPressa,
  PrestaShop i Magento, także dla sklepów założonych w innym języku. Polski pakiet Magento nie tłumaczy kilku
  nazw (np. „Delivery Methods”), więc porady podają je po angielsku, tak jak w panelu.
- **Porady i lista „co w panelu” w PrestaShop i Magento otwierają stronę startową panelu.** Adresy stron w ich panelach
  zawierają token sesji albo tajny klucz. Sprawdzone bez niego: PrestaShop przenosi na stronę po zalogowaniu, ale osobie
  już zalogowanej pokazuje ostrzeżenie „Nieprawidłowy token”, a Magento zawsze otwiera pulpit. Nie wyłączamy tych
  zabezpieczeń. Pomogłoby logowanie jednym kliknięciem (wyżej).
- **Lista „co w panelu”** ([panel-tasks.ts](../mobile/src/constants/panel-tasks.ts)) jest pisana ręcznie: gdy aplikacja
  przejmie którąś sprawę, trzeba ją z listy usunąć.

## Plan: obsługa sklepu w aplikacji i zespół

Cel: najważniejsze czynności prowadzenia sklepu są w aplikacji, a panel sklepu zostaje opcją awaryjną; do obsługi
sklepu właściciel dodaje inne osoby. Ustalenia: dwie stałe role (właściciel, obsługa) bez wybierania uprawnień;
liczba osób w zespole według planu (start do 5, standard do 20, business bez limitu); wszystko od razu na trzech
platformach; dostęp obsługi do panelu sklepu później. Podstawą jest API sklepów
([architektura.md](architektura.md#api-sklepów)).

Role i zaproszenia już są ([backend.md](backend.md#zespół)): obsługa prowadzi zamówienia, produkty, klientów
i kody rabatowe, resztę robi właściciel; nowe czynności trafiają do `STAFF_ACTIONS`. Zaprasza się
e-mailem z linkiem do aplikacji, a zaproszenie czeka na liście sklepów osoby zaproszonej. Przy rejestracji wybiera
się „Zakładam sklep” albo „Dołączam do zespołu” (bez cennika, z ekranem czekania na zaproszenie). Właściciel
prowadzi zespół na ekranie sklepu, a obsługa widzi tylko to, co może zrobić. Historia działań pokazuje właścicielowi,
kto co zmienił; nowe czynności dopisują do niej swoje wpisy. Zamówienia już są: lista z filtrami, szczegóły
czytane ze sklepu, zmiana statusu z numerem przesyłki i notatki zespołu ([backend.md](backend.md#zamówienia)).
Produkty też mają już listę z wyszukiwaniem i filtrem braków, szczegóły, zmianę stanu, edycję, dodawanie, ukrywanie,
usuwanie i zdjęcia z aparatu i z galerii ([backend.md](backend.md#produkty)). Warianty na razie w panelu.
Kategorie dodaje się, zmienia, przenosi i usuwa na osobnym ekranie. Klienci mają listę, kartę i wnioski RODO
([backend.md](backend.md#klienci)), a kody rabatowe listę i formularz ([backend.md](backend.md#kody-rabatowe)).
Sprawy, które zostają w panelu, są na osobnym ekranie z poradami i przyciskami „Otwórz w panelu”
([aplikacja-mobilna.md](aplikacja-mobilna.md)).

Cel na teraz: **panel sklepu tylko awaryjnie, nie do prowadzenia sprzedaży.** To, do czego ten ekran dziś odsyła,
przechodzi do aplikacji, na trzech platformach. Dane firmy, logo, ikona, stawka VAT produktu oraz wysyłka, podatki,
zakupy i region w PrestaShop już są. Kolejne kroki, z numerami z planu (zrobione znikają z tej listy, a ich sprawy
z ekranu „co w panelu”):

3. Warianty produktów.
4. Adres w zamówieniu i zwroty.
5. Terminy promocji, kolejność zdjęć, opis i zdjęcie kategorii.
6. Opinie klientów.
7. Kody rabatowe na wybrane produkty i z darmową dostawą.
8. Wysyłka za granicę, kilka stawek VAT i zamówienia starsze niż 90 dni.
9. Zmiana pozycji zamówienia.
10. Kolory motywu, menu i własne strony (np. „O nas”).
11. Treść e-maili do klientów (nazwa nadawcy, stopka, teksty o zamówieniu i wysyłce).
12. Widoczność w Google: mapa strony, tytuły i opisy stron.
13. Faktury: numeracja, wygląd i pobieranie z zamówienia.
14. Newsletter: lista zapisanych i eksport.
15. Grupy klientów, rabaty dla grup i reset hasła klienta.
16. Kilka języków w sklepie naraz (klient wybiera język) na wszystkich platformach.
17. Import produktów z pliku (CSV).
18. Pamięć podręczna sklepu: czyszczenie z aplikacji, gdy zmiana z panelu nie widać.
19. Wtyczki i moduły: lista zainstalowanych, aktualizacje i wyłączanie.
20. Konta panelu sklepu (np. dla księgowej) zakładane z aplikacji.

Rozbudowane reguły promocji (np. „2 w cenie 1”) zostają w panelu.

## Inne platformy sklepów

Działają WooCommerce, PrestaShop i Magento ([architektura.md](architektura.md#platformy-sklepów)). Kandydaci na kolejne:

| System | Jak by działał | Uwagi |
|---|---|---|
| Shopware 6 | własny kontener | obraz bazowy wymaga zbudowania projektu przez Composer; popularny w Niemczech |
| Sylius | własny kontener | framework na Symfony, bardziej dla programistów niż małych firm |
| OpenCart | własny kontener | lekki i prosty, mniejszy ekosystem |
| Shoper, IdoSell, Sky-Shop | konto u dostawcy przez API partnerskie | SaaS: sklepu nie da się postawić u nas; potrzebna umowa partnerska, a sklep i płatność za niego są u dostawcy |
| Shopify, BigCommerce | jw. | jw.; Shopify ma program partnerski i sklepy rozwojowe |

W PrestaShop pierwsza zmiana na dany język pobiera jego pakiet z serwerów PrestaShop, więc wymaga internetu w kontenerze
sklepu i działa tylko dla wersji PrestaShop, dla której są pakiety. Aplikacja ustawia jednego kuriera, darmową dostawę i odbiór dla strefy kraju sklepu (inne strefy, wagi i paczkomaty są
w panelu). Po zmianie kraju zamawia się tylko z nowego, a produkty zachowują swoje stawki VAT.

W Magento aplikacja nie zamyka sklepu (Magento nie ma trybu „wkrótce otwarcie” bez dodatkowego modułu), nie zmienia
zakupów ani motywu. Magento dostaje co najmniej 1,5 GB pamięci także przy planach, które dają mniej.

## Droga do produkcji

Projekt działa dziś tylko lokalnie. Przed uruchomieniem dla użytkowników trzeba:

1. **Domena i HTTPS.** Prawdziwa domena z wieloznacznym rekordem DNS (`*.sklepy.example.pl`) i certyfikatem
   wildcard w Traefiku (Let's Encrypt, wyzwanie DNS). Potem `SHOPS_URL_SCHEME=https`, `SHOPS_WP_ENVIRONMENT=production`.
   Strona platformy potrzebuje serwera Node (renderuje strony): `npx expo export --platform web` i adapter
   `expo-server` albo EAS Hosting ([aplikacja-mobilna.md](aplikacja-mobilna.md#strona-w-przeglądarce)), z `SITE_URL`
   ustawionym na jej adres. Potem mapa strony w Google Search Console.
2. **Bezpieczny dostęp do Dockera.** Worker ma dziś surowy socket Dockera, czyli uprawnienia roota.
   Trzeba go odseparować, np. przez proxy socketu ograniczające dozwolone operacje
   albo osobny agent na serwerze sklepów z własnym API.
3. **Serwer aplikacji.** Gunicorn lub uvicorn zamiast `runserver`, `DJANGO_DEBUG=0`, konkretne `DJANGO_ALLOWED_HOSTS`
   (z hostem z `SHOPS_FALLBACK_URL` serwera sklepów) i `CORS_ALLOWED_ORIGINS`, pliki statyczne, kopie zapasowe PostgreSQL.
4. **Kopie zapasowe poza serwerem.** Kopie sklepów są dziś w repozytorium restic na serwerze sklepów
   ([infra/shops/README.md](../infra/shops/README.md#kopie-zapasowe)), więc nie przetrwają utraty serwera. Trzeba je
   kopiować na zewnątrz (`restic copy` albo drugie repozytorium w S3 lub B2, z osobnym hasłem), regularnie sprawdzać
   repozytorium (`restic check`, co jakiś czas z `--read-data-subset`). Hasło repozytorium musi być w sejfie poza
   serwerem.
5. **Poczta:** dostawca SMTP dla platformy (zmienne `EMAIL_*`, zamiast Mailpit) z rekordami SPF i DKIM domeny.
   Dla sklepów przekaźnik na serwerze sklepów w miejsce `shops-mail` (np. Postfix), który trzyma dane logowania
   do dostawcy i przepuszcza tylko nadawców z `SHOPS_MAIL_DOMAIN`, z limitem wiadomości na sklep. Domena
   `SHOPS_MAIL_DOMAIN` potrzebuje SPF i DKIM, a poczta przychodząca na `<slug>@` najlepiej przekierowana
   do właściciela, gdyby ktoś odpisał na adres nadawcy zamiast na Reply-To.
6. **Monitorowanie platformy z zewnątrz:** `MONITOR_PING_URL` z usługą, która alarmuje, gdy rundy monitora ustaną
   (padł worker, beat albo serwer), sprawdzanie API i strony platformy oraz kilku sklepów spoza serwera (DNS, HTTPS,
   certyfikaty), `ALERT_EMAILS` z adresami dyżurnych i zbieranie błędów aplikacji (np. Sentry).
7. **Wiele serwerów sklepów.** Model `Server` i krok przydziału serwera są gotowe, ale provisionery
   rozmawiają tylko z lokalnym Dockerem.
8. **Aplikacja w sklepach z aplikacjami:** ikony, ekran startowy, nazwa w `app.json` i build przez EAS.
9. **Szybsze zakładanie.** Najwięcej czasu zajmuje start WP-CLI przy każdym poleceniu. Zgrupowanie konfiguracji
   w jednym `wp eval-file` i pakiety językowe wbudowane w obraz powinny skrócić zakładanie z około 105 s do około 30 s.
