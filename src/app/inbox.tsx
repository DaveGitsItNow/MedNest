import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useEffect } from 'react';
import { Pressable, View } from 'react-native';

import { C } from '@/components/theme';
import { Card, Header, Loading, Notice, Screen, T } from '@/components/ui';
import { useNotifications } from '@/lib/notifications';
import { useSession } from '@/lib/session';
import { setStudyFlag } from '@/lib/study';
import type { AppNotification } from '@/lib/types';

const COLOR: Record<AppNotification['kind'], string> = {
  dose_due: C.due,
  missed_dose: C.missed,
  late_confirm: C.done,
  nudge: C.loveLine,
  circle: C.primary,
  test: C.primary,
  med_change: C.due,
  study: C.primary,
};

/** Plain words for where a notification got to on the person's devices. */
function deliveryText(n: AppNotification) {
  if (!n.push_sent_at) return (n.push_attempts ?? 0) > 0 ? ' · retrying delivery to your devices' : ' · sending to your devices';
  switch (n.push_error) {
    case null:
      return ' · sent to your devices';
    case 'no devices':
      return ' · in app only (notifications aren’t turned on for any device)';
    case 'expired':
      return ' · in app only (too late to send to devices)';
    case 'access revoked':
      return '';
    default:
      return ' · couldn’t reach your devices';
  }
}

export default function Inbox() {
  const { profile } = useSession();
  const router = useRouter();
  const { items, markAllRead } = useNotifications();

  // Study steps: the missed-dose alert, the reminder and the late confirmation each showed up in this person's alerts.
  useEffect(() => {
    if (items.some((n) => n.kind === 'missed_dose')) setStudyFlag('missed_alert');
    if (items.some((n) => n.kind === 'nudge')) setStudyFlag('reminder_received');
    if (items.some((n) => n.kind === 'late_confirm')) setStudyFlag('late_seen');
  }, [items]);

  // Opening the screen marks everything read (after a short pause so new items stand out).
  useFocusEffect(
    useCallback(() => {
      const t = setTimeout(() => markAllRead(), 2500);
      return () => clearTimeout(t);
    }, [markAllRead]),
  );

  if (!profile) return <Loading />;
  const tz = profile.timezone;
  return (
    <Screen>
      <Header title="Alerts" sub="Reminders, missed doses and family updates" />
      {items.length === 0 ? <Notice>Nothing yet. Alerts appear here as they happen.</Notice> : null}
      {items.map((n) => {
        const go = () => {
          if (n.kind === 'circle') router.push(profile.role === 'patient' ? '/circle' : '/people');
          else if (n.kind === 'med_change') router.push('/medicines');
          else if (n.kind === 'study') router.push('/survey');
          else if (n.patient_id && n.patient_id !== profile.id) router.push({ pathname: '/person', params: { id: n.patient_id } });
          else router.push('/today');
        };
        return (
          <Pressable key={n.id} accessibilityRole="button" onPress={go}>
            <Card style={{ borderLeftWidth: 6, borderLeftColor: COLOR[n.kind], opacity: n.read_at ? 0.75 : 1 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <T style={{ fontWeight: '700', flex: 1 }}>{n.title}</T>
                {!n.read_at ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: C.primary, marginTop: 7 }} /> : null}
              </View>
              <T variant="small">{n.body}</T>
              <T variant="small" style={{ marginTop: 4 }}>
                {new Date(n.created_at).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: tz })}
                {deliveryText(n)}
              </T>
            </Card>
          </Pressable>
        );
      })}
    </Screen>
  );
}
