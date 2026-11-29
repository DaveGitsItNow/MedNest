import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';

import { BackLink, Button, Card, Field, Notice, Screen, T } from '@/components/ui';
import { savePendingInvite, useSession } from '@/lib/session';
import { errorText, supabase } from '@/lib/supabase';

export default function Join() {
  const { session, profile } = useSession();
  const router = useRouter();
  const params = useLocalSearchParams<{ code?: string }>();
  const [code, setCode] = useState((params.code ?? '').toUpperCase());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    if (params.code) setCode(params.code.toUpperCase());
  }, [params.code]);

  async function join() {
    setError(null);
    const clean = code.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (clean.length < 6) return setError('Enter the 8-character code from your invite.');
    setBusy(true);
    try {
      const { data, error: e } = await supabase.rpc('accept_invite', { p_code: clean });
      if (e) throw e;
      const { data: p } = await supabase.from('profiles').select('display_name').eq('id', data as string).maybeSingle();
      setDone((p as { display_name?: string } | null)?.display_name ?? 'They');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (!session) {
    return (
      <Screen nav={false}>
        <BackLink />
        <T variant="title">You’re invited to a MedNest family circle</T>
        <T style={{ marginTop: 8 }}>Create a free account or sign in, and we’ll send your request right after.</T>
        {code ? (
          <Card style={{ marginTop: 12 }}>
            <T variant="small">Invite code</T>
            <T style={{ fontWeight: '700', fontSize: 22, letterSpacing: 2 }}>{code}</T>
          </Card>
        ) : (
          <Field label="Invite code" value={code} onChangeText={(v) => setCode(v.toUpperCase())} autoCapitalize="characters" />
        )}
        <Button
          title="Create an account"
          big
          onPress={async () => {
            if (code) await savePendingInvite(code);
            router.push('/sign-up');
          }}
        />
        <Button
          title="I already have an account"
          kind="secondary"
          onPress={async () => {
            if (code) await savePendingInvite(code);
            router.push('/sign-in');
          }}
        />
      </Screen>
    );
  }

  if (done) {
    return (
      <Screen>
        <T variant="title">Request sent</T>
        <Notice kind="ok">
          {done} needs to approve you. You’ll see their medicines here as soon as they do, and we’ll tell you.
        </Notice>
        <Button title="Go to My people" onPress={() => router.replace(profile?.role === 'patient' ? '/today' : '/people')} />
      </Screen>
    );
  }

  return (
    <Screen>
      <BackLink />
      <T variant="title">Join a family circle</T>
      <T variant="muted">Enter the code from the invite you were sent.</T>
      <Field label="Invite code" value={code} onChangeText={(v) => setCode(v.toUpperCase())} autoCapitalize="characters" placeholder="ABCD2345" />
      {error ? <Notice kind="error">{error}</Notice> : null}
      <Button title="Send request" big busy={busy} onPress={join} />
    </Screen>
  );
}
