import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { errorText, supabase } from './supabase';
import { addDays, existedAt, slotStatus, timeToMinutes, zonedNow, type SlotStatus, type ZonedNow } from './time';
import type { CareLink, DoseEvent, Medication, Profile } from './types';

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
  events: DoseEvent[];
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
}

/** One person's medicines and recent confirmations, kept live. */
export function usePatientData(patientId: string | undefined | null): PatientData {
  const [patient, setPatient] = useState<Profile | null>(null);
  const [meds, setMeds] = useState<Medication[]>([]);
  const [events, setEvents] = useState<DoseEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!patientId) return;
    try {
      const { data: p, error: pe } = await supabase.from('profiles').select('*').eq('id', patientId).maybeSingle();
      if (pe) throw pe;
      if (!p) {
        setPatient(null);
        setError('You don’t have access to this person’s medicines.');
        return;
      }
      setPatient(p as Profile);
      const tz = (p as Profile).timezone;
      const from = addDays(zonedNow(tz).date, -(HISTORY_DAYS + 1));
      const [m, e] = await Promise.all([
        supabase.from('medications').select('*').eq('patient_id', patientId).order('created_at'),
        supabase
          .from('dose_events')
          .select('*')
          .eq('patient_id', patientId)
          .gte('scheduled_date', from)
          .order('recorded_at', { ascending: false }),
      ]);
      if (m.error) throw m.error;
      if (e.error) throw e.error;
      setMeds(m.data as Medication[]);
      setEvents(e.data as DoseEvent[]);
      setError(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }, [patientId]);

  const soon = useDebounced(reload, 250);

  useEffect(() => {
    setLoading(true);
    reload();
    if (!patientId) return;
    // Live updates. Deletes can't be filtered server-side, so any delete triggers a refresh.
    const ch = supabase
      .channel(`patient-${patientId}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'dose_events', filter: `patient_id=eq.${patientId}` }, soon)
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'dose_events' }, soon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'medications', filter: `patient_id=eq.${patientId}` }, soon)
      .subscribe();
    const poll = setInterval(reload, 60000); // safety net if the live connection drops
    return () => {
      clearInterval(poll);
      supabase.removeChannel(ch);
    };
  }, [patientId, reload, soon]);

  return { patient, meds, events, loading, error, reload };
}

export interface SlotView {
  date: string;
  time: string; // HH:MM:SS
  minutes: number;
  status: SlotStatus;
  meds: { med: Medication; event: DoseEvent | undefined }[];
  takenAt: string | null; // latest confirmation time (ISO)
  recordedBy: string | null;
}

/** Builds the dose slots for one day from medicines and confirmations. */
export function buildDay(
  date: string,
  meds: Medication[],
  events: DoseEvent[],
  patient: Profile,
  now: ZonedNow,
): SlotView[] {
  const byTime = new Map<string, Medication[]>();
  for (const m of meds) {
    if (!m.active) continue;
    for (const t of m.dose_times) {
      if (!existedAt(m.created_at, patient.timezone, date, timeToMinutes(t))) continue;
      const list = byTime.get(t) ?? [];
      list.push(m);
      byTime.set(t, list);
    }
  }
  const slots: SlotView[] = [];
  for (const [time, list] of byTime) {
    const rows = list.map((med) => ({
      med,
      event: events.find((e) => e.medication_id === med.id && e.scheduled_date === date && e.scheduled_time === time),
    }));
    const done = rows.every((r) => r.event);
    const minutes = timeToMinutes(time);
    const confirmed = rows.map((r) => r.event).filter(Boolean) as DoseEvent[];
    confirmed.sort((a, b) => (a.recorded_at < b.recorded_at ? 1 : -1));
    slots.push({
      date,
      time,
      minutes,
      status: slotStatus({ date, slotMinutes: minutes, today: now, graceMinutes: patient.grace_minutes, done }),
      meds: rows,
      takenAt: done && confirmed[0] ? confirmed[0].recorded_at : null,
      recordedBy: done && confirmed[0] ? confirmed[0].recorded_by : null,
    });
  }
  return slots.sort((a, b) => a.minutes - b.minutes);
}

export function daySummary(slots: SlotView[]) {
  const counted = slots.filter((s) => s.status !== 'later');
  return {
    total: slots.length,
    done: slots.filter((s) => s.status === 'taken').length,
    missed: slots.filter((s) => s.status === 'missed').length,
    due: slots.filter((s) => s.status === 'due').length,
    counted: counted.length,
  };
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
