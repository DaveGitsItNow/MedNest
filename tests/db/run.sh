#!/usr/bin/env bash
# Usage: tests/db/run.sh  (needs a local Postgres on /tmp:5433)
set -euo pipefail
cd "$(dirname "$0")/../.."
P="psql -h ${PGHOST:-/tmp} -p ${PGPORT:-5433} -U postgres -v ON_ERROR_STOP=1 -q"
$P -d postgres -c "drop database if exists mednest_test" -c "create database mednest_test"
for r in anon authenticated service_role; do $P -d postgres -c "do \$\$ begin if not exists (select 1 from pg_roles where rolname='$r') then execute 'create role $r nologin'; end if; end \$\$" ; done
sed '/^create role/d' tests/db/supabase_stub.sql | $P -d mednest_test
$P -d mednest_test -f supabase/migrations/20261129000001_core.sql
$P -d mednest_test -f supabase/migrations/20261129000001_core.sql   # must be re-runnable
$P -d mednest_test -f supabase/migrations/20261130000003_app_config.sql
$P -d mednest_test -f supabase/migrations/20261130000004_pilot_hardening.sql
$P -d mednest_test -f supabase/migrations/20261130000004_pilot_hardening.sql   # re-runnable
$P -d mednest_test -f supabase/migrations/20261130000005_pilot_feedback.sql
$P -d mednest_test -f supabase/migrations/20261130000005_pilot_feedback.sql
$P -d mednest_test -f supabase/migrations/20261130000006_device_handover.sql
$P -d mednest_test -f supabase/migrations/20261130000006_device_handover.sql
$P -d mednest_test -f supabase/migrations/20261130000007_nest_editing.sql
$P -d mednest_test -f supabase/migrations/20261130000007_nest_editing.sql
$P -d mednest_test -f supabase/migrations/20261130000008_interaction_checks.sql
$P -d mednest_test -f supabase/migrations/20261130000008_interaction_checks.sql
$P -d mednest_test -f supabase/migrations/20261201000009_entry_metrics.sql
$P -d mednest_test -f supabase/migrations/20261201000009_entry_metrics.sql
$P -d mednest_test -f supabase/migrations/20261201000010_survey_measures.sql
$P -d mednest_test -f supabase/migrations/20261201000010_survey_measures.sql
$P -d mednest_test -f supabase/migrations/20261201000011_study_mode.sql
$P -d mednest_test -f supabase/migrations/20261201000011_study_mode.sql
$P -d mednest_test -f supabase/migrations/20261201000012_survey_fred.sql
$P -d mednest_test -f supabase/migrations/20261201000012_survey_fred.sql
$P -d mednest_test -f supabase/migrations/20261202000013_study_dates.sql
$P -d mednest_test -f supabase/migrations/20261202000013_study_dates.sql
$P -d mednest_test -f supabase/migrations/20261203000014_survey_pricing.sql
$P -d mednest_test -f supabase/migrations/20261203000014_survey_pricing.sql
$P -d mednest_test -f supabase/migrations/20261203000015_survey_zip.sql
$P -d mednest_test -f supabase/migrations/20261203000015_survey_zip.sql
$P -d mednest_test -f supabase/migrations/20261203000016_survey_time_alerts.sql
$P -d mednest_test -f supabase/migrations/20261203000016_survey_time_alerts.sql
$P -d mednest_test -f supabase/migrations/20261203000017_survey_tried_with.sql
$P -d mednest_test -f supabase/migrations/20261203000017_survey_tried_with.sql
$P -d mednest_test -f supabase/migrations/20261204000018_survey_top_feature.sql
$P -d mednest_test -f supabase/migrations/20261204000018_survey_top_feature.sql
$P -d mednest_test -f supabase/migrations/20261204000019_entry_metrics_picked.sql
$P -d mednest_test -f supabase/migrations/20261204000019_entry_metrics_picked.sql
$P -d mednest_test -f supabase/migrations/20261204000020_study_close_and_second_alert.sql
$P -d mednest_test -f supabase/migrations/20261207000021_study_closes_8pm.sql
$P -d mednest_test -f supabase/migrations/20261207000022_study_closes_tuesday_123am.sql
$P -d mednest_test -f supabase/migrations/20261208000023_study_closes_tuesday_5pm.sql
$P -d mednest_test -f supabase/migrations/20261208000024_study_closes_tuesday_11pm.sql
$P -d mednest_test -f supabase/migrations/20261204000020_study_close_and_second_alert.sql
$P -d mednest_test -f supabase/migrations/20261207000021_study_closes_8pm.sql
$P -d mednest_test -f supabase/migrations/20261207000022_study_closes_tuesday_123am.sql
$P -d mednest_test -f supabase/migrations/20261208000023_study_closes_tuesday_5pm.sql
$P -d mednest_test -f supabase/migrations/20261208000024_study_closes_tuesday_11pm.sql
$P -d mednest_test -f tests/db/rls_test.sql
echo "ALL DATABASE TESTS PASSED"
