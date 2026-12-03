// Study mode for the remote testing round. Only people who open the study link
// (/start) see study tasks and the "Send feedback" button; everyone else,
// including demos, sees the regular app.
//
// The anonymous study ID lives on this phone only. It pairs a tester's before
// and after survey answers and scan timings without linking them to an account.
// Pure functions plus localStorage, so the rules can be unit tested in Node.

export const STUDY_END_LABEL = 'Sunday, Dec 6, 8 PM Eastern';

export type StudyFlag = 'before' | 'scan' | 'typed' | 'confirm' | 'activity' | 'family_edit' | 'after';

export interface StudyState {
  id: string;
  joinedAt: string;
  solo: boolean;
  /** The tester chose to use their own medicines. Off by default: the study uses practice medicines. */
  real: boolean;
  /** Set when the tester chose to keep using MedNest after the study. */
  ended: boolean;
  flags: Partial<Record<StudyFlag | string, true>>;
}

const KEY = 'mednest-study';
const listeners = new Set<() => void>();

/** "P07" from a participant code in the link; anything odd is dropped. */
export function cleanCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().toUpperCase();
  return /^[A-Z0-9-]{1,20}$/.test(s) ? s : null;
}

/** A recruiting channel from the link (?c=JOSIE): letters and digits only, up to 8. "S" is reserved. */
export function cleanChannel(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().toUpperCase();
  return /^[A-Z0-9]{1,8}$/.test(s) && s !== 'S' ? s : null;
}

/** A random anonymous ID like "S-K7Q3XP" (no 0/O or 1/I, so it can be read aloud). */
export function newStudyId(rand: () => number = Math.random, channel?: string | null): string {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = `${channel ?? 'S'}-`;
  for (let i = 0; i < 6; i++) out += A[Math.floor(rand() * A.length) % A.length];
  return out;
}

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function readStudy(): StudyState | null {
  const st = storage();
  if (!st) return null;
  try {
    const v = JSON.parse(st.getItem(KEY) ?? 'null');
    return v && typeof v.id === 'string' ? { solo: false, real: false, ended: false, flags: {}, ...v } : null;
  } catch {
    return null;
  }
}

function write(v: StudyState | null) {
  const st = storage();
  try {
    if (v) st?.setItem(KEY, JSON.stringify(v));
    else st?.removeItem(KEY);
  } catch {
    // private mode: study tasks just won't remember progress
  }
  listeners.forEach((f) => f());
}

/** Joins the study on this phone. A code in the link wins; otherwise an existing ID is kept. */
export function startStudy(code?: string | null, channel?: string | null): StudyState {
  const cur = readStudy();
  // ?p= is one person's exact code. ?c= is a channel shared by many people: each phone still gets its own ID, prefixed with the channel.
  const id = cleanCode(code) ?? cur?.id ?? newStudyId(Math.random, cleanChannel(channel));
  const next: StudyState = cur && cur.id === id ? { ...cur, ended: false } : { id, joinedAt: new Date().toISOString(), solo: false, real: false, ended: false, flags: {} };
  write(next);
  return next;
}

export function setStudyFlag(flag: StudyFlag, on = true) {
  const cur = readStudy();
  if (!cur || cur.ended || !!cur.flags[flag] === on) return;
  const flags = { ...cur.flags };
  if (on) flags[flag] = true;
  else delete flags[flag];
  write({ ...cur, flags });
}

export function setSolo(solo: boolean) {
  const cur = readStudy();
  if (cur) write({ ...cur, solo });
}

export function setReal(real: boolean) {
  const cur = readStudy();
  if (cur) write({ ...cur, real });
}

/** The tester chose to keep using MedNest: study screens go away. */
export function endStudy() {
  const cur = readStudy();
  if (cur) write({ ...cur, ended: true });
}

export function clearStudy() {
  write(null);
}

