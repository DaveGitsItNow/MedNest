-- Public settings the app reads at run time (no secrets here).
-- The push sender's public key lives here so the app can subscribe devices
-- without rebuilding; its private key stays in the function's secrets.
create table if not exists public.app_config (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

alter table public.app_config enable row level security;
revoke all on public.app_config from anon, authenticated;
grant select on public.app_config to authenticated;
grant select, insert, update, delete on public.app_config to service_role;

drop policy if exists app_config_select on public.app_config;
create policy app_config_select on public.app_config for select to authenticated
  using (key in ('vapid_public_key'));
