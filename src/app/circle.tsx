import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';

import { C } from '@/components/theme';
import { Button, Card, ConfirmButton, Header, Loading, Notice, Screen, T, Toggle } from '@/components/ui';
import { useMyLinks, type LinkWithPeople } from '@/lib/data';
import { useSession } from '@/lib/session';
import { inviteLink, shareText } from '@/lib/share';
import { inviteeChannel, studyId } from '@/lib/study';
import { errorText, supabase } from '@/lib/supabase';
import type { Invite } from '@/lib/types';

function PendingRequest({ link, onDone }: { link: LinkWithPeople; onDone: () => void }) {
  const [alerts, setAlerts] = useState(true);
  const [manage, setManage] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = link.caregiver?.display_name ?? 'Someone';
  return (
    <Card style={{ borderColor: C.due }}>
      <T style={{ fontWeight: '700' }}>{name} asked to join your family circle</T>
      <T variant="small">
        Only approve people you know. Everyone you approve can see, add and change your medicines. You’ll get an alert for every change,
        and Activity shows who did what. You can remove anyone at any time.
      </T>
      <Toggle label={`Alert ${name} about missed doses`} value={alerts} onChange={setAlerts} />
      <Toggle label={`Let ${name} confirm doses for you`} sub="Their name is shown on anything they confirm. Only you can add or change medicines." value={manage} onChange={setManage} />
      {error ? <Notice kind="error">{error}</Notice> : null}
      <Button
        title={`Approve ${name}`}
        busy={busy}
        onPress={async () => {
          setBusy(true);
          const { error: e } = await supabase.rpc('approve_caregiver', {
            p_caregiver: link.caregiver_id,
            p_receives_alerts: alerts,
            p_can_manage_meds: manage,
          });
          setBusy(false);
          if (e) setError(errorText(e));
          else onDone();
        }}
      />
      <ConfirmButton
        title="Decline"
        confirmTitle={`Decline ${name}`}
        onConfirm={async () => {
          const { error: e } = await supabase.from('care_links').delete().match({ patient_id: link.patient_id, caregiver_id: link.caregiver_id });
          if (e) setError(errorText(e));
          else onDone();
        }}
      />
    </Card>
  );
}

function Member({ link, onDone }: { link: LinkWithPeople; onDone: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const name = link.caregiver?.display_name ?? 'Family member';
  async function setPerms(alerts: boolean, manage: boolean) {
    const { error: e } = await supabase.rpc('set_caregiver_permissions', {
      p_caregiver: link.caregiver_id,
      p_receives_alerts: alerts,
      p_can_manage_meds: manage,
    });
    if (e) setError(errorText(e));
    onDone();
  }
  return (
    <Card>
      <T style={{ fontWeight: '700' }}>{name}</T>
      <T variant="small">Can see, add and change your medicines. You’re alerted about every change.</T>
      <Toggle label="Missed-dose alerts" value={link.receives_alerts} onChange={(v) => setPerms(v, link.can_manage_meds)} />
      <Toggle
        label="Can confirm doses for you"
        sub="Their name is shown on anything they confirm. Only you can add or change medicines."
        value={link.can_manage_meds}
        onChange={(v) => setPerms(link.receives_alerts, v)}
      />
      {error ? <Notice kind="error">{error}</Notice> : null}
      <ConfirmButton
        title={`Remove ${name}`}
        confirmTitle={`Remove ${name} from your circle`}
        onConfirm={async () => {
          const { error: e } = await supabase.from('care_links').delete().match({ patient_id: link.patient_id, caregiver_id: link.caregiver_id });
          if (e) setError(errorText(e));
          onDone();
        }}
      />
    </Card>
  );
}

export default function Circle() {
  const { profile } = useSession();
  const { asPatient, loading, reload } = useMyLinks(profile?.id);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const loadInvites = useCallback(async () => {
    if (!profile) return;
    const { data } = await supabase
      .from('invites')
      .select('*')
      .eq('patient_id', profile.id)
      .is('used_at', null)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false });
    setInvites((data ?? []) as Invite[]);
  }, [profile]);

  useEffect(() => {
    loadInvites();
  }, [loadInvites]);

  async function newInvite() {
    setBusy(true);
    setError(null);
    setInfo(null);
    const { data, error: e } = await supabase.rpc('create_invite');
    setBusy(false);
    if (e) return setError(errorText(e));
    await loadInvites();
    const code = String(data);
    const sid = studyId();
    const how = await shareText(
      sid
        ? `${profile?.display_name} invited you to their MedNest family circle and to try MedNest with them. Open the link, answer 1 minute of questions, create an account, and they'll approve you. Code: ${code}`
        : `${profile?.display_name} invited you to their MedNest family circle. Open the link, create an account, and they'll approve you. Code: ${code}`,
      inviteLink(code, sid ? { channel: inviteeChannel(sid) } : undefined),
    );
    if (how === 'copied') setInfo('Invite link copied. Paste it into a text or email.');
  }

  if (!profile) return <Loading />;
  const pending = asPatient.filter((l) => l.status === 'pending');
  const members = asPatient.filter((l) => l.status === 'active');

  return (
    <Screen>
      <Header title="Family circle" sub="Who can see your medicines, and who hears about missed doses." />
      {loading ? <Loading /> : null}
      {pending.map((l) => (
        <PendingRequest key={l.caregiver_id} link={l} onDone={reload} />
      ))}
      {members.length ? <T variant="h2">In your circle</T> : null}
      {members.map((l) => (
        <Member key={l.caregiver_id} link={l} onDone={reload} />
      ))}
      {!loading && !members.length && !pending.length ? (
        <Notice>No one is in your circle yet. Invite a son, daughter or anyone you trust.</Notice>
      ) : null}

      <T variant="h2">Invite someone</T>
      <Card>
        <T variant="small">
          Each invite works once and expires in 7 days. After they accept, you approve them here before they see anything.
        </T>
        <Button title="Create and share an invite" busy={busy} onPress={newInvite} />
        {info ? <Notice kind="ok">{info}</Notice> : null}
        {error ? <Notice kind="error">{error}</Notice> : null}
      </Card>
      {invites.map((inv) => (
        <Card key={inv.code}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <T style={{ fontWeight: '700', letterSpacing: 2, fontSize: 20 }} accessibilityRole="text">
                {inv.code}
              </T>
              <T variant="small">Open invite · expires {new Date(inv.expires_at).toLocaleDateString()}</T>
            </View>
          </View>
          <Button
            title="Share again"
            kind="secondary"
            onPress={async () => {
              const sid = studyId();
              const how = await shareText(
                `Join my MedNest family circle. Code: ${inv.code}`,
                inviteLink(inv.code, sid ? { channel: inviteeChannel(sid) } : undefined),
              );
              if (how === 'copied') setInfo('Invite link copied.');
            }}
          />
          <Button
            title="Cancel this invite"
            kind="quiet"
            onPress={async () => {
              await supabase.from('invites').delete().eq('code', inv.code);
              loadInvites();
            }}
          />
        </Card>
      ))}
    </Screen>
  );
}
