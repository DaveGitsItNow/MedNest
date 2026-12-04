import React from 'react';

import { BackLink, Card, Logo, Screen, T } from '@/components/ui';
import { useSession } from '@/lib/session';

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <Card style={{ marginTop: 12 }}>
    <T style={{ fontWeight: '700' }} accessibilityRole="header">
      {title}
    </T>
    {children}
  </Card>
);
const P = ({ children }: { children: React.ReactNode }) => (
  <T variant="small" style={{ marginTop: 4 }}>
    {children}
  </T>
);

/** Plain-language privacy terms for the MedNest test. */
export default function Privacy() {
  const { session } = useSession();
  return (
    <Screen nav={!!session}>
      <BackLink />
      <Logo />
      <T variant="title" style={{ marginTop: 8 }}>
        Your information in this test
      </T>
      <T variant="muted">MedNest is a test version from TruNest. Here is what it keeps, who can see it, and how to remove it.</T>

      <Section title="What MedNest keeps">
        <P>• Your account: first name, email, the role you chose and your time zone.</P>
        <P>• Medicines you choose to add, and when doses were confirmed, undone or missed.</P>
        <P>• Your family circle: who you invited, what each person may do, and every change, with names, so everyone can see who did what.</P>
        <P>• If you turn on notifications, an address your phone gives us so alerts can reach it.</P>
        <P>• Anonymous test measurements: how long adding a medicine took and how well a scan was read, and your survey answers, including an optional ZIP code if you choose to give one. These carry no name, no medicine and no label text. A comment you write may be quoted anonymously in a feasibility presentation.</P>
      </Section>

      <Section title="What it doesn’t keep">
        <P>• Label photos. A photo you scan is read on your own phone and is never uploaded or saved.</P>
        <P>• Your location, contacts or anything else on your phone.</P>
        <P>• Your own medicines. This test uses made-up practice medicines, so nothing about your own health is needed. After a scan you can still choose “Just testing the scan”, and nothing about that medicine is saved.</P>
      </Section>

      <Section title="Who can see your medicines">
        <P>Only you and the family members you approve. You can change what each person may do, or remove them, at any time, and they lose access at once.</P>
        <P>The small TruNest team running this test can reach the database to keep it working and fix problems. Your information isn’t sold, shared with advertisers or used for ads.</P>
        <P>Alerts on your lock screen never show medicine names.</P>
      </Section>

      <Section title="Removing it">
        <P>Settings → Delete my account removes your account, medicines, history and family links straight away. Anyone you’d removed already lost access.</P>
      </Section>

      <Section title="Please keep in mind">
        <P>
          MedNest records what people tap. It isn’t a doctor or a pharmacy, it doesn’t give medical advice or change doses, and “confirmed” means someone
          tapped it, not proof a medicine was taken. Interaction results in this test are simulated examples. Keep following your doctor’s and
          pharmacist’s directions, and ask them before changing anything.
        </P>
      </Section>
      <P>Questions or requests: contact the study team at the address in your invitation.</P>
    </Screen>
  );
}
