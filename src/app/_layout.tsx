import { Stack, usePathname, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { DeviceFrame } from '@/components/DeviceFrame';
import { C } from '@/components/theme';
import { Card, Loading, Logo, T } from '@/components/ui';
import { NotificationsProvider } from '@/lib/notifications';
import { SessionProvider, takePendingInvite, useSession } from '@/lib/session';
import { homeFor } from '@/lib/routes';
import { isConfigured } from '@/lib/supabase';
import { useStudySync } from '@/lib/useStudy';

const PUBLIC = ['/welcome', '/sign-in', '/sign-up', '/join', '/about', '/survey', '/privacy', '/labels', '/start', '/feedback', '/study-end'];
const AUTH_ONLY_ENTRY = ['/', '/welcome', '/sign-in', '/sign-up'];

/** iPhone look: the system font needs no download; tint the browser and status bar. */
function useWebChrome() {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const meta = (name: string, content: string) => {
      let m = document.querySelector(`meta[name="${name}"]`) as HTMLMetaElement | null;
      if (!m) {
        m = document.createElement('meta');
        m.name = name;
        document.head.appendChild(m);
      }
      m.content = content;
    };
    meta('theme-color', C.bg);
    document.body.style.backgroundColor = C.bg;
    // Smooth, native-feeling scrolling and no grey flash on tap.
    const style = document.createElement('style');
    style.textContent = '* { -webkit-tap-highlight-color: transparent; } html, body { overscroll-behavior-y: none; -webkit-font-smoothing: antialiased; }';
    document.head.appendChild(style);
  }, []);
}

function Gate() {
  const { ready, session, profile } = useSession();
  const path = usePathname();
  const router = useRouter();
  useStudySync();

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
  useWebChrome();
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <DeviceFrame>
        {isConfigured ? (
          <SessionProvider>
            <NotificationsProvider>
              <Gate />
            </NotificationsProvider>
          </SessionProvider>
        ) : (
          <NotConfigured />
        )}
      </DeviceFrame>
    </SafeAreaProvider>
  );
}
