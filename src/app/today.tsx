import { useRouter } from 'expo-router';
import React, { useMemo } from 'react';
import { View } from 'react-native';

import { SlotCard } from '@/components/DoseDay';
import { C } from '@/components/theme';
import { Button, Card, Header, Loading, Notice, Screen, T } from '@/components/ui';
import { buildDay, daySummary, useMyLinks, usePatientData, useTick } from '@/lib/data';
import { useNotifications } from '@/lib/notifications';
import { useSession } from '@/lib/session';
import { daysOfSupply, longDate, zonedNow } from '@/lib/time';

export default function Today() {
  const { profile } = useSession();
  const router = useRouter();
  const tick = useTick();
  const { patient, meds, events, loading, error, reload } = usePatientData(profile?.id);
  const { asPatient } = useMyLinks(profile?.id);
  const { items } = useNotifications();

  const now = useMemo(() => zonedNow(patient?.timezone ?? 'UTC'), [patient?.timezone, tick, events]);
  const slots = useMemo(
    () => (patient ? buildDay(now.date, meds, events, patient, now) : []),
    [patient, meds, events, now],
  );
  const sum = daySummary(slots);
  const active = meds.filter((m) => m.active);
  const low = active.filter((m) => {
    const d = daysOfSupply({
      quantity: m.quantity_on_hand,
      unitsPerDose: m.units_per_dose,
      dosesPerDay: m.dose_times.length,
      setAtIso: m.quantity_set_at,
    });
    return d != null && d <= 7;
  });
  const circle = asPatient.filter((l) => l.status === 'active');
  const requests = asPatient.filter((l) => l.status === 'pending');
  const nudge = items.find((n) => n.kind === 'nudge' && !n.read_at);
  const names = Object.fromEntries(
    asPatient.flatMap((l) => (l.caregiver ? [[l.caregiver.id, l.caregiver.display_name]] : [])),
  );

  if (!profile) return <Loading />;
  const hour = Math.floor(now.minutes / 60);
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <Screen>
      <Header title={`${greet}, ${profile.display_name}`} sub={longDate(now.date)} />
      {error ? <Notice kind="error">{error}</Notice> : null}

      {nudge ? (
        <View style={{ backgroundColor: C.love, borderColor: C.loveLine, borderWidth: 2, borderRadius: 16, padding: 14, marginVertical: 8 }}>
          <T style={{ fontWeight: '700' }}>{nudge.title}</T>
          <T variant="small">{nudge.body}</T>
        </View>
      ) : null}

      {requests.length ? (
        <Notice kind="warn">
          <T style={{ fontWeight: '700' }}>
            {requests.map((r) => r.caregiver?.display_name ?? 'Someone').join(' and ')} asked to join your family circle
          </T>
          <Button title="Review request" kind="secondary" onPress={() => router.push('/circle')} />
        </Notice>
      ) : null}

      {loading ? (
        <Loading />
      ) : active.length === 0 ? (
        <Card>
          <T variant="h2" style={{ marginTop: 0 }}>
            Add your first medicine
          </T>
          <T variant="muted">Add each medicine with the times you take it. MedNest builds your daily checklist from that.</T>
          <Button title="Add a medicine" big onPress={() => router.push('/medicine')} />
        </Card>
      ) : (
        <>
          <View style={{ marginVertical: 8 }}>
            <T style={{ fontWeight: '700' }}>
              {sum.done} of {sum.total} dose times confirmed today
            </T>
            <View style={{ height: 12, borderRadius: 6, backgroundColor: C.line, overflow: 'hidden', marginTop: 6 }}>
              <View style={{ height: 12, width: `${sum.total ? (sum.done / sum.total) * 100 : 0}%`, backgroundColor: C.done }} />
            </View>
          </View>
          {slots.length === 0 ? (
            <Notice>Nothing is scheduled for the rest of today.</Notice>
          ) : (
            slots.map((slot) => (
              <SlotCard
                key={slot.time}
                slot={slot}
                patientId={profile.id}
                timeZone={profile.timezone}
                canConfirm
                big
                names={{ ...names, [profile.id]: 'you' }}
                onChanged={reload}
              />
            ))
          )}
          <Button title="See my last 7 days" kind="quiet" onPress={() => router.push('/history')} />
        </>
      )}

      {low.length ? (
        <Notice kind="warn">
          <T style={{ fontWeight: '700' }}>Running low: {low.map((m) => m.name).join(', ')}</T>
          <T variant="small">About a week or less left. Update the amount on hand after a refill.</T>
        </Notice>
      ) : null}

      <Card style={{ marginTop: 8 }}>
        <T style={{ fontWeight: '700' }}>
          {circle.length
            ? `${circle.map((l) => l.caregiver?.display_name).join(', ')} can see when you confirm.`
            : 'No family members can see your medicines yet.'}
        </T>
        <T variant="small">You choose who is in your family circle and can remove anyone at any time.</T>
        <Button title={circle.length ? 'Manage family circle' : 'Invite a family member'} kind="secondary" onPress={() => router.push('/circle')} />
      </Card>
      <T variant="small" style={{ textAlign: 'center', marginTop: 8 }}>
        “Confirmed” means you reported it in MedNest. Follow your doctor’s or pharmacist’s instructions for doses.
      </T>
    </Screen>
  );
}
