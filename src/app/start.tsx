import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';

import { Button, Card, Logo, Screen, T, Toggle } from '@/components/ui';
import { cleanCode as cleanInviteCode } from '@/lib/invite';
import { savePendingInvite, useSession } from '@/lib/session';
import { OWN_MEDICINES_ENABLED, setReal, startStudy, STUDY_END_LABEL, type StudyState } from '@/lib/study';
import { useStudy } from '@/lib/useStudy';
import { APP_VERSION } from '@/lib/version';

// The study link: /start (or /start?p=P07 with one person's code, or /start?c=JOSIE with a channel shared by many people). Turns on
// study mode on this phone only, then asks the 1-minute grouping questions.
export default function Start() {
  const params = useLocalSearchParams<{ p?: string; c?: string; code?: string }>();
  const router = useRouter();
  const { session } = useSession();
  const [study, setStudy] = useState<StudyState | null>(null);
  const live = useStudy();

  useEffect(() => {
    setStudy(startStudy(params.p, params.c));
  }, [params.p, params.c]);

  // Opened from a tester's family invite: keep the code so it is filled in after they create an account.
  const invite = params.code ? cleanInviteCode(params.code) : '';
  useEffect(() => {
    if (invite.length === 8) savePendingInvite(invite);
  }, [invite]);

  return (
    <Screen nav={false}>
      <Logo />
      <T variant="title" accessibilityRole="header">
        Medication Management Made Simple
      </T>
      <T variant="muted">Version {APP_VERSION}.</T>
      {invite.length === 8 ? (
        <Card style={{ marginTop: 12 }}>
          <T style={{ fontWeight: '700' }}>You were invited to a family circle.</T>
          <T>Read below and answer the 1-minute questions, then create an account. Your invite code ({invite}) will be filled in for you.</T>
        </Card>
      ) : null}

      <Card style={{ marginTop: 12 }}>
        <T variant="h2" style={{ marginTop: 0 }}>
          What you’ll do
        </T>
        <T>1. Answer 1 minute of questions.</T>
        <T>2. Try a few tasks. The quick path takes about 10 minutes in all, surveys included. Extra tasks are optional.</T>
        <T>3. Answer a 3-minute survey. You can keep using MedNest through {STUDY_END_LABEL} first if you like.</T>
        <T>4. Then keep MedNest or delete your account.</T>
        <T variant="small" style={{ marginTop: 8 }}>
          No family member handy? You can play both roles yourself, using the practice medicines. Answer the surveys just once.
        </T>
      </Card>

      <Card>
        <T variant="h2" style={{ marginTop: 0 }}>
          General Info
        </T>
        <T>• Your answers are anonymous. They carry only a code from this phone, not your personal information.</T>
        <T>• Please use the same phone for the whole study.</T>
        <T>• Comments you write may be quoted anonymously in a feasibility presentation, with no name.</T>
        <T>• You can stop at any time.</T>
        <T>• MedNest is a pre-release test. Please don’t share screenshots or the link publicly.</T>
        <T>• MedNest is a test app. It does not give medical advice. Interaction results are simulated examples that cover only the made-up practice medicines; MedNest does not check real medicines for interactions.</T>
        {study ? (
          <T variant="small" style={{ marginTop: 8 }}>
            Your study code: {study.id}
          </T>
        ) : null}
      </Card>

      <Card>
        <T variant="h2" style={{ marginTop: 0 }}>
          Medicines
        </T>
        <T>You’ll use made-up practice medicines, so nothing about your own health is needed. Everything works the same way with them: scanning labels, reminders, invites and the simulated interaction check. You can do the whole study this way.</T>
        {OWN_MEDICINES_ENABLED ? (
          <Toggle
            label="Use my own medicines instead"
            sub="Optional. You still choose each time whether to save a scanned medicine."
            value={!!live?.real}
            onChange={setReal}
          />
        ) : (
          <T style={{ marginTop: 8, fontWeight: '700' }}>
            Entering your own real medicines is not part of this test. It is the main focus of the next version of MedNest, so please use the practice medicines for now.
          </T>
        )}
      </Card>

      <Button title="Start: 1-minute questions" big onPress={() => router.push('/survey?stage=before')} />
      {session ? <Button title="Skip to MedNest" kind="quiet" onPress={() => router.replace('/welcome')} /> : null}
    </Screen>
  );
}
