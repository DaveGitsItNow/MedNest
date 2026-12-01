import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { getDeviceNotifyState } from '@/lib/notifications';
import { useStudy } from '@/lib/useStudy';
import { StudyTasks } from './StudyTasks';
import { C } from './theme';
import { Card, T } from './ui';

const KEY_DONE = 'mednest-getstarted-hidden';
export const KEY_TEST = 'mednest-test-sent';

function flag(key: string) {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}
export function setFlag(key: string) {
  try {
    window.localStorage.setItem(key, '1');
  } catch {
    // private mode: the checklist just shows this step again next time
  }
}

interface Step {
  title: string;
  sub: string;
  done: boolean;
  go: () => void;
}

/**
 * The two-person setup, as a short checklist: for the person taking medicines,
 * add one, invite family, turn on alerts and send a test. For family: join,
 * turn on alerts, send a test. Disappears when done (or when hidden).
 */
export function GetStarted({ role, hasMedicines, hasFamily }: { role: 'patient' | 'caregiver'; hasMedicines: boolean; hasFamily: boolean }) {
  const router = useRouter();
  const [hidden, setHidden] = useState(() => flag(KEY_DONE));
  const [alertsOn, setAlertsOn] = useState(false);
  const [tested, setTested] = useState(() => flag(KEY_TEST));
  const study = useStudy();

  useEffect(() => {
    getDeviceNotifyState().then((s) => setAlertsOn(s.pushReady));
    setTested(flag(KEY_TEST));
  }, [hasMedicines, hasFamily]);

  const steps: Step[] =
    role === 'patient'
      ? [
          {
            title: 'Add a medicine',
            sub: Platform.OS === 'web' ? 'Scan the label, then check it' : 'Type it in',
            done: hasMedicines,
            go: () => router.push(Platform.OS === 'web' ? '/scan' : '/medicine'),
          },
          { title: 'Invite a family member', sub: 'Send them a link by text or email', done: hasFamily, go: () => router.push('/circle') },
          { title: 'Turn on alerts on this phone', sub: 'So reminders reach you even when MedNest is closed', done: alertsOn, go: () => router.push('/settings') },
          { title: 'Send yourself a test alert', sub: 'Check it arrives within a minute', done: tested, go: () => router.push('/settings') },
        ]
      : [
          { title: 'Join your family member’s circle', sub: 'Use the link or code they sent', done: hasFamily, go: () => router.push('/join') },
          { title: 'Turn on alerts on this phone', sub: 'So you hear about a missed dose', done: alertsOn, go: () => router.push('/settings') },
          { title: 'Send yourself a test alert', sub: 'Check it arrives within a minute', done: tested, go: () => router.push('/settings') },
        ];
  const left = steps.filter((s) => !s.done).length;
  // Testers who came through the study link get the study checklist instead.
  if (study) return <StudyTasks study={study} role={role} hasFamily={hasFamily} testSent={tested} />;
  if (hidden || left === 0) return null;

  return (
    <Card style={{ marginTop: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <T style={{ fontWeight: '700' }}>Get set up · {steps.length - left} of {steps.length} done</T>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Hide the setup checklist"
          onPress={() => {
            setFlag(KEY_DONE);
            setHidden(true);
          }}
          style={{ padding: 6 }}
        >
          <T style={{ color: C.primary }}>Hide</T>
        </Pressable>
      </View>
      {steps.map((s, i) => (
        <Pressable
          key={s.title}
          accessibilityRole="button"
          accessibilityLabel={`${s.title}${s.done ? ', done' : ''}`}
          onPress={s.go}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}
        >
          <Ionicons name={s.done ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={s.done ? C.done : C.faint} />
          <View style={{ flex: 1 }}>
            <T style={[{ fontWeight: '600' }, s.done ? { color: C.muted, textDecorationLine: 'line-through' } : {}]}>{s.title}</T>
            {!s.done ? <T variant="small">{s.sub}</T> : null}
          </View>
          {!s.done ? <Ionicons name="chevron-forward" size={20} color={C.faint} /> : null}
        </Pressable>
      ))}
    </Card>
  );
}
