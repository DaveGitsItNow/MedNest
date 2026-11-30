// One trail of everything that happened in a person's nest: medicine changes
// (before → after), confirmations and undos, refills, and circle changes. Every
// entry says who did it and when. Pure functions; unit tested.
import { changeTitle, describeChanges } from './changes.ts';
import { formatClock, timeToMinutes } from './time.ts';
import type { AuditEntry, MedicationVersion } from './types.ts';

export interface ActivityEntry {
  at: string;
  who: string; // "you", a name, or "someone"
  text: string;
  details: string[];
  kind: 'medicine' | 'dose' | 'undo' | 'refill' | 'circle';
}

const onOff = (v: unknown) => (v ? 'on' : 'off');

export function buildActivity(versions: MedicationVersion[], audit: AuditEntry[], viewerId: string, names: Record<string, string> = {}) {
  const medName = new Map<string, string>();
  for (const v of [...versions].sort((a, b) => (a.effective_from < b.effective_from ? -1 : 1))) medName.set(v.medication_id, v.name);
  const who = (id: string | null, name: string | null | undefined) =>
    id && id === viewerId ? 'you' : name ?? (id ? names[id] : undefined) ?? 'someone';

  const out: ActivityEntry[] = describeChanges(versions).map((c) => ({
    at: c.at,
    who: who(c.byId, c.by),
    text: changeTitle(c),
    details: c.details,
    kind: 'medicine' as const,
  }));

  for (const a of audit) {
    const d = a.detail as Record<string, any>;
    const by = who(a.actor_id, a.actor_name);
    const med = (d.medication_name as string) ?? medName.get(d.medication_id) ?? 'a medicine';
    const slot = d.time ? `${formatClock(timeToMinutes(String(d.time)))} dose` : 'dose';
    const day = d.date ? ` on ${d.date}` : '';
    switch (a.action) {
      case 'dose_events.insert':
        out.push({ at: a.at, who: by, text: `${med} confirmed`, details: [`${slot}${day}`], kind: 'dose' });
        break;
      case 'dose_events.delete':
        out.push({ at: a.at, who: by, text: `${med} confirmation undone`, details: [`${slot}${day}`], kind: 'undo' });
        break;
      case 'medications.refill':
        out.push({ at: a.at, who: by, text: `${med} refilled`, details: [`${d.quantity} on hand`], kind: 'refill' });
        break;
      case 'care_links.insert':
        out.push({ at: a.at, who: by, text: `${d.caregiver_name ?? 'Someone'} asked to join the circle`, details: [], kind: 'circle' });
        break;
      case 'care_links.update': {
        const was = (d.was ?? {}) as Record<string, any>;
        const name = d.caregiver_name ?? 'a member';
        const details: string[] = [];
        if (was.receives_alerts !== d.receives_alerts) details.push(`Missed-dose alerts: ${onOff(was.receives_alerts)} → ${onOff(d.receives_alerts)}`);
        if (was.can_manage_meds !== d.can_manage_meds) details.push(`Can confirm doses: ${onOff(was.can_manage_meds)} → ${onOff(d.can_manage_meds)}`);
        const approved = was.status === 'pending' && d.status === 'active';
        if (approved || details.length) {
          out.push({ at: a.at, who: by, text: approved ? `${name} approved` : `${name}'s permissions changed`, details, kind: 'circle' });
        }
        break;
      }
      case 'care_links.delete': {
        const name = d.caregiver_name ?? 'A member';
        const left = a.actor_id && a.actor_id === d.caregiver_id;
        out.push({ at: a.at, who: by, text: left ? `${name} left the circle` : `${name} removed from the circle`, details: [], kind: 'circle' });
        break;
      }
      default:
        break; // medication inserts/updates are covered, with before → after, by the versions
    }
  }
  return out.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}
