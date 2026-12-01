// Pure date and schedule helpers. Every dose time belongs to the patient's own
// time zone, so a caregiver in another zone sees the same schedule.

export type SlotStatus = 'later' | 'due' | 'missed' | 'taken';

export interface ZonedNow {
  date: string; // YYYY-MM-DD in the zone
  minutes: number; // minutes since local midnight
}

export function zonedNow(timeZone: string, at: Date = new Date()): ZonedNow {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(at);
  } catch {
    return zonedNow('UTC', at);
  }
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  const hour = Number(get('hour')) % 24;
  return { date: `${get('year')}-${get('month')}-${get('day')}`, minutes: hour * 60 + Number(get('minute')) };
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return t.toISOString().slice(0, 10);
}

export function timeToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function minutesToTime(min: number): string {
  const h = Math.floor(min / 60) % 24;
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`;
}

export function formatClock(min: number): string {
  const h = Math.floor(min / 60) % 24;
  const m = min % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

export function slotName(min: number): string {
  if (min < 5 * 60) return 'Overnight';
  if (min < 11 * 60) return 'Morning';
  if (min < 16 * 60) return 'Midday';
  if (min < 20 * 60) return 'Evening';
  return 'Bedtime';
}

/** "in 45 min", "in 2 hr", "in 2 hr 15 min" from now (minutes after midnight) to a later time. */
export function untilText(nowMin: number, atMin: number): string {
  const d = Math.max(0, Math.round(atMin - nowMin));
  if (d < 60) return d <= 1 ? 'in a minute' : `in ${d} min`;
  const h = Math.floor(d / 60);
  const m = d % 60;
  return m ? `in ${h} hr ${m} min` : `in ${h} hr`;
}

/** Parses "8:30", "08:30", "8:30 pm", "20:30". Returns minutes or null. */
export function parseClock(input: string): number | null {
  const s = input.trim().toLowerCase().replace(/\./g, '');
  const m = s.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  if (min > 59) return null;
  if (m[3]) {
    if (h < 1 || h > 12) return null;
    if (m[3] === 'am') h = h === 12 ? 0 : h;
    else h = h === 12 ? 12 : h + 12;
  } else if (h > 23) return null;
  return h * 60 + min;
}

/** True when a typed time needs AM or PM to be clear, such as "1:23". */
export function needsMeridiem(input: string): boolean {
  const s = input.trim().toLowerCase();
  const m = s.match(/^(\d{1,2})(?::\d{2})?$/);
  if (!m) return false;
  const h = Number(m[1]);
  return h >= 1 && h <= 12;
}

export function slotStatus(opts: {
  date: string;
  slotMinutes: number;
  today: ZonedNow;
  graceMinutes: number;
  done: boolean;
}): SlotStatus {
  const { date, slotMinutes, today, graceMinutes, done } = opts;
  if (done) return 'taken';
  if (date < today.date) return 'missed';
  if (date > today.date) return 'later';
  if (today.minutes < slotMinutes) return 'later';
  if (today.minutes < slotMinutes + graceMinutes) return 'due';
  return 'missed';
}

/** True if a medicine existed (in the patient's zone) at the given dose time. */
export function existedAt(createdAtIso: string, timeZone: string, date: string, slotMinutes: number): boolean {
  const c = zonedNow(timeZone, new Date(createdAtIso));
  if (c.date < date) return true;
  if (c.date > date) return false;
  return c.minutes <= slotMinutes;
}

export function daysOfSupply(opts: {
  quantity: number | null;
  unitsPerDose: number;
  dosesPerDay: number;
  setAtIso: string | null;
  now?: Date;
}): number | null {
  const { quantity, unitsPerDose, dosesPerDay, setAtIso } = opts;
  if (quantity == null || dosesPerDay <= 0 || unitsPerDose <= 0) return null;
  const perDay = unitsPerDose * dosesPerDay;
  const now = opts.now ?? new Date();
  const elapsed = setAtIso ? Math.floor((now.getTime() - new Date(setAtIso).getTime()) / 86400000) : 0;
  return Math.max(0, Math.floor(quantity / perDay) - Math.max(0, elapsed));
}

export function friendlyDate(date: string, today: string): string {
  if (date === today) return 'Today';
  if (date === addDays(today, -1)) return 'Yesterday';
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function longDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
}
