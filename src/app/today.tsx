import { useRouter } from 'expo-router';
import React, { useEffect, useMemo } from 'react';
import { View } from 'react-native';

import { SlotCard } from '@/components/DoseDay';
import { C } from '@/components/theme';
import { GetStarted } from '@/components/GetStarted';
import { Button, Card, Header, Loading, Notice, Screen, SyncNote, T } from '@/components/ui';
import { buildDay, daySummary, nextSlot, useMyLinks, usePatientData, useTick } from '@/lib/data';
import { useNotifications } from '@/lib/notifications';
import { useSession } from '@/lib/session';
import { setStudyFlag } from '@/lib/study';
import { daysOfSupply, longDate, untilText, zonedNow } from '@/lib/time';

export default function Today() {
  const { profile } = useSession();
  const router = useRouter();
  const tick = useTick();
  const { patient, meds, versions, events, loading, error, reload, lastSync, offline } = usePatientData(profile?.id);
  const { asPatient, asCaregiver } = useMyLinks(profile?.id);
  const { items } = useNotifications();

  const now = useMemo(() => zonedNow(patient?.timezone ?? 'UTC'), [patient?.timezone, tick, events]);
  const slots = useMemo(
    () => (patient ? buildDay(now.date, versions, events, patient, now) : []),
    [patient, versions, events, now],
  );
  const sum = daySummary(slots);
  // Study step: the person saw one of their own doses marked missed.
  useEffect(() => {
    if (sum.missed > 0) setStudyFlag('missed');
  }, [sum.missed]);
  const next = nextSlot(slots);
  const rest = slots.filter((s) => s !== next);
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
  const helping = asCaregiver.filter((l) => l.status === 'active');

  if (!profile) return <Loading />;
  const hour = Math.floor(now.minutes / 60);
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <Screen>
      <Header title={`${greet}, ${profile.display_name}`} sub={longDate(now.date)} />
      <SyncNote lastSync={lastSync} offline={offline} onRetry={reload} />
      {error && !offline ? <Notice kind="error">{error}</Notice> : null}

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
        <>
          <GetStarted role="patient" hasMedicines={false} hasFamily={asPatient.length > 0} />
          <Card>
            <T variant="h2" style={{ marginTop: 0 }}>
              Add your first medicine
            </T>
            <T variant="muted">Add each medicine with the times you take it. MedNest builds your daily checklist from that.</T>
            <Button title="Add a medicine" big onPress={() => router.push('/medicine')} />
          </Card>
        </>
      ) : (
        <>
          {next ? (
            <SlotCard
              key={`next-${next.time}`}
              slot={next}
              patientId={profile.id}
              patientTz={patient!.timezone}
              viewerTz={patient!.timezone}
              viewerId={profile.id}
              canConfirm
              hero
              eyebrow={next.status === 'due' ? 'Due now' : `Next dose · ${untilText(now.minutes, next.minutes)}`}
              onChanged={reload}
            />
          ) : slots.length ? (
            <Card style={{ borderWidth: 3, borderColor: sum.missed ? C.edge : C.done, padding: 20 }}>
              <T variant="h2" style={{ marginTop: 0, fontSize: 28, lineHeight: 34 }}>
                {sum.missed ? 'No more doses today' : '✓ All done for today'}
              </T>
              <T variant="muted">
                {sum.missed
                  ? 'Some earlier times aren’t confirmed. If you took them, tap them below to confirm.'
                  : 'Every dose time today is confirmed.'}
              </T>
            </Card>
          ) : (
            <Notice>Nothing is scheduled today.</Notice>
          )}
          <GetStarted role="patient" hasMedicines hasFamily={asPatient.length > 0} />

          {slots.length ? (
            <>
              <T variant="h2" accessibilityRole="header">
                Today’s doses
              </T>
              <T style={{ fontWeight: '600' }}>
                {sum.done} of {sum.total} dose times confirmed
              </T>
              <View style={{ height: 12, borderRadius: 6, backgroundColor: C.line, overflow: 'hidden', marginTop: 6, marginBottom: 12 }}>
                <View style={{ height: 12, width: `${sum.total ? (sum.done / sum.total) * 100 : 0}%`, backgroundColor: C.done }} />
              </View>
              {rest.map((slot) => (
                <SlotCard
                  key={slot.time}
                  slot={slot}
                  patientId={profile.id}
                  patientTz={patient!.timezone}
                  viewerTz={patient!.timezone}
                  viewerId={profile.id}
                  canConfirm
                  onChanged={reload}
                />
              ))}
            </>
          ) : null}
          {low.length ? (
            <Notice kind="warn">
              <T style={{ fontWeight: '700' }}>Running low: {low.map((m) => m.name).join(', ')}</T>
              <T variant="small">
                Estimated about a week or less left, based on the count you entered and the schedule. After a refill, open the medicine and tap “I refilled it”.
              </T>
            </Notice>
          ) : null}
          <Button title="See my last 7 days" kind="quiet" onPress={() => router.push('/history')} />
          <Button title="See activity (who changed what)" kind="quiet" onPress={() => router.push('/activity')} />
        </>
      )}

      <T variant="h2" accessibilityRole="header">
        Family
      </T>
      {helping.length ? (
        <Card>
          <T style={{ fontWeight: '700' }}>People you help</T>
          {helping.map((l) => (
            <Button
              key={l.patient_id}
              title={`See ${l.patient?.display_name ?? 'family member'}’s day`}
              kind="secondary"
              onPress={() => router.push({ pathname: '/person', params: { id: l.patient_id } })}
            />
          ))}
        </Card>
      ) : null}

      <Card>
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
