// One-time setup for closed-app notifications, run by the database workflow.
// Creates the web push key pair and the scheduler's shared secret inside this
// job (they never leave Supabase), stores the private parts as the push
// sender's secrets, and publishes only the public key for the app to read.
// Safe to re-run: existing keys are kept so devices stay subscribed.
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { appendFileSync } from 'node:fs';

const token = process.env.SUPABASE_ACCESS_TOKEN;
const ref = process.env.SUPABASE_PROJECT_REF;
const api = `https://api.supabase.com/v1/projects/${ref}`;
const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;

async function sql(query, label) {
  const res = await fetch(`${api}/database/query`, { method: 'POST', headers, body: JSON.stringify({ query }) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${label} failed (${res.status}): ${text.slice(0, 500)}`);
  return JSON.parse(text || '[]');
}

const pushUrl = `https://${ref}.supabase.co/functions/v1/send-push`;
const existing = await sql(`select value from public.app_config where key = 'vapid_public_key'`, 'read push key');

if (existing.length && existing[0].value) {
  console.log('✓ push keys already set; keeping them');
} else {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const pub = publicKey.export({ format: 'jwk' });
  const priv = privateKey.export({ format: 'jwk' });
  const b = (s) => Buffer.from(s, 'base64url');
  const vapidPublic = Buffer.concat([Buffer.from([4]), b(pub.x), b(pub.y)]).toString('base64url');
  const vapidPrivate = priv.d;
  const cronSecret = randomBytes(32).toString('base64url');
  if (process.env.GITHUB_ACTIONS) {
    console.log(`::add-mask::${vapidPrivate}`);
    console.log(`::add-mask::${cronSecret}`);
  }

  const res = await fetch(`${api}/secrets`, {
    method: 'POST',
    headers,
    body: JSON.stringify([
      { name: 'VAPID_PUBLIC_KEY', value: vapidPublic },
      { name: 'VAPID_PRIVATE_KEY', value: vapidPrivate },
      { name: 'VAPID_SUBJECT', value: 'mailto:support@trunest.app' },
      { name: 'CRON_SECRET', value: cronSecret },
    ]),
  });
  if (!res.ok) throw new Error(`setting push sender secrets failed (${res.status}): ${(await res.text()).slice(0, 500)}`);
  console.log('✓ push sender secrets stored in Supabase');

  await sql(
    `do $$ declare v uuid; begin
       select id into v from vault.secrets where name = 'mednest_cron_secret';
       if v is null then perform vault.create_secret(${lit(cronSecret)}, 'mednest_cron_secret');
       else perform vault.update_secret(v, ${lit(cronSecret)}); end if;
     end $$;
     insert into public.app_config (key, value) values ('vapid_public_key', ${lit(vapidPublic)})
       on conflict (key) do update set value = excluded.value, updated_at = now();`,
    'store scheduler secret and public key',
  );
  console.log('✓ public push key published for the app');
}

await sql(
  `do $$ declare v uuid; begin
     select id into v from vault.secrets where name = 'mednest_push_url';
     if v is null then perform vault.create_secret(${lit(pushUrl)}, 'mednest_push_url');
     else perform vault.update_secret(v, ${lit(pushUrl)}); end if;
   end $$;`,
  'store push sender address',
);
console.log(`✓ scheduler will hand notifications to ${pushUrl}`);

// For the smoke test step: the secret the scheduler sends with each call
const [row] = await sql(`select decrypted_secret as s from vault.decrypted_secrets where name = 'mednest_cron_secret'`, 'read scheduler secret');
if (row?.s && process.env.GITHUB_ENV) {
  console.log(`::add-mask::${row.s}`);
  appendFileSync(process.env.GITHUB_ENV, `PUSH_CHECK_SECRET=${row.s}\nPUSH_URL=${pushUrl}\n`);
}
