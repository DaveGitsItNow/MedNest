import { Stack, usePathname, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { C } from '@/components/theme';
import { Card, Loading, Logo, T } from '@/components/ui';
import { NotificationsProvider } from '@/lib/notifications';
import { SessionProvider, takePendingInvite, useSession } from '@/lib/session';
import { homeFor } from '@/lib/routes';
import { isConfigured } from '@/lib/supabase';

const PUBLIC = ['/welcome', '/sign-in', '/sign-up', '/join', '/about', '/survey', '/privacy', '/labels'];
const AUTH_ONLY_ENTRY = ['/', '/welcome', '/sign-in', '/sign-up'];

function useWebFonts() {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    if (document.getElementById('mednest-fonts')) return;
    const link = document.createElement('link');
    link.id = 'mednest-fonts';
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:wght@400;700&family=Fredoka:wght@500;600&display=swap';
    document.head.appendChild(link);
  }, []);
}

function Gate() {
  const { ready, session, profile } = useSession();
  const path = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!ready) return;
    const isPublic = PUBLIC.includes(path);
    if (!session && !isPublic && path !== '/') {
      router.replace('/welcome');
      return;
    }
    if (!session && path === '/') {
      router.replace('/welcome');
      return;
    }
    if (session && profile && AUTH_ONLY_ENTRY.includes(path)) {
      takePendingInvite().then((code) => {
        if (code) router.replace({ pathname: '/join', params: { code } });
        else router.replace(homeFor(profile.role));
      });
    }
  }, [ready, session, profile, path, router]);

  if (!ready) return <Loading />;
  return (
    <Stack
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg }, animation: 'fade' }}
    />
  );
}

function NotConfigured() {
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, padding: 24, alignItems: 'center', justifyContent: 'center' }}>
      <Card style={{ maxWidth: 480 }}>
        <Logo />
        <T variant="h2">This build isn’t connected to a database yet</T>
        <T>
          Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY when building. See the README for the steps.
        </T>
      </Card>
    </View>
  );
}

export default function RootLayout() {
  useWebFonts();
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      {isConfigured ? (
        <SessionProvider>
          <NotificationsProvider>
            <Gate />
          </NotificationsProvider>
        </SessionProvider>
      ) : (
        <NotConfigured />
      )}
    </SafeAreaProvider>
  );
}
