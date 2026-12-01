import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Chip, Field, Logo, Notice, Screen, T } from '@/components/ui';
import { errorText, supabase } from '@/lib/supabase';

// Optional, anonymous study surveys. Nothing is linked to an account, and no
// names, health or medicine details are asked for.
//   /survey?stage=before  how things are today (before trying MedNest)
//   /survey               after trying MedNest: usability, value, scanning, price

type Opt<V extends string> = { v: V; label: string };

function Pick<V extends string>({ q, opts, value, onChange }: { q: string; opts: Opt<V>[]; value?: V; onChange: (v: V) => void }) {
  return (
    <View style={{ marginTop: 16 }} accessibilityRole="radiogroup" accessibilityLabel={q}>
      <T style={{ fontWeight: '600' }}>{q}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
        {opts.map((o) => (
          <Chip key={o.v} radio label={o.label} on={value === o.v} onPress={() => onChange(o.v)} />
        ))}
      </View>
    </View>
  );
}

function Scale({ q, lo, hi, value, onChange }: { q: string; lo: string; hi: string; value?: number; onChange: (n: number) => void }) {
  return (
    <View style={{ marginTop: 16 }} accessibilityRole="radiogroup" accessibilityLabel={q}>
      <T style={{ fontWeight: '600' }}>{q}</T>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Chip key={n} radio label={String(n)} on={value === n} onPress={() => onChange(n)} />
        ))}
      </View>
      <T variant="small">
        1 = {lo} · 5 = {hi}
      </T>
    </View>
  );
}

const ROLE: Opt<'patient' | 'caregiver' | 'both' | 'professional'>[] = [
  { v: 'patient', label: 'I take medicines' },
  { v: 'caregiver', label: 'I help someone' },
  { v: 'both', label: 'Both' },
  { v: 'professional', label: 'Care professional' },
];
const DEVICE: Opt<'iphone' | 'android' | 'computer' | 'other'>[] = [
  { v: 'iphone', label: 'iPhone' },
  { v: 'android', label: 'Android' },
  { v: 'computer', label: 'Computer' },
  { v: 'other', label: 'Other' },
];
const METHODS: Opt<string>[] = [
  { v: 'pillbox', label: 'Pill box' },
  { v: 'alarms', label: 'Phone alarms' },
  { v: 'paper', label: 'Paper list or chart' },
  { v: 'app', label: 'An app' },
  { v: 'family_calls', label: 'Calls or texts with family' },
  { v: 'pharmacy', label: 'Pharmacy packs or reminders' },
  { v: 'nothing', label: 'Nothing in particular' },
];
const PAY: Opt<'yes' | 'maybe' | 'no'>[] = [
  { v: 'yes', label: 'Yes' },
  { v: 'maybe', label: 'Maybe' },
  { v: 'no', label: 'No' },
];

