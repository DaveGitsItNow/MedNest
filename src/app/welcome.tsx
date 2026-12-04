import { Link, useRouter } from 'expo-router';
import React from 'react';
import { View } from 'react-native';

import { C } from '@/components/theme';
import { Button, Card, Logo, Notice, Screen, T } from '@/components/ui';

export default function Welcome() {
  const router = useRouter();
  return (
    <Screen nav={false}>
      <View style={{ alignItems: 'center', marginTop: 24, marginBottom: 12 }}>
        <Logo size={56} />
      </View>
      <T variant="title" style={{ textAlign: 'center' }}>
        Simple medication routines, and a family who can see them.
      </T>
      <T variant="muted" style={{ textAlign: 'center', marginTop: 8 }}>
        Confirm doses with one tap. Family members you approve see it right away, and hear about it if a dose is missed.
      </T>
      <Button title="Create an account" big onPress={() => router.push('/sign-up')} style={{ marginTop: 24 }} />
      <Button title="I already have an account" kind="secondary" onPress={() => router.push('/sign-in')} />
      <Notice kind="warn">
        <T style={{ fontWeight: '700' }}>Test version</T>
        <T variant="small">
          This test uses made-up practice medicines, so nothing about your own health is needed. Scanned photos are read on your phone and never
          uploaded. MedNest records what you report; it doesn’t give medical advice.
        </T>
      </Notice>
      <Card style={{ marginTop: 8 }}>
        <T style={{ fontWeight: '700' }}>Have an invite code from family?</T>
        <T variant="small">Create an account first, then enter the code. Or open the invite link they sent.</T>
        <Button title="Enter an invite code" kind="secondary" onPress={() => router.push('/join')} />
      </Card>
      <Link href="/about" style={{ color: C.primary, fontWeight: '700', textAlign: 'center', padding: 12 }}>
        About this beta
      </Link>
    </Screen>
  );
}
