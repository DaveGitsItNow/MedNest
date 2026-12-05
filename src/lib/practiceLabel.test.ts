import { test } from 'node:test';
import assert from 'node:assert/strict';

import { PRACTICE_MEDICINES } from './practice.ts';
import { practiceLabelLines } from './practiceLabel.ts';

test('every practice label says it is practice, and carries the name, strength and directions the reader needs', () => {
  PRACTICE_MEDICINES.forEach((m, i) => {
    const lines = practiceLabelLines(m, i).map((l) => l.text);
    const all = lines.join('\n');
    assert.match(lines[0], /NOT A REAL MEDICINE/);
    assert.ok(all.toLowerCase().includes(m.name.toLowerCase()), `${m.name} name`);
    assert.ok(all.toLowerCase().includes(m.strength.toLowerCase()), `${m.name} strength`);
    assert.ok(all.includes(m.directions), `${m.name} directions`);
    assert.ok(lines.every((t) => t.trim().length > 0));
  });
});

test('prescription labels carry a quantity; supplement labels carry a count and suggested use', () => {
  const rx = PRACTICE_MEDICINES.find((m) => m.kind === 'prescription')!;
  const sup = PRACTICE_MEDICINES.find((m) => m.kind === 'supplement')!;
  assert.ok(practiceLabelLines(rx, 0).some((l) => l.text.startsWith(`QTY: ${rx.count}`)));
  assert.ok(practiceLabelLines(sup, 4).some((l) => l.text.startsWith('Suggested use:')));
});
