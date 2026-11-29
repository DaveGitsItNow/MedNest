import { Link } from 'expo-router';
import React, { useState } from 'react';

import { C } from '@/components/theme';
import { BackLink, Button, Field, Notice, Screen, T } from '@/components/ui';
import { errorText, supabase } from '@/lib/supabase';

export default function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function submit() {
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const { error: e } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
      if (e) throw e;
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    setError(null);
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Enter your email above first.');
    const redirectTo = typeof window !== 'undefined' && window.location ? `${window.location.origin}${process.env.EXPO_PUBLIC_BASE_URL ?? ''}/settings` : undefined;
    const { error: e } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo });
    if (e) setError(errorText(e));
    else setInfo('If that email has an account, a reset link is on its way.');
  }

  return (
    <Screen nav={false}>
      <BackLink />
      <T variant="title" accessibilityRole="header">
        Sign in
      </T>
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        inputMode="email"
      />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" onSubmitEditing={submit} />
      {error ? <Notice kind="error">{error}</Notice> : null}
      {info ? <Notice kind="ok">{info}</Notice> : null}
      <Button title="Sign in" big busy={busy} onPress={submit} />
      <Button title="Forgot password?" kind="quiet" onPress={reset} />
      <Link href="/sign-up" style={{ color: C.primary, fontWeight: '700', textAlign: 'center', padding: 14 }}>
        New here? Create an account
      </Link>
    </Screen>
  );
}
