// Sends queued MedNest notifications to subscribed browsers (web push).
// Called every minute by the database scheduler with a shared secret.
// Notification text never contains medicine names.
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const CRON_SECRET = Deno.env.get('CRON_SECRET') ?? '';
const VAPID_PUBLIC = Deno.env.get('VAPID_PUBLIC_KEY') ?? '';
const VAPID_PRIVATE = Deno.env.get('VAPID_PRIVATE_KEY') ?? '';
const VAPID_SUBJECT = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:support@trunest.app';

Deno.serve(async (req) => {
  if (!CRON_SECRET || req.headers.get('x-cron-secret') !== CRON_SECRET) {
    return new Response('forbidden', { status: 403 });
  }
  if (!VAPID_PUBLIC || !VAPID_PRIVATE) {
    return Response.json({ error: 'push keys not configured' }, { status: 500 });
  }
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC, VAPID_PRIVATE);
  const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

  const since = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  const { data: queue, error } = await db
    .from('notifications')
    .select('id, recipient_id, kind, title, body')
    .is('push_sent_at', null)
    .gte('created_at', since)
    .order('created_at')
    .limit(200);
  if (error) return Response.json({ error: error.message }, { status: 500 });

  let delivered = 0;
  for (const n of queue ?? []) {
    const { data: subs } = await db
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth')
      .eq('user_id', n.recipient_id);
    let ok = 0;
    let lastError: string | null = subs?.length ? null : 'no devices';
    for (const s of subs ?? []) {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify({ id: n.id, kind: n.kind, title: n.title, body: n.body }),
          { TTL: 3600, urgency: 'high' },
        );
        ok++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        lastError = `push failed${code ? ` (${code})` : ''}`;
        if (code === 404 || code === 410) await db.from('push_subscriptions').delete().eq('id', s.id);
      }
    }
    await db
      .from('notifications')
      .update({ push_sent_at: new Date().toISOString(), push_error: ok ? null : lastError })
      .eq('id', n.id);
    delivered += ok;
  }
  return Response.json({ checked: queue?.length ?? 0, delivered });
});
