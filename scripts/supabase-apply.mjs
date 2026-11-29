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

const dir = 'supabase/migrations';
for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
  await query(readFileSync(`${dir}/${f}`, 'utf8'), `migration ${f}`);
}

const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;
if (process.env.CRON_SECRET) {
  const url = `https://${ref}.supabase.co/functions/v1/send-push`;
  await query(
    `do $$ declare v uuid; begin
       select id into v from vault.secrets where name = 'mednest_push_url';
       if v is null then perform vault.create_secret(${lit(url)}, 'mednest_push_url');
       else perform vault.update_secret(v, ${lit(url)}); end if;
       select id into v from vault.secrets where name = 'mednest_cron_secret';
       if v is null then perform vault.create_secret(${lit(process.env.CRON_SECRET)}, 'mednest_cron_secret');
       else perform vault.update_secret(v, ${lit(process.env.CRON_SECRET)}); end if;
     end $$;`,
    'push hand-off settings',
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
