import { Link, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';

import { C } from '@/components/theme';
import { BackLink, Button, Field, Notice, Screen, T, Toggle } from '@/components/ui';
import { errorText, supabase } from '@/lib/supabase';
import type { Role } from '@/lib/types';

function deviceTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Los_Angeles';
  } catch {
    return 'America/Los_Angeles';
  }
}

function RoleCard({ role, on, onPress }: { role: Role; on: boolean; onPress: () => void }) {
  const title = role === 'patient' ? 'I take medicines' : 'I help a family member';
  const sub =
    role === 'patient'
      ? 'Get reminders, confirm doses with one tap, and choose who can see them.'
      : 'See a loved one’s doses and get an alert if one is missed. They approve you first.';
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      onPress={onPress}
      style={{
        borderWidth: 2,
        borderColor: on ? C.primary : C.edge,
        backgroundColor: on ? '#EEF2FC' : C.surface,
        borderRadius: 16,
        padding: 14,
        marginTop: 10,
      }}
    >
      <T style={{ fontWeight: '700' }}>{(on ? '● ' : '○ ') + title}</T>
      <T variant="small">{sub}</T>
    </Pressable>
  );
}

export default function SignUp() {
  const router = useRouter();
  const [role, setRole] = useState<Role>('patient');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkEmail, setCheckEmail] = useState(false);

  async function submit() {
    setError(null);
    if (!name.trim()) return setError('Add your first name.');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Enter a valid email address.');
    if (password.length < 8) return setError('Use a password of at least 8 characters.');
    if (!agree) return setError('Please read and agree to how MedNest uses your information.');
    setBusy(true);
    try {
      const { data, error: e } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: { data: { display_name: name.trim(), role, timezone: deviceTimeZone() } },
      });
      if (e) throw e;
      if (!data.session) setCheckEmail(true);
      // With a session, the app's gate sends the person to their home screen.
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (checkEmail) {
    return (
      <Screen nav={false}>
        <T variant="title">Check your email</T>
        <T style={{ marginTop: 8 }}>We sent a link to {email}. Open it on this device to finish creating your account.</T>
        <Button title="Back to sign in" kind="secondary" onPress={() => router.replace('/sign-in')} />
      </Screen>
    );
  }

  return (
    <Screen nav={false}>
      <BackLink />
      <T variant="title" accessibilityRole="header">
        Create your account
      </T>
      <View accessibilityRole="radiogroup" style={{ marginTop: 6 }}>
        <RoleCard role="patient" on={role === 'patient'} onPress={() => setRole('patient')} />
        <RoleCard role="caregiver" on={role === 'caregiver'} onPress={() => setRole('caregiver')} />
      </View>
      <Field label="First name" value={name} onChangeText={setName} autoComplete="given-name" placeholder="For example, Tom" />
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        inputMode="email"
      />
      <Field
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="new-password"
        hint="At least 8 characters."
      />
      <Toggle
        label="I agree to how MedNest uses my information"
        sub="This test uses made-up practice medicines, so nothing about your own health is needed. Only you and family you approve see what you add, and you can delete everything at any time. MedNest doesn’t give medical advice."
        value={agree}
        onChange={setAgree}
      />
      <Link href="/privacy" style={{ color: C.primary, fontWeight: '700', paddingVertical: 8 }}>
        Read how your information is used
      </Link>
      {error ? <Notice kind="error">{error}</Notice> : null}
      <Button title="Create account" big busy={busy} onPress={submit} />
      <Link href="/sign-in" style={{ color: C.primary, fontWeight: '700', textAlign: 'center', padding: 14 }}>
        Already have an account? Sign in
      </Link>
    </Screen>
  );
}
