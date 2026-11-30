// Applies the SQL migrations and server settings to a Supabase project using
// the Supabase Management API. Every migration is written to be safe to re-run.
// Needs: SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_REF. Optional: CRON_SECRET, SITE_URL.
import { readdirSync, readFileSync } from 'node:fs';

const token = process.env.SUPABASE_ACCESS_TOKEN;
const ref = process.env.SUPABASE_PROJECT_REF;
if (!token || !ref) {
  console.error('Set SUPABASE_ACCESS_TOKEN (repository secret) and SUPABASE_PROJECT_REF (repository variable).');
  process.exit(1);
}
const api = `https://api.supabase.com/v1/projects/${ref}`;
const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

async function query(sql, label) {
  const res = await fetch(`${api}/database/query`, { method: 'POST', headers, body: JSON.stringify({ query: sql }) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${label} failed (${res.status}): ${text.slice(0, 800)}`);
  console.log(`✓ ${label}`);
  return text;
}

// Each migration is applied once, in order, inside a transaction together with
// the record that it ran, so a failure leaves the database as it was. Already
// applied migrations are not re-run (re-running briefly brought back earlier
// rules while the later files were re-applied). REAPPLY_ALL=1 re-runs all.
await query(
  `create schema if not exists mednest_meta;
   revoke all on schema mednest_meta from public, anon, authenticated;
   create table if not exists mednest_meta.applied_migrations (name text primary key, applied_at timestamptz not null default now());`,
  'migration ledger',
);
const done = new Set(JSON.parse(await query('select name from mednest_meta.applied_migrations', 'read ledger')).map((r) => r.name));
const dir = 'supabase/migrations';
for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
  if (done.has(f) && process.env.REAPPLY_ALL !== '1') {
    console.log(`· ${f} already applied`);
    continue;
  }
  const name = f.replace(/'/g, "''");
  await query(
    `begin;\n${readFileSync(`${dir}/${f}`, 'utf8')}\n;insert into mednest_meta.applied_migrations (name) values ('${name}') on conflict (name) do update set applied_at = now();\ncommit;`,
    `migration ${f}`,
  );
}

if (process.env.SITE_URL) {
  const site = process.env.SITE_URL.replace(/\/$/, '');
  const res = await fetch(`${api}/config/auth`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ site_url: site, uri_allow_list: `${site}/**` }),
  });
  console.log(res.ok ? `✓ sign-in links point to ${site}` : `! could not set sign-in URL (${res.status}): ${(await res.text()).slice(0, 300)}`);
}

const check = await query(
  `select (select count(*) from cron.job where jobname = 'mednest-tick') as scheduler_jobs,
          (select count(*) from pg_tables where schemaname = 'public' and tablename in
             ('profiles','care_links','invites','medications','dose_events','notifications','push_subscriptions','audit_log')) as tables,
          (select bool_and(rowsecurity) from pg_tables where schemaname = 'public' and tablename in
             ('profiles','care_links','invites','medications','dose_events','notifications','push_subscriptions','audit_log')) as rls_on`,
  'verification',
);
console.log(check);
