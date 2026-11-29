import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';

import { SlotCard } from '@/components/DoseDay';
import { C } from '@/components/theme';
import { BackLink, Button, Card, ConfirmButton, Header, Loading, Notice, Screen, T, Toggle } from '@/components/ui';
import { lastDays, WeekStrip } from '@/components/Week';
import { buildDay, daySummary, useMyLinks, usePatientData, useTick } from '@/lib/data';
import { useSession } from '@/lib/session';
import { errorText, supabase } from '@/lib/supabase';
import { formatClock, longDate, zonedNow } from '@/lib/time';

export default function Person() {
  const { profile } = useSession();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const tick = useTick();
  const { patient, meds, events, loading, error, reload } = usePatientData(id);
  const { asCaregiver, reload: reloadLinks } = useMyLinks(profile?.id);
  const link = asCaregiver.find((l) => l.patient_id === id);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const now = useMemo(() => zonedNow(patient?.timezone ?? 'UTC'), [patient?.timezone, tick, events]);
  const slots = useMemo(() => (patient ? buildDay(now.date, meds, events, patient, now) : []), [patient, meds, events, now]);
  const days = useMemo(() => (patient ? lastDays(patient, meds, events, now) : []), [patient, meds, events, now]);
  const sum = daySummary(slots);
  const missed = slots.filter((s) => s.status === 'missed');

  if (!profile) return <Loading />;
  if (loading) return <Loading />;
  if (!patient || error) {
    return (
      <Screen>
        <BackLink />
        <Notice kind="error">{error ?? 'You don’t have access to this person.'}</Notice>
      </Screen>
    );
  }

  const myTz = profile.timezone;
  const otherZone = myTz !== patient.timezone;
  const canManage = !!link?.can_manage_meds;
  const names: Record<string, string> = { [patient.id]: patient.display_name, [profile.id]: 'you' };

  async function nudge() {
    setBusy(true);
    setMsg(null);
    const { error: e } = await supabase.rpc('send_nudge', { p_patient: id });
    setBusy(false);
    setMsg(e ? { kind: 'error', text: errorText(e) } : { kind: 'ok', text: `Reminder sent. ${patient!.display_name} will see it in MedNest.` });
  }

  return (
    <Screen>
      <BackLink label="My people" />
      <Header
        title={patient.display_name}
        sub={`${longDate(now.date)}${otherZone ? ` · ${formatClock(now.minutes)} their time` : ''}`}
      />

      {missed.length ? (
        <View style={{ backgroundColor: C.missedTint, borderColor: C.missed, borderWidth: 2, borderRadius: 16, padding: 14, marginVertical: 8 }}>
          <T style={{ fontWeight: '700', color: C.missed }}>
            {patient.display_name} hasn’t confirmed the {missed.map((s) => formatClock(s.minutes)).join(' and ')} medicines
          </T>
          <T variant="small">Confirmations appear here the moment they tap.</T>
          <Button title={`Send ${patient.display_name} a reminder`} busy={busy} onPress={nudge} />
        </View>
      ) : null}
      {msg ? <Notice kind={msg.kind}>{msg.text}</Notice> : null}

      <T style={{ fontWeight: '700', marginTop: 6 }}>
        {sum.total ? `${sum.done} of ${sum.total} dose times confirmed today` : 'Nothing scheduled today'}
      </T>
      <View style={{ height: 12 }} />
      {slots.map((slot) => (
        <SlotCard
          key={slot.time}
          slot={slot}
          patientId={patient.id}
          timeZone={myTz}
          canConfirm={canManage}
          names={names}
          onChanged={reload}
        />
      ))}

      <T variant="h2">Last 7 days</T>
      <WeekStrip days={days} today={now.date} />
      <Button title="See full history" kind="secondary" onPress={() => router.push({ pathname: '/history', params: { patient: patient.id } })} />
      <Button title="See medicines" kind="secondary" onPress={() => router.push({ pathname: '/medicines', params: { patient: patient.id } })} />
      {!missed.length ? <Button title={`Send ${patient.display_name} a reminder`} kind="quiet" busy={busy} onPress={nudge} /> : null}

      <T variant="h2">Your settings for {patient.display_name}</T>
      {link ? (
        <Toggle
          label="Missed-dose alerts"
          sub={`Alert me if a dose isn’t confirmed within ${patient.grace_minutes} minutes.`}
          value={link.receives_alerts}
          onChange={async (v) => {
            const { error: e } = await supabase.rpc('set_my_alerts', { p_patient: patient.id, p_on: v });
            if (e) setMsg({ kind: 'error', text: errorText(e) });
            reloadLinks();
          }}
        />
      ) : null}
      <Card style={{ marginTop: 10 }}>
        <T variant="small">
          {canManage
            ? `${patient.display_name} lets you add and edit medicines and confirm doses for them.`
            : `You can view only. ${patient.display_name} can let you edit from their Family screen.`}
        </T>
      </Card>
      <ConfirmButton
        title="Leave this family circle"
        confirmTitle={`Stop seeing ${patient.display_name}’s medicines`}
        onConfirm={async () => {
          const { error: e } = await supabase.from('care_links').delete().match({ patient_id: patient.id, caregiver_id: profile.id });
          if (e) setMsg({ kind: 'error', text: errorText(e) });
          else router.replace('/people');
        }}
      />
    </Screen>
  );
}
