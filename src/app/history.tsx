import { useLocalSearchParams } from 'expo-router';
import React, { useMemo } from 'react';
import { View } from 'react-native';

import { C } from '@/components/theme';
import { BackLink, Badge, Card, Header, Loading, Notice, Screen, T } from '@/components/ui';
import { lastDays, WeekStrip } from '@/components/Week';
import { useMyLinks, usePatientData, useTick } from '@/lib/data';
import { useSession } from '@/lib/session';
import { formatClock, friendlyDate, slotName, zonedNow } from '@/lib/time';

export default function History() {
  const { profile } = useSession();
  const params = useLocalSearchParams<{ patient?: string }>();
  const patientId = params.patient || profile?.id;
  const tick = useTick(60000);
  const { patient, meds, events, loading, error } = usePatientData(patientId);
  const { links } = useMyLinks(profile?.id);
  const now = useMemo(() => zonedNow(patient?.timezone ?? 'UTC'), [patient?.timezone, tick, events]);
  const days = useMemo(() => (patient ? lastDays(patient, meds, events, now) : []), [patient, meds, events, now]);

  const names: Record<string, string> = {};
  for (const l of links) {
    if (l.patient) names[l.patient.id] = l.patient.display_name;
    if (l.caregiver) names[l.caregiver.id] = l.caregiver.display_name;
  }
  if (profile) names[profile.id] = 'you';

  const tz = profile?.timezone ?? 'UTC';
  const at = (iso: string) => new Date(iso).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: tz });

  if (!profile || loading) return <Loading />;
  return (
    <Screen nav={patientId === profile.id}>
      <BackLink />
      <Header title={patientId === profile.id ? 'Your history' : `${patient?.display_name ?? ''}’s history`} sub="Last 7 days" />
      {error ? <Notice kind="error">{error}</Notice> : null}
      {patient ? <WeekStrip days={days} today={now.date} /> : null}
      <View style={{ height: 12 }} />
      {[...days].reverse().map(({ date, slots }) => (
        <Card key={date}>
          <T style={{ fontWeight: '700', fontSize: 18 }}>{friendlyDate(date, now.date)}</T>
          {slots.length === 0 ? <T variant="small">Nothing scheduled.</T> : null}
          {slots.map((s) => (
            <View key={s.time} style={{ borderTopWidth: 1, borderTopColor: C.line, paddingTop: 8, marginTop: 8 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <T style={{ fontWeight: '700' }}>
                  {slotName(s.minutes)} · {formatClock(s.minutes)}
                </T>
                <Badge
                  kind={s.status === 'taken' ? 'taken' : s.status === 'missed' ? 'missed' : s.status === 'due' ? 'due' : 'later'}
                  text={s.status === 'taken' ? 'Done' : s.status === 'missed' ? 'Not confirmed' : s.status === 'due' ? 'Due now' : 'Later'}
                />
              </View>
              {s.meds.map(({ med, event }) => (
                <T key={med.id} variant="small">
                  {event ? '✓' : '○'} {med.name}
                  {event ? ` — ${at(event.recorded_at)}${event.recorded_by && names[event.recorded_by] ? ` by ${names[event.recorded_by]}` : ''}` : ''}
                </T>
              ))}
            </View>
          ))}
        </Card>
      ))}
      <T variant="small" style={{ textAlign: 'center' }}>
        Times are shown in your time zone ({tz}). Undoing a confirmation removes it from this list; every change is kept in the account’s audit log.
      </T>
    </Screen>
  );
}
