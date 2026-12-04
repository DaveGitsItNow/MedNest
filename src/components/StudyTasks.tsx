import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, View } from 'react-native';

import { OWN_MEDICINES_ENABLED, setManual, setReal, setSolo, STUDY_END_LABEL, studyTasks, type StudyState } from '@/lib/study';
import { ShareStudy } from './ShareStudy';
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
  const quick = tasks.filter((t) => t.core);
  const extras = tasks.filter((t) => !t.core);

  const renderList = (list: typeof tasks) => (
    <>
        {list.map((t, i) => (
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
    </>
  );

  return (
    <Card style={{ borderWidth: 2, borderColor: C.primary }}>
      <T style={{ fontSize: 15, fontWeight: '800', letterSpacing: 0.6, textTransform: 'uppercase', color: C.primary }}>MedNest study</T>
      <T variant="h2" style={{ marginTop: 2, marginBottom: 2 }} accessibilityRole="header">
        Your tasks · {quick.filter((t) => t.done).length} of {quick.length} done
      </T>
      <T variant="small">
        The quick path below takes about 10 minutes. The optional extras are for anyone with more time. Testing runs through {STUDY_END_LABEL}.
      </T>
      <T variant="small" style={{ marginTop: 6 }}>
        No family member handy? Play both roles yourself with the practice medicines, and answer the surveys just once.
      </T>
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
        <T style={{ fontWeight: '800', color: C.primary }}>Quick path · about 10 minutes</T>
        {renderList(quick)}
      </View>
      {extras.length ? (
        <View style={{ marginTop: 12 }}>
          <T style={{ fontWeight: '800', color: C.muted }}>
            Optional extras · {extras.filter((t) => t.done).length} of {extras.length} done
          </T>
          <T variant="small">Only if you have more time. The missed-dose test needs about 15 minutes of waiting, so set it up first and check back later.</T>
          {renderList(extras)}
        </View>
      ) : null}
      <ShareStudy />
      {left === 0 || study.flags.after ? (
        <Button title="Finish the study" big onPress={() => router.push('/study-end')} />
      ) : null}
    </Card>
  );
}
