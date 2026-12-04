// Clears the anonymous study data (survey answers, scan/typing timings, study participation rows and in-app feedback
// notes) so the real testing round starts from zero. It never touches accounts, medicines, families or alerts.
//
// Safe by default: without CONFIRM set to exactly "RESET STUDY DATA" it only counts the rows and writes a backup
// file (study-backup.json, uploaded by the workflow). With the confirmation it writes the same backup first, then
// deletes everything in one all-or-nothing step and prints the counts before and after.
import { writeFileSync, appendFileSync } from 'node:fs';

const token = process.env.SUPABASE_ACCESS_TOKEN;
const ref = process.env.SUPABASE_PROJECT_REF;
const confirmed = process.env.CONFIRM === 'RESET STUDY DATA';
const TABLES = ['pilot_feedback', 'entry_metrics', 'study_participants', 'app_feedback'];

async function q(query) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 300)}`);
  return res.json();
}
const counts = async () => {
  const [r] = await q(`select ${TABLES.map((t) => `(select count(*) from public.${t})::int as ${t}`).join(', ')}`);
  return r;
};
const say = (line) => {
  console.log(line);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, line + '\n');
};

const before = await counts();
const backup = {};
for (const t of TABLES) {
  const [r] = await q(`select coalesce(json_agg(x), '[]'::json) as rows from public.${t} x`);
  backup[t] = r.rows;
}
writeFileSync('study-backup.json', JSON.stringify({ saved_at: new Date().toISOString(), counts: before, tables: backup }, null, 1));
say('## Study data reset');
say(`Backup written (study-backup.json, attached to this run). Rows now: ${TABLES.map((t) => `${t} ${before[t]}`).join(' · ')}`);

if (!confirmed) {
  say('**Nothing was deleted.** To clear these tables, run again and type RESET STUDY DATA in the confirmation box.');
} else {
  // One statement, so either every table is cleared or none is.
  await q(`with a as (delete from public.pilot_feedback returning 1), b as (delete from public.entry_metrics returning 1),
    c as (delete from public.study_participants returning 1), d as (delete from public.app_feedback returning 1)
    select (select count(*) from a) + (select count(*) from b) + (select count(*) from c) + (select count(*) from d) as removed`);
  const after = await counts();
  say(`**Cleared.** Rows now: ${TABLES.map((t) => `${t} ${after[t]}`).join(' · ')}`);
  if (TABLES.some((t) => after[t] !== 0)) {
    say('Some rows remain (new answers may have arrived while this ran). Check before opening the study.');
    process.exitCode = 1;
  }
}
