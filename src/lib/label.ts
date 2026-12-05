// Reads a medicine or supplement label from on-device OCR output (Tesseract TSV).
// Rule: anything unclear or missing is flagged for the person to check or fill in;
// nothing is invented. Pure functions; unit tested against real OCR output.

export type FieldStatus = 'found' | 'check' | 'missing';

export interface Field<T> {
  value: T | null;
  status: FieldStatus;
  note?: string; // why it needs checking, in plain words
}

export interface LabelReading {
  kind: 'prescription' | 'supplement' | 'unknown';
  name: Field<string>;
  strength: Field<string>;
  directions: Field<string>;
  unitsPerDose: Field<number>;
  timesPerDay: Field<number>;
  doseTimes: Field<string[]>; // suggested HH:MM:SS, always 'check' (a suggestion from the directions)
  quantity: Field<number>;
  asNeeded: boolean;
  notDaily: boolean; // weekly, every other day…: not supported yet
  confidence: number; // mean OCR word confidence, 0–100
  text: string; // all text read, for display
}

interface Word {
  text: string;
  conf: number;
  height: number;
}
export interface Line {
  text: string;
  conf: number;
  height: number;
}

const GOOD = 75; // OCR confidence at or above which a field counts as clearly read

/** Tesseract TSV → lines of words (reading order), with confidence and text height. */
export function linesFromTsv(tsv: string): Line[] {
  const byLine = new Map<string, Word[]>();
  const order: string[] = [];
  for (const row of tsv.split('\n').slice(1)) {
    const c = row.split('\t');
    if (c.length < 12 || c[0] !== '5') continue;
    const text = c.slice(11).join('\t').trim();
    const conf = Number(c[10]);
    if (!text || conf < 0) continue;
    const key = `${c[2]}-${c[3]}-${c[4]}`;
    if (!byLine.has(key)) {
      byLine.set(key, []);
      order.push(key);
    }
    byLine.get(key)!.push({ text, conf, height: Number(c[9]) });
  }
  return order
    .map((k) => byLine.get(k)!)
    .map((ws) => {
      const heights = ws.map((w) => w.height).sort((a, b) => a - b);
      return {
        text: ws.map((w) => w.text).join(' '),
        conf: ws.reduce((s, w) => s + w.conf, 0) / ws.length,
        height: heights[Math.floor(heights.length / 2)],
      };
    })
    .filter((l) => /[A-Za-z0-9]/.test(l.text));
}

const STRENGTH =
  /(\d+(?:[.,]\d+)*)\s?(mg|mcg|µg|ug|g|ml|iu|units?|%|meq)\b(?:\s?\/\s?(\d+(?:[.,]\d+)*)\s?(mg|mcg|ml)\b)?(\s*\(\s*\d[\d,.]*\s?(?:iu|iv|lu|1u|mcg|mg)\s*\))?/i;
const VERB = /^(?:directions?\s*:?\s*|suggested use\s*:?\s*|sig\s*:?\s*|use\s*:\s*)?(take|use|apply|inhale|instill|chew|dissolve|give|place|insert|spray|swallow)\b/i;
const META =
  /\b(pharmacy|drug\s*#|rx\s*#|rx\s*:|rx\b\s*\d|date|filled|qty|quantity|refills?|dr\.|mfg|manufactured|discard|expires?|exp\b|lot\b|ndc|store|keep out|caution|warning|federal law|www\.|\.com|practice label|not a real)\b|\(\d{3}\)\s*\d{3}|\b\d{5}(?:-\d{4})?\b|\b(st|ave|blvd|rd|road|street)\b[.,]/i;
const FORM = /\b(tablets?|tabs?|capsules?|caps?|caplets?|softgels?|gummies|gummy|chewables?|solution|suspension|liquid|cream|ointment|patch(?:es)?|inhaler|drops|oral)\b/gi;
const NOT_NAME = /\b(dietary supplement|supports?|health\*?|serving|per serving|softgels?|capsules?|tablets?|gummies|count|ct)\b/i;

const WORD_NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, half: 0.5, '1/2': 0.5, '½': 0.5 };

