import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';

import { BackLink, Button, Field, Notice, Screen, T } from '@/components/ui';
import { cleanCode } from '@/lib/invite';
import { savePendingInvite, useSession } from '@/lib/session';
import { errorText, supabase } from '@/lib/supabase';

/**
 * The invite code field. A code from the link only pre-fills it once; after that
 * the field belongs to the person, who can type, paste, correct or clear it.
 * We don't rewrite the text as they type (that moves the cursor and drops
 * characters on some phones); upper case is a display style only.
 */
function useInviteCode() {
  const params = useLocalSearchParams<{ code?: string }>();
  const [code, setCode] = useState(params.code ?? '');
  const seen = useRef(params.code ?? '');
  useEffect(() => {
    // A different link was opened while this screen was showing: take its code.
    if (params.code && params.code !== seen.current) {
      seen.current = params.code;
      setCode(params.code);
    }
  }, [params.code]);
  return [code, setCode] as const;
}

function CodeField({ value, onChange, onSubmit }: { value: string; onChange: (v: string) => void; onSubmit?: () => void }) {
  return (
    <Field
      label="Invite code"
      value={value}
      onChangeText={onChange}
      autoCapitalize="characters"
      autoCorrect={false}
      spellCheck={false}
      autoComplete="off"
      maxLength={24}
      placeholder="ABCD2345"
      hint="8 letters and numbers. You can paste it or type it."
      onSubmitEditing={onSubmit}
      returnKeyType="send"
      style={{ textTransform: 'uppercase', letterSpacing: 2, fontWeight: '700' }}
    />
  );
}

export default function Join() {
  const { session, profile } = useSession();
  const router = useRouter();
  const [code, setCode] = useInviteCode();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function join() {
    setError(null);
    const clean = cleanCode(code);
    if (clean.length !== 8) return setError('Invite codes have 8 letters and numbers. Check the code and try again.');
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
    const go = async (to: '/sign-up' | '/sign-in') => {
      const clean = cleanCode(code);
      if (clean) await savePendingInvite(clean);
      router.push(to);
    };
    return (
      <Screen nav={false}>
        <BackLink />
        <T variant="title">You’re invited to a MedNest family circle</T>
        <T style={{ marginTop: 8 }}>
          First create a free account or sign in. You’ll come back here with your code filled in, then tap Send request.
        </T>
        <CodeField value={code} onChange={setCode} />
        <Button title="Create an account" big onPress={() => go('/sign-up')} />
        <Button title="I already have an account" kind="secondary" onPress={() => go('/sign-in')} />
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
        <Button
          title={profile?.role === 'patient' ? 'Go to Today' : 'Go to My people'}
          onPress={() => router.replace(profile?.role === 'patient' ? '/today' : '/people')}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <BackLink />
      <T variant="title">Join a family circle</T>
      <T variant="muted">Check the code from your invite, then tap Send request. The person who invited you approves it.</T>
      <CodeField value={code} onChange={setCode} onSubmit={join} />
      {error ? <Notice kind="error">{error}</Notice> : null}
      <Button title="Send request" big busy={busy} onPress={join} />
    </Screen>
  );
}
