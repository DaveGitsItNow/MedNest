import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { Pressable, View } from 'react-native';

import { C } from '@/components/theme';
import { BackLink, Badge, Button, Card, Header, Loading, Notice, Screen, T } from '@/components/ui';
import { useMyLinks, usePatientData } from '@/lib/data';
import { useSession } from '@/lib/session';
import { daysOfSupply, formatClock, timeToMinutes } from '@/lib/time';

export default function Medicines() {
  const { profile } = useSession();
  const router = useRouter();
  const params = useLocalSearchParams<{ patient?: string }>();
  const patientId = params.patient || profile?.id;
  const own = patientId === profile?.id;
  const { patient, meds, loading, error } = usePatientData(patientId);
  const { asCaregiver } = useMyLinks(profile?.id);
  const link = asCaregiver.find((l) => l.patient_id === patientId);
  const canManage = own || (link?.status === 'active' && link.can_manage_meds);
  const active = meds.filter((m) => m.active);

  if (!profile) return <Loading />;
  return (
    <Screen nav={own}>
      {!own ? <BackLink /> : null}
      <Header title={own ? 'Medicines' : `${patient?.display_name ?? ''}’s medicines`} sub={`${active.length} active`} />
      {error ? <Notice kind="error">{error}</Notice> : null}
      {!own && !canManage ? (
        <Notice>You can view this list. {patient?.display_name ?? 'They'} can let you edit it from their Family screen.</Notice>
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
                {[m.strength, m.dose_times.map((t) => formatClock(timeToMinutes(t))).join(', ')].filter(Boolean).join(' · ')}
              </T>
              {left != null ? <T variant="small">About {left} days of supply left</T> : null}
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
      {canManage ? (
        <Button
          title={own ? 'Add a medicine' : `Add a medicine for ${patient?.display_name ?? 'them'}`}
          big
          onPress={() => router.push({ pathname: '/medicine', params: { patient: patientId } })}
        />
      ) : null}
      <Card style={{ marginTop: 16 }}>
        <T style={{ fontWeight: '700' }}>Interaction checks are not turned on</T>
        <T variant="small">
          MedNest will check for drug interactions only once it uses a licensed, clinically validated drug database. Until
          then, ask a pharmacist before adding a new medicine, including over-the-counter drugs and supplements.
        </T>
      </Card>
    </Screen>
  );
}