/** The anonymous ID to attach to survey answers, scan timings and feedback, while the study is on. */
export function studyId(): string | null {
  const s = readStudy();
  return s && !s.ended ? s.id : null;
}

export function onStudyChange(f: () => void) {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
}

export interface StudyTask {
  key: string;
  title: string;
  sub: string;
  done: boolean;
  family: boolean;
  href: string;
}

/**
 * The tasks for each kind of tester. Family steps drop out for someone testing
 * on their own. `facts` are things the app can see (a family link, alerts on).
 */
export function studyTasks(
  role: 'patient' | 'caregiver',
  s: Pick<StudyState, 'solo' | 'flags'> & { real?: boolean },
  facts: { hasFamily: boolean; testSent: boolean },
): StudyTask[] {
  const f = (k: string) => !!s.flags[k];
  const all: StudyTask[] =
    role === 'patient'
      ? [
          { key: 'before', title: 'Answer the 1-minute questions', sub: 'So we know your situation', done: f('before'), family: false, href: '/survey?stage=before' },
          { key: 'scan', title: 'Scan a medicine or supplement label', sub: s.real ? 'Your own bottle, or a practice label. One to three medicines is plenty.' : 'Use a practice label (Medicines → practice labels). One to three medicines is plenty.', done: f('scan'), family: false, href: '/scan' },
          { key: 'typed', title: 'Type in a medicine', sub: 'To compare with scanning', done: f('typed'), family: false, href: '/medicine' },
          { key: 'family', title: 'Invite a family member', sub: 'Send them a link by text or email', done: facts.hasFamily, family: true, href: '/circle' },
          { key: 'alerts', title: 'Turn on alerts and send a test', sub: 'In Settings; check it arrives', done: facts.testSent, family: false, href: '/settings' },
          { key: 'confirm', title: 'Confirm a dose', sub: 'Tap the button on Today when you take it', done: f('confirm'), family: false, href: '/today' },
          { key: 'activity', title: 'Look at the activity history', sub: 'Who changed what, and when', done: f('activity'), family: false, href: '/activity' },
          { key: 'after', title: 'Answer the 3-minute survey', sub: `Any time before ${STUDY_END_LABEL}`, done: f('after'), family: false, href: '/survey' },
        ]
      : [
          { key: 'before', title: 'Answer the 1-minute questions', sub: 'So we know your situation', done: f('before'), family: false, href: '/survey?stage=before' },
          { key: 'family', title: 'Join your family member’s circle', sub: 'Use the link or code they sent', done: facts.hasFamily, family: true, href: '/join' },
          { key: 'alerts', title: 'Turn on alerts and send a test', sub: 'In Settings; check it arrives', done: facts.testSent, family: false, href: '/settings' },
          { key: 'scan', title: 'Scan a label for them', sub: s.real ? 'Their bottle, or a practice label' : 'Use a practice label', done: f('scan'), family: true, href: '/people' },
          { key: 'family_edit', title: 'Add or change one of their medicines', sub: 'They see who made the change', done: f('family_edit'), family: true, href: '/people' },
          { key: 'activity', title: 'Look at their activity history', sub: 'Who changed what, and when', done: f('activity'), family: true, href: '/people' },
          { key: 'after', title: 'Answer the 3-minute survey', sub: `Any time before ${STUDY_END_LABEL}`, done: f('after'), family: false, href: '/survey' },
        ];
  // A tester can tick a step themselves if the app missed it (e.g. done on another phone).
  const out = all.map((t) => (t.done || f(`manual:${t.key}`) ? { ...t, done: true } : t));
  return s.solo ? out.filter((t) => !t.family) : out;
}

/** Ticks or unticks a step by hand. */
export function setManual(key: string, on: boolean) {
  const cur = readStudy();
  if (!cur) return;
  const flags = { ...cur.flags };
  if (on) flags[`manual:${key}`] = true;
  else delete flags[`manual:${key}`];
  write({ ...cur, flags });
}
