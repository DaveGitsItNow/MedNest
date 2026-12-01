import React, { useEffect, useState } from 'react';
import { View } from 'react-native';

import { simulateCheck } from '@/lib/practice';
import { supabase } from '@/lib/supabase';
import { C } from './theme';
import { Card, T } from './ui';

interface Finding {
  drugs?: string[];
  severity?: string;
  description?: string;
}
interface Check {
  status: 'not_connected' | 'pending' | 'checked' | 'error';
  source: string | null;
  medicines: string[];
  findings: Finding[];
  requested_at: string;
  checked_at: string | null;
}

/**
 * The automatic interaction check for this person's current medicine list.
 * A check is requested by the server on every add or change. Results only ever
 * come from a licensed source; MedNest never writes its own.
 */
export function InteractionCheck({
  patientId,
  patientTz,
  changeKey,
  names,
}: {
  patientId: string;
  patientTz: string;
  changeKey: string;
  names: string[];
}) {
  const [check, setCheck] = useState<Check | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      supabase
        .from('interaction_checks')
        .select('status, source, medicines, findings, requested_at, checked_at')
        .eq('patient_id', patientId)
        .maybeSingle()
        .then(({ data }) => alive && setCheck((data as Check | null) ?? null));
    load();
    const t = setInterval(load, 30000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [patientId, changeKey]);

  const when = (iso: string) =>
    new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: patientTz });
  const n = check?.medicines.length ?? 0;

  let title = 'Interaction check: not run';
  let body =
    'MedNest checks the whole medicine list automatically whenever a medicine is added or changed, but only with a licensed, clinically validated drug database. None is connected yet, so no check has run.';
  let color = C.due;
  if (check?.status === 'pending') {
    title = 'Interaction check: running';
    body = `Checking ${n} medicine${n === 1 ? '' : 's'} with ${check.source}.`;
    color = C.primary;
  } else if (check?.status === 'checked') {
    title = check.findings.length ? `Interaction check: ${check.findings.length} found` : 'Interaction check: none found';
    body = `${n} medicine${n === 1 ? '' : 's'} checked with ${check.source} on ${check.checked_at ? when(check.checked_at) : ''}.`;
    color = check.findings.length ? C.missed : C.done;
  } else if (check?.status === 'error') {
    title = 'Interaction check: couldn’t run';
    body = 'The drug database didn’t answer. MedNest will try again on the next change.';
    color = C.missed;
  }

  const sim = simulateCheck(names);
  if (sim.practice.length) {
    return (
      <Card style={{ marginTop: 16, borderLeftWidth: 6, borderLeftColor: C.due, borderStyle: 'dashed' }}>
        <T style={{ fontWeight: '700', letterSpacing: 1 }}>SIMULATED EXAMPLE · NOT REAL DRUG INFORMATION</T>
        <T variant="small">
          This test shows what an interaction check could look like, using the made-up practice medicines only ({sim.practice.join(', ')}).
        </T>
        {sim.findings.length === 0 ? (
          <T style={{ marginTop: 8 }}>Simulated result: no interactions among the practice medicines on this list.</T>
        ) : (
          sim.findings.map((f) => (
            <View key={f.drugs.join('+')} style={{ marginTop: 10, borderTopWidth: 1, borderTopColor: C.line, paddingTop: 8 }}>
              <T style={{ fontWeight: '700' }}>
                {f.drugs.join(' + ')} · {f.severity} (simulated)
              </T>
              <T variant="small">What happens: {f.description}</T>
              <T variant="small">What to do: {f.management}</T>
            </View>
          ))
        )}
        {sim.notChecked.length ? (
          <T variant="small" style={{ marginTop: 10 }}>
            Not checked: {sim.notChecked.join(', ')}. The simulation never judges real medicines; real checks need a licensed drug database.
          </T>
        ) : null}
      </Card>
    );
  }

  return (
    <Card style={{ marginTop: 16, borderLeftWidth: 6, borderLeftColor: color }}>
      <T style={{ fontWeight: '700' }}>{title}</T>
      <T variant="small">{body}</T>
      {check?.status === 'checked'
        ? check.findings.map((f, i) => (
            <View key={i} style={{ marginTop: 6 }}>
              <T style={{ fontWeight: '700' }}>
                {(f.drugs ?? []).join(' + ')}
                {f.severity ? ` · ${f.severity}` : ''}
              </T>
              {f.description ? <T variant="small">{f.description}</T> : null}
            </View>
          ))
        : null}
      {check ? <T variant="small">Last requested automatically {when(check.requested_at)}.</T> : null}
      <T variant="small" style={{ marginTop: 6 }}>
        {!check || check.status === 'not_connected'
          ? 'Until then, ask a pharmacist before adding a new medicine, including over-the-counter drugs and supplements.'
          : 'A pharmacist can tell you what a finding means for you. MedNest never changes a dose.'}
      </T>
    </Card>
  );
}
