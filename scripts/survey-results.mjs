// Read-only summary of the anonymous pilot survey. Writes a table to the run's
// summary page (GitHub Actions → Pilot survey results → latest run).
import { appendFileSync } from 'node:fs';

const token = process.env.SUPABASE_ACCESS_TOKEN;
const ref = process.env.SUPABASE_PROJECT_REF;
async function q(query) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

const [totals] = await q(`select count(*)::int as responses,
  round(avg(ease), 1) as ease, round(avg(clarity), 1) as clarity, round(avg(confidence), 1) as confidence,
  round(avg(peace_of_mind), 1) as peace_of_mind, round(avg(likely_to_use), 1) as likely_to_use
  from public.pilot_feedback`);
const byRole = await q(`select coalesce(role, 'not said') as role, count(*)::int as n,
  round(avg(likely_to_use), 1) as likely_to_use from public.pilot_feedback group by 1 order by 2 desc`);
const byDevice = await q(`select coalesce(device, 'not said') as device, count(*)::int as n from public.pilot_feedback group by 1 order by 2 desc`);
const comments = await q(`select created_at::date as day, coalesce(role, '') as role, comment from public.pilot_feedback
  where nullif(trim(comment), '') is not null order by created_at`);

const row = (cells) => `| ${cells.join(' | ')} |`;
const out = [
  '## MedNest pilot survey',
  `${totals.responses} responses. Averages on a 1–5 scale (blank if nobody answered).`,
  '',
  row(['Ease', 'Clarity', 'Confidence', 'Peace of mind', 'Likely to use']),
  row(['---', '---', '---', '---', '---']),
  row([totals.ease, totals.clarity, totals.confidence, totals.peace_of_mind, totals.likely_to_use].map((v) => v ?? '')),
  '',
  '### By role',
  row(['Role', 'Responses', 'Likely to use']),
  row(['---', '---', '---']),
  ...byRole.map((r) => row([r.role, r.n, r.likely_to_use ?? ''])),
  '',
  '### By device',
  row(['Device', 'Responses']),
  row(['---', '---']),
  ...byDevice.map((r) => row([r.device, r.n])),
  '',
  '### Comments',
  ...(comments.length ? comments.map((c) => `- ${c.day}${c.role ? ` (${c.role})` : ''}: ${String(c.comment).replace(/[\r\n|]+/g, ' ')}`) : ['None yet.']),
].join('\n');
console.log(out);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, out + '\n');
