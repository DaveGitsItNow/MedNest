// Read-only check of the notification pipeline. Prints counts and statuses only.
const token = process.env.SUPABASE_ACCESS_TOKEN;
const ref = process.env.SUPABASE_PROJECT_REF;
async function q(label, query) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  const text = await res.text();
  console.log(`\n== ${label} ==`);
  try { console.table(JSON.parse(text)); } catch { console.log(res.status, text.slice(0, 500)); }
}
await q('Device subscriptions', `select left(coalesce(user_agent,''), 60) as device, created_at from public.push_subscriptions order by created_at desc limit 10`);
await q('Recent notifications', `select kind, created_at, push_sent_at, push_error from public.notifications order by created_at desc limit 12`);
await q('Device delivery outcomes (last 2 days)', `select status, count(*), max(updated_at) as latest, max(attempts) as max_attempts from public.push_deliveries where updated_at > now() - interval '2 days' group by 1`);
await q('Notification outcomes (last 2 days)', `select coalesce(push_error, case when push_sent_at is null then 'pending' else 'sent' end) as outcome, count(*) from public.notifications where created_at > now() - interval '2 days' group by 1`);
await q('Recent sender calls', `select id, status_code, left(coalesce(content,''), 120) as reply, created from net._http_response order by id desc limit 8`);
await q('Scheduler runs', `select status, left(coalesce(return_message,''), 80) as message, start_time from cron.job_run_details where command like '%tick%' order by start_time desc limit 5`);
await q('Medicines and times (no names)', `select count(*) as active_meds, array_agg(distinct t order by t) as times from public.medications m, unnest(m.dose_times) t where m.active`);
await q('Patients time zones', `select timezone, reminders_enabled, count(*) from public.profiles group by 1,2`);
