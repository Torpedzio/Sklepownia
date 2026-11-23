/**
 * Menu names are the Polish ones of each admin panel: WordPress and WooCommerce, PrestaShop 9 (its Polish
 * language pack) and Magento (community-engineering/language-pl_pl).
 */

import type { Href } from 'expo-router';

import type { IconName } from '@/components/icon';
import type { Platform } from '@/lib/types';

export type ShopTip = {
  title: string;
  text: string;
  /** Where in the panel, or in the app (with `app`). */
  menu: string;
  /** Done in the app: the button's text and the shop's screen it opens. */
  app?: { title: string; href: (shopId: number) => Href };
  /** Relative to the panel (WooCommerce: /wp-admin/). PrestaShop/Magento pages need a session key, so they have none. */
  adminPath?: string;
};

export type ShopGuide = {
  key: string;
  label: string;
  icon: IconName;
  intro: string;
  /** Shown numbered, to be done in this order. */
  ordered: boolean;
  tips: ShopTip[];
};

const screen =
  (pathname: ShopScreen, params: Record<string, string> = {}) =>
  (shopId: number): Href => ({ pathname, params: { id: String(shopId), ...params } }) as Href;

type ShopScreen =
  | '/shops/[id]/settings'
  | '/shops/[id]/products'
  | '/shops/[id]/products/new'
  | '/shops/[id]/products/categories'
  | '/shops/[id]/orders'
  | '/shops/[id]/discounts'
  | '/shops/[id]/sales'
  | '/shops/[id]/team';

const settings = (section: string) => screen('/shops/[id]/settings', { section });

/** What the app does is the same on every platform. */
const InApp = {
  addProducts: {
    title: 'Dodaj swoje produkty',
    text: 'Nazwa i cena wystarczą na start, a zdjęcia zrobisz od razu telefonem. Warianty, np. rozmiary, dodasz w panelu.',
    menu: 'W aplikacji: Produkty → Dodaj produkt',
    app: { title: 'Dodaj produkt', href: screen('/shops/[id]/products/new') },
  },
  removeSamples: {
    title: 'Usuń przykładowe produkty',
    text: 'Produkty dodane przy zakładaniu sklepu usuniesz jednym przyciskiem. Twoich własnych nie ruszamy.',
    menu: 'W aplikacji: Ustawienia sklepu → Bezpieczeństwo',
    app: { title: 'Otwórz ustawienia', href: settings('bezpieczenstwo') },
  },
  shipping: {
    title: 'Ustaw wysyłkę',
    text: 'Kurier, darmowa dostawa od wybranej kwoty albo odbiór osobisty. Wysyłkę za granicę ustawisz w panelu.',
    menu: 'W aplikacji: Ustawienia sklepu → Wysyłka',
    app: { title: 'Ustaw wysyłkę', href: settings('wysylka') },
  },
  documents: {
    title: 'Dodaj regulamin i politykę prywatności',
    text: 'Napiszemy je z danych sklepu, opublikujemy i dodamy zgodę przy zamówieniu. Masz własne dokumenty od prawnika? Dodasz je w panelu jako strony.',
    menu: 'W aplikacji: Ustawienia sklepu → Regulamin',
    app: { title: 'Przygotuj regulamin', href: settings('regulamin') },
  },
  testOrder: {
    title: 'Złóż zamówienie testowe',
    text: 'Kup coś we własnym sklepie, płacąc przelewem. Sprawdź koszyk, formularz i to, czy zamówienie pojawiło się w aplikacji. Potem je anuluj.',
    menu: 'W aplikacji: Zamówienia',
    app: { title: 'Otwórz zamówienia', href: screen('/shops/[id]/orders') },
  },
  discounts: {
    title: 'Kody rabatowe',
    text: 'Dodaj kod na procent albo kwotę, z datą ważności i limitem użyć. Dobry pomysł na pierwsze zamówienie albo newsletter.',
    menu: 'W aplikacji: Kody rabatowe',
    app: { title: 'Dodaj kod', href: screen('/shops/[id]/discounts') },
  },
  categories: {
    title: 'Uporządkuj kategorie',
    text: 'Dodasz je, zmienisz nazwy i przeniesiesz w drzewie. Pustą lepiej usuń albo dodaj do niej produkty. Opis i zdjęcie kategorii są w panelu.',
    menu: 'W aplikacji: Produkty → Kategorie',
    app: { title: 'Otwórz kategorie', href: screen('/shops/[id]/products/categories') },
  },
  orders: {
    title: 'Obsługa zamówień',
    text: 'Gdy klient zapłaci, oznacz zamówienie jako opłacone, a po nadaniu paczki jako wysłane, z numerem przesyłki. Klient dostanie wiadomość od sklepu.',
    menu: 'W aplikacji: Zamówienia',
    app: { title: 'Otwórz zamówienia', href: screen('/shops/[id]/orders') },
  },
  stock: {
    title: 'Stany magazynowe',
    text: 'Liczbę sztuk zmienisz w produkcie, a filtr braków pokaże, czego nie ma.',
    menu: 'W aplikacji: Produkty',
    app: { title: 'Otwórz produkty', href: screen('/shops/[id]/products') },
  },
  sales: {
    title: 'Sprzedaż i statystyki',
    text: 'Przychód i liczba zamówień dziś, z 7 i z 30 dni oraz wykres dzień po dniu. Dłuższe zestawienia są w panelu.',
    menu: 'W aplikacji: Sprzedaż',
    app: { title: 'Zobacz sprzedaż', href: screen('/shops/[id]/sales') },
  },
  team: {
    title: 'Dostęp dla innej osoby',
    text: 'Zaproś ją e-mailem do zespołu. Obsłuży zamówienia, produkty, klientów i kody rabatowe, bez dostępu do panelu i ustawień.',
    menu: 'W aplikacji: Zespół',
    app: { title: 'Otwórz zespół', href: screen('/shops/[id]/team') },
  },
} satisfies Record<string, ShopTip>;

