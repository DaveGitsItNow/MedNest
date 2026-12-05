-- A practice label picked in the app (drawn as a picture and read by the same reader) is recorded as its own method, so the
-- label-reading accuracy figures can count photos only. Additive and re-runnable.

alter table public.entry_metrics drop constraint if exists entry_metrics_method_check;
alter table public.entry_metrics add constraint entry_metrics_method_check check (method in ('scan', 'scan_picked', 'manual'));
