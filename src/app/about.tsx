import React from 'react';

import { Link } from 'expo-router';

import { C } from '@/components/theme';
import { BackLink, Card, Logo, Screen, T } from '@/components/ui';
import { useSession } from '@/lib/session';
import { APP_VERSION } from '@/lib/version';

export default function About() {
  const { session } = useSession();
  return (
    <Screen nav={!!session}>
      <BackLink />
      <Logo />
      <T variant="title" style={{ marginTop: 8 }}>
        About this beta
      </T>
      <T variant="muted">MedNest is an early test version from TruNest. Thank you for trying it.</T>
      <T variant="small">Version {APP_VERSION}</T>

      <Card style={{ marginTop: 14 }}>
        <T style={{ fontWeight: '700' }}>What works</T>
        <T variant="small">• Your own account, on any device</T>
        <T variant="small">• Medicines with daily dose times, saved to your account</T>
        <T variant="small">• One-tap dose confirmation and a 7-day history</T>
        <T variant="small">• Label scanning for medicines and supplements, read on your phone</T>
        <T variant="small">• Family invites that you approve; everyone in the circle can add and change medicines, with names on every change</T>
        <T variant="small">• An activity trail of who did what, and when</T>
        <T variant="small">• Live updates: family sees a confirmation within seconds</T>
        <T variant="small">• Dose-time reminders and missed-dose alerts, checked by the server every minute</T>
      </Card>

      <Card>
        <T style={{ fontWeight: '700' }}>Not in this beta</T>
        <T variant="small">• Using your own real medicines. This test uses made-up practice medicines. Real medicines are the main focus of the next version.</T>
        <T variant="small">• Real drug-interaction checks. They need a licensed clinical database. This test shows clearly marked, simulated examples for the practice medicines only.</T>
        <T variant="small">• The iPhone app. On iPhone, add this site to your Home Screen to get notifications.</T>
      </Card>

      <Card>
        <T style={{ fontWeight: '700' }}>Safety and privacy</T>
        <T variant="small">
          MedNest records what you report. It never gives medical advice or changes a dose. “Confirmed” means you tapped it, not proof a
          medicine was taken. Notifications never show medicine names. Only people you approve can see your medicines, and you can
          remove anyone or delete your account at any time.
        </T>
        <Link href="/privacy" style={{ color: C.primary, fontWeight: '700', marginTop: 6 }}>
          How your information is used
        </Link>
      </Card>
      <T variant="small" style={{ textAlign: 'center' }}>
        Build {(process.env.EXPO_PUBLIC_COMMIT ?? 'local').slice(0, 7)}
      </T>
    </Screen>
  );
}