const paymentsTip = (text: string): ShopTip => ({
  title: 'Włącz płatności',
  text,
  menu: 'W aplikacji: Ustawienia sklepu → Płatności',
  app: { title: 'Ustaw płatności', href: settings('platnosci') },
});

const WooCommerceGuides: ShopGuide[] = [
  {
    key: 'start',
    label: 'Pierwsze kroki',
    icon: 'store',
    intro: 'Zrób te rzeczy po kolei, zanim pokażesz sklep klientom.',
    ordered: true,
    tips: [
      {
        title: 'Uzupełnij dane firmy',
        text: 'Adres sklepu trafia na faktury i do wiadomości dla klientów. Sprawdź też walutę i kraje, do których sprzedajesz.',
        menu: 'WooCommerce → Ustawienia → Ogólne',
        adminPath: 'admin.php?page=wc-settings&tab=general',
      },
      {
        title: 'Dodaj logo i kolory',
        text: 'W Tożsamości witryny wgrasz logo i ikonę. Zmiany widzisz od razu w podglądzie, a zapisujesz przyciskiem Opublikuj.',
        menu: 'Wygląd → Dostosuj',
        adminPath: 'customize.php',
      },
      InApp.addProducts,
      InApp.removeSamples,
      paymentsTip(
        'Przelew, płatność przy odbiorze, Przelewy24 i PayU. Innych operatorów podłączysz w panelu.',
      ),
      InApp.shipping,
      InApp.documents,
      InApp.testOrder,
    ],
  },
  {
    key: 'sell',
    label: 'Sprzedaż',
    icon: 'filter',
    intro: 'Kiedy sklep działa, te rzeczy pomogą sprzedawać więcej.',
    ordered: false,
    tips: [
      {
        title: 'Pozwól Google znaleźć sklep',
        text: 'Upewnij się, że opcja „Proś wyszukiwarki o nieindeksowanie” jest odznaczona. Potem dodaj sklep do Google Search Console.',
        menu: 'Ustawienia → Czytanie',
        adminPath: 'options-reading.php',
      },
      InApp.discounts,
      {
        title: 'Opinie klientów',
        text: 'Opinie są domyślnie włączone. Tu na nie odpowiesz albo usuniesz niechciane. Gdy produkty dostaną pierwsze oceny, w pasku bocznym sklepu pojawi się filtr ocen.',
        menu: 'Produkty → Opinie',
        adminPath: 'edit.php?post_type=product&page=product-reviews',
      },
      InApp.categories,
    ],
  },
  {
    key: 'manage',
    label: 'Zarządzanie',
    icon: 'admin',
    intro: 'Codzienna obsługa sklepu: zamówienia, magazyn i ludzie.',
    ordered: false,
    tips: [
      InApp.orders,
      InApp.stock,
      {
        title: 'Wiadomości do klientów',
        text: 'Zmień nazwę nadawcy, stopkę i treść e-maili o zamówieniu, wysyłce i zwrocie. Adres nadawcy ustawia platforma, a odpowiedzi klientów trafiają na adres kontaktowy sklepu.',
        menu: 'WooCommerce → Ustawienia → E-maile',
        adminPath: 'admin.php?page=wc-settings&tab=email',
      },
      InApp.sales,
      InApp.team,
    ],
  },
];

