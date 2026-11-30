-- Every minute: create reminders and missed-dose alerts, then (if the push
-- sender is configured) hand new notifications to the send-push function.
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create or replace function public.tick() returns integer
language plpgsql security definer set search_path = public, pg_catalog as $$
declare
  v_made integer;
  v_url text;
  v_secret text;
begin
  v_made := public.process_schedule();
  -- Push delivery is optional; failures here must never undo the alerts above.
  begin
    select decrypted_secret into v_url from vault.decrypted_secrets where name = 'mednest_push_url';
    select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'mednest_cron_secret';
    if v_url is not null and v_secret is not null and exists (
      select 1 from public.notifications where push_sent_at is null and created_at > now() - interval '30 minutes'
    ) then
      perform net.http_post(
        url := v_url,
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
        body := '{}'::jsonb,
        timeout_milliseconds := 20000
      );
    end if;
  exception when others then
    raise warning 'MedNest push hand-off skipped: %', sqlerrm;
  end;
  return v_made;
end $$;

revoke all on function public.tick() from public, anon, authenticated;

do $$
begin
  perform cron.unschedule(jobid) from cron.job where jobname in ('mednest-process-schedule', 'mednest-tick');
  perform cron.schedule('mednest-tick', '* * * * *', 'select public.tick()');
end $$;
