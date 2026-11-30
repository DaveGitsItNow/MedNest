import React, { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Chip, Field, Logo, Notice, Screen, T } from '@/components/ui';
import { errorText, supabase } from '@/lib/supabase';

// Optional, anonymous pilot survey. Nothing here is linked to an account, and it
// asks for no names, health or medicine information.
const SCALES = [
  { key: 'ease', q: 'How easy was MedNest to use?', lo: 'Hard', hi: 'Very easy' },
  { key: 'clarity', q: 'How clear were the screens and words?', lo: 'Confusing', hi: 'Very clear' },
  { key: 'confidence', q: 'How confident were you that what you saw was up to date?', lo: 'Not at all', hi: 'Very' },
  { key: 'peace_of_mind', q: 'How much peace of mind would this give your family?', lo: 'None', hi: 'A lot' },
  { key: 'likely_to_use', q: 'How likely would you be to use it for real?', lo: 'Unlikely', hi: 'Very likely' },
] as const;
type Key = (typeof SCALES)[number]['key'];

function Scale({ q, lo, hi, value, onChange }: { q: string; lo: string; hi: string; value?: number; onChange: (n: number) => void }) {
  return (
    <View style={{ marginTop: 16 }} accessibilityRole="radiogroup" accessibilityLabel={q}>
      <T style={{ fontWeight: '700' }}>{q}</T>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Chip radio key={n} label={String(n)} on={value === n} onPress={() => onChange(n)} />
        ))}
      </View>
      <T variant="small">
        1 = {lo} · 5 = {hi}
      </T>
    </View>
  );
}

export default function Survey() {
  const [answers, setAnswers] = useState<Partial<Record<Key, number>>>({});
  const [role, setRole] = useState<'patient' | 'caregiver' | 'both' | null>(null);
  const [device, setDevice] = useState<'iphone' | 'android' | 'computer' | 'other' | null>(null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit() {
    setError(null);
    if (!Object.keys(answers).length && !comment.trim()) return setError('Answer at least one question, or leave a comment.');
    setBusy(true);
    const { error: e } = await supabase
      .from('pilot_feedback')
      .insert({ ...answers, role, device, comment: comment.trim() || null });
    setBusy(false);
    if (e) setError(errorText(e));
    else setDone(true);
  }

  if (done) {
    return (
      <Screen nav={false}>
        <Logo />
        <Notice kind="ok">Thank you. Your answers were sent anonymously.</Notice>
      </Screen>
    );
  }

  return (
    <Screen nav={false}>
      <Logo />
      <T variant="title" accessibilityRole="header">
        MedNest pilot: 2-minute survey
      </T>
      <T variant="muted">
        Optional and anonymous. Every question can be skipped. Please don’t include names, health or medicine details.
      </T>
      <Card style={{ marginTop: 12 }}>
        <T style={{ fontWeight: '700' }}>How did you use MedNest?</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
          <Chip radio label="I took the medicines" on={role === 'patient'} onPress={() => setRole('patient')} />
          <Chip radio label="I helped someone" on={role === 'caregiver'} onPress={() => setRole('caregiver')} />
          <Chip radio label="Both" on={role === 'both'} onPress={() => setRole('both')} />
        </View>
        <T style={{ fontWeight: '700', marginTop: 12 }}>On what?</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
          <Chip radio label="iPhone" on={device === 'iphone'} onPress={() => setDevice('iphone')} />
          <Chip radio label="Android" on={device === 'android'} onPress={() => setDevice('android')} />
          <Chip radio label="Computer" on={device === 'computer'} onPress={() => setDevice('computer')} />
          <Chip radio label="Other" on={device === 'other'} onPress={() => setDevice('other')} />
        </View>
        {SCALES.map((s) => (
          <Scale key={s.key} q={s.q} lo={s.lo} hi={s.hi} value={answers[s.key]} onChange={(n) => setAnswers({ ...answers, [s.key]: n })} />
        ))}
        <Field
          label="Anything else? (one line, optional)"
          value={comment}
          onChangeText={setComment}
          maxLength={280}
          placeholder="What worked, what was confusing"
        />
      </Card>
      {error ? <Notice kind="error">{error}</Notice> : null}
      <Button title="Send answers" big busy={busy} onPress={submit} />
    </Screen>
  );
}