export default function Survey() {
  const params = useLocalSearchParams<{ stage?: string }>();
  const router = useRouter();
  const before = params.stage === 'before';
  const [a, setA] = useState<Record<string, unknown>>({});
  const [methods, setMethods] = useState<string[]>([]);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const set = (k: string) => (v: unknown) => setA((x) => ({ ...x, [k]: v }));
  const val = <V,>(k: string) => a[k] as V | undefined;

  async function submit() {
    setError(null);
    const answered = Object.keys(a).filter((k) => !['role', 'device'].includes(k)).length + methods.length + (comment.trim() ? 1 : 0);
    if (!answered) return setError('Answer at least one question, or leave a comment.');
    setBusy(true);
    const { error: e } = await supabase.from('pilot_feedback').insert({
      stage: before ? 'before' : 'after',
      ...a,
      ...(before && methods.length ? { current_methods: methods } : {}),
      comment: comment.trim() || null,
    });
    setBusy(false);
    if (e) setError(errorText(e));
    else setDone(true);
  }

  if (done) {
    return (
      <Screen nav={false}>
        <Logo />
        <Notice kind="ok">Thank you. Your answers were sent anonymously.</Notice>
        {before ? <Button title="Continue to MedNest" big onPress={() => router.replace('/welcome')} /> : null}
      </Screen>
    );
  }

  return (
    <Screen nav={false}>
      <Logo />
      <T variant="title" accessibilityRole="header">
        {before ? 'Before you start: 1 minute' : 'MedNest: 3-minute survey'}
      </T>
      <T variant="muted">
        Optional and anonymous. Every question can be skipped. Please don’t include names, health or medicine details.
      </T>
      <Card style={{ marginTop: 12 }}>
        <Pick q="Which describes you?" opts={ROLE} value={val('role')} onChange={set('role')} />
        {before ? (
          <>
            <Scale q="Today, how hard is it to keep medicines organized?" lo="Not hard" hi="Very hard" value={val('organize_difficulty')} onChange={set('organize_difficulty')} />
            <Scale
              q="How hard is it to coordinate medicines with family?"
              lo="Not hard"
              hi="Very hard"
              value={val('coordinate_difficulty')}
              onChange={set('coordinate_difficulty')}
            />
            <View style={{ marginTop: 16 }}>
              <T style={{ fontWeight: '600' }}>What do you use today? (choose any)</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
                {METHODS.map((m) => (
                  <Chip
                    key={m.v}
                    label={m.label}
                    on={methods.includes(m.v)}
                    onPress={() => setMethods((xs) => (xs.includes(m.v) ? xs.filter((x) => x !== m.v) : [...xs, m.v]))}
                  />
                ))}
              </View>
            </View>
            <Pick
              q="How often is a dose missed or doubled up, in your family?"
              opts={[
                { v: 'never', label: 'Never' },
                { v: 'rarely', label: 'Rarely' },
                { v: 'monthly', label: 'About monthly' },
                { v: 'weekly', label: 'About weekly' },
                { v: 'more', label: 'More often' },
              ]}
              value={val('missed_frequency')}
              onChange={set('missed_frequency')}
            />
          </>
        ) : (
          <>
            <Pick q="What did you use it on?" opts={DEVICE} value={val('device')} onChange={set('device')} />
            <Pick
              q="Could you set it up and confirm a dose without help?"
              opts={[
                { v: 'yes', label: 'Yes, on my own' },
                { v: 'some_help', label: 'With a little help' },
                { v: 'no', label: 'No' },
              ]}
              value={val('independent')}
              onChange={set('independent')}
            />
            <Pick
              q="Compared with typing, scanning a label was…"
              opts={[
                { v: 'much_faster', label: 'Much faster' },
                { v: 'faster', label: 'A bit faster' },
                { v: 'same', label: 'About the same' },
                { v: 'slower', label: 'Slower' },
                { v: 'didnt_scan', label: 'I didn’t scan' },
              ]}
              value={val('scan_vs_typing')}
              onChange={set('scan_vs_typing')}
            />
            <Scale q="How easy was MedNest to use?" lo="Hard" hi="Very easy" value={val('ease')} onChange={set('ease')} />
            <Scale q="How clear were the screens and words?" lo="Confusing" hi="Very clear" value={val('clarity')} onChange={set('clarity')} />
            <Scale q="How sure were you that what you saw was up to date?" lo="Not at all" hi="Very" value={val('confidence')} onChange={set('confidence')} />
            <Scale
              q="How much would shared visibility reduce worry in your family?"
              lo="Not at all"
              hi="A lot"
              value={val('peace_of_mind')}
              onChange={set('peace_of_mind')}
            />
            <Scale q="How likely would you be to keep using it?" lo="Unlikely" hi="Very likely" value={val('likely_to_use')} onChange={set('likely_to_use')} />
          </>
        )}
      </Card>

      {!before ? (
        <Card>
          <T style={{ fontWeight: '700' }}>Price</T>
          <T variant="small">MedNest would be priced per person, per month. Would you pay…</T>
          <Pick q="$1.99 a month?" opts={PAY} value={val('pay_199')} onChange={set('pay_199')} />
          <Pick q="$3.99 a month?" opts={PAY} value={val('pay_399')} onChange={set('pay_399')} />
          <Pick q="$5.99 a month?" opts={PAY} value={val('pay_599')} onChange={set('pay_599')} />
          <Pick
            q="Which family discount would you like best?"
            opts={[
              { v: 'nest_size', label: 'Price drops as the family grows' },
              { v: 'inviter_free', label: 'Free months for inviting family' },
              { v: 'caregivers_free', label: 'Family helpers join free' },
              { v: 'none', label: 'None of these' },
            ]}
            value={val('discount_choice')}
            onChange={set('discount_choice')}
          />
          <Scale
            q="With a family discount, how likely would you be to invite more family?"
            lo="Unlikely"
            hi="Very likely"
            value={val('invite_more')}
            onChange={set('invite_more')}
          />
        </Card>
      ) : null}

      <Field
        label="Anything else? (one line, optional)"
        value={comment}
        onChangeText={setComment}
        maxLength={280}
        placeholder={before ? 'What’s hardest today?' : 'What worked, what was confusing'}
      />
      {error ? <Notice kind="error">{error}</Notice> : null}
      <Button title="Send answers" big busy={busy} onPress={submit} />
    </Screen>
  );
}
