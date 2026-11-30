import React, { useMemo, useState } from 'react';
import { View } from 'react-native';

import { changeTitle, describeChanges } from '@/lib/changes';
import type { MedicationVersion } from '@/lib/types';
import { C } from './theme';
import { Button, Card, T } from './ui';

/** Before → after list of medicine changes, with who made each and when (patient's time). */
export function ChangeList({ versions, patientTz, viewerId }: { versions: MedicationVersion[]; patientTz: string; viewerId: string }) {
  const [all, setAll] = useState(false);
  const changes = useMemo(() => describeChanges(versions), [versions]);
  if (!changes.length) return null;
  const shown = all ? changes : changes.slice(0, 5);
  const when = (iso: string) =>
    new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: patientTz });
  return (
    <Card style={{ marginTop: 16 }}>
      <T style={{ fontWeight: '700' }}>Recent changes</T>
      <T variant="small">Every change to a medicine is kept here. Past days keep the schedule they had.</T>
      {shown.map((c, i) => (
        <View key={`${c.medicationId}-${c.at}-${i}`} style={{ borderTopWidth: 1, borderTopColor: C.line, paddingTop: 8, marginTop: 8 }}>
          <T style={{ fontWeight: '700' }}>{changeTitle(c)}</T>
          <T variant="small">
            {when(c.at)} · by {c.byId && c.byId === viewerId ? 'you' : c.by ?? 'someone in the circle'}
          </T>
          {c.details.map((d) => (
            <T key={d} variant="small">
              {d}
            </T>
          ))}
        </View>
      ))}
      {changes.length > 5 ? (
        <Button title={all ? 'Show fewer' : `Show all ${changes.length} changes`} kind="quiet" onPress={() => setAll(!all)} />
      ) : null}
    </Card>
  );
}
