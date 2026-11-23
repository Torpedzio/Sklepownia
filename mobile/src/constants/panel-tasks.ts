/**
 * What's done only in the shop's panel, because the app doesn't do it yet. When the app learns one of these, remove
 * it from here. Menu and button names as in the Polish panels (see `shop-guides.ts`).
 */

import type { IconName } from '@/components/icon';
import type { Platform } from '@/lib/types';

export type PanelTask = {
  title: string;
  text: string;
  menu: string;
  /** As `ShopTip.adminPath`. */
  adminPath?: string;
};

export type PanelGroupKey = 'orders' | 'products' | 'customers' | 'discounts' | 'look' | 'settings' | 'messages' | 'access';

export type PanelGroup = {
  key: PanelGroupKey;
  /** Goes in the address (?section=zamowienia). */
  slug: string;
  title: string;
  icon: IconName;
  /** What of this the app does, so nobody goes to the panel for it. */
  inApp: Record<Platform, string>;
  tasks: Record<Platform, PanelTask[]>;
};

const everywhere = (text: string): Record<Platform, string> => ({
  woocommerce: text,
  prestashop: text,
  magento: text,
});

export const PanelGroups: PanelGroup[] = [
  {
    key: 'orders',
    slug: 'zamowienia',
    title: 'Zamówienia',
    icon: 'cart',
    inApp: everywhere('Opłacone, wysłane z numerem przesyłki i anulowane oznaczysz w aplikacji, w Zamówieniach.'),
    tasks: {
      woocommerce: [
        {
          title: 'Zwrot za zamówienie',
          text: 'Otwórz zamówienie, wybierz Zwrot i wpisz liczbę sztuk albo kwotę. Pieniądze za przelew oddajesz osobno, ze swojego konta, a za płatność online u operatora.',
          menu: 'WooCommerce → Zamówienia',
          adminPath: 'admin.php?page=wc-orders',
        },
        {
          title: 'Zmiana produktów w zamówieniu',
          text: 'Zrobisz to, dopóki zamówienie czeka na płatność albo jest wstrzymane. Opłaconego nie można już edytować, więc najpierw zmień jego status na „Wstrzymane (oczekujące na płatność)”.',
          menu: 'WooCommerce → Zamówienia',
          adminPath: 'admin.php?page=wc-orders',
        },
        {
          title: 'Zmiana adresu w zamówieniu',
          text: 'W szczegółach zamówienia wybierz ołówek przy adresie płatności albo wysyłki.',
          menu: 'WooCommerce → Zamówienia',
          adminPath: 'admin.php?page=wc-orders',
        },
        {
          title: 'Faktury',
          text: 'Sklep sam nie wystawia faktur. Wystawiaj je w swoim programie do faktur albo dodaj wtyczkę, która go podłączy.',
          menu: 'Wtyczki → Dodaj wtyczkę',
          adminPath: 'plugin-install.php',
        },
        {
          title: 'Zamówienia starsze niż 90 dni',
          text: 'Aplikacja pokazuje zamówienia z ostatnich 90 dni. Wszystkie są w panelu, z filtrem miesiąca i wyszukiwarką.',
          menu: 'WooCommerce → Zamówienia',
          adminPath: 'admin.php?page=wc-orders',
        },
      ],
      prestashop: [
        {
          title: 'Zwrot za zamówienie',
          text: 'W zamówieniu wybierz Częściowy zwrot albo, po wysyłce, Zwrócone produkty i zaznacz, czy oddać je na stan. Pieniądze za przelew oddajesz osobno, ze swojego konta.',
          menu: 'Zamówienia → Zamówienia',
        },
        {
          title: 'Zmiana produktów w zamówieniu',
          text: 'W szczegółach zamówienia zmienisz ilości i ceny albo wybierzesz Dodaj produkt.',
          menu: 'Zamówienia → Zamówienia',
        },
        {
          title: 'Zmiana adresu albo przewoźnika',
          text: 'W zamówieniu przy adresie wybierz Edytuj istniejący adres albo Wybierz inny adres, a w zakładce Przewoźnicy zmień przewoźnika.',
          menu: 'Zamówienia → Zamówienia',
        },
        {
          title: 'Faktury',
          text: 'Tu włączysz faktury PrestaShop, ustawisz ich numery i pobierzesz PDF. Sprawdź z księgowością, czy Ci wystarczą: sklep nie wysyła ich do KSeF.',
          menu: 'Zamówienia → Faktury',
        },
        {
          title: 'Zamówienia starsze niż 90 dni',
          text: 'Aplikacja pokazuje zamówienia z ostatnich 90 dni. Wszystkie są w panelu, z filtrami nad listą.',
          menu: 'Zamówienia → Zamówienia',
        },
      ],
      magento: [
        {
          title: 'Zwrot i anulowanie opłaconego zamówienia',
          text: 'Otwórz fakturę zamówienia, wybierz Faktura korygująca, a na końcu Zwróć offline. Pieniądze oddajesz osobno, ze swojego konta.',
          menu: 'Sprzedaż → Zamówienia',
        },
        {
          title: 'Zmiana produktów w zamówieniu',
          text: 'Wybierz Edytuj w zamówieniu, które nie ma jeszcze faktury. Magento anuluje stare i utworzy nowe, z nowym numerem.',
          menu: 'Sprzedaż → Zamówienia',
        },
        {
          title: 'Zmiana adresu w zamówieniu',
          text: 'W szczegółach zamówienia wybierz Edytuj przy adresie płatności albo dostawy. Kosztu dostawy to nie przeliczy.',
          menu: 'Sprzedaż → Zamówienia',
        },
        {
          title: 'Faktury',
          text: 'Faktura w Magento oznacza, że zamówienie jest opłacone. Nie jest fakturą VAT, więc tę wystaw w swoim programie do faktur.',
          menu: 'Sprzedaż → Faktury',
        },
        {
          title: 'Zamówienia starsze niż 90 dni',
          text: 'Aplikacja pokazuje zamówienia z ostatnich 90 dni. Wszystkie są w panelu, z filtrami nad listą.',
          menu: 'Sprzedaż → Zamówienia',
        },
      ],
    },
  },
  {
    key: 'products',
    slug: 'produkty',
    title: 'Produkty',
    icon: 'store',
    inApp: everywhere('Nazwy, ceny, zdjęcia, opisy, stany i drzewo kategorii zmienisz w aplikacji, w Produktach.'),
    tasks: {
      woocommerce: [
        {
          title: 'Warianty, np. rozmiary i kolory',
          text: 'W Danych produktu wybierz Produkt z wariantami, w Atrybutach dodaj np. rozmiar i zaznacz „Dla wariantów”. Potem w zakładce Warianty użyj Wygeneruj warianty i wpisz ich ceny oraz stany.',
          menu: 'Produkty → Wszystkie produkty',
          adminPath: 'edit.php?post_type=product',
        },
        {
          title: 'Terminy promocji',
          text: 'W produkcie przy cenie promocyjnej wybierz Harmonogram i podaj daty. Promocja włączy się i skończy sama.',
          menu: 'Produkty → Wszystkie produkty',
          adminPath: 'edit.php?post_type=product',
        },
        {
          title: 'Kolejność i kadrowanie zdjęć',
          text: 'W Galerii produktu przeciągnij zdjęcia. Przytniesz je w bibliotece mediów, edytując obrazek.',
          menu: 'Produkty → Wszystkie produkty',
          adminPath: 'edit.php?post_type=product',
        },
        {
          title: 'Opis, zdjęcie i kolejność kategorii',
          text: 'Wybierz kategorię, żeby dodać opis i miniaturę. Kolejność ustawisz, przeciągając kategorie na liście.',
          menu: 'Produkty → Kategorie',
          adminPath: 'edit-tags.php?taxonomy=product_cat&post_type=product',
        },
        {
          title: 'Wiele produktów z pliku',
          text: 'Nad listą produktów wybierz Importuj i wskaż plik CSV. Przycisk Eksportuj zapisze w takim pliku obecne produkty.',
          menu: 'Produkty → Wszystkie produkty',
          adminPath: 'edit.php?post_type=product&page=product_importer',
        },
      ],
      prestashop: [
        {
          title: 'Warianty, np. rozmiary i kolory',
          text: 'Najpierw w Atrybutach i cechach sprawdź rozmiary i kolory. Potem dodaj Produkt z kombinacjami i w zakładce Warianty wybierz, które wygenerować.',
          menu: 'Katalog → Produkty',
        },
        {
          title: 'Terminy promocji',
          text: 'W produkcie, w zakładce Wycena, wybierz Dodaj specjalną cenę i podaj daty. Cenę specjalną ustawisz też dla grupy klientów albo od liczby sztuk.',
          menu: 'Katalog → Produkty',
        },
        {
          title: 'Stawka VAT produktu',
          text: 'Produkt dodany w aplikacji nie ma stawki VAT. Wybierzesz ją w produkcie, w zakładce Wycena, w polu Reguła podatku.',
          menu: 'Katalog → Produkty',
        },
        {
          title: 'Nazwy i opisy w innych językach',
          text: 'Aplikacja zmienia tylko domyślny język sklepu. W produkcie i kategorii przełącz język przy polu.',
          menu: 'Katalog → Produkty',
        },
        {
          title: 'Kolejność zdjęć',
          text: 'W produkcie, w zakładce Opis, przeciągnij zdjęcia. Pierwsze jest okładką.',
          menu: 'Katalog → Produkty',
        },
        {
          title: 'Opis, zdjęcie i widoczność kategorii',
          text: 'W kategorii dodasz opis i zdjęcie, włączysz ją albo wyłączysz i wybierzesz grupy klientów. Kolejność ustawisz, przeciągając kategorie na liście.',
          menu: 'Katalog → Kategorie',
        },
        {
          title: 'Wiele produktów z pliku',
          text: 'Wybierz, co importujesz, i wskaż plik CSV albo arkusz. Przykładowe pliki są po prawej stronie.',
          menu: 'Zaawansowane → Importuj',
        },
      ],
      magento: [
        {
          title: 'Warianty, np. rozmiary i kolory',
          text: 'W produkcie, w sekcji Konfiguracje, wybierz Utwórz konfigurację i wskaż cechy, np. rozmiar. Każdy wariant ma własną cenę i ilość.',
          menu: 'Katalog → Produkty',
        },
        {
          title: 'Terminy promocji',
          text: 'W produkcie pod ceną otwórz ustawienia zaawansowane i przy Cenie promocyjnej podaj daty od i do.',
          menu: 'Katalog → Produkty',
        },
        {
          title: 'Kolejność zdjęć i filmy',
          text: 'W sekcji Zdjęcia i filmy przeciągnij zdjęcia, ukryj wybrane na stronie produktu albo dodaj film.',
          menu: 'Katalog → Produkty',
        },
        {
          title: 'Opis, obraz i widoczność kategorii',
          text: 'W sekcji Zawartość dodasz opis i obraz, a przełącznikami włączysz kategorię i pokażesz ją w menu. Kolejność ustawisz, przeciągając kategorie na drzewie.',
          menu: 'Katalog → Kategorie',
        },
        {
          title: 'Wiele produktów z pliku',
          text: 'Wybierz produkty, pobierz przykładowy plik, a po wypełnieniu wskaż go i sprawdź dane przed importem.',
          menu: 'System → Importuj',
        },
      ],
    },
  },
  {
    key: 'customers',
    slug: 'klienci',
    title: 'Klienci',
    icon: 'person',
    inApp: everywhere('Dane klienta, kopię danych i usunięcie konta na wniosek załatwisz w aplikacji, w Klientach.'),
    tasks: {
      woocommerce: [
        {
          title: 'Adres i hasło klienta',
          text: 'Otwórz konto klienta: niżej są adresy oraz przycisk, który wysyła link do zmiany hasła.',
          menu: 'Użytkownicy → Wszyscy użytkownicy',
          adminPath: 'users.php',
        },
        {
          title: 'Opinie o produktach',
          text: 'Tu odpowiesz na opinię, zatwierdzisz ją albo usuniesz.',
          menu: 'Produkty → Opinie',
          adminPath: 'edit.php?post_type=product&page=product-reviews',
        },
        {
          title: 'Dane w starych zamówieniach',
          text: 'W części „Zachowywanie danych osobowych” ustaw, po jakim czasie sklep ma usuwać dane klienta z zamówień. Nie ustawiaj krócej, niż musisz trzymać dokumenty.',
          menu: 'WooCommerce → Ustawienia → Konta i prywatność',
          adminPath: 'admin.php?page=wc-settings&tab=account',
        },
      ],
      prestashop: [
        {
          title: 'Adresy klientów',
          text: 'Tu poprawisz adres zapisany na koncie. Adres w złożonym zamówieniu zmienisz w samym zamówieniu.',
          menu: 'Klienci → Adresy',
        },
        {
          title: 'Grupy klientów i hasło',
          text: 'W koncie klienta wybierzesz grupy i wpiszesz nowe hasło. Same grupy i ich zniżki są w Preferencje → Klienci → Grupy.',
          menu: 'Klienci → Klienci',
        },
        {
          title: 'Opinie o produktach',
          text: 'Przy module Komentarze produktu wybierz Konfiguruj. Nowe opinie czekają tam na Twoje zatwierdzenie.',
          menu: 'Moduły → Menedżer modułów',
        },
        {
          title: 'Zapisy na newsletter',
          text: 'Przy module Subskrypcja biuletynu wybierz Konfiguruj, żeby zobaczyć, pobrać albo usunąć zapisane adresy, także osób bez konta.',
          menu: 'Moduły → Menedżer modułów',
        },
      ],
      magento: [
        {
          title: 'Adresy, grupa i hasło klienta',
          text: 'W koncie klienta otwórz Książkę adresową albo Informacje o koncie, gdzie jest grupa. Zresetuj hasło wyśle klientowi link.',
          menu: 'Klienci → Lista klientów',
        },
        {
          title: 'Grupy klientów',
          text: 'Dodaj grupę, np. hurt, a potem wybierz ją w koncie klienta i w regułach cenowych.',
          menu: 'Klienci → Grupy klientów',
        },
        {
          title: 'Opinie o produktach',
          text: 'Nowa opinia czeka na Twoje zatwierdzenie w Niezatwierdzonych opiniach. Usuniesz ją na pełnej liście.',
          menu: 'Marketing → Lista opinii',
        },
        {
          title: 'Zapisy na newsletter',
          text: 'Lista adresów, także osób bez konta. Zaznacz wybrane i wypisz je albo usuń.',
          menu: 'Marketing → Subskrybenci newslettera',
        },
      ],
    },
  },
  {
    key: 'discounts',
    slug: 'rabaty',
    title: 'Rabaty',
    icon: 'percent',
    inApp: everywhere('Kod na procent albo kwotę, z terminem i limitami, dodasz w aplikacji, w Kodach rabatowych.'),
    tasks: {
      woocommerce: [
        {
          title: 'Kod na wybrane produkty',
          text: 'W kuponie, w zakładce Ograniczenia użytkowania, wskaż produkty albo kategorie, które obejmuje lub pomija.',
          menu: 'Marketing → Kupony',
          adminPath: 'edit.php?post_type=shop_coupon',
        },
        {
          title: 'Darmowa dostawa z kodem',
          text: 'W kuponie zaznacz Zezwól na darmową wysyłkę, a w ustawieniach wysyłki dodaj metodę Darmowa wysyłka, która wymaga kuponu.',
          menu: 'Marketing → Kupony',
          adminPath: 'edit.php?post_type=shop_coupon',
        },
      ],
      prestashop: [
        {
          title: 'Kod na produkty, grupę albo od wybranego dnia',
          text: 'W regule koszyka, w zakładce Warunki, ustaw datę startu, grupę klientów albo wybrane produkty.',
          menu: 'Katalog → Rabaty',
        },
        {
          title: 'Darmowa wysyłka albo prezent',
          text: 'W regule koszyka, w zakładce Akcje, włącz Darmową wysyłkę albo Wyślij darmowy prezent.',
          menu: 'Katalog → Rabaty',
        },
        {
          title: 'Promocja bez kodu',
          text: 'W zakładce Reguły cenowe katalogu obniżysz ceny całej kategorii, marki albo grupy klientów. Rabat w koszyku bez kodu to reguła koszyka z pustym polem Kod.',
          menu: 'Katalog → Rabaty',
        },
      ],
      magento: [
        {
          title: 'Kod na produkty, grupę albo od wybranego dnia',
          text: 'W regule wskaż grupy klientów i datę początku, a w Warunkach i Akcjach produkty, kategorie albo cechy.',
          menu: 'Marketing → Reguły cenowe koszyka',
        },
        {
          title: 'Darmowa dostawa albo lista kodów',
          text: 'W regule, w Akcjach, ustaw darmową dostawę. Wiele kodów naraz wygenerujesz w jej sekcji Kody rabatowe.',
          menu: 'Marketing → Reguły cenowe koszyka',
        },
        {
          title: 'Promocja bez kodu',
          text: 'Reguły cenowe katalogu obniżają ceny wybranych produktów od razu na ich stronach, także w podanych dniach.',
          menu: 'Marketing → Reguły cenowe katalogu',
        },
      ],
    },
  },
  {
    key: 'look',
    slug: 'wyglad',
    title: 'Wygląd',
    icon: 'palette',
    inApp: {
      ...everywhere('Motyw wybierzesz w aplikacji, w ustawieniach sklepu.'),
      magento: 'Nazwę i opis sklepu zmienisz w aplikacji, w ustawieniach sklepu.',
    },
    tasks: {
      woocommerce: [
        {
          title: 'Logo i kolory',
          text: 'W Tożsamości witryny wgrasz logo i ikonę. Zmiany widzisz od razu w podglądzie, a zapisujesz przyciskiem Opublikuj.',
          menu: 'Wygląd → Dostosuj',
          adminPath: 'customize.php',
        },
        {
          title: 'Menu sklepu',
          text: 'Dodaj do menu strony i kategorie, a kolejność ustaw, przeciągając je.',
          menu: 'Wygląd → Menu',
          adminPath: 'nav-menus.php',
        },
        {
          title: 'Własne strony',
          text: 'Na przykład „O nas” albo „Dostawa”. Regulamin i politykę prywatności przygotujesz w aplikacji.',
          menu: 'Strony → Dodaj stronę',
          adminPath: 'post-new.php?post_type=page',
        },
      ],
      prestashop: [
        {
          title: 'Logo',
          text: 'W sekcji Logo wgrasz logo nagłówka, logo do e-maili i faktur oraz ikonę strony (favicon).',
          menu: 'Wygląd → Motyw i Logo',
        },
        {
          title: 'Menu i slajdy na stronie głównej',
          text: 'Przy modułach Menu główne i Slider zdjęć wybierz Konfiguruj.',
          menu: 'Moduły → Menedżer modułów',
        },
        {
          title: 'Własne strony',
          text: 'Na przykład „O nas” albo „Dostawa”. Regulamin i politykę prywatności przygotujesz w aplikacji.',
          menu: 'Wygląd → Strony',
        },
      ],
      magento: [
        {
          title: 'Logo i motyw',
          text: 'Przy widoku sklepu wybierz Edytuj. Logo jest w sekcji Nagłówek, ikonka i tytuł strony w Nagłówku HTML, a motyw wybierzesz na górze.',
          menu: 'Zawartość → Wygląd → Konfiguracja',
        },
        {
          title: 'Strona główna i własne strony',
          text: 'Otwórz stronę „Home page”, żeby zmienić stronę główną, albo dodaj nową, np. „O nas”. Regulamin przygotujesz w aplikacji.',
          menu: 'Zawartość → Strony',
        },
        {
          title: 'Bloki, np. stopka i banery',
          text: 'Krótkie fragmenty, które można wstawiać na stronach sklepu.',
          menu: 'Zawartość → Bloki',
        },
      ],
    },
  },
  {
    key: 'settings',
    slug: 'ustawienia',
    title: 'Płatności i dostawa',
    icon: 'filter',
    inApp: {
      ...everywhere(
        'Płatności, dostawę w kraju, jedną stawkę VAT, walutę i regulamin ustawisz w aplikacji, w ustawieniach sklepu.',
      ),
      prestashop: 'Przelew, płatność przy odbiorze, Przelewy24, PayU i regulamin ustawisz w aplikacji, w ustawieniach sklepu.',
    },
    tasks: {
      woocommerce: [
        {
          title: 'Inni operatorzy płatności',
          text: 'Tpay, Stripe albo PayPal podłączysz ich wtyczką. Tu ustawisz też kolejność metod przy zamówieniu.',
          menu: 'WooCommerce → Ustawienia → Płatności',
          adminPath: 'admin.php?page=wc-settings&tab=checkout',
        },
        {
          title: 'Wysyłka za granicę i paczkomaty',
          text: 'Dodaj strefę z krajami i metody dostawy z cenami. Paczkomaty InPost dodasz ich wtyczką.',
          menu: 'WooCommerce → Ustawienia → Wysyłka',
          adminPath: 'admin.php?page=wc-settings&tab=shipping',
        },
        {
          title: 'Kilka stawek VAT',
          text: 'Aplikacja ustawia jedną stawkę. Obniżone dodasz tutaj, a w produkcie wybierzesz klasę podatkową.',
          menu: 'WooCommerce → Ustawienia → Podatek',
          adminPath: 'admin.php?page=wc-settings&tab=tax',
        },
        {
          title: 'Adres firmy i kraje sprzedaży',
          text: 'Adres sklepu trafia do wiadomości dla klientów. Tu wybierzesz też kraje, do których sprzedajesz i wysyłasz.',
          menu: 'WooCommerce → Ustawienia → Ogólne',
          adminPath: 'admin.php?page=wc-settings&tab=general',
        },
      ],
      prestashop: [
        {
          title: 'Przewoźnicy i ceny dostawy',
          text: 'Na start sklep ma tylko odbiór w sklepie („Click and collect”). Dodaj przewoźnika z cenami dla stref. Paczkomaty InPost dodasz ich modułem.',
          menu: 'Wysyłka → Przewoźnicy',
        },
        {
          title: 'Inni operatorzy płatności',
          text: 'Moduł operatora, np. Tpay, wgrasz w Moduły → Menedżer modułów. Tu ustawisz kraje, waluty i przewoźników dla każdej płatności.',
          menu: 'Płatność → Preferencje',
        },
        {
          title: 'Podatki',
          text: 'Tu są stawki VAT i reguły podatku, które wybiera się w produktach.',
          menu: 'Międzynarodowe → Podatki',
        },
        {
          title: 'Zakupy bez konta, opinie i stany',
          text: 'Zakupy gości są w Preferencje → Zamówienia, magazyn w Preferencje → Produkty, a konto klienta w Preferencje → Klienci.',
          menu: 'Preferencje → Zamówienia',
        },
        {
          title: 'Język, waluta i kraj',
          text: 'Tu zmienisz domyślny język, walutę i kraj sklepu oraz dodasz następne.',
          menu: 'Międzynarodowe → Lokalizacja',
        },
        {
          title: 'Dane firmy',
          text: 'W zakładce Sklepy, na dole strony, wpisz nazwę, adres, telefon i e-mail. Trafią do stopki i do wiadomości.',
          menu: 'Preferencje → Kontakt',
        },
      ],
      magento: [
        {
          title: 'PayPal i kolejność płatności',
          text: 'Tu podłączysz PayPal i zmienisz nazwy, kolejność oraz kraje płatności. Innych operatorów Magento nie doda z panelu.',
          menu: 'Sklepy → Konfiguracja → Sprzedaż → Metody płatności',
        },
        {
          title: 'Wysyłka za granicę',
          text: 'Wskaż kraje dla każdej metody. Ceny zależne od wagi albo kwoty dodasz w Tabelach stawek.',
          menu: 'Sklepy → Konfiguracja → Sprzedaż → Delivery Methods',
        },
        {
          title: 'Kilka stawek VAT',
          text: 'Aplikacja ustawia jedną stawkę. Obniżoną dodasz w Strefie podatku i cen i dołączysz do reguły, a w produkcie wybierzesz klasę podatku.',
          menu: 'Sklepy → Reguły podatków',
        },
        {
          title: 'Zakupy bez konta i stany magazynowe',
          text: 'Zakupy niezalogowanych są w Opcjach zamówienia, a magazyn w Katalog → Magazyn.',
          menu: 'Sklepy → Konfiguracja → Sprzedaż → Zamówienie',
        },
        {
          title: 'Dane firmy',
          text: 'Nazwa sklepu, telefon, adres i numer VAT trafiają do wiadomości dla klientów.',
          menu: 'Sklepy → Konfiguracja → Ogólne → Informacje o sklepie',
        },
      ],
    },
  },
  {
    key: 'messages',
    slug: 'wiadomosci',
    title: 'E-maile i Google',
    icon: 'mail',
    inApp: everywhere('Adres, na który odpisują klienci, zmienisz w ustawieniach sklepu, w Podstawowych.'),
    tasks: {
      woocommerce: [
        {
          title: 'Treść wiadomości do klientów',
          text: 'Zmień nazwę nadawcy, stopkę i treść e-maili o zamówieniu, wysyłce i zwrocie. Adres nadawcy ustawia platforma.',
          menu: 'WooCommerce → Ustawienia → E-maile',
          adminPath: 'admin.php?page=wc-settings&tab=email',
        },
        {
          title: 'Widoczność w Google',
          text: 'Sprawdź, czy opcja „Proś wyszukiwarki o nieindeksowanie” jest odznaczona. Potem dodaj sklep do Google Search Console.',
          menu: 'Ustawienia → Czytanie',
          adminPath: 'options-reading.php',
        },
      ],
      prestashop: [
        {
          title: 'Treść wiadomości do klientów',
          text: 'Wybierz wygląd e-maili i podejrzyj je. Treść zmienisz w Międzynarodowe → Tłumaczenia. Adres nadawcy ustawia platforma.',
          menu: 'Wygląd → Motyw E-maila',
        },
        {
          title: 'Widoczność w Google',
          text: 'Przy module Mapa strony Google wybierz Konfiguruj, a potem Generuj plik mapy strony. Jej adres dodasz w Google Search Console. Tytuły stron są w Preferencje → Ruch.',
          menu: 'Moduły → Menedżer modułów',
        },
      ],
      magento: [
        {
          title: 'Treść wiadomości do klientów',
          text: 'Dodaj własny szablon na bazie domyślnego, a potem wskaż go w Sklepy → Konfiguracja → Sprzedaż → E-maile sprzedażowe. Adres nadawcy ustawia platforma.',
          menu: 'Marketing → Szablony e-mail',
        },
        {
          title: 'Widoczność w Google',
          text: 'Dodaj mapę witryny i podaj jej adres w Google Search Console. W Zawartość → Wygląd → Konfiguracja sprawdź, czy Domyślne roboty to INDEX, FOLLOW.',
          menu: 'Marketing → SEO i wyszukiwanie → Mapa witryny',
        },
      ],
    },
  },
  {
    key: 'access',
    slug: 'dostep',
    title: 'Dostęp i dodatki',
    icon: 'shield',
    inApp: everywhere(
      'Do zamówień, produktów, klientów i rabatów wystarczy zespół w aplikacji. Hasło administratora i kopie zapasowe są w ustawieniach sklepu.',
    ),
    tasks: {
      woocommerce: [
        {
          title: 'Konto w panelu dla innej osoby',
          text: 'Dodaj osobę z rolą „Kierownik sklepu”: obsłuży sklep, ale nie zmieni ustawień WordPressa. Nie podawaj nikomu swojego hasła.',
          menu: 'Użytkownicy → Dodaj użytkownika',
          adminPath: 'user-new.php',
        },
        {
          title: 'Wtyczki',
          text: 'Zanim dodasz albo zaktualizujesz wtyczkę, zrób kopię zapasową w ustawieniach sklepu. Nie usuwaj wtyczek, których nie znasz.',
          menu: 'Wtyczki → Zainstalowane wtyczki',
          adminPath: 'plugins.php',
        },
      ],
      prestashop: [
        {
          title: 'Konto w panelu dla innej osoby',
          text: 'W zakładce Roles dodaj rolę i w Uprawnieniach zaznacz, co może robić. Potem dodaj pracownika z tą rolą. Nie podawaj nikomu swojego hasła.',
          menu: 'Zaawansowane → Zespół',
        },
        {
          title: 'Moduły',
          text: 'Zanim dodasz albo zaktualizujesz moduł, zrób kopię zapasową w ustawieniach sklepu. Nie usuwaj modułów, których nie znasz.',
          menu: 'Moduły → Menedżer modułów',
        },
      ],
      magento: [
        {
          title: 'Konto w panelu dla innej osoby',
          text: 'Najpierw w Role użytkownika dodaj rolę z wybranym dostępem, a potem użytkownika z tą rolą. Nie podawaj nikomu swojego hasła.',
          menu: 'System → Lista użytkowników',
        },
        {
          title: 'Zmiany nie widać w sklepie',
          text: 'Zaznacz wszystko i odśwież pamięć podręczną. Zmiany zrobione w aplikacji pojawiają się bez tego.',
          menu: 'System → Pamięć podręczna',
        },
      ],
    },
  },
];
