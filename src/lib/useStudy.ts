import { useEffect, useRef, useState } from 'react';

import { useSession } from './session';
import { onStudyChange, readStudy, startStudy, type StudyState } from './study';
import { supabase } from './supabase';

/** This phone's study state while the study is on (null for everyone else). */
export function useStudy(): StudyState | null {
  // Starts empty and loads after the first render, so the pre-rendered page and
  // the phone agree (study state lives only in this phone's storage).
  const [s, setS] = useState<StudyState | null>(null);
  useEffect(() => {
    setS(readStudy());
    return onStudyChange(() => setS(readStudy()));
  }, []);
  return s && !s.ended ? s : null;
}

/**
 * Keeps the account and this phone in step: a tester who opened the study link
 * is marked as in the study (for the one after-survey alert), and a tester who
 * signs in on another phone sees their study tasks there too (with a new
 * anonymous ID on that phone).
 */
export function useStudySync() {
  const { profile } = useSession();
  const done = useRef<string | null>(null);
  const joined = useRef<string | null>(null);
  useEffect(() => {
    if (!profile) return;
    const join = () => {
      const s = readStudy();
      if (!s || s.ended || joined.current === profile.id) return;
      joined.current = profile.id;
      supabase.rpc('join_study').then(() => undefined, () => {
        joined.current = null;
      });
    };
    // Also when the study link is opened while already signed in.
    return onStudyChange(join);
  }, [profile]);
  useEffect(() => {
    if (!profile || done.current === profile.id) return;
    done.current = profile.id;
    const study = readStudy();
    if (study && !study.ended) {
      joined.current = profile.id;
      supabase.rpc('join_study').then(() => undefined, () => {
        joined.current = null;
      });
    } else if (!study) {
      supabase
        .from('study_participants')
        .select('after_survey_at')
        .eq('user_id', profile.id)
        .maybeSingle()
        .then(({ data }) => {
          if (data && !data.after_survey_at) startStudy();
        }, () => undefined);
    }
  }, [profile]);
}