function titleCase(s: string) {
  if (s !== s.toUpperCase()) return s; // already mixed case: keep the label's own spelling
  return s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

function cleanName(raw: string) {
  const s = raw
    .replace(/\bHCI\b/g, 'HCl')
    .replace(/[|_*•·]+/g, ' ')
    .replace(/^[^A-Za-z]+/, '')
    .replace(/[^A-Za-z0-9)]+$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return titleCase(s).replace(/\bHcl\b/g, 'HCl');
}

function sentence(s: string) {
  const t = s.replace(/\s{2,}/g, ' ').trim();
  if (t !== t.toUpperCase()) return t.charAt(0).toUpperCase() + t.slice(1);
  const lower = t.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function strengthText(m: RegExpMatchArray) {
  const unit = (u: string) => (/^iu$/i.test(u) ? 'IU' : /^(µg|ug)$/i.test(u) ? 'mcg' : u.toLowerCase());
  let s = `${m[1]} ${unit(m[2])}`;
  if (m[3]) s += `/${m[3]} ${unit(m[4])}`;
  if (m[5]) s += ` ${m[5].trim().replace(/\s+/g, ' ').replace(/\(\s*/, '(').replace(/\s*\)/, ')').replace(/(?:iu|iv|lu|1u)\)/i, 'IU)')}`;
  return s;
}

export function readLabel(lines: Line[]): LabelReading {
  const all = lines.map((l) => l.text).join('\n');
  const confidence = lines.length ? lines.reduce((s, l) => s + l.conf, 0) / lines.length : 0;
  const kind: LabelReading['kind'] = /\b(rx\s*#|rx\s*:|refills?|pharmacy|qty)\b/i.test(all)
    ? 'prescription'
    : /\b(supplement|softgels?|suggested use|serving|vitamin|gummies)\b/i.test(all)
      ? 'supplement'
      : 'unknown';

  // Directions: the line starting with a dosing verb, plus the lines that continue it.
  let directions: Field<string> = { value: null, status: 'missing', note: 'No directions found on the label' };
  let dirStart = -1;
  let dirEnd = -1;
  for (let i = 0; i < lines.length; i++) {
    if (VERB.test(lines[i].text)) {
      dirStart = i;
      dirEnd = i;
      for (let j = i + 1; j < lines.length && j <= i + 2; j++) {
        const t = lines[j].text;
        if (META.test(t) || STRENGTH.test(t) || VERB.test(t)) break;
        if (/^(in the|at|with|every|before|after|daily|nightly|and|or|for|as|professional|until|by mouth)\b/i.test(t) || /^[a-z]/.test(t)) {
          dirEnd = j;
        } else break;
      }
      break;
    }
  }
  if (dirStart >= 0) {
    const raw = lines
      .slice(dirStart, dirEnd + 1)
      .map((l) => l.text)
      .join(' ')
      .replace(/^(directions?|suggested use|sig)\s*:?\s*/i, '');
    const conf = lines.slice(dirStart, dirEnd + 1).reduce((s, l) => s + l.conf, 0) / (dirEnd - dirStart + 1);
    directions = conf >= GOOD ? { value: sentence(raw), status: 'found' } : { value: sentence(raw), status: 'check', note: 'Partly unclear in the photo' };
  }
  const dir = (directions.value ?? '').toLowerCase();

  // Name and strength: a line with a strength; the name is the words before it,
  // or the line above when the strength comes first (typical on supplements).
  let name: Field<string> = { value: null, status: 'missing', note: 'Couldn’t find the medicine’s name' };
  let strength: Field<string> = { value: null, status: 'missing', note: 'No strength found on the label' };
  for (let i = 0; i < lines.length; i++) {
    if (i >= dirStart && i <= dirEnd) continue;
    const l = lines[i];
    if (META.test(l.text) && !/^[A-Z][A-Za-z]+\s+\d/.test(l.text)) continue;
    const m = l.text.match(STRENGTH);
    if (!m) continue;
    // "IU" in brackets is often read as "IV", "lU" or "1U": it is corrected, but the person is asked to check it.
    const misread = !!m[5] && /(?:iv|lu|1u)\s*\)\s*$/i.test(m[5]);
    const sure = l.conf >= GOOD && !misread;
    strength = { value: strengthText(m), status: sure ? 'found' : 'check', note: sure ? undefined : 'Partly unclear in the photo' };
    const before = cleanName(l.text.slice(0, m.index).replace(FORM, ' '));
    if (before.length >= 3) {
      name = { value: before, status: l.conf >= GOOD ? 'found' : 'check', note: l.conf >= GOOD ? undefined : 'Partly unclear in the photo' };
    } else {
      for (let k = i - 1; k >= 0; k--) {
        const p = lines[k];
        if (META.test(p.text) || VERB.test(p.text) || NOT_NAME.test(p.text)) continue;
        const n = cleanName(p.text.replace(FORM, ' '));
        if (n.length >= 3) {
          name = { value: n, status: p.conf >= GOOD ? 'found' : 'check', note: p.conf >= GOOD ? undefined : 'Partly unclear in the photo' };
          break;
        }
      }
    }
    break;
  }
  if (!name.value) {
    // No strength line: the largest clear text that isn't pharmacy, patient or directions text.
    const candidates = lines
      .map((l, i) => ({ l, i }))
      .filter(({ l, i }) => !(i >= dirStart && i <= dirEnd) && !META.test(l.text) && !VERB.test(l.text) && !NOT_NAME.test(l.text))
      .filter(({ l }) => cleanName(l.text).length >= 3 && /[A-Za-z]{3}/.test(l.text))
      .sort((a, b) => b.l.height - a.l.height);
    if (candidates.length) {
      name = { value: cleanName(candidates[0].l.text.replace(FORM, ' ')), status: 'check', note: 'Best guess from the largest text: please check' };
    }
  }

  // How much per dose.
  let unitsPerDose: Field<number> = { value: null, status: 'missing', note: 'Not stated: enter how many per dose' };
  const u = dir.match(/\b(?:take|chew|swallow|use|inhale|apply|give|dissolve|place)\s+(\d+(?:\.\d+)?|one|two|three|four|half|1\/2|½)\s*(?:\(\w+\)\s*)?(tablets?|tabs?|capsules?|caps?|caplets?|softgels?|gummies|gummy|pills?|drops?|puffs?|sprays?|ml|teaspoons?|patch(?:es)?|lozenges?)\b/);
  if (u) {
    const n = WORD_NUM[u[1]] ?? Number(u[1]);
    if (Number.isFinite(n) && n > 0) unitsPerDose = { value: n, status: directions.status === 'found' ? 'found' : 'check' };
  }

  // How often, and roughly when.
  const asNeeded = /\b(as needed|if needed|when needed|prn)\b/.test(dir);
  const notDaily = /\b(weekly|once a week|every other day|every week|monthly|once a month|every \d+ days)\b/.test(dir);
  let per: number | null = null;
  if (/\b(four times|4 times|qid|every 6 hours)\b/.test(dir)) per = 4;
  else if (/\b(three times|3 times|tid|every 8 hours)\b/.test(dir)) per = 3;
  else if (/\b(twice|two times|2 times|bid|every 12 hours)\b/.test(dir)) per = 2;
  else if (/\b(once daily|once a day|one time daily|daily|every day|each day|every morning|every night|nightly|at bedtime|in the morning|every evening|in the evening|qd)\b/.test(dir)) per = 1;
  let timesPerDay: Field<number> = { value: per, status: per ? (directions.status === 'found' ? 'found' : 'check') : 'missing', note: per ? undefined : 'How often isn’t clear: choose the times' };
  if (asNeeded) timesPerDay = { value: null, status: 'missing', note: 'As-needed medicines aren’t supported yet' };
  if (notDaily) timesPerDay = { value: null, status: 'missing', note: 'Only every-day schedules are supported for now' };

  let doseTimes: Field<string[]> = { value: null, status: 'missing', note: 'Choose when to take it' };
  if (timesPerDay.value) {
    const when = /\b(bedtime|every night|nightly)\b/.test(dir) ? 'bed' : /\b(evening)\b/.test(dir) ? 'eve' : 'am';
    const map: Record<number, string[]> = {
      1: [when === 'bed' ? '21:00:00' : when === 'eve' ? '18:00:00' : '08:00:00'],
      2: ['08:00:00', '20:00:00'],
      3: ['08:00:00', '14:00:00', '20:00:00'],
      4: ['08:00:00', '12:00:00', '16:00:00', '20:00:00'],
    };
    doseTimes = { value: map[timesPerDay.value], status: 'check', note: 'Suggested from the directions: change to your usual times' };
  }

  // How many in the bottle.
  let quantity: Field<number> = { value: null, status: 'missing' };
  const q = all.match(/\b(?:qty|quantity)\s*[:.#]?\s*(\d{1,4})\b/i);
  const qLine = q ? lines.find((l) => l.text.includes(q[0])) : undefined;
  if (q) quantity = { value: Number(q[1]), status: qLine && qLine.conf >= GOOD ? 'found' : 'check' };
  else {
    for (const l of lines) {
      if (VERB.test(l.text)) continue;
      const c = l.text.match(/\b(\d{1,4})\s*(?:tablets|capsules|softgels|gummies|caplets|count|ct|veggie caps|vegetarian capsules)\b/i);
      if (c) {
        quantity = { value: Number(c[1]), status: l.conf >= GOOD ? 'found' : 'check' };
        break;
      }
    }
  }

  return {
    kind,
    name,
    strength,
    directions,
    unitsPerDose,
    timesPerDay,
    doseTimes,
    quantity,
    asNeeded,
    notDaily,
    confidence: Math.round(confidence),
    text: lines.map((l) => l.text).join('\n'),
  };
}

/** How many of the four details the scan form is built around (name, strength, directions, how many per dose) were read at all. */
export function fieldsRead(r: LabelReading): number {
  return [r.name.value, r.strength.value, r.directions.value, r.unitsPerDose.value].filter((v) => v !== null && v !== '').length;
}

/** Given two readings of the same photo (as OCR TSV), keep the first unless the second found more of the four details. */
export function pickFuller(first: string, second: string): string {
  return fieldsRead(readLabel(linesFromTsv(second))) > fieldsRead(readLabel(linesFromTsv(first))) ? second : first;
}

/** Which fields the person changed after the scan: the accuracy measure for testing. */
export function compareToReading(r: LabelReading, final: { name: string; strength: string; instructions: string; unitsPerDose: number; doseTimes: string[] }) {
  const norm = (s: string | null | undefined) => (s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const status = (read: unknown, finalVal: unknown, same: boolean) => (read == null ? (finalVal ? 'filled' : 'empty') : same ? 'kept' : 'corrected');
  return {
    name: status(r.name.value, final.name, norm(r.name.value) === norm(final.name)),
    strength: status(r.strength.value, final.strength, norm(r.strength.value) === norm(final.strength)),
    directions: status(r.directions.value, final.instructions, norm(r.directions.value) === norm(final.instructions)),
    units: status(r.unitsPerDose.value, final.unitsPerDose, r.unitsPerDose.value === final.unitsPerDose),
    times: status(r.doseTimes.value, final.doseTimes.length, JSON.stringify([...(r.doseTimes.value ?? [])].sort()) === JSON.stringify([...final.doseTimes].sort())),
  } as const;
}

/**
 * Which of the details that matter for safety were not read clearly from the photo (shown in plain words).
 * Before a scanned medicine is saved the person must confirm they checked it against the label; this
 * says how many of those fields need a second look. Strength and directions are optional on the form,
 * so a missing one is not counted as a problem, but a partly read one is.
 */
export function unclearFields(r: LabelReading): string[] {
  const out: string[] = [];
  if (r.name.status !== 'found') out.push('name');
  if (r.strength.status === 'check') out.push('strength');
  if (r.unitsPerDose.status !== 'found') out.push('how many at each dose');
  if (r.directions.status === 'check') out.push('directions');
  return out;
}
