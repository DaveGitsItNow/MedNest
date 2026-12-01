// Builds a day's dose slots from the versioned schedule, so editing or removing
// a medicine never changes what an earlier day looked like. Pure functions,
// shared by every screen and unit tested. Mirrors public.medication_slots().
import { addDays, slotStatus, timeToMinutes, zonedNow, type SlotStatus, type ZonedNow } from './time.ts';
import type { DoseEvent, MedicationVersion } from './types.ts';

export interface MedView {
  id: string;
  name: string;
  strength: string | null;
  instructions: string | null;
  units_per_dose: number;
}

export interface SlotView {
  date: string;
  time: string; // HH:MM:SS in the patient's zone
  minutes: number;
  status: SlotStatus;
  meds: { med: MedView; event: DoseEvent | undefined }[];
  takenAt: string | null; // latest confirmation (ISO) once all are confirmed
  recordedBy: string | null;
  recordedByName: string | null;
}

interface Key {
  date: string;
  minutes: number; // may be 1440 when rounded up past midnight
}

/** A moment as a (local date, minute) key, rounded up to the next minute if it has seconds. */
function ceilKey(iso: string, tz: string): Key {
  const at = new Date(iso);
  const z = zonedNow(tz, at);
  const extra = at.getUTCSeconds() || at.getUTCMilliseconds() ? 1 : 0;
  return { date: z.date, minutes: z.minutes + extra };
}

function cmp(a: Key, b: Key) {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  return a.minutes - b.minutes;
}

/** Which medicines were scheduled at each time on `date`, per the versions in force then. */
export function scheduledOn(date: string, versions: MedicationVersion[], tz: string) {
  const byMed = new Map<string, MedicationVersion[]>();
  for (const v of versions) {
    const list = byMed.get(v.medication_id) ?? [];
    list.push(v);
    byMed.set(v.medication_id, list);
  }
  const out: { time: string; med: MedView }[] = [];
  for (const list of byMed.values()) {
    list.sort((a, b) => (a.effective_from === b.effective_from ? a.id - b.id : a.effective_from < b.effective_from ? -1 : 1));
    list.forEach((v, i) => {
      if (!v.active) return;
      const from = ceilKey(v.effective_from, tz);
      const next = list[i + 1];
      const until = next ? ceilKey(next.effective_from, tz) : null;
      for (const t of v.dose_times) {
        const key = { date, minutes: timeToMinutes(t) };
        if (cmp(key, from) >= 0 && (!until || cmp(key, until) < 0)) {
          out.push({
            time: t,
            med: { id: v.medication_id, name: v.name, strength: v.strength, instructions: v.instructions, units_per_dose: Number(v.units_per_dose) },
          });
        }
      }
    });
  }
  return out;
}

/** The version of a medicine in force at a moment (or its first version if none yet). */
function versionAt(versions: MedicationVersion[], medId: string, iso: string) {
  const list = versions.filter((v) => v.medication_id === medId).sort((a, b) => (a.effective_from < b.effective_from ? -1 : 1));
  let found = list[0];
  for (const v of list) if (v.effective_from <= iso && v.active) found = v;
  return found;
}

export function buildDay(
  date: string,
  versions: MedicationVersion[],
  events: DoseEvent[],
  patient: { timezone: string; grace_minutes: number },
  now: ZonedNow,
): SlotView[] {
  const byTime = new Map<string, MedView[]>();
  for (const s of scheduledOn(date, versions, patient.timezone)) {
    const list = byTime.get(s.time) ?? [];
    if (!list.some((m) => m.id === s.med.id)) list.push(s.med);
    byTime.set(s.time, list);
  }
  // A confirmation is never hidden: if a dose was confirmed and the schedule was
  // changed afterwards (for example a later time moved), it still shows on its day.
  for (const e of events) {
    if (e.scheduled_date !== date) continue;
    const list = byTime.get(e.scheduled_time) ?? [];
    if (list.some((m) => m.id === e.medication_id)) continue;
    const v = versionAt(versions, e.medication_id, e.recorded_at);
    list.push(
      v
        ? { id: v.medication_id, name: v.name, strength: v.strength, instructions: v.instructions, units_per_dose: Number(v.units_per_dose) }
        : { id: e.medication_id, name: 'Medicine', strength: null, instructions: null, units_per_dose: 1 },
    );
    byTime.set(e.scheduled_time, list);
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
    const last = done ? confirmed[0] : undefined;
    slots.push({
      date,
      time,
      minutes,
      status: slotStatus({ date, slotMinutes: minutes, today: now, graceMinutes: patient.grace_minutes, done }),
      meds: rows,
      takenAt: last ? last.recorded_at : null,
      recordedBy: last ? last.recorded_by : null,
      recordedByName: last ? last.recorded_by_name : null,
    });
  }
  return slots.sort((a, b) => a.minutes - b.minutes);
}

export function lastDays(
  count: number,
  versions: MedicationVersion[],
  events: DoseEvent[],
  patient: { timezone: string; grace_minutes: number },
  now: ZonedNow,
) {
  const out: { date: string; slots: SlotView[] }[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const date = addDays(now.date, -i);
    out.push({ date, slots: buildDay(date, versions, events, patient, now) });
  }
  return out;
}

export function daySummary(slots: SlotView[]) {
  return {
    total: slots.length,
    done: slots.filter((s) => s.status === 'taken').length,
    missed: slots.filter((s) => s.status === 'missed').length,
    due: slots.filter((s) => s.status === 'due').length,
  };
}

/**
 * The one dose time Today puts at the top: the time due now if there is one,
 * otherwise the next one later today. Earlier unconfirmed times stay in the
 * list below (they may have been taken and just not confirmed).
 */
export function nextSlot(slots: SlotView[]): SlotView | null {
  return slots.find((s) => s.status === 'due') ?? slots.find((s) => s.status === 'later') ?? null;
}

/** "New York" from "America/New_York". */
export function zoneCity(tz: string) {
  return (tz.split('/').pop() ?? tz).replace(/_/g, ' ');
}

/** "Eastern Time" for America/New_York (so a Tampa patient isn't labeled "New York"). */
export function zoneName(tz: string) {
  try {
    const name = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longGeneric' })
      .formatToParts(new Date())
      .find((p) => p.type === 'timeZoneName')?.value;
    if (name && !name.startsWith('GMT')) return name;
  } catch {
    // older browsers: fall through
  }
  return `${zoneCity(tz)} time`;
}

export function unitsText(units: number) {
  const n = Number(units);
  return n === 1 ? '1 unit per dose' : `${n} units per dose`;
}
