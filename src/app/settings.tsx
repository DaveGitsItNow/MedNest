import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';

import { Button, Card, Chip, ConfirmButton, Field, Header, Loading, Notice, Screen, T, Toggle } from '@/components/ui';
import {
  disableDevicePush,
  enableDeviceNotifications,
  getDeviceNotifyState,
  lastDeviceDelivery,
  sendTestNotification,
  type DeviceDelivery,
  type DeviceNotifyState,
} from '@/lib/notifications';
import { KEY_TEST, setFlag } from '@/components/GetStarted';
import { zoneName } from '@/lib/data';
import { useSession } from '@/lib/session';
import { errorText, supabase } from '@/lib/supabase';

const US_ZONES = [
  { tz: 'America/New_York', label: 'Eastern' },
  { tz: 'America/Chicago', label: 'Central' },
  { tz: 'America/Denver', label: 'Mountain' },
  { tz: 'America/Phoenix', label: 'Arizona' },
  { tz: 'America/Los_Angeles', label: 'Pacific' },
  { tz: 'America/Anchorage', label: 'Alaska' },
  { tz: 'Pacific/Honolulu', label: 'Hawaii' },
];

function deviceTz() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return '';
  }
}

function DeviceNotifications({ userId }: { userId: string }) {
  const [state, setState] = useState<DeviceNotifyState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<DeviceDelivery | null>(null);
  const [testMsg, setTestMsg] = useState<string | null>(null);
  const refresh = React.useCallback(async () => {
    const st = await getDeviceNotifyState();
    setState(st);
    setLast(st.subscriptionId ? await lastDeviceDelivery(st.subscriptionId) : null);
  }, []);
  useEffect(() => {
    refresh();
    // Re-check when the person comes back (they may have changed permission in system settings).
    if (typeof document === 'undefined') return;
    const back = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [refresh]);
  if (Platform.OS !== 'web') {
    return <Notice>Phone notifications arrive with the iPhone app (TestFlight). This build shows alerts inside the app.</Notice>;
  }
  if (!state) return <Loading />;
  let status: string;
  if (!state.supported) status = 'This browser can’t show notifications. Alerts still appear in MedNest’s Alerts tab.';
  else if (state.iosNeedsInstall)
    status = 'On iPhone, add MedNest to your Home Screen first (Share → Add to Home Screen), then open it from there and turn notifications on.';
  else if (state.permission === 'denied') status = 'Notifications are blocked for this site. Allow them in your browser’s site settings, then come back.';
  else if (state.pushReady) status = 'On. This device gets alerts even when MedNest is closed.';
  else if (state.needsRepair) status = 'Needs attention: this device stopped receiving alerts. Tap below to set it up again.';
  else if (state.permission === 'granted' && !state.pushAvailable)
    status = 'On while MedNest is open in a tab. Closed-app alerts aren’t available on this build or browser yet.';
  else if (state.permission === 'granted') status = 'Allowed. Tap below to finish setting up closed-app alerts.';
  else status = 'Off. Turn on to get reminders and family alerts on this device.';
  return (
    <Card>
      <T style={{ fontWeight: '700' }}>Notifications on this device</T>
      <T variant="small">{status}</T>
      {state.pushReady && last ? (
        <T variant="small">
          Last alert to this device:{' '}
          {last.status === 'delivered' ? 'delivered' : last.status === 'retry' ? 'retrying' : 'failed'} ·{' '}
          {new Date(last.updated_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
        </T>
      ) : null}
      {state.pushReady ? (
        <T variant="small">
          “Delivered” means Apple, Google or Mozilla accepted it. Focus, Do Not Disturb or Sleep modes can still keep it off the lock screen.
        </T>
      ) : null}
      {error ? <Notice kind="error">{error}</Notice> : null}
      {testMsg ? <Notice kind="ok">{testMsg}</Notice> : null}
      {state.supported && !state.iosNeedsInstall && state.permission !== 'denied' && !state.pushReady ? (
        <Button
          title={state.needsRepair ? 'Set up notifications again' : 'Turn on notifications'}
          busy={busy}
          onPress={async () => {
            setBusy(true);
            setError(null);
            try {
              await enableDeviceNotifications(userId);
              await refresh();
            } catch (err) {
              setError(errorText(err));
              await refresh();
            } finally {
              setBusy(false);
            }
          }}
        />
      ) : null}
      {state.pushReady ? (
        <Button
          title="Send a test notification"
          kind="secondary"
          busy={busy}
          onPress={async () => {
            setBusy(true);
            setError(null);
            setTestMsg(null);
            try {
              await sendTestNotification();
              setFlag(KEY_TEST);
              setTestMsg('Test queued. It should arrive within about a minute. Lock the phone or switch apps to see it.');
              setTimeout(refresh, 75000);
            } catch (err) {
              setError(errorText(err));
            } finally {
              setBusy(false);
            }
          }}
        />
      ) : null}
      {state.pushReady ? (
        <Button
          title="Turn off on this device"
          kind="quiet"
          onPress={async () => {
            await disableDevicePush();
            await refresh();
          }}
        />
      ) : null}
    </Card>
  );
}

export default function Settings() {
  const { profile, refreshProfile, signOut } = useSession();
  const router = useRouter();
  const [name, setName] = useState(profile?.display_name ?? '');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (profile) setName(profile.display_name);
  }, [profile]);

  if (!profile) return <Loading />;
  const tz = deviceTz();

  async function update(patch: Record<string, unknown>, ok = 'Saved.') {
    setMsg(null);
    const { error } = await supabase.from('profiles').update(patch).eq('id', profile!.id);
    if (error) setMsg({ kind: 'error', text: errorText(error) });
    else {
      setMsg({ kind: 'ok', text: ok });
      await refreshProfile();
    }
  }

  return (
    <Screen>
      <Header title="Settings" />
      {msg ? <Notice kind={msg.kind}>{msg.text}</Notice> : null}

      <T variant="h2">You</T>
      <Field label="First name" value={name} onChangeText={setName} />
      <Button title="Save name" kind="secondary" onPress={() => update({ display_name: name.trim() })} disabled={!name.trim() || name.trim() === profile.display_name} />

      <T variant="label" style={{ marginTop: 16 }}>
        How you use MedNest
      </T>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Chip radio label="I take medicines" on={profile.role === 'patient'} onPress={() => update({ role: 'patient' }, 'Switched. Your home screen is now Today.').then(() => router.replace('/today'))} />
        <Chip radio label="I help a family member" on={profile.role === 'caregiver'} onPress={() => update({ role: 'caregiver' }, 'Switched. Your home screen is now My people.').then(() => router.replace('/people'))} />
      </View>

      <T variant="label" style={{ marginTop: 16 }}>
        Time zone
      </T>
      <T variant="small">
        {profile.role === 'patient'
          ? `Your dose times are in ${zoneName(profile.timezone)}. Family members elsewhere see them labeled with this zone.`
          : `Your time zone: ${zoneName(profile.timezone)}.`}
      </T>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
        {US_ZONES.map((z) => (
          <Chip
            key={z.tz}
            label={z.label}
            on={profile.timezone === z.tz}
            onPress={() => update({ timezone: z.tz }, `Saved. Dose times now use ${zoneName(z.tz)}; each stays at the same clock time.`)}
          />
        ))}
      </View>
      {tz && tz !== profile.timezone && !US_ZONES.some((z) => z.tz === tz) ? (
        <Button title={`Use this device’s time zone (${zoneName(tz)})`} kind="secondary" onPress={() => update({ timezone: tz })} />
      ) : null}
      {tz && tz !== profile.timezone ? (
        <T variant="small">This device is set to {zoneName(tz)}.</T>
      ) : null}

      {profile.role === 'patient' ? (
        <>
          <T variant="h2">Reminders and alerts</T>
          <Toggle
            label="Remind me at each dose time"
            sub="Shows in Alerts, and on this device if notifications are on."
            value={profile.reminders_enabled}
            onChange={(v) => update({ reminders_enabled: v })}
          />
          <T variant="label" style={{ marginTop: 16 }}>
            Alert my family if a dose isn’t confirmed within
          </T>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {[15, 30, 60, 120].map((m) => (
              <Chip radio key={m} label={m === 60 ? '1 hour' : m === 120 ? '2 hours' : `${m} minutes`} on={profile.grace_minutes === m} onPress={() => update({ grace_minutes: m })} />
            ))}
          </View>
          <Button title="See my history" kind="secondary" onPress={() => router.push('/history')} />
        </>
      ) : null}

      <T variant="h2">This device</T>
      <DeviceNotifications userId={profile.id} />

      <T variant="h2">Account</T>
      <Field label="New password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" hint="At least 8 characters." />
      <Button
        title="Change password"
        kind="secondary"
        busy={busy}
        disabled={password.length < 8}
        onPress={async () => {
          setBusy(true);
          const { error } = await supabase.auth.updateUser({ password });
          setBusy(false);
          setPassword('');
          setMsg(error ? { kind: 'error', text: errorText(error) } : { kind: 'ok', text: 'Password changed.' });
        }}
      />
      <Button title="Sign out" kind="secondary" onPress={signOut} />
      <Button title="About this beta" kind="quiet" onPress={() => router.push('/about')} />
      <ConfirmButton
        title="Delete my account"
        confirmTitle="Delete my account and all my data"
        onConfirm={async () => {
          const { error } = await supabase.rpc('delete_my_account');
          if (error) setMsg({ kind: 'error', text: errorText(error) });
          else await signOut();
        }}
      />
      <T variant="small" style={{ marginTop: 8 }}>
        Deleting removes your medicines, history and family links for good. It can’t be undone.
      </T>
    </Screen>
  );
}
