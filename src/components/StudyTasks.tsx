import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, View } from 'react-native';

import { OWN_MEDICINES_ENABLED, setManual, setReal, setSolo, STUDY_END_LABEL, studyTasks, type StudyState } from '@/lib/study';
import { C } from './theme';
import { Button, Card, T, Toggle } from './ui';

/**
 * The testing-round checklist, shown only to people who joined through the
 * study link. Tapping a step opens the right screen; tapping its circle ticks
 * it by hand if the app didn't notice (for example, done on another phone).
 */
export function StudyTasks({
  study,
  role,
  hasFamily,
  testSent,
}: {
  study: StudyState;
  role: 'patient' | 'caregiver';
  hasFamily: boolean;
  testSent: boolean;
}) {
  const router = useRouter();
  const tasks = studyTasks(role, study, { hasFamily, testSent });
  const left = tasks.filter((t) => !t.done).length;

  return (
    <Card style={{ borderWidth: 2, borderColor: C.primary }}>
      <T style={{ fontSize: 15, fontWeight: '800', letterSpacing: 0.6, textTransform: 'uppercase', color: C.primary }}>MedNest study</T>
      <T variant="h2" style={{ marginTop: 2, marginBottom: 2 }} accessibilityRole="header">
        Your tasks · {tasks.length - left} of {tasks.length} done
      </T>
      <T variant="small">Testing runs through {STUDY_END_LABEL}. Do them in any order, at your own pace.</T>
      <Toggle
        label="I’m testing on my own"
        sub="Skips the steps that need a family member"
        value={study.solo}
        onChange={setSolo}
      />
      {OWN_MEDICINES_ENABLED ? (
        <Toggle
          label="Use my own medicines"
          sub={study.real ? 'On: scan your own bottles. You still choose each time whether to save.' : 'Off: the study uses made-up practice medicines'}
          value={study.real}
          onChange={setReal}
        />
      ) : (
        <T variant="small" style={{ marginTop: 8 }}>This test uses made-up practice medicines. Using your own real medicines is planned for the next version.</T>
      )}
      <View style={{ marginTop: 8 }}>
        {tasks.map((t, i) => (
          <View
            key={t.key}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}
          >
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: t.done }}
              accessibilityLabel={`Mark “${t.title}” as ${t.done ? 'not done' : 'done'}`}
              onPress={() => setManual(t.key, !t.done)}
              style={{ padding: 6, minWidth: 44, minHeight: 52, alignItems: 'center', justifyContent: 'center' }}
            >
              <Ionicons name={t.done ? 'checkmark-circle' : 'ellipse-outline'} size={30} color={t.done ? C.done : C.faint} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${t.title}${t.done ? ', done' : ''}`}
              onPress={() => router.push(t.href as never)}
              style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 }}
            >
              <View style={{ flex: 1 }}>
                <T style={[{ fontWeight: '600' }, t.done ? { color: C.muted, textDecorationLine: 'line-through' } : {}]}>{t.title}</T>
                {!t.done ? <T variant="small">{t.sub}</T> : null}
              </View>
              <Ionicons name="chevron-forward" size={20} color={C.faint} />
            </Pressable>
          </View>
        ))}
      </View>
      {left === 0 || study.flags.after ? (
        <Button title="Finish the study" big onPress={() => router.push('/study-end')} />
      ) : null}
    </Card>
  );
}
