import { useRouter } from 'expo-router';
import React, { useMemo } from 'react';
import { Pressable, View } from 'react-native';

import { C } from '@/components/theme';
import { Badge, Button, Card, Header, Loading, Notice, Screen, T } from '@/components/ui';
import { buildDay, daySummary, useMyLinks, usePatientData, useTick, type LinkWithPeople } from '@/lib/data';
import { GetStarted } from '@/components/GetStarted';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { zonedNow } from '@/lib/time';

function PersonRow({ link }: { link: LinkWithPeople }) {
  const router = useRouter();
  const tick = useTick();
  const { patient, versions, events, loading } = usePatientData(link.patient_id);
  const now = useMemo(() => zonedNow(patient?.timezone ?? 'UTC'), [patient?.timezone, tick, events]);
  const slots = useMemo(() => (patient ? buildDay(now.date, versions, events, patient, now) : []), [patient, versions, events, now]);
  const sum = daySummary(slots);
  const name = link.patient?.display_name ?? patient?.display_name ?? 'Family member';
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Open ${name}`} onPress={() => router.push({ pathname: '/person', params: { id: link.patient_id } })}>
      <Card style={sum.missed ? { borderColor: C.missed } : undefined}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <T style={{ fontWeight: '700', fontSize: 19 }}>{name}</T>
            {loading ? (
              <T variant="small">Loading…</T>
            ) : (
              <T variant="small">
                {sum.total ? `${sum.done} of ${sum.total} dose times confirmed today` : 'Nothing scheduled today'}
              </T>
            )}
          </View>
          {sum.missed ? <Badge kind="missed" text={`${sum.missed} not confirmed`} /> : sum.due ? <Badge kind="due" text="Due now" /> : sum.total && sum.done === sum.total ? <Badge kind="taken" text="All done" /> : null}
          <T style={{ color: C.muted, fontSize: 24 }}>›</T>
        </View>
      </Card>
    </Pressable>
  );
}

export default function People() {
  const { profile, refreshProfile } = useSession();
  const router = useRouter();
  const { asCaregiver, loading, error } = useMyLinks(profile?.id);
  if (!profile) return <Loading />;
  const active = asCaregiver.filter((l) => l.status === 'active');
  const pending = asCaregiver.filter((l) => l.status === 'pending');
  return (
    <Screen>
      <Header title="My people" sub={`Signed in as ${profile.display_name}`} />
      {!loading ? <GetStarted role="caregiver" hasMedicines={false} hasFamily={asCaregiver.length > 0} /> : null}
      {error ? <Notice kind="error">{error}</Notice> : null}
      {loading ? <Loading /> : null}
      {active.map((l) => (
        <PersonRow key={l.patient_id} link={l} />
      ))}
      {pending.map((l) => (
        <Card key={l.patient_id}>
          <T style={{ fontWeight: '700' }}>{l.patient?.display_name ?? 'Request sent'}</T>
          <T variant="small">Waiting for them to approve you. You’ll get an alert when they do.</T>
        </Card>
      ))}
      {!loading && !active.length && !pending.length ? (
        <Card>
          <T variant="h2" style={{ marginTop: 0 }}>
            Connect with a family member
          </T>
          <T variant="muted">
            Ask them to open Family in MedNest and send you an invite. Then open their link, or enter the code here.
          </T>
        </Card>
      ) : null}
      <Button title="Enter an invite code" kind={active.length ? 'secondary' : 'primary'} onPress={() => router.push('/join')} />
      {profile.role === 'patient' ? (
        <Button title="Back to my own medicines" kind="quiet" onPress={() => router.replace('/today')} />
      ) : (
        <Card style={{ marginTop: 16 }}>
          <T style={{ fontWeight: '700' }}>Do you take medicines too?</T>
          <T variant="small">
            Turn on your own daily checklist. You’ll still see everyone you help from your Today screen, and you can switch back in
            Settings.
          </T>
          <Button
            title="Add my own checklist"
            kind="secondary"
            onPress={async () => {
              await supabase.from('profiles').update({ role: 'patient' }).eq('id', profile.id);
              await refreshProfile();
              router.replace('/today');
            }}
          />
        </Card>
      )}
    </Screen>
  );
}
