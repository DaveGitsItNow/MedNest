// Practice medicines for testing, and SIMULATED interaction results between them.
// Every name here is invented, so a simulated result can never be read as advice
// about a real medicine. Real medicines are always reported as "not checked".

export interface PracticeMedicine {
  name: string;
  strength: string;
  directions: string;
  kind: 'prescription' | 'supplement';
  count: number;
}

export const PRACTICE_MEDICINES: PracticeMedicine[] = [
  { name: 'Testamol', strength: '20 mg', directions: 'Take 1 tablet by mouth twice daily', kind: 'prescription', count: 60 },
  { name: 'Placebrin', strength: '5 mg', directions: 'Take 1 tablet by mouth once daily in the morning', kind: 'prescription', count: 30 },
  { name: 'Fauxprofen', strength: '200 mg', directions: 'Take 1 tablet once daily with food', kind: 'prescription', count: 30 },
  { name: 'Dummycillin', strength: '250 mg', directions: 'Take 1 capsule three times daily', kind: 'prescription', count: 21 },
  { name: 'Mockavit D', strength: '25 mcg (1,000 IU)', directions: 'Take 1 softgel daily with a meal', kind: 'supplement', count: 90 },
  { name: 'Imaginesium', strength: '400 mg', directions: 'Take 2 capsules at bedtime', kind: 'supplement', count: 120 },
];

export interface SimulatedFinding {
  drugs: [string, string];
  severity: 'Major' | 'Moderate' | 'Minor';
  description: string;
  management: string;
}

const PAIRS: SimulatedFinding[] = [
  {
    drugs: ['Fauxprofen', 'Testamol'],
    severity: 'Major',
    description: 'Taking Fauxprofen with Testamol may raise the chance of side effects from both.',
    management: 'In real life, this is the kind of pair to ask a doctor or pharmacist about before taking them together.',
  },
  {
    drugs: ['Placebrin', 'Testamol'],
    severity: 'Moderate',
    description: 'Placebrin may increase the amount of Testamol in the body.',
    management: 'In real life, a pharmacist might suggest a check-in after a week, or a different time of day.',
  },
  {
    drugs: ['Dummycillin', 'Imaginesium'],
    severity: 'Minor',
    description: 'Imaginesium (a supplement) may reduce how much Dummycillin the body absorbs.',
    management: 'In real life, medicines and supplements like these are often taken a few hours apart.',
  },
];

/** The practice medicine a saved name refers to, if any ("Testamol (fictional)" counts). */
export function practiceMatch(name: string): PracticeMedicine | undefined {
  const n = name.toLowerCase();
  return PRACTICE_MEDICINES.find((p) => n.includes(p.name.toLowerCase()));
}

/** Simulated check of a medicine list: findings among practice medicines, and the names it didn't check. */
export function simulateCheck(names: string[]) {
  const practice = new Set<string>();
  const notChecked: string[] = [];
  for (const n of names) {
    const p = practiceMatch(n);
    if (p) practice.add(p.name);
    else notChecked.push(n);
  }
  const findings = PAIRS.filter((f) => practice.has(f.drugs[0]) && practice.has(f.drugs[1]));
  return { practice: [...practice], findings, notChecked };
}
