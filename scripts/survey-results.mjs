// Read-only summary of the testing round: before/after surveys, pricing and
// scan-vs-typing measurements. Writes tables to the run's summary page
// (GitHub → Actions → Pilot survey results → latest run). Everything is anonymous.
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
const row = (cells) => `| ${cells.map((c) => (c ?? '')).join(' | ')} |`;
const table = (head, rows) => [row(head), row(head.map(() => '---')), ...rows.map(row)];
const pct = (n, d) => (d ? `${Math.round((100 * n) / d)}%` : '');
// Rows from the automated end-to-end test carry an E2E study code; leave them out.
const REAL = `coalesce(study_id, '') not like 'E2E%'`;
// A "finished" survey answered its core questions. Headline numbers use finished surveys only, so a half-completed one
// does not count as a full voice; those are counted and shown separately and their comments are still read.
const DONE = {
  before: (a = '') => `(${a}role is not null and ${a}organize_difficulty is not null and ${a}coordinate_difficulty is not null)`,
  after: (a = '') => `(${a}ease is not null and ${a}clarity is not null and ${a}confidence is not null and ${a}peace_of_mind is not null and ${a}likely_to_use is not null)`,
};

const [before] = await q(`select count(*)::int as n,
  round(avg(organize_difficulty), 1) as organize, round(avg(coordinate_difficulty), 1) as coordinate,
  count(*) filter (where organize_difficulty >= 4 or coordinate_difficulty >= 4)::int as struggling,
  count(*) filter (where missed_frequency in ('monthly', 'weekly', 'more'))::int as misses_monthly_plus
  from public.pilot_feedback where stage = 'before' and ${REAL} and ${DONE.before()}`);
const methods = await q(`select m as method, count(*)::int as n from public.pilot_feedback, unnest(current_methods) m
  where stage = 'before' and ${REAL} and ${DONE.before()} group by 1 order by 2 desc`);
const [after] = await q(`select count(*)::int as n,
  round(avg(ease), 1) as ease, round(avg(clarity), 1) as clarity, round(avg(confidence), 1) as confidence,
  round(avg(peace_of_mind), 1) as family_value, round(avg(likely_to_use), 1) as adoption,
  count(*) filter (where independent = 'yes')::int as on_own, count(*) filter (where independent is not null)::int as independent_answered,
  count(*) filter (where scan_vs_typing in ('much_faster', 'faster'))::int as scan_faster,
  count(*) filter (where scan_vs_typing is not null and scan_vs_typing <> 'didnt_scan')::int as scanned
  from public.pilot_feedback where stage = 'after' and ${REAL} and ${DONE.after()}`);
const prices = await q(`select p.price,
  count(*) filter (where p.answer = 'yes')::int as yes, count(*) filter (where p.answer = 'maybe')::int as maybe,
  count(*) filter (where p.answer = 'no')::int as no
  from public.pilot_feedback f, lateral (values ('$1.99', f.pay_199), ('$3.99', f.pay_399), ('$5.99', f.pay_599)) as p(price, answer)
  where f.stage = 'after' and p.answer is not null and ${REAL} and ${DONE.after('f.')} group by 1 order by 1`);
const discounts = await q(`select discount_choice as choice, count(*)::int as n, round(avg(invite_more), 1) as invite_more
  from public.pilot_feedback where stage = 'after' and discount_choice is not null and ${REAL} and ${DONE.after()} group by 1 order by 2 desc`);
const structures = await q(`select m as structure, count(*)::int as n from public.pilot_feedback, unnest(pay_structures) m
  where stage = 'after' and ${REAL} and ${DONE.after()} group by 1 order by 2 desc`);
const maxPrice = await q(`select max_price as most, count(*)::int as n from public.pilot_feedback
  where stage = 'after' and max_price is not null and ${REAL} and ${DONE.after()} group by 1
  order by array_position(array['0', '1_99', '3_99', '5_99', 'more'], max_price)`);
