// A practice label drawn as a picture, so a tester can pick one in the app instead of printing it. The picture goes through the same
// label reader as a photo does, so what appears on the form is read from it, not filled in from a list.
import type { PracticeMedicine } from './practice';

export interface LabelLine {
  text: string;
  size: number;
  bold: boolean;
  blue: boolean;
  gap: number; // space above the line
}

/** What is printed on a practice label, top to bottom. These are the same words as the printable sheet (Practice labels page). */
export function practiceLabelLines(m: PracticeMedicine, i: number): LabelLine[] {
  const line = (text: string, size: number, o: Partial<LabelLine> = {}): LabelLine => ({ text, size, bold: false, blue: false, gap: 14, ...o });
  const head = line('MEDNEST PRACTICE LABEL · NOT A REAL MEDICINE', 40, { bold: true, blue: true, gap: 0 });
  if (m.kind === 'prescription') {
    const form = m.directions.toLowerCase().includes('capsule') ? 'CAPSULE' : 'TABLET';
    return [
      head,
      line(`Rx# 00012${i} · Practice Pharmacy`, 46, { gap: 22 }),
      line(`${m.name.toUpperCase()} ${m.strength.toUpperCase()} ${form}`, 84, { bold: true, gap: 22 }),
      line(m.directions, 56, { gap: 22 }),
      line(`QTY: ${m.count} · REFILLS: 2`, 46, { gap: 22 }),
    ];
  }
  const unit = m.directions.includes('softgel') ? 'Softgels' : 'Capsules';
  return [
    head,
    line('PRACTICE NUTRITION', 46, { gap: 22 }),
    line(m.name, 110, { bold: true, gap: 18 }),
    line(m.strength, 62, { gap: 18 }),
    line(`${m.count} ${unit}`, 52, { bold: true, gap: 18 }),
    line(`Suggested use: ${m.directions}.`, 44, { gap: 18 }),
  ];
}

const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

/** Draw the label on a canvas (web only) and return it as a PNG picture. */
export function drawPracticeLabel(m: PracticeMedicine, i: number): Promise<Blob> {
  const W = 1320;
  const pad = 48;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const rows: { text: string; line: LabelLine }[] = [];
  for (const line of practiceLabelLines(m, i)) {
    ctx.font = `${line.bold ? 700 : 400} ${line.size}px ${FONT}`;
    let cur = '';
    for (const word of line.text.split(' ')) {
      const next = cur ? `${cur} ${word}` : word;
      if (cur && ctx.measureText(next).width > W - 2 * pad) {
        rows.push({ text: cur, line });
        cur = word;
      } else {
        cur = next;
      }
    }
    rows.push({ text: cur, line });
  }
  let height = pad;
  rows.forEach((r, n) => {
    height += (n === 0 || rows[n - 1].line !== r.line ? r.line.gap : 0) + Math.round(r.line.size * 1.2);
  });
  height += pad;
  canvas.width = W;
  canvas.height = height;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, height);
  ctx.strokeStyle = '#163FA0';
  ctx.lineWidth = 6;
  // A solid border only: a dashed one is read as stray characters and makes the reader drop the directions line.
  ctx.strokeRect(4, 4, W - 8, height - 8);
  ctx.textBaseline = 'top';
  let y = pad;
  rows.forEach((r, n) => {
    y += n === 0 || rows[n - 1].line !== r.line ? r.line.gap : 0;
    ctx.font = `${r.line.bold ? 700 : 400} ${r.line.size}px ${FONT}`;
    ctx.fillStyle = r.line.blue ? '#163FA0' : '#111111';
    ctx.fillText(r.text, pad, y);
    y += Math.round(r.line.size * 1.2);
  });
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('The practice label couldn’t be drawn.'))), 'image/png'));
}
