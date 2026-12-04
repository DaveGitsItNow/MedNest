import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';

import { C } from '@/components/theme';
import { BackLink, Button, Card, Notice, Screen, T } from '@/components/ui';
import { linesFromTsv, readLabel } from '@/lib/label';
import { readPhoto, warmUpReader } from '@/lib/ocr';
import { setPendingScan } from '@/lib/scanSession';
import { OWN_MEDICINES_ENABLED, setReal } from '@/lib/study';
import { useStudy } from '@/lib/useStudy';

/**
 * Scan it. Confirm it. Done.
 * Take or choose a photo of a medicine or supplement label. It's read on this
 * device; then the medicine form opens with what was read, flagged for checking.
 */
export default function Scan() {
  const router = useRouter();
  const study = useStudy();
  const practiceOnly = !!study && !study.real;
  const params = useLocalSearchParams<{ patient?: string }>();
  const camera = useRef<HTMLInputElement | null>(null);
  const library = useRef<HTMLInputElement | null>(null);
  const opened = useRef(Date.now());
  const [state, setState] = useState<'pick' | 'reading' | 'error'>('pick');
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (Platform.OS === 'web') warmUpReader();
  }, []);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setState('reading');
    setError(null);
    setProgress(0);
    try {
      const { tsv, thumb, ms } = await readPhoto(file, (p, s) => {
        setProgress(p);
        setStatus(s);
      });
      const reading = readLabel(linesFromTsv(tsv));
      if (!reading.text.trim()) {
        setState('error');
        setError('No text could be read from that photo. Try again closer, in good light, with the label filling the frame.');
        return;
      }
      setPendingScan({ reading, thumb, ocrMs: ms, startedAt: opened.current });
      router.replace({ pathname: '/medicine', params: { scan: '1', ...(params.patient ? { patient: params.patient } : {}) } });
    } catch (e) {
      setState('error');
      setError(e instanceof Error ? e.message : 'The label couldn’t be read. Please try again.');
    }
  }

  if (Platform.OS !== 'web') {
    return (
      <Screen nav={false}>
        <BackLink />
        <Notice>Scanning is available in the web app for now.</Notice>
      </Screen>
    );
  }

  const input = (ref: { current: HTMLInputElement | null }, capture: boolean, label: string) =>
    React.createElement('input', {
      ref,
      type: 'file',
      accept: 'image/*',
      ...(capture ? { capture: 'environment' } : {}),
      'aria-label': label,
      'data-testid': capture ? 'scan-camera' : 'scan-library',
      style: { display: 'none' },
      onChange: (e: { target: HTMLInputElement }) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        onFile(f);
      },
    });

  return (
    <Screen nav={false}>
      <BackLink />
      <T variant="title" accessibilityRole="header">
        Scan a label
      </T>
      <T variant="muted">Prescription bottles and supplements both work. You’ll check everything before anything is added.</T>

      {state === 'reading' ? (
        <Card style={{ marginTop: 16 }}>
          <T style={{ fontWeight: '700' }}>Reading the label…</T>
          <View style={{ height: 10, backgroundColor: C.line, borderRadius: 5, marginTop: 10, overflow: 'hidden' }}>
            <View style={{ height: 10, width: `${Math.round(Math.max(0.05, progress) * 100)}%`, backgroundColor: C.primary }} />
          </View>
          <T variant="small" style={{ marginTop: 8 }}>
            {status.includes('load') ? 'Getting the reader ready (first time only)…' : 'Reading on this phone. The photo isn’t uploaded.'}
          </T>
        </Card>
      ) : (
        <>
          <Card style={{ marginTop: 16 }}>
            <T style={{ fontWeight: '700' }}>For a good scan</T>
            <T variant="small">• Good light, no glare.</T>
            <T variant="small">• Fill the photo with the label, and hold steady.</T>
            <T variant="small">• On a round bottle, turn it so the medicine name and directions face you.</T>
          </Card>
          {error ? <Notice kind="error">{error}</Notice> : null}
          {practiceOnly ? (
            <Card>
              <T style={{ fontWeight: '700' }}>Practice medicines for this study</T>
              <T variant="small">
                Open the practice labels on another screen (or print them), then take a photo of one here. Please scan only the practice labels: real medicines are not part of this test.
              </T>
              <Button title="Show practice labels" kind="secondary" onPress={() => router.push('/labels')} />
              {OWN_MEDICINES_ENABLED ? <Button title="I’d like to use my own bottle" kind="quiet" onPress={() => setReal(true)} /> : null}
            </Card>
          ) : null}
          <Button title="Take a photo" big onPress={() => camera.current?.click()} />
          <Button title="Choose a photo" kind="secondary" onPress={() => library.current?.click()} />
          <Button
            title="Type it in instead"
            kind="quiet"
            onPress={() => router.replace({ pathname: '/medicine', params: params.patient ? { patient: params.patient } : {} })}
          />
          {!practiceOnly ? <Button title="No bottle handy? Use practice labels" kind="quiet" onPress={() => router.push('/labels')} /> : null}
          <T variant="small" style={{ marginTop: 12 }}>
            The photo is read on this device and is never uploaded or kept. Only what you confirm is saved, and only if you choose to add it.
          </T>
        </>
      )}
      {input(camera, true, 'Take a photo of the label')}
      {input(library, false, 'Choose a photo of the label')}
    </Screen>
  );
}