const whoPays = await q(`select who_pays as who, count(*)::int as n from public.pilot_feedback
  where stage = 'after' and who_pays is not null and ${REAL} and ${DONE.after()} group by 1 order by 2 desc`);
// Session integrity: which study IDs can be counted as one clean tester. These are flags for the analyst, nothing is deleted.
const [clean] = await q(`with s as (
    select study_id,
      count(*) filter (where stage = 'before')::int as befores, count(*) filter (where stage = 'after')::int as afters,
      min(created_at) filter (where stage = 'before') as first_before, min(created_at) filter (where stage = 'after') as first_after
    from public.pilot_feedback where study_id is not null and ${REAL} group by 1)
  select count(*)::int as ids,
    count(*) filter (where befores = 1 and afters = 1)::int as paired_once,
    count(*) filter (where befores > 1 or afters > 1)::int as duplicated,
    count(*) filter (where afters >= 1 and befores = 0)::int as after_only,
    count(*) filter (where befores >= 1 and afters = 0)::int as before_only,
    count(*) filter (where befores = 1 and afters = 1 and first_after - first_before < interval '10 minutes')::int as fast_pairs
  from s`);
const flagged = await q(`with s as (
    select study_id,
      count(*) filter (where stage = 'before')::int as befores, count(*) filter (where stage = 'after')::int as afters,
      min(created_at) filter (where stage = 'before') as first_before, min(created_at) filter (where stage = 'after') as first_after
    from public.pilot_feedback where study_id is not null and ${REAL} group by 1)
  select study_id, befores, afters,
    case when befores > 1 or afters > 1 then 'submitted more than once'
         when afters >= 1 and befores = 0 then 'after-survey without a before-survey'
         when befores = 1 and afters = 1 and first_after - first_before < interval '10 minutes' then 'after-survey within 10 minutes of the before-survey'
    end as flag
  from s where befores > 1 or afters > 1 or (afters >= 1 and befores = 0)
    or (befores = 1 and afters = 1 and first_after - first_before < interval '10 minutes') order by 1`);
// Pricing answers that cannot all be true at once (a most-they-would-pay below a price they said yes to). Counted for the analyst to read with care; nothing is removed.
const [conflicts] = await q(`select count(*)::int as n from public.pilot_feedback
  where stage = 'after' and ${REAL} and (
    (max_price = '0' and (pay_199 = 'yes' or pay_399 = 'yes' or pay_599 = 'yes'))
    or (max_price = '1_99' and (pay_399 = 'yes' or pay_599 = 'yes'))
    or (max_price = '3_99' and pay_599 = 'yes'))`);
const completeness = await q(`select stage,
  count(*)::int as total,
  count(*) filter (where case stage when 'before' then ${DONE.before()} else ${DONE.after()} end)::int as finished
  from public.pilot_feedback where ${REAL} group by 1 order by 1`);
// ZIP codes are grouped by their first three digits (the wider area) for the summary; the full ZIP stays in the database.
const zips = await q(`select left(zip_code, 3) || '__' as area, count(*)::int as n from public.pilot_feedback
  where stage = 'before' and zip_code is not null and ${REAL} and ${DONE.before()} group by 1 order by 2 desc, 1`);
const [noId] = await q(`select count(*)::int as n from public.pilot_feedback where study_id is null and ${REAL}`);
const entry = await q(`select method, outcome, count(*)::int as n,
  percentile_cont(0.5) within group (order by total_ms) / 1000.0 as median_s,
  percentile_cont(0.5) within group (order by ocr_ms) / 1000.0 as median_read_s
  from public.entry_metrics where ${REAL} group by 1, 2 order by 1, 2`);
