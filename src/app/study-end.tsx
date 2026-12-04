import { useRouter } from 'expo-router';
import React, { useState } from 'react';

import { Button, Card, ConfirmButton, Logo, Notice, Screen, T } from '@/components/ui';
import { ShareStudy } from '@/components/ShareStudy';
import { useSession } from '@/lib/session';
import { clearStudy, endStudy, readStudy } from '@/lib/study';
import { errorText, supabase } from '@/lib/supabase';

// The end of the study: keep using MedNest, or delete the account and
// everything in it. Anonymous survey answers aren't linked to the account,
// so they stay either way.
export default function StudyEnd() {
  const router = useRouter();
  const { session, signOut } = useSession();
  const [deleted, setDeleted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const afterDone = !!readStudy()?.flags.after;

  if (deleted) {
    return (
      <Screen nav={false}>
        <Logo />
        <T variant="title" accessibilityRole="header">
          Your account was deleted
        </T>
        <Notice kind="ok">Your medicines, history and family links are gone. Thank you for testing MedNest.</Notice>
      </Screen>
    );
  }

  return (
    <Screen nav={false}>
      <Logo />
      <T variant="title" accessibilityRole="header">
        Thank you for testing MedNest
      </T>
      {!afterDone ? (
        <Notice kind="warn">
          <T style={{ fontWeight: '700' }}>One last thing, if you haven’t yet</T>
          <T variant="small">The 3-minute survey is the most useful part of the study.</T>
          <Button title="Answer the 3-minute survey" kind="secondary" onPress={() => router.push('/survey')} />
        </Notice>
      ) : null}

      <Card>
        <T style={{ fontWeight: '700' }}>Help us reach more families</T>
        <ShareStudy />
      </Card>

      <T variant="h2">What would you like to do now?</T>
      <Card>
        <T style={{ fontWeight: '700' }}>Keep using MedNest</T>
        <T variant="small">Your medicines, schedule and family stay as they are. The study tasks go away.</T>
        <Button
          title="Keep using MedNest"
          big
          onPress={() => {
            endStudy();
            router.replace('/welcome');
          }}
        />
      </Card>

      {session ? (
        <Card>
          <T style={{ fontWeight: '700' }}>Delete my account</T>
          <T variant="small">
            Removes your account, medicines, history and family links for good. It can’t be undone. Your anonymous survey answers stay.
          </T>
          <ConfirmButton
            title="Delete my account"
            confirmTitle="Yes, delete my account and all my data"
            onConfirm={async () => {
              setError(null);
              const { error: e } = await supabase.rpc('delete_my_account');
              if (e) return setError(errorText(e));
              clearStudy();
              await signOut();
              setDeleted(true);
            }}
          />
          {error ? <Notice kind="error">{error}</Notice> : null}
        </Card>
      ) : (
        <Notice>To delete your account, sign in first, then come back to this page from your study tasks.</Notice>
      )}
    </Screen>
  );
}
