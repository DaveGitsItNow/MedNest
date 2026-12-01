import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { BackLink, Button, Chip, Field, Header, Notice, Screen, T } from '@/components/ui';
import { deviceKind } from '@/lib/ocr';
import { studyId } from '@/lib/study';
import { errorText, supabase } from '@/lib/supabase';

type Kind = 'confusing' | 'broken' | 'idea' | 'other';
const KINDS: { v: Kind; label: string }[] = [
  { v: 'confusing', label: 'Something’s confusing' },
  { v: 'broken', label: 'Something didn’t work' },
  { v: 'idea', label: 'An idea' },
  { v: 'other', label: 'Other' },
];

// "Send feedback" from any screen during the study. Anonymous: the note, which
// screen it came from, the kind of phone and the phone's study code.
export default function Feedback() {
  const params = useLocalSearchParams<{ from?: string }>();
  const router = useRouter();
  const from = typeof params.from === 'string' ? params.from.slice(0, 80) : null;
  const [kind, setKind] = useState<Kind | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function send() {
    setError(null);
    if (!message.trim()) return setError('Write a few words first.');
    setBusy(true);
    const sid = studyId();
    const { error: e } = await supabase.from('app_feedback').insert({
      ...(sid ? { study_id: sid } : {}),
      screen: from,
      device: deviceKind(),
      kind,
      message: message.trim(),
    });
    setBusy(false);
    if (e) setError(errorText(e));
    else setSent(true);
  }

  return (
    <Screen nav={false}>
      <BackLink />
      <Header title="Send feedback" sub={from ? `About the ${from.replace(/^\//, '') || 'home'} screen` : undefined} />
      {sent ? (
        <>
          <Notice kind="ok">Thank you. That really helps.</Notice>
          <Button title="Back to MedNest" big onPress={() => (router.canGoBack() ? router.back() : router.replace('/welcome'))} />
        </>
      ) : (
        <>
          <T variant="muted">Anonymous. Please don’t include names, health or medicine details.</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }} accessibilityRole="radiogroup" accessibilityLabel="What kind of feedback?">
            {KINDS.map((k) => (
              <Chip key={k.v} radio label={k.label} on={kind === k.v} onPress={() => setKind(k.v)} />
            ))}
          </View>
          <Field
            label="What happened, or what would help?"
            value={message}
            onChangeText={setMessage}
            multiline
            maxLength={2000}
            style={{ minHeight: 140, textAlignVertical: 'top' }}
          />
          {error ? <Notice kind="error">{error}</Notice> : null}
          <Button title="Send" big busy={busy} onPress={send} />
        </>
      )}
    </Screen>
  );
}
