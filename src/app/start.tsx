import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { C } from '@/components/theme';
import { Button, Card, Logo, Screen, T, Toggle } from '@/components/ui';
import { cleanCode as cleanInviteCode } from '@/lib/invite';
import { savePendingInvite, useSession } from '@/lib/session';
import { OWN_MEDICINES_ENABLED, setReal, startStudy, STUDY_END_LABEL, type StudyState } from '@/lib/study';
import { useStudy } from '@/lib/useStudy';
import { APP_VERSION } from '@/lib/version';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

// A section heading with a small icon in front. The icon is decoration only.
function Head({ icon, color, children }: { icon: IconName; color: string; children: string }) {
  return (
    <View style={v.head}>
      <View aria-hidden>
        <Ionicons name={icon} size={28} color={color} />
      </View>
      <T variant="h2" style={{ marginTop: 0, flex: 1 }}>
        {children}
      </T>
    </View>
  );
}

// One line of a section: an icon (in a tinted circle for the steps), the words, and an optional time chip.
function Row({ icon, color = C.muted, circle, chip, children }: { icon: IconName; color?: string; circle?: boolean; chip?: string; children: React.ReactNode }) {
  return (
    <View style={v.row}>
      <View style={circle ? v.circle : v.plain} aria-hidden>
        <Ionicons name={icon} size={circle ? 22 : 26} color={color} />
      </View>
      <T style={{ flex: 1 }}>{children}</T>
      {chip ? (
        <View style={v.chip} aria-hidden>
          <Text style={v.chipText}>{chip}</Text>
        </View>
      ) : null}
    </View>
  );
}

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
      <Pressable accessibilityRole="link" accessibilityLabel="About MedNest" onPress={() => router.push('/about')}>
        <Card style={[{ marginTop: 12 }, v.aboutCard]}>
          <View aria-hidden>
            <Ionicons name="people-circle-outline" size={30} color={C.primary} />
          </View>
          <T variant="h2" style={{ marginTop: 0, flex: 1 }}>
            About MedNest
          </T>
          <View aria-hidden>
            <Ionicons name="chevron-forward" size={22} color={C.faint} />
          </View>
        </Card>
      </Pressable>
      {invite.length === 8 ? (
        <Card>
          <T style={{ fontWeight: '700' }}>You were invited to a family circle.</T>
          <T>Read below and answer the 1-minute questions, then create an account. Your invite code ({invite}) will be filled in for you.</T>
        </Card>
      ) : null}

      <Card>
        <Head icon="map-outline" color={C.primary}>
          What you’ll do in about 10 minutes
        </Head>
        <Row icon="help-circle-outline" color={C.primary} circle chip="1 min">
          Answer 1 minute of questions.
        </Row>
        <Row icon="list-outline" color={C.primary} circle>
          Try a few quick tasks in MedNest.
        </Row>
        <Row icon="clipboard-outline" color={C.primary} circle chip="3 min">
          Answer a 3-minute survey by {STUDY_END_LABEL}.
        </Row>
        <Row icon="heart-outline" color={C.primary} circle>
          Keep MedNest or delete your account.
        </Row>
        <View style={v.tip}>
          <View aria-hidden>
            <Ionicons name="people-outline" size={26} color={C.ink} />
          </View>
          <T style={{ flex: 1 }}>No family member to try it with? Play both roles yourself, using the practice medicines. Answer each survey only once.</T>
        </View>
      </Card>

      <Card>
        <Head icon="medical-outline" color={C.done}>
          Medicines
        </Head>
        <Row icon="medical-outline" color={C.done}>
          Use the made-up practice medicines. Nothing about your health is needed.
        </Row>
        <Row icon="checkmark-circle-outline" color={C.done}>
          Scanning, reminders, invites and the simulated interaction check all work with them.
        </Row>
        {OWN_MEDICINES_ENABLED ? (
          <Toggle
            label="Use my own medicines instead"
            sub="Optional. You still choose each time whether to save a scanned medicine."
            value={!!live?.real}
            onChange={setReal}
          />
        ) : (
          <Row icon="arrow-forward-circle-outline">Real medicines aren’t part of this test; they’re the main focus of the next version.</Row>
        )}
      </Card>

      <Card>
        <Head icon="information-circle-outline" color={C.muted}>
          General Info
        </Head>
        <Row icon="lock-closed-outline">Your answers are anonymous: they carry a code from this phone, not your name or contact details.</Row>
        <Row icon="ban-outline">Pre-release test: please don’t share screenshots or the link publicly.</Row>
        <Row icon="fitness-outline">Not medical advice.</Row>
        <Row icon="flask-outline">
          Interaction results are simulated. MedNest does not currently check real medicines for interactions; those features are being integrated and refined.
        </Row>
        <Row icon="shield-checkmark-outline" color={C.primary}>
          Your Privacy Matters: Comments may be quoted anonymously in a feasibility presentation.
        </Row>
        {study ? (
          <T variant="small" style={{ marginTop: 8 }}>
            Your study code: {study.id}
          </T>
        ) : null}
      </Card>

      <Button title="Start: 1-minute questions" big onPress={() => router.push('/survey?stage=before')} />
      {session ? <Button title="Skip to MedNest" kind="quiet" onPress={() => router.replace('/welcome')} /> : null}
    </Screen>
  );
}

const v = StyleSheet.create({
  aboutCard: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.line },
  plain: { width: 34, alignItems: 'center' },
  circle: { width: 38, height: 38, borderRadius: 19, backgroundColor: C.primaryTint, alignItems: 'center', justifyContent: 'center' },
  chip: { backgroundColor: C.bg, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 3 },
  chipText: { color: C.muted, fontSize: 15, fontWeight: '700' },
  tip: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.dueTint, borderColor: C.due, borderWidth: 1, borderRadius: 12, padding: 12, marginTop: 6 },
});