// Whole-test time, where an alert was first seen (receipt, not just sending) and how far the missed-dose steps got. Finished after-surveys only.
const FIXED = {
  tried_with: { real_person: 'A real family member or friend', played_both: 'Nobody: played both roles', skipped: 'Skipped the family steps' },
  time_spent: { under_5: 'Under 5 minutes', '5_10': '5 to 10 minutes', '10_20': '10 to 20 minutes', over_20: 'More than 20 minutes' },
  alert_receipt: { lock_screen: 'Lock screen or banner', in_app_only: 'Only after opening MedNest', never: 'Never arrived', not_tested: 'Did not try alerts' },
  missed_steps: { all: 'Did all of them', part: 'Did some', skipped: 'Skipped them', no_time: 'Ran out of time' },
};
const fixed = {};
for (const col of Object.keys(FIXED)) {
  const rows = await q(`select ${col} as v, count(*)::int as n from public.pilot_feedback
    where stage = 'after' and ${col} is not null and ${REAL} and ${DONE.after()} group by 1`);
  fixed[col] = Object.entries(FIXED[col]).map(([k, label]) => [label, rows.find((r) => r.v === k)?.n ?? 0]);
}
const fields = await q(`select f.field,
  count(*) filter (where f.res = 'kept')::int as kept, count(*) filter (where f.res = 'corrected')::int as corrected,
  count(*) filter (where f.res in ('filled', 'empty'))::int as not_read
  from public.entry_metrics e, lateral (values ('name', e.name_result), ('strength', e.strength_result), ('directions', e.directions_result),
    ('amount per dose', e.units_result), ('times', e.times_result)) as f(field, res)
  where e.method = 'scan' and ${REAL} group by 1 order by 1`);
const comments = await q(`select created_at::date as day, stage, coalesce(role, '') as role, comment from public.pilot_feedback
  where nullif(trim(comment), '') is not null and ${REAL} order by created_at`);
// What people wrote in about how they would want to pay (every answer, finished or not: these are words, not scores).
const payWords = await q(`select pay_other as words from public.pilot_feedback
  where nullif(trim(pay_other), '') is not null and ${REAL} order by created_at`);
// The one thing each tester would most like added, in their own words (every answer, finished or not).
const topFeatures = await q(`select top_feature as words from public.pilot_feedback
  where nullif(trim(top_feature), '') is not null and ${REAL} order by created_at`);
// Who took part: the grouping ("bucket") questions from the before-survey.
const groups = await q(`select g.question, g.answer, count(*)::int as n
  from public.pilot_feedback f, lateral (values ('Role', f.role), ('Age', f.age_band), ('Phone', f.device),
    ('Family lives', f.family_distance), ('Comfort with apps (1–5)', f.tech_comfort::text),
    ('Tried a medicine app', f.tried_app), ('Why stopped or never started', f.app_barrier),
    ('How they know the inviter', f.invite_relation),
    ('Recruiting channel', case when f.study_id ~ '^[A-Z0-9]{1,8}-[A-HJ-NP-Z2-9]{6}$' and f.study_id not like 'S-%' then split_part(f.study_id, '-', 1) end),
    ('Network', case when f.invite_relation in ('family', 'close_friend') then 'close network' when f.invite_relation is not null then 'arm’s length' end)) as g(question, answer)
  where f.stage = 'before' and g.answer is not null and ${REAL} group by 1, 2 order by 1, 3 desc`);
// Close-network vs arm's-length testers (by how they know whoever invited them), paired with the after-survey.
const byNetwork = await q(`select coalesce(case when b.invite_relation in ('family', 'close_friend') then 'close network'
    when b.invite_relation is not null then 'arm’s length' end, 'not said') as network, count(*)::int as n,
  round(avg(a.ease), 1) as ease, round(avg(a.peace_of_mind), 1) as family_value, round(avg(a.likely_to_use), 1) as adoption
  from public.pilot_feedback a join public.pilot_feedback b on b.study_id = a.study_id and b.stage = 'before'
  where a.stage = 'after' and a.study_id is not null and coalesce(a.study_id, '') not like 'E2E%' and ${DONE.after('a.')} group by 1 order by 2 desc`);
