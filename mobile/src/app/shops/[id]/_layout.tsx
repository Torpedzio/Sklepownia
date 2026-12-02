import { Stack, useLocalSearchParams } from 'expo-router';
import { Platform } from 'react-native';

import { ShopShell, useShellWide } from '@/components/shop-shell';
import { isSectionRoute, shopHeaderShown } from '@/constants/shop-sections';
import { stackScreenOptions } from '@/constants/theme';

// A link straight to a shop's screen (e.g. an order from a notification) opens with the shop's dashboard below it.
export const unstable_settings = { anchor: 'index' };

/** The shop's screens, in their own stack, with the shop's menu. */
export default function ShopLayout() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const wide = useShellWide();
  const web = Platform.OS === 'web';

  return (
    <ShopShell shopId={id}>
      <Stack
        screenOptions={({ route }) => ({
          ...stackScreenOptions,
          headerShown: shopHeaderShown(route.name, { wide, web }),
          // A detail's title is on its page; `title` still names the browser tab.
          ...(isSectionRoute(route.name) ? {} : { headerTitle: '' }),
        })}>
        <Stack.Screen name="index" options={{ title: 'Sklep' }} />
        <Stack.Screen name="settings" options={{ title: 'Ustawienia sklepu' }} />
        <Stack.Screen name="sales" options={{ title: 'Sprzedaż' }} />
        <Stack.Screen name="orders" options={{ title: 'Zamówienia' }} />
        <Stack.Screen name="orders/[orderId]" options={{ title: 'Zamówienie' }} />
        <Stack.Screen name="products" options={{ title: 'Produkty' }} />
        <Stack.Screen name="products/new" options={{ title: 'Nowy produkt' }} />
        <Stack.Screen name="products/categories" options={{ title: 'Kategorie' }} />
        <Stack.Screen name="products/[productId]" options={{ title: 'Produkt' }} />
        <Stack.Screen name="products/[productId]/edit" options={{ title: 'Edytuj produkt' }} />
        <Stack.Screen name="customers" options={{ title: 'Klienci' }} />
        <Stack.Screen name="customers/[customerId]" options={{ title: 'Klient' }} />
        <Stack.Screen name="discounts" options={{ title: 'Kody rabatowe' }} />
        <Stack.Screen name="discounts/[discountId]" options={{ title: 'Kod rabatowy' }} />
        <Stack.Screen name="panel" options={{ title: 'Panel sklepu' }} />
        <Stack.Screen name="team" options={{ title: 'Zespół' }} />
        <Stack.Screen name="history" options={{ title: 'Historia' }} />
        <Stack.Screen name="more" options={{ title: 'Więcej' }} />
      </Stack>
    </ShopShell>
  );
}
