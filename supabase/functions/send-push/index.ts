// Sends queued MedNest notifications to subscribed devices (web push).
// Called every minute by the database scheduler with a shared secret.
// - Only notifications whose recipient still has access are sent (push_batch).
// - Each device's outcome is recorded; temporary failures are retried with
//   back-off up to MAX_ATTEMPTS; unsubscribed devices are removed.
// Notification text never contains medicine names.
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { backoffMinutes, classify, summarize, type Outcome } from './classify.ts';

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

  const { data: queue, error } = await db.rpc('push_batch', { p_limit: 100 });
  if (error) return Response.json({ error: error.message }, { status: 500 });

  const totals = { checked: 0, delivered: 0, retrying: 0, failed: 0 };
  for (const n of (queue ?? []) as { id: string; recipient_id: string; kind: string; title: string; body: string; push_attempts: number }[]) {
    totals.checked++;
    const attempt = n.push_attempts + 1;
    const [{ data: subs }, { data: prior }] = await Promise.all([
      db.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', n.recipient_id),
      db.from('push_deliveries').select('subscription_id, status').eq('notification_id', n.id),
    ]);
    const done = new Map((prior ?? []).map((p) => [p.subscription_id as string, p.status as Outcome]));
    const outcomes: Outcome[] = [];

    for (const s of subs ?? []) {
      const before = done.get(s.id);
      if (before === 'delivered' || before === 'failed') {
        outcomes.push(before);
        continue;
      }
      let status: number | undefined;
      let message: string | null = null;
      try {
        const res = await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify({ id: n.id, kind: n.kind, title: n.title, body: n.body }),
          { TTL: 3600, urgency: 'high' },
        );
        status = res?.statusCode ?? 201;
      } catch (e) {
        status = (e as { statusCode?: number }).statusCode;
        message = String((e as { body?: string; message?: string }).body ?? (e as Error).message ?? e).slice(0, 200);
      }
      const outcome = classify(status);
      outcomes.push(outcome);
      totals[outcome === 'delivered' ? 'delivered' : outcome === 'retry' ? 'retrying' : 'failed']++;
      await db.from('push_deliveries').upsert(
        {
          notification_id: n.id,
          subscription_id: s.id,
          status: outcome,
          http_status: status ?? null,
          attempts: attempt,
          last_error: outcome === 'delivered' ? null : message ?? `status ${status ?? 'none'}`,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'notification_id,subscription_id' },
      );
      if (status === 404 || status === 410) await db.from('push_subscriptions').delete().eq('id', s.id);
    }

    const summary = summarize(outcomes, attempt);
    await db
      .from('notifications')
      .update(
        summary.finished
          ? { push_attempts: attempt, push_sent_at: new Date().toISOString(), push_error: summary.error, push_next_attempt_at: null }
          : { push_attempts: attempt, push_next_attempt_at: new Date(Date.now() + backoffMinutes(attempt) * 60000).toISOString() },
      )
      .eq('id', n.id);
  }
  return Response.json(totals);
});