const byRole = await q(`select coalesce(role, 'not said') as role, count(*)::int as n,
  round(avg(ease), 1) as ease, round(avg(peace_of_mind), 1) as family_value, round(avg(likely_to_use), 1) as adoption,
  count(*) filter (where independent = 'yes')::int as on_own, count(*) filter (where independent is not null)::int as answered
  from public.pilot_feedback where stage = 'after' and ${REAL} and ${DONE.after()} group by 1 order by 2 desc`);
const [study] = await q(`select
  (select count(*) from public.study_participants)::int as joined,
  (select count(*) from public.study_participants where after_survey_at is not null)::int as finished,
  (select count(*) from public.study_participants where nudged_at is not null or nudged2_at is not null)::int as reminded,
  (select count(distinct study_id) from public.pilot_feedback b where stage = 'before' and study_id is not null and ${REAL}
     and exists (select 1 from public.pilot_feedback a where a.stage = 'after' and a.study_id = b.study_id))::int as paired`);
const notes = await q(`select created_at::date as day, coalesce(screen, '') as screen, coalesce(kind, '') as kind, coalesce(device, '') as device, message
  from public.app_feedback where ${REAL} order by created_at`);

const [late] = await q(`select count(*)::int as n, (select value from public.app_config where key = 'study_closes_at') as closes
  from public.pilot_feedback where ${REAL}
  and created_at >= coalesce((select value from public.app_config where key = 'study_closes_at')::timestamptz, 'infinity')`);

