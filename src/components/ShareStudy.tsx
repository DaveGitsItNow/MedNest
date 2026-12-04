import React, { useState } from 'react';

import { shareText, studyLink } from '@/lib/share';
import { inviteeChannel, studyId } from '@/lib/study';
import { Button, Notice, T } from './ui';

/**
 * Lets a tester pass the test on to anyone they like, whenever they like. The link is the plain study link (with the
 * tester's own recruiting channel, if they came from one), so the new person sees the same information and questions.
 * Nothing is sent from here: the tester chooses who gets it.
 */
export function ShareStudy({ title = 'Share this test with someone' }: { title?: string }) {
  const [info, setInfo] = useState<string | null>(null);
  return (
    <>
      <T variant="small" style={{ marginTop: 12 }}>
        Know someone who helps with a family member’s medicines, or who is helped by one? Send them the test. It takes about 10 minutes and answers are anonymous.
      </T>
      <Button
        title={title}
        kind="secondary"
        onPress={async () => {
          const how = await shareText(
            'I’m helping test MedNest, an app that lets families keep track of medicines together. The test takes about 10 minutes and the answers are anonymous.',
            studyLink(inviteeChannel(studyId())),
          );
          if (how === 'copied') setInfo('Link copied. Paste it into a text or email.');
          else if (how === 'failed') setInfo('Sorry, sharing didn’t work here. You can copy the address of this site and add /start to the end.');
        }}
      />
      {info ? <Notice kind="ok">{info}</Notice> : null}
    </>
  );
}
