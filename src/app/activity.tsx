import { useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';

import { C } from '@/components/theme';
import { BackLink, Button, Card, Header, Loading, Notice, Screen, T } from '@/components/ui';
import { buildActivity, type ActivityEntry } from '@/lib/activity';
import { usePatientData, zoneName } from '@/lib/data';
import { useSession } from '@/lib/session';
import { setStudyFlag } from '@/lib/study';
import { errorText, supabase } from '@/lib/supabase';
import type { AuditEntry } from '@/lib/types';

const DAYS = 14;
const MARK: Record<ActivityEntry['kind'], string> = { medicine: '✎', dose: '✓', undo: '↺', refill: '+', circle: '●' };

/** Everything that happened in one person's nest, with who did it and when. */
export default function Activity() {
  const { profile } = useSession();
  const params = useLocalSearchParams<{ patient?: string }>();
  const patientId = params.patient || profile?.id;
  const { patient, versions, people, loading, error } = usePatientData(patientId);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [auditError, setAuditError] = useState<string | null>(null);
  useEffect(() => setStudyFlag('activity'), []);
  const [limit, setLimit] = useState(40);

  const load = useCallback(async () => {
    if (!patientId) return;
    const since = new Date(Date.now() - DAYS * 86400000).toISOString();
    const { data, error: e } = await supabase
      .from('audit_log')
      .select('id, at, actor_id, actor_name, patient_id, action, detail')
      .eq('patient_id', patientId)
      .gte('at', since)
      .order('at', { ascending: false })
      .limit(500);
    if (e) setAuditError(errorText(e));
    else {
      setAudit(data as AuditEntry[]);
      setAuditError(null);
    }
  }, [patientId]);

  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [load, versions]);

  const names = useMemo(() => Object.fromEntries(people.map((p) => [p.id, p.display_name])), [people]);
  const since = Date.now() - DAYS * 86400000;
  const entries = useMemo(
    () => buildActivity(versions, audit, profile?.id ?? '', names).filter((e) => Date.parse(e.at) >= since),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [versions, audit, profile?.id, names],
  );

  if (!profile || loading) return <Loading />;
  const own = patientId === profile.id;
  const tz = patient?.timezone ?? profile.timezone;
  const when = (iso: string) =>
    new Date(iso).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: tz });

  return (
    <Screen nav={false}>
      <BackLink />
      <Header
        title={own ? 'Activity' : `${patient?.display_name ?? ''}’s activity`}
        sub={`Last ${DAYS} days · times in ${zoneName(tz)}`}
      />
      <T variant="small">
        Every change to medicines, every confirmation and undo, refills, and changes to the family circle, with who did it. Nothing here can be
        edited or deleted.
      </T>
      {error || auditError ? <Notice kind="error">{error ?? auditError}</Notice> : null}
      {entries.length === 0 ? <Notice>Nothing yet.</Notice> : null}
      {entries.slice(0, limit).map((e, i) => (
        <Card key={`${e.at}-${i}`} style={{ marginBottom: 8 }}>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <T style={{ fontWeight: '700', color: e.kind === 'undo' ? C.missed : C.primary, width: 18 }}>
              {MARK[e.kind]}
            </T>
            <View style={{ flex: 1 }}>
              <T style={{ fontWeight: '700' }}>{e.text}</T>
              <T variant="small">
                {when(e.at)} · by {e.who}
              </T>
              {e.details.map((d) => (
                <T key={d} variant="small">
                  {d}
                </T>
              ))}
            </View>
          </View>
        </Card>
      ))}
      {entries.length > limit ? <Button title="Show more" kind="quiet" onPress={() => setLimit(limit + 40)} /> : null}
    </Screen>
  );
}