const out = [
  '## MedNest testing round',
  '',
  `Study accounts: ${study.joined} joined · ${study.finished} finished the after-survey · ${study.reminded} reminded · ${study.paired} with both before and after answers`,
  '',
  '### Who took part',
  ...table(['Question', 'Answer', 'Responses'], groups.map((g) => [g.question, g.answer, g.n])),
  '',
  `### 1. Problem severity (before trying MedNest): ${before.n} responses`,
  ...table(
    ['Organizing is hard (avg 1–5)', 'Coordinating is hard (avg 1–5)', 'Rate either 4 or 5', 'Misses or double-ups monthly or more'],
    [[before.organize, before.coordinate, pct(before.struggling, before.n), pct(before.misses_monthly_plus, before.n)]],
  ),
  '',
  ...table(['What people use today', 'Responses'], methods.map((m) => [m.method, m.n])),
  '',
  `### 2. Setup: scanning vs typing (${entry.reduce((s, e) => s + e.n, 0)} medicines entered)`,
  ...table(['Method', 'Outcome', 'Count', 'Median time to finish (s)', 'Median label read (s)'], entry.map((e) => [{ scan: 'Scan: photo of a label', scan_picked: 'Scan: practice label picked in the app', manual: 'Typed' }[e.method] ?? e.method, e.outcome, e.n, e.median_s?.toFixed?.(1) ?? e.median_s, e.median_read_s ? Number(e.median_read_s).toFixed(1) : ''])),
  '',
  'Label-reading accuracy below counts photos of labels only; practice labels picked in the app are clean pictures and are counted separately above.',
  '',
  ...table(['Scanned field', 'Read right (kept)', 'Corrected by person', 'Not read'], fields.map((f) => [f.field, f.kept, f.corrected, f.not_read])),
  '',
  `### 3–5. After trying MedNest: ${after.n} responses`,
  ...table(
    ['Set up without help', 'Scanning faster than typing', 'Ease', 'Clarity', 'Up-to-date confidence', 'Family value', 'Would keep using'],
    [[pct(after.on_own, after.independent_answered), pct(after.scan_faster, after.scanned), after.ease, after.clarity, after.confidence, after.family_value, after.adoption]],
  ),
  '',
  ...table(['Group', 'Responses', 'Ease', 'Family value', 'Would keep using', 'Set up without help'],
    byRole.map((r) => [r.role, r.n, r.ease, r.family_value, r.adoption, pct(r.on_own, r.answered)])),
  '',
  ...table(['Network (before-survey answer)', 'Paired responses', 'Ease', 'Family value', 'Would keep using'],
    byNetwork.map((r) => [r.network, r.n, r.ease, r.family_value, r.adoption])),
  '',
  '### Price (per person per month)',
  ...table(['Price', 'Yes', 'Maybe', 'No'], prices.map((p) => [p.price, p.yes, p.maybe, p.no])),
  '',
  ...table(['Preferred family discount', 'Responses', 'Likely to invite more (avg 1–5)'], discounts.map((d) => [d.choice, d.n, d.invite_more])),
  '',
  ...table(['Ways of paying they would consider (choose any)', 'Responses'], structures.map((r) => [r.structure, r.n])),
  '',
  ...table(['Most they would pay per person per month', 'Responses'], maxPrice.map((r) => [r.most, r.n])),
  '',
  ...table(['Who should pay', 'Responses'], whoPays.map((r) => [r.who, r.n])),
  '',
  ...(payWords.length ? ['Their own words on paying:', ...payWords.map((w) => `- ${String(w.words).replace(/[\r\n|]+/g, ' ')}`), ''] : []),
  ...(topFeatures.length ? ['### The one thing testers most want added (their own words)', ...topFeatures.map((w) => `- ${String(w.words).replace(/[\r\n|]+/g, ' ')}`), ''] : []),
  '### Time taken, alert receipt and missed-dose steps (finished after-surveys)',
  ...table(['Who the family steps were tried with', 'Responses'], fixed.tried_with),
  '',
  ...table(['About how long the whole test took', 'Responses'], fixed.time_spent),
  '',
  ...table(['Where an alert was first seen', 'Responses'], fixed.alert_receipt),
  '',
  ...table(['The missed-dose steps', 'Responses'], fixed.missed_steps),
  '',
  '### How complete the surveys were',
  ...table(['Survey', 'Submitted', 'Finished (core questions answered)', 'Half-finished'],
    completeness.map((c) => [c.stage, c.total, c.finished, c.total - c.finished])),
  '',
  'Headline numbers above (problem severity, after-survey scores, price, group tables) use finished surveys only; half-finished ones are counted here and their comments are still shown below. Finished means: before-survey = which describes you, organizing and coordinating difficulty; after-survey = all five 1–5 ratings.',
  '',
  ...(late.closes ? [`Closing time: ${late.closes}. Answers submitted after it: ${late.n} (still counted in the numbers above).`, ''] : []),
  ...(zips.length ? ['### Where testers live (first three ZIP digits, finished before-surveys)', ...table(['ZIP area', 'Testers'], zips.map((z) => [z.area, z.n])), ''] : []),
  '### Session integrity (flags only, nothing is removed)',
  ...table(
    ['Study IDs seen', 'One before + one after', 'Submitted more than once', 'After without before', 'Before only (not finished)', 'After within 10 min of before', 'Answers with no study ID', 'Pricing answers that contradict each other'],
    [[clean.ids, clean.paired_once, clean.duplicated, clean.after_only, clean.before_only, clean.fast_pairs, noId.n, conflicts.n]],
  ),
  '',
  ...(flagged.length ? table(['Study ID', 'Before-surveys', 'After-surveys', 'Flag'], flagged.map((f) => [f.study_id, f.befores, f.afters, f.flag])) : ['No flagged sessions.']),
  '',
  '### Comments',
  ...(comments.length ? comments.map((c) => `- ${c.day} (${c.stage}${c.role ? `, ${c.role}` : ''}): ${String(c.comment).replace(/[\r\n|]+/g, ' ')}`) : ['None yet.']),
  '',
  '### In-app feedback',
  ...(notes.length
    ? notes.map((n) => `- ${n.day} ${n.screen} (${[n.kind, n.device].filter(Boolean).join(', ')}): ${String(n.message).replace(/[\r\n|]+/g, ' ').slice(0, 500)}`)
    : ['None yet.']),
].join('\n');
console.log(out);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, out + '\n');
