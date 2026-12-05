import { Link } from 'expo-router';
import React from 'react';
import { Image, View } from 'react-native';

import { Head, Row } from '@/components/IconBits';
import { C } from '@/components/theme';
import { BackLink, Card, Logo, Notice, Screen, T } from '@/components/ui';
import { useSession } from '@/lib/session';

const B = { fontWeight: '700' } as const;

export default function About() {
  const { session } = useSession();
  return (
    <Screen nav={!!session}>
      <BackLink />
      <Logo />
      <T variant="title" accessibilityRole="header" style={{ marginTop: 8 }}>
        Medication Management Made Simple
      </T>
      <T>
        MedNest is a simple, accessible medication-management app designed to help maintain independence while keeping care circles connected and
        informed, wherever they may be.
      </T>

      <Card style={{ marginTop: 12 }}>
        <Head icon="bulb-outline" color={C.primary}>
          Why MedNest?
        </Head>
        <T>
          MedNest was inspired by a simple observation: managing multiple medications can be complicated, and helping someone you love is even harder
          when you live far away.
        </T>
        <T style={{ marginTop: 10 }}>
          We believe staying on top of medications should be easier, and caring for loved ones shouldn’t be a responsibility anyone carries alone.
        </T>
      </Card>

      <Card>
        <Head icon="list-outline" color={C.primary}>
          How MedNest Works
        </Head>
        <Row icon="albums-outline" color={C.primary} circle>
          <T style={B}>Stay organized:</T> Keep medications, supplements, and schedules in one place.
        </Row>
        <Row icon="checkmark-done-outline" color={C.primary} circle>
          <T style={B}>Stay on track:</T> Receive reminders, confirm doses, and keep a record of medication activity.
        </Row>
        <Row icon="people-circle-outline" color={C.primary} circle>
          <T style={B}>Stay connected:</T> Invite trusted members to help coordinate care.
        </Row>
        <Row icon="notifications-outline" color={C.primary} circle>
          <T style={B}>Stay informed:</T> Share medication updates, receive missed-dose notifications, and track upcoming refills.
        </Row>
        <T variant="small" style={{ fontStyle: 'italic', textAlign: 'center', marginTop: 6 }}>
          Some capabilities may be limited during early testing.
        </T>
      </Card>

      <Card>
        <Head icon="sparkles-outline" color={C.primary}>
          What Makes MedNest Different?
        </Head>
        <T>Simplicity and shared responsibility are at the heart of MedNest.</T>
        <T style={{ marginTop: 10 }}>Rather than one person carrying the whole burden, an authorized care circle can coordinate support.</T>
        <T style={{ marginTop: 10 }}>
          For the individual managing medications, that means preserving independence. For family members and caregivers, it means staying connected,
          informed, and confident in the care of someone they love.
        </T>
      </Card>

      <Card>
        <Head icon="people-outline" color={C.primary}>
          Who Is MedNest For?
        </Head>
        <T>Older adults and individuals managing medications, especially families and caregivers who cannot always be physically present.</T>
        <T style={{ marginTop: 10 }}>
          Whether you’re managing your own medications or supporting someone you love, MedNest is designed to make the experience easier to understand
          and navigate.
        </T>
      </Card>

      <Card>
        <Head icon="eye-outline" color={C.primary}>
          Vision
        </Head>
        <T>Help families and caregivers breathe easier by making medication management simpler, safer, and more connected.</T>
        <T style={{ marginTop: 10 }}>Because caring for the people we love shouldn’t be a responsibility we carry alone.</T>
      </Card>

      <Card>
        <Head icon="chatbubbles-outline" color={C.primary}>
          Help Us Make MedNest Better
        </Head>
        <T>
          MedNest is currently in early development and testing. We’re evaluating its functionality, accessibility, and usefulness before a wider
          official release.
        </T>
        <T style={{ marginTop: 10 }}>
          Your honest feedback is essential. Tell us what works, what feels confusing, and what you wish MedNest could do better. We especially welcome
          constructive criticism.
        </T>
        <Notice kind="warn">
          For this initial test, please use fictional medication information only. MedNest has not yet been clinically validated and should not be
          relied upon to manage real medication routines, make medical decisions, or provide safety-critical alerts.
        </Notice>
      </Card>

      <T style={{ fontWeight: '700', textAlign: 'center' }}>Thank you for helping us build a better way to care, together.</T>
      <View style={{ alignItems: 'center', marginTop: 12 }} aria-hidden>
        <Image source={require('../../assets/mednest-about-icon.png')} style={{ width: 72, height: 72, borderRadius: 16 }} accessible={false} />
      </View>

      <Card style={{ marginTop: 14 }}>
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