const PrestaShopGuides: ShopGuide[] = [
  {
    key: 'start',
    label: 'Pierwsze kroki',
    icon: 'store',
    intro: 'Zrób te rzeczy po kolei, zanim pokażesz sklep klientom.',
    ordered: true,
    tips: [
      {
        title: 'Uzupełnij dane firmy',
        text: 'Na dole strony, w Danych kontaktowych, wpisz nazwę, adres, telefon i e-mail sklepu. Trafią do stopki sklepu i do wiadomości dla klientów.',
        menu: 'Preferencje → Kontakt → Sklepy',
      },
      {
        title: 'Dodaj logo',
        text: 'W sekcji Logo wgrasz logo nagłówka, logo do e-maili i faktur oraz ikonę strony (favicon).',
        menu: 'Wygląd → Motyw i Logo',
      },
      InApp.addProducts,
      InApp.removeSamples,
      paymentsTip(
        'Przelew, płatność przy odbiorze, Przelewy24 i PayU. Innych operatorów podłączysz w panelu.',
      ),
      {
        title: 'Ustaw wysyłkę',
        text: 'Na start sklep ma tylko odbiór w sklepie („Click and collect”). Dodaj nowego przewoźnika, np. kuriera z ceną dla strefy Europe, w której jest Polska. Paczkomaty InPost dodasz ich modułem.',
        menu: 'Wysyłka → Przewoźnicy',
      },
      InApp.documents,
      InApp.testOrder,
    ],
  },
  {
    key: 'sell',
    label: 'Sprzedaż',
    icon: 'filter',
    intro: 'Kiedy sklep działa, te rzeczy pomogą sprzedawać więcej.',
    ordered: false,
    tips: [
      {
        title: 'Pozwól Google znaleźć sklep',
        text: 'Przy module Mapa strony Google wybierz Konfiguruj, a potem Generuj plik mapy strony. Jej adres dodasz w Google Search Console.',
        menu: 'Moduły → Menedżer modułów',
      },
      InApp.discounts,
      {
        title: 'Opinie klientów',
        text: 'Opinie obsługuje moduł Komentarze produktu. Nowa opinia czeka na Twoje zatwierdzenie: znajdziesz ją po wybraniu Konfiguruj przy module.',
        menu: 'Moduły → Menedżer modułów',
      },
      InApp.categories,
    ],
  },
  {
    key: 'manage',
    label: 'Zarządzanie',
    icon: 'admin',
    intro: 'Codzienna obsługa sklepu: zamówienia, magazyn i ludzie.',
    ordered: false,
    tips: [
      InApp.orders,
      InApp.stock,
      {
        title: 'Wiadomości do klientów',
        text: 'Wybierz wygląd e-maili i podejrzyj wiadomości o zamówieniu i wysyłce. Ich treść zmienisz w Międzynarodowe → Tłumaczenia. Adres nadawcy ustawia platforma.',
        menu: 'Wygląd → Motyw E-maila',
      },
      InApp.sales,
      InApp.team,
    ],
  },
];

const MagentoGuides: ShopGuide[] = [
  {
    key: 'start',
    label: 'Pierwsze kroki',
    icon: 'store',
    intro: 'Zrób te rzeczy po kolei, zanim pokażesz sklep klientom.',
    ordered: true,
    tips: [
      {
        title: 'Uzupełnij dane firmy',
        text: 'Nazwa sklepu, telefon, adres i numer VAT trafiają do wiadomości dla klientów. Zmiany zapisujesz przyciskiem Zapisz konfigurację.',
        menu: 'Sklepy → Konfiguracja → Ogólne → Informacje o sklepie',
      },
      {
        title: 'Dodaj logo',
        text: 'Przy widoku sklepu wybierz Edytuj i w sekcji Nagłówek wgraj obrazek logo. W Nagłówku HTML ustawisz ikonkę witryny i tytuł strony.',
        menu: 'Zawartość → Wygląd → Konfiguracja',
      },
      InApp.addProducts,
      InApp.removeSamples,
      paymentsTip('Przelew i płatność przy odbiorze. PayPal podłączysz w panelu.'),
      InApp.shipping,
      InApp.documents,
      InApp.testOrder,
    ],
  },
  {
    key: 'sell',
    label: 'Sprzedaż',
    icon: 'filter',
    intro: 'Kiedy sklep działa, te rzeczy pomogą sprzedawać więcej.',
    ordered: false,
    tips: [
      {
        title: 'Pozwól Google znaleźć sklep',
        text: 'Przy widoku sklepu wybierz Edytuj i sprawdź, czy Domyślne roboty to INDEX, FOLLOW. Mapę witryny dla Google Search Console dodasz w Marketing → SEO i wyszukiwanie → Mapa witryny.',
        menu: 'Zawartość → Wygląd → Konfiguracja',
      },
      InApp.discounts,
      {
        title: 'Opinie klientów',
        text: 'Nowa opinia czeka na Twoje zatwierdzenie. Zmień jej status na Zatwierdzony, a pojawi się przy produkcie.',
        menu: 'Marketing → Niezatwierdzone opinie',
      },
      InApp.categories,
    ],
  },
  {
    key: 'manage',
    label: 'Zarządzanie',
    icon: 'admin',
    intro: 'Codzienna obsługa sklepu: zamówienia, magazyn i ludzie.',
    ordered: false,
    tips: [
      InApp.orders,
      InApp.stock,
      {
        title: 'Wiadomości do klientów',
        text: 'Dodaj własny szablon na bazie domyślnego, np. potwierdzenia zamówienia, a potem wskaż go w konfiguracji, w E-mailach sprzedażowych. Adres nadawcy ustawia platforma.',
        menu: 'Marketing → Szablony e-mail',
      },
      InApp.sales,
      InApp.team,
    ],
  },
];

export const ShopGuides: Record<Platform, ShopGuide[]> = {
  woocommerce: WooCommerceGuides,
  prestashop: PrestaShopGuides,
  magento: MagentoGuides,
};
