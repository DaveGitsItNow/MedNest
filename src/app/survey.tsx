import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Chip, Field, Logo, Notice, Screen, T } from '@/components/ui';
import { useSession } from '@/lib/session';
import { setStudyFlag, studyId } from '@/lib/study';
import { errorText, supabase } from '@/lib/supabase';
import { useStudy } from '@/lib/useStudy';
import { checkZip, zipDigits } from '@/lib/zip';

// Anonymous study surveys. Nothing is linked to an account, and no names,
// health or medicine details are asked for. Testers who came through the study
// link send their phone's anonymous study ID, which pairs before and after.
//   /survey?stage=before  who they are (grouping) and how things are today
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
const AGE: Opt<'18_34' | '35_49' | '50_64' | '65_74' | '75_plus'>[] = [
  { v: '18_34', label: '18–34' },
  { v: '35_49', label: '35–49' },
  { v: '50_64', label: '50–64' },
  { v: '65_74', label: '65–74' },
  { v: '75_plus', label: '75+' },
];
const DISTANCE: Opt<'same_home' | 'nearby' | 'far' | 'na'>[] = [
  { v: 'same_home', label: 'Same home' },
  { v: 'nearby', label: 'Under an hour away' },
  { v: 'far', label: 'An hour or more away' },
  { v: 'na', label: 'No one else involved' },
];
const TRIED: Opt<'using' | 'stopped' | 'never'>[] = [
  { v: 'using', label: 'Yes, I use one now' },
  { v: 'stopped', label: 'Yes, but I stopped' },
  { v: 'never', label: 'No, never' },
];
const BARRIER: Opt<string>[] = [
  { v: 'too_complicated', label: 'Too complicated' },
  { v: 'too_many_alerts', label: 'Too many alerts' },
  { v: 'didnt_help', label: 'It didn’t help' },
  { v: 'family_didnt_use', label: 'Family didn’t use it' },
  { v: 'privacy', label: 'Privacy worries' },
  { v: 'cost', label: 'Cost' },
  { v: 'forgot', label: 'I forgot to use it' },
  { v: 'no_need', label: 'Didn’t think I needed one' },
  { v: 'other', label: 'Something else' },
];
const INVITE: Opt<'family' | 'close_friend' | 'acquaintance' | 'found'>[] = [
  { v: 'family', label: 'Family' },
  { v: 'close_friend', label: 'A close friend' },
  { v: 'acquaintance', label: 'Someone I know a little' },
  { v: 'found', label: 'I found it myself' },
];
const PAY_STRUCTURES: Opt<string>[] = [
  { v: 'individual', label: 'Each person pays for their own' },
  { v: 'household', label: 'One price for the whole family' },
  { v: 'organization', label: 'Paid by an organization (senior living, employer, insurer)' },
];
const MAX_PRICE: Opt<'0' | '1_99' | '3_99' | '5_99' | 'more'>[] = [
  { v: '0', label: '$0 (free only)' },
  { v: '1_99', label: 'Up to $1.99' },
  { v: '3_99', label: 'Up to $3.99' },
  { v: '5_99', label: 'Up to $5.99' },
  { v: 'more', label: 'More than $5.99' },
];
const WHO_PAYS: Opt<'person' | 'family_helper' | 'split' | 'organization' | 'nobody'>[] = [
  { v: 'person', label: 'The person taking the medicines' },
  { v: 'family_helper', label: 'The family member who helps' },
  { v: 'split', label: 'They split it' },
  { v: 'organization', label: 'An organization' },
  { v: 'nobody', label: 'Nobody; it should be free' },
];
const TRIED_WITH: Opt<'real_person' | 'played_both' | 'skipped'>[] = [
  { v: 'real_person', label: 'A real family member or friend' },
  { v: 'played_both', label: 'Nobody: I played both roles myself' },
  { v: 'skipped', label: 'I skipped the family steps' },
];
const TIME_SPENT: Opt<'under_5' | '5_10' | '10_20' | 'over_20'>[] = [
  { v: 'under_5', label: 'Under 5 minutes' },
  { v: '5_10', label: '5 to 10 minutes' },
  { v: '10_20', label: '10 to 20 minutes' },
  { v: 'over_20', label: 'More than 20 minutes' },
];
const ALERT_RECEIPT: Opt<'lock_screen' | 'in_app_only' | 'never' | 'not_tested'>[] = [
  { v: 'lock_screen', label: 'On my phone’s lock screen or banner' },
  { v: 'in_app_only', label: 'Only after I opened MedNest' },
  { v: 'never', label: 'It never arrived' },
  { v: 'not_tested', label: 'I didn’t try alerts' },
];
const MISSED_STEPS: Opt<'all' | 'part' | 'skipped' | 'no_time'>[] = [
  { v: 'all', label: 'I did all of them' },
  { v: 'part', label: 'I did some' },
  { v: 'skipped', label: 'I skipped them' },
  { v: 'no_time', label: 'I ran out of time' },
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
  const study = useStudy();
  const { session } = useSession();
  const [a, setA] = useState<Record<string, unknown>>({});
  const [methods, setMethods] = useState<string[]>([]);
  const [payStructures, setPayStructures] = useState<string[]>([]);
  const [payOther, setPayOther] = useState('');
  const [zip, setZip] = useState('');
  const [comment, setComment] = useState('');
  const [topFeature, setTopFeature] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const set = (k: string) => (v: unknown) => setA((x) => ({ ...x, [k]: v }));
  const val = <V,>(k: string) => a[k] as V | undefined;

  async function submit() {
    setError(null);
    if (study && before && !a.role) return setError('Please answer “Which describes you?” so we can group the results.');
    const zipOk = before ? checkZip(zip) : null;
    if (zipOk === 'bad') return setError('The ZIP code should be 5 digits. You can also leave it blank.');
    const answered = Object.keys(a).length + methods.length + payStructures.length + (payOther.trim() ? 1 : 0) + (zipOk ? 1 : 0) + (!before && topFeature.trim() ? 1 : 0) + (comment.trim() ? 1 : 0);
    if (!answered) return setError('Answer at least one question, or leave a comment.');
    setBusy(true);
    const sid = studyId();
    const { error: e } = await supabase.from('pilot_feedback').insert({
      stage: before ? 'before' : 'after',
      ...(sid ? { study_id: sid } : {}),
      ...Object.fromEntries(Object.entries(a).filter(([, v]) => v !== undefined)),
      ...(before && methods.length ? { current_methods: methods } : {}),
      ...(zipOk ? { zip_code: zipOk } : {}),
      ...(!before && (payStructures.length || payOther.trim())
        ? { pay_structures: payOther.trim() && !payStructures.includes('other') ? [...payStructures, 'other'] : payStructures }
        : {}),
      ...(!before && payOther.trim() ? { pay_other: payOther.trim() } : {}),
      ...(!before && topFeature.trim() ? { top_feature: topFeature.trim() } : {}),
      comment: comment.trim() || null,
    });
    setBusy(false);
    if (e) return setError(errorText(e));
    setStudyFlag(before ? 'before' : 'after');
    if (!before && study && session) await supabase.rpc('study_after_survey_done').then(() => undefined, () => undefined);
    setDone(true);
  }

  if (done) {
    return (
      <Screen nav={false}>
        <Logo />
        <Notice kind="ok">Thank you. Your answers were sent anonymously.</Notice>
        {before ? <Button title="Continue to MedNest" big onPress={() => router.replace('/welcome')} /> : null}
        {!before && study ? <Button title="Finish the study" big onPress={() => router.replace('/study-end')} /> : null}
        {!before && !study && session ? <Button title="Back to MedNest" kind="secondary" onPress={() => router.replace('/welcome')} /> : null}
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
        Anonymous.{study && before ? ' Only the first question is needed; the rest can be skipped.' : ' Every question can be skipped.'} Please don’t
        include names, health or medicine details.
      </T>
      <Card style={{ marginTop: 12 }}>
        <Pick q={study && before ? 'Which describes you? (needed)' : 'Which describes you?'} opts={ROLE} value={val('role')} onChange={set('role')} />
        {before ? (
          <>
            <Pick q="Your age" opts={AGE} value={val('age_band')} onChange={set('age_band')} />
            <Pick q="Which phone will you use?" opts={DEVICE} value={val('device')} onChange={set('device')} />
            <Field
              label="Your ZIP code (optional)"
              hint="Only to see where testers live. Skip it if you are outside the US."
              value={zip}
              onChangeText={(t) => setZip(zipDigits(t))}
              keyboardType="number-pad"
              inputMode="numeric"
              maxLength={5}
              autoComplete="postal-code"
            />
            <Scale q="How comfortable are you with phone apps?" lo="Not at all" hi="Very" value={val('tech_comfort')} onChange={set('tech_comfort')} />
            <Pick
              q="The person or people you help, or who help you, live…"
              opts={DISTANCE}
              value={val('family_distance')}
              onChange={set('family_distance')}
            />
            <Scale q="Today, how hard is it to keep medicines organized?" lo="Not hard" hi="Very hard" value={val('organize_difficulty')} onChange={set('organize_difficulty')} />
            <Scale
              q="How hard is it to keep everyone who helps with medicines on the same page?"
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
            <Pick q="Have you tried a medicine app?" opts={TRIED} value={val('tried_app')} onChange={(v) => {
              set('tried_app')(v);
              if (v === 'using') set('app_barrier')(undefined);
            }} />
            {val('tried_app') === 'stopped' || val('tried_app') === 'never' ? (
              <Pick
                q={val('tried_app') === 'stopped' ? 'Why did you stop?' : 'Why haven’t you started?'}
                opts={BARRIER}
                value={val('app_barrier')}
                onChange={set('app_barrier')}
              />
            ) : null}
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
            <Pick q="How do you know the person who invited you?" opts={INVITE} value={val('invite_relation')} onChange={set('invite_relation')} />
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
            {study ? (
              <>
                <Pick q="Who did you try the family steps with?" opts={TRIED_WITH} value={val('tried_with')} onChange={set('tried_with')} />
                <Pick q="About how long did the whole test take you?" opts={TIME_SPENT} value={val('time_spent')} onChange={set('time_spent')} />
                <Pick q="When a MedNest alert arrived, where did you first see it?" opts={ALERT_RECEIPT} value={val('alert_receipt')} onChange={set('alert_receipt')} />
                <Pick
                  q="The missed-dose steps (leave a dose, get a reminder, confirm late)"
                  opts={MISSED_STEPS}
                  value={val('missed_steps')}
                  onChange={set('missed_steps')}
                />
              </>
            ) : null}
          </>
        )}
      </Card>

      {!before ? (
        <Card>
          <T style={{ fontWeight: '700' }}>Price</T>
          <T variant="small">Prices below are per person, per month. Would you pay…</T>
          <Pick q="$1.99 a month?" opts={PAY} value={val('pay_199')} onChange={set('pay_199')} />
          <Pick q="$3.99 a month?" opts={PAY} value={val('pay_399')} onChange={set('pay_399')} />
          <Pick q="$5.99 a month?" opts={PAY} value={val('pay_599')} onChange={set('pay_599')} />
          <View style={{ marginTop: 16 }}>
            <T style={{ fontWeight: '600' }}>Which ways of paying would you consider? (choose any)</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
              {PAY_STRUCTURES.map((m) => (
                <Chip
                  key={m.v}
                  label={m.label}
                  on={payStructures.includes(m.v)}
                  onPress={() => setPayStructures((xs) => (xs.includes(m.v) ? xs.filter((x) => x !== m.v) : [...xs, m.v]))}
                />
              ))}
            </View>
            <Field
              label="Another way, or anything to add about paying (optional)"
              hint="Please leave out names."
              value={payOther}
              onChangeText={setPayOther}
              maxLength={140}
            />
          </View>
          <Pick q="What is the most you would pay, per person, per month?" opts={MAX_PRICE} value={val('max_price')} onChange={set('max_price')} />
          <Pick q="Who should pay?" opts={WHO_PAYS} value={val('who_pays')} onChange={set('who_pays')} />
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

      {!before ? (
        <Field
          label="What one thing would you most like MedNest to add?"
          value={topFeature}
          onChangeText={setTopFeature}
          maxLength={140}
          placeholder="One feature, in your words"
        />
      ) : null}
      <Field
        label="Anything else? (one line, optional). We may quote it anonymously in a feasibility presentation, so please leave out names."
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
