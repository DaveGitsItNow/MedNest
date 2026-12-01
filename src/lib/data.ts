import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { Platform } from 'react-native';

import { errorText, supabase } from './supabase';
import { addDays, zonedNow } from './time';
import type { CareLink, CirclePerson, DoseEvent, Medication, MedicationVersion, Profile } from './types';
export { buildDay, daySummary, lastDays, nextSlot, unitsText, zoneCity, zoneName, type MedView, type SlotView } from './day';
import type { SlotView } from './day';

/** Calls `fn` at most once per `ms`, trailing. */
function useDebounced(fn: () => void, ms: number) {
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  const f = useRef(fn);
  f.current = fn;
  return useCallback(() => {
    if (t.current) clearTimeout(t.current);
    t.current = setTimeout(() => f.current(), ms);
  }, [ms]);
}

/** Re-renders every `ms` so "due" and "missed" labels stay current. */
export function useTick(ms = 30000) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setN((x) => x + 1), ms);
    return () => clearInterval(id);
  }, [ms]);
  return n;
}

export const HISTORY_DAYS = 7;

export interface PatientData {
  patient: Profile | null;
  meds: Medication[];
  versions: MedicationVersion[];
  events: DoseEvent[];
  people: CirclePerson[];
  loading: boolean;
  error: string | null;
  lastSync: Date | null; // last time everything loaded successfully
  offline: boolean; // the last attempt failed, so what's shown may be out of date
  reload: () => Promise<void>;
}

