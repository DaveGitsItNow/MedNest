import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';

import { Button, Card, Chip, ConfirmButton, Field, Header, Loading, Notice, Screen, T, Toggle } from '@/components/ui';
import { disableDevicePush, enableDeviceNotifications, getDeviceNotifyState, type DeviceNotifyState } from '@/lib/notifications';
import { useSession } from '@/lib/session';
import { errorText, supabase } from '@/lib/supabase';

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
  useEffect(() => {
    getDeviceNotifyState().then(setState);
  }, []);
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
  else if (state.permission === 'granted' && !state.pushAvailable)
    status = 'On while MedNest is open in a tab. Closed-app alerts aren’t available on this build or browser yet.';
  else if (state.permission === 'granted') status = 'Allowed. Tap below to finish setting up closed-app alerts.';
  else status = 'Off. Turn on to get reminders and family alerts on this device.';
  return (
    <Card>
      <T style={{ fontWeight: '700' }}>Notifications on this device</T>
      <T variant="small">{status}</T>
      {error ? <Notice kind="error">{error}</Notice> : null}
      {state.supported && !state.iosNeedsInstall && state.permission !== 'denied' && !state.pushReady ? (
        <Button
          title="Turn on notifications"
          busy={busy}
          onPress={async () => {
            setBusy(true);
            setError(null);
            try {
              setState(await enableDeviceNotifications(userId));
            } catch (err) {
              setError(errorText(err));
              setState(await getDeviceNotifyState());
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
            setState(await getDeviceNotifyState());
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
        <Chip label="I take medicines" on={profile.role === 'patient'} onPress={() => update({ role: 'patient' }, 'Switched. Your home screen is now Today.').then(() => router.replace('/today'))} />
        <Chip label="I help a family member" on={profile.role === 'caregiver'} onPress={() => update({ role: 'caregiver' }, 'Switched. Your home screen is now My people.').then(() => router.replace('/people'))} />
      </View>

      <T variant="label" style={{ marginTop: 16 }}>
        Time zone
      </T>
      <T variant="small">Dose times use {profile.timezone}.</T>
      {tz && tz !== profile.timezone ? (
        <Button title={`Use this device’s time zone (${tz})`} kind="secondary" onPress={() => update({ timezone: tz })} />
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
              <Chip key={m} label={m === 60 ? '1 hour' : m === 120 ? '2 hours' : `${m} minutes`} on={profile.grace_minutes === m} onPress={() => update({ grace_minutes: m })} />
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
