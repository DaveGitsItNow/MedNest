import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { Platform, Pressable, View } from 'react-native';

import { ChangeList } from '@/components/Changes';
import { InteractionCheck } from '@/components/InteractionCheck';
import { C } from '@/components/theme';
import { BackLink, Badge, Button, Card, Header, Loading, Notice, Screen, T } from '@/components/ui';
import { unitsText, useMyLinks, usePatientData } from '@/lib/data';
import { useSession } from '@/lib/session';
import { daysOfSupply, formatClock, timeToMinutes } from '@/lib/time';

export default function Medicines() {
  const { profile } = useSession();
  const router = useRouter();
  const params = useLocalSearchParams<{ patient?: string }>();
  const patientId = params.patient || profile?.id;
  const own = patientId === profile?.id;
  const { patient, meds, versions, loading, error } = usePatientData(patientId);
  // Everyone in the nest can add and change medicines; every change is kept with their name.
  const { asCaregiver } = useMyLinks(profile?.id);
  const member = asCaregiver.some((l) => l.patient_id === patientId && l.status === 'active');
  const canManage = own || member;
  const active = meds.filter((m) => m.active);

  if (!profile) return <Loading />;
  return (
    <Screen nav={own}>
      {!own ? <BackLink /> : null}
      <Header title={own ? 'Medicines' : `${patient?.display_name ?? ''}’s medicines`} sub={`${active.length} active`} />
      {error ? <Notice kind="error">{error}</Notice> : null}
      {!own && member ? (
        <Notice>
          Everyone in {patient?.display_name ?? 'their'}’s circle can add and change these medicines. {patient?.display_name ?? 'They'} is told about
          every change, and each one is listed with who made it.
        </Notice>
      ) : null}
      {loading ? <Loading /> : null}
      {!loading && active.length === 0 ? <Notice>No medicines yet.</Notice> : null}
      {active.map((m) => {
        const left = daysOfSupply({
          quantity: m.quantity_on_hand,
          unitsPerDose: m.units_per_dose,
          dosesPerDay: m.dose_times.length,
          setAtIso: m.quantity_set_at,
        });
        const body = (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <T style={{ fontWeight: '700' }}>{m.name}</T>
              <T variant="small">
                {[m.strength, unitsText(m.units_per_dose), m.dose_times.map((t) => formatClock(timeToMinutes(t))).join(', ')].filter(Boolean).join(' · ')}
              </T>
              {left != null ? <T variant="small">Estimate: about {left} days left</T> : null}
            </View>
            {left != null && left <= 7 ? <Badge kind="due" text="Low" /> : null}
            {canManage ? <T style={{ color: C.muted, fontSize: 24 }}>›</T> : null}
          </View>
        );
        return canManage ? (
          <Pressable
            key={m.id}
            accessibilityRole="button"
            accessibilityLabel={`Edit ${m.name}`}
            onPress={() => router.push({ pathname: '/medicine', params: { id: m.id, patient: patientId } })}
          >
            <Card>{body}</Card>
          </Pressable>
        ) : (
          <Card key={m.id}>{body}</Card>
        );
      })}
      {canManage && Platform.OS === 'web' ? (
        <Button
          title={own ? 'Scan a label' : `Scan a label for ${patient?.display_name ?? 'them'}`}
          big
          onPress={() => router.push({ pathname: '/scan', params: own ? {} : { patient: patientId } })}
        />
      ) : null}
      {canManage ? (
        <Button
          title={own ? 'Add a medicine' : `Add a medicine for ${patient?.display_name ?? 'them'}`}
          kind={Platform.OS === 'web' ? 'secondary' : 'primary'}
          big={Platform.OS !== 'web'}
          onPress={() => router.push({ pathname: '/medicine', params: { patient: patientId } })}
        />
      ) : null}
      {patient ? <ChangeList versions={versions} patientTz={patient.timezone} viewerId={profile.id} /> : null}
      <Button
        title="See all activity"
        kind="secondary"
        onPress={() => router.push({ pathname: '/activity', params: { patient: patientId } })}
      />
      {patient ? (
        <InteractionCheck
          patientId={patient.id}
          patientTz={patient.timezone}
          changeKey={active.map((m) => `${m.id}:${m.name}:${m.strength ?? ''}`).join('|')}
          names={active.map((m) => m.name)}
        />
      ) : null}
    </Screen>
  );
}
