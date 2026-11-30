// Turns the schedule versions into a readable before/after change list, so the
// patient and their family can see exactly what changed, when, and who did it.
import { formatClock, timeToMinutes } from './time.ts';
import type { MedicationVersion } from './types.ts';

export interface ChangeEntry {
  at: string; // ISO
  by: string | null; // display name at the time
  byId: string | null;
  medicationId: string;
  name: string;
  kind: 'added' | 'changed' | 'removed' | 'restored';
  details: string[]; // "Times: 8:00 AM → 8:00 AM, 8:00 PM"
}

const times = (ts: string[]) => (ts.length ? [...ts].sort().map((t) => formatClock(timeToMinutes(t))).join(', ') : 'none');
const units = (n: number) => (Number(n) === 1 ? '1 per dose' : `${Number(n)} per dose`);
const text = (s: string | null) => (s && s.trim() ? s : '(blank)');

function diff(a: MedicationVersion, b: MedicationVersion): string[] {
  const out: string[] = [];
  if (a.name !== b.name) out.push(`Name: ${a.name} → ${b.name}`);
  if ((a.strength ?? '') !== (b.strength ?? '')) out.push(`Strength: ${text(a.strength)} → ${text(b.strength)}`);
  if (times(a.dose_times) !== times(b.dose_times)) out.push(`Times: ${times(a.dose_times)} → ${times(b.dose_times)}`);
  if (Number(a.units_per_dose) !== Number(b.units_per_dose)) out.push(`Amount: ${units(a.units_per_dose)} → ${units(b.units_per_dose)}`);
  if ((a.instructions ?? '') !== (b.instructions ?? '')) out.push(`Directions: ${text(a.instructions)} → ${text(b.instructions)}`);
  return out;
}

/** Newest first. Medicines recorded before history began show no invented past. */
export function describeChanges(versions: MedicationVersion[]): ChangeEntry[] {
  const byMed = new Map<string, MedicationVersion[]>();
  for (const v of versions) {
    const list = byMed.get(v.medication_id) ?? [];
    list.push(v);
    byMed.set(v.medication_id, list);
  }
  const out: ChangeEntry[] = [];
  for (const list of byMed.values()) {
    list.sort((a, b) => (a.effective_from === b.effective_from ? a.id - b.id : a.effective_from < b.effective_from ? -1 : 1));
    list.forEach((v, i) => {
      const base = { at: v.effective_from, by: v.changed_by_name, byId: v.changed_by, medicationId: v.medication_id, name: v.name };
      if (i === 0) {
        if (v.change === 'recorded') return; // existed before history was kept
        out.push({ ...base, kind: 'added', details: [`Times: ${times(v.dose_times)}`, `Amount: ${units(v.units_per_dose)}`] });
        return;
      }
      const prev = list[i - 1];
      const details = diff(prev, v);
      if (prev.active && !v.active) out.push({ ...base, kind: 'removed', details });
      else if (!prev.active && v.active) out.push({ ...base, kind: 'restored', details });
      else if (details.length) out.push({ ...base, kind: 'changed', details });
    });
  }
  return out.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}

export function changeTitle(c: ChangeEntry) {
  return { added: `${c.name} added`, changed: `${c.name} changed`, removed: `${c.name} removed`, restored: `${c.name} restored` }[c.kind];
}
