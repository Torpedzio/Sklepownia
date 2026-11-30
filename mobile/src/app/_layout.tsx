import { FontDisplay, useFonts, type FontSource } from 'expo-font';
import { DarkTheme, DefaultTheme, type Href, router, Stack, ThemeProvider, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { AppState, Platform, useColorScheme } from 'react-native';

import { FontFiles } from '@/constants/fonts';
import { documentTitle, publicPage } from '@/constants/pages';
import { Colors, stackScreenOptions, WebColors } from '@/constants/theme';
import { AuthProvider, useAuth } from '@/context/auth';
import { NotificationsProvider } from '@/context/notifications';
import { configurePush, onPushTokenChange, openTappedNotifications, registerDevice } from '@/lib/push';

SplashScreen.preventAutoHideAsync();
configurePush();

// The web shows a system font until these arrive (see `Fonts`); phones wait under the splash screen.
const font = (source: number): FontSource => ({ uri: source, display: FontDisplay.SWAP });
const waitForFonts = Platform.OS !== 'web';
const fontSources = Object.fromEntries(Object.entries(FontFiles).map(([name, file]) => [name, font(file)]));

export default function RootLayout() {
  const systemScheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  // Web colors follow the visitor's mode in CSS (`WebColors`), so the server's page fits both.
  const scheme = Platform.OS === 'web' ? 'light' : systemScheme;
  const [fontsLoaded, fontsError] = useFonts(fontSources);
  // A failed font falls back to the system font rather than keeping the splash up.
  const fontsReady = !waitForFonts || fontsLoaded || !!fontsError;
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const colors = Platform.OS === 'web' ? WebColors : Colors[scheme];
  const navigationTheme = {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.primary,
      background: colors.background,
      card: colors.background,
      text: colors.text,
      border: colors.border,
    },
  };

  return (
    <ThemeProvider value={navigationTheme}>
      <NotificationsProvider>
        <AuthProvider>
          <RootNavigator fontsReady={fontsReady} />
        </AuthProvider>
      </NotificationsProvider>
    </ThemeProvider>
  );
}

function RootNavigator({ fontsReady }: { fontsReady: boolean }) {
  // Without a saved session the account check needs no request, so visitors don't wait for it.
  const { isLoading, user } = useAuth();
  const ready = fontsReady && !isLoading;
  const signedIn = ready && !!user?.is_email_verified;
  const pathname = usePathname();

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  useEffect(() => {
    if (Platform.OS === 'web') document.title = documentTitle(pathname);
  }, [pathname]);

  usePushNotifications(signedIn ? user.id : null);

  // Public pages don't wait for the account check: the server renders them signed out and hydration must match.
  // The rest waits, so a signed-in user isn't sent to sign in first.
  if (!ready && !(fontsReady && publicPage(pathname))) return null;

  // Public web pages use the site header instead.
  const nativeHeader = Platform.OS !== 'web';
  const afterSignIn = user?.is_email_verified ? '/shops' : '/verify-email';

  return (
    <Stack
      screenOptions={stackScreenOptions}>
      {/* Home for everyone; signed-in users reach their shops from its menu. */}
      <Stack.Screen name="index" options={{ headerShown: false, title: 'Sklep internetowy w dwie minuty' }} />
      <Stack.Protected guard={!user} redirectTo={afterSignIn}>
        <Stack.Screen name="sign-in" options={{ headerShown: false, title: 'Logowanie' }} />
        <Stack.Screen name="sign-up" options={{ headerShown: false, title: 'Załóż konto' }} />
        <Stack.Screen name="reset-password" options={{ headerShown: false, title: 'Nowe hasło' }} />
      </Stack.Protected>
      <Stack.Protected guard={!!user && !user.is_email_verified} redirectTo={user ? '/shops' : '/'}>
        <Stack.Screen name="verify-email" options={{ headerShown: false, title: 'Potwierdź e-mail' }} />
      </Stack.Protected>
      <Stack.Protected guard={!!user?.is_email_verified} redirectTo={user ? '/verify-email' : '/'}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="shops/new" options={{ title: 'Nowy sklep', presentation: 'modal' }} />
        <Stack.Screen name="shops/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="billing/index" options={{ title: 'Plan i płatności' }} />
        <Stack.Screen name="billing/checkout" options={{ title: 'Wybierz plan' }} />
        <Stack.Screen name="billing/change" options={{ title: 'Zmień plan' }} />
        <Stack.Screen name="billing/return" options={{ title: 'Płatność' }} />
        <Stack.Screen name="delete-account" options={{ title: 'Usuń konto' }} />
        <Stack.Screen name="notifications" options={{ title: 'Powiadomienia' }} />
      </Stack.Protected>
      <Stack.Screen name="about" options={{ title: 'Jak to działa', headerShown: nativeHeader }} />
      <Stack.Screen name="contact" options={{ title: 'Kontakt', headerShown: nativeHeader }} />
      <Stack.Screen name="pricing" options={{ title: 'Cennik', headerShown: nativeHeader }} />
    </Stack>
  );
}

/** Signed in: registers the push token (start, app resume, token change) and opens tapped notifications. */
function usePushNotifications(userId: number | null) {
  useEffect(() => {
    if (userId === null) return;
    const register = (force: boolean) => registerDevice({ force }).catch(() => {});
    register(true);
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') register(false);
    });
    const stopTokens = onPushTokenChange(() => register(true));
    const stopTaps = openTappedNotifications((url) => router.push(url as Href));
    return () => {
      appState.remove();
      stopTokens();
      stopTaps();
    };
  }, [userId]);
}