/** One person's medicines, schedule history, confirmations and circle, kept live. */
export function usePatientData(patientId: string | undefined | null): PatientData {
  const [patient, setPatient] = useState<Profile | null>(null);
  const [meds, setMeds] = useState<Medication[]>([]);
  const [versions, setVersions] = useState<MedicationVersion[]>([]);
  const [events, setEvents] = useState<DoseEvent[]>([]);
  const [people, setPeople] = useState<CirclePerson[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [offline, setOffline] = useState(false);

  const reload = useCallback(async () => {
    if (!patientId) return;
    try {
      const { data: p, error: pe } = await supabase.from('profiles').select('*').eq('id', patientId).maybeSingle();
      if (pe) throw pe;
      if (!p) {
        // Access was removed or never granted: clear anything shown before.
        setPatient(null);
        setMeds([]);
        setVersions([]);
        setEvents([]);
        setPeople([]);
        setError('You don’t have access to this person’s medicines.');
        setOffline(false);
        return;
      }
      const tz = (p as Profile).timezone;
      const from = addDays(zonedNow(tz).date, -(HISTORY_DAYS + 1));
      const [m, v, e, c] = await Promise.all([
        supabase.from('medications').select('*').eq('patient_id', patientId).order('created_at'),
        supabase.from('medication_versions').select('*').eq('patient_id', patientId).order('effective_from'),
        supabase
          .from('dose_events')
          .select('*')
          .eq('patient_id', patientId)
          .gte('scheduled_date', from)
          .order('recorded_at', { ascending: false }),
        supabase.rpc('circle_people', { p_patient: patientId }),
      ]);
      if (m.error) throw m.error;
      if (v.error) throw v.error;
      if (e.error) throw e.error;
      setPatient(p as Profile);
      setMeds(m.data as Medication[]);
      setVersions(v.data as MedicationVersion[]);
      setEvents(e.data as DoseEvent[]);
      setPeople((c.data ?? []) as CirclePerson[]);
      setError(null);
      setOffline(false);
      setLastSync(new Date());
    } catch (err) {
      const msg = errorText(err);
      setError(msg);
      setOffline(true);
    } finally {
      setLoading(false);
    }
  }, [patientId]);

  const soon = useDebounced(reload, 250);

  useEffect(() => {
    setLoading(true);
    setPatient(null);
    setMeds([]);
    setVersions([]);
    setEvents([]);
    setPeople([]);
    setLastSync(null);
    reload();
    if (!patientId) return;
    // Live updates. Deletes can't be filtered server-side, so any delete triggers a refresh.
    const ch = supabase
      .channel(`patient-${patientId}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'dose_events', filter: `patient_id=eq.${patientId}` }, soon)
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'dose_events' }, soon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'medications', filter: `patient_id=eq.${patientId}` }, soon)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'medication_versions', filter: `patient_id=eq.${patientId}` }, soon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'care_links', filter: `patient_id=eq.${patientId}` }, soon)
      .subscribe();
    const poll = setInterval(reload, 30000); // safety net if the live connection drops
    let off: (() => void) | undefined;
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const goOffline = () => setOffline(true);
      const back = () => reload();
      window.addEventListener('offline', goOffline);
      window.addEventListener('online', back);
      document.addEventListener('visibilitychange', back);
      off = () => {
        window.removeEventListener('offline', goOffline);
        window.removeEventListener('online', back);
        document.removeEventListener('visibilitychange', back);
      };
    }
    return () => {
      clearInterval(poll);
      off?.();
      supabase.removeChannel(ch);
    };
  }, [patientId, reload, soon]);

  return { patient, meds, versions, events, people, loading, error, lastSync, offline, reload };
}

/** Confirm every unconfirmed medicine in a dose slot with one tap. */
export async function confirmSlot(patientId: string, slot: SlotView, onlyMedId?: string) {
  const rows = slot.meds
    .filter((r) => !r.event && (!onlyMedId || r.med.id === onlyMedId))
    .map((r) => ({
      patient_id: patientId,
      medication_id: r.med.id,
      scheduled_date: slot.date,
      scheduled_time: slot.time,
      status: 'taken' as const,
    }));
  if (!rows.length) return;
  const { error } = await supabase
    .from('dose_events')
    .upsert(rows, { onConflict: 'medication_id,scheduled_date,scheduled_time', ignoreDuplicates: true });
  if (error) throw error;
}

export async function undoSlot(slot: SlotView, onlyMedId?: string) {
  const ids = slot.meds
    .filter((r) => r.event && (!onlyMedId || r.med.id === onlyMedId))
    .map((r) => r.event!.id);
  if (!ids.length) return;
  const { error } = await supabase.from('dose_events').delete().in('id', ids);
  if (error) throw error;
}

export interface LinkWithPeople extends CareLink {
  patient: Profile | null;
  caregiver: Profile | null;
}

/** Care links where I am the patient or the caregiver, with names. */
export function useMyLinks(myId: string | undefined) {
  const [links, setLinks] = useState<LinkWithPeople[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!myId) return;
    try {
      const { data, error: le } = await supabase
        .from('care_links')
        .select('*')
        .or(`patient_id.eq.${myId},caregiver_id.eq.${myId}`)
        .order('created_at');
      if (le) throw le;
      const ids = Array.from(new Set((data ?? []).flatMap((l: CareLink) => [l.patient_id, l.caregiver_id])));
      const { data: people, error: pe } = ids.length
        ? await supabase.from('profiles').select('*').in('id', ids)
        : { data: [], error: null };
      if (pe) throw pe;
      const byId = new Map((people as Profile[]).map((p) => [p.id, p]));
      setLinks(
        (data as CareLink[]).map((l) => ({
          ...l,
          patient: byId.get(l.patient_id) ?? null,
          caregiver: byId.get(l.caregiver_id) ?? null,
        })),
      );
      setError(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }, [myId]);

  const soon = useDebounced(reload, 250);

  useEffect(() => {
    reload();
    if (!myId) return;
    const ch = supabase
      .channel(`links-${myId}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'care_links', filter: `patient_id=eq.${myId}` }, soon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'care_links', filter: `caregiver_id=eq.${myId}` }, soon)
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'care_links' }, soon)
      .subscribe();
    const poll = setInterval(reload, 60000);
    return () => {
      clearInterval(poll);
      supabase.removeChannel(ch);
    };
  }, [myId, reload, soon]);

  const asCaregiver = useMemo(() => links.filter((l) => l.caregiver_id === myId), [links, myId]);
  const asPatient = useMemo(() => links.filter((l) => l.patient_id === myId), [links, myId]);
  return { links, asCaregiver, asPatient, loading, error, reload };
}
