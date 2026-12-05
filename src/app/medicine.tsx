import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Image, Platform, View } from 'react-native';

import { C } from '@/components/theme';
import { BackLink, Button, Card, Chip, ConfirmButton, Field, Loading, Notice, Screen, T } from '@/components/ui';
import { useMyLinks } from '@/lib/data';
import { compareToReading, type Field as Read, unclearFields } from '@/lib/label';
import { recordManual, recordScan } from '@/lib/metrics';
import { OWN_MEDICINES_ENABLED, setStudyFlag } from '@/lib/study';
import { useStudy } from '@/lib/useStudy';
import { clearPendingScan, peekPendingScan } from '@/lib/scanSession';
import { useSession } from '@/lib/session';
import { errorText, supabase } from '@/lib/supabase';
import { daysOfSupply, formatClock, minutesToTime, needsMeridiem, parseClock, timeToMinutes } from '@/lib/time';
import type { Medication } from '@/lib/types';

const QUICK = [
  { label: 'Morning 8:00 AM', min: 8 * 60 },
  { label: 'Midday 12:00 PM', min: 12 * 60 },
  { label: 'Evening 6:00 PM', min: 18 * 60 },
  { label: 'Bedtime 9:00 PM', min: 21 * 60 },
];

export default function MedicineForm() {
  const { profile } = useSession();
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; patient?: string; scan?: string }>();
  const opened = useRef(Date.now());
  const study = useStudy();
  const [scan] = useState(() => (params.scan && !params.id ? peekPendingScan() : null));
  const [tested, setTested] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const patientId = params.patient || profile?.id;
  const editing = !!params.id;
  const own = patientId === profile?.id;
  const { asCaregiver, loading: linksLoading } = useMyLinks(profile?.id);
  const link = asCaregiver.find((l) => l.patient_id === patientId && l.status === 'active');
  const allowed = own || !!link;
  const whose = own ? '' : link?.patient?.display_name ?? 'They';

  const [loaded, setLoaded] = useState(!editing);
  const r = scan?.reading;
  const [name, setName] = useState(r?.name.value ?? '');
  const [strength, setStrength] = useState(r?.strength.value ?? '');
  const [instructions, setInstructions] = useState(r?.directions.value ?? '');
  const [times, setTimes] = useState<number[]>(r ? (r.doseTimes.value ?? []).map(timeToMinutes) : [8 * 60]);
  const [custom, setCustom] = useState('');
  const [qty, setQty] = useState(r?.quantity.value != null ? String(r.quantity.value) : '');
  const [perDose, setPerDose] = useState(r ? (r.unitsPerDose.value != null ? String(r.unitsPerDose.value) : '') : '1');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [med, setMed] = useState<Medication | null>(null);
  const [refill, setRefill] = useState('');
  const [refillMsg, setRefillMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!editing) return;
    supabase
      .from('medications')
      .select('*')
      .eq('id', params.id!)
      .maybeSingle()
      .then(({ data, error: e }) => {
        if (e || !data) {
          setError(e ? errorText(e) : 'That medicine was not found.');
        } else {
          const m = data as Medication;
          setMed(m);
          setName(m.name);
          setStrength(m.strength ?? '');
          setInstructions(m.instructions ?? '');
          setTimes(m.dose_times.map(timeToMinutes));
          setQty(m.quantity_on_hand == null ? '' : String(m.quantity_on_hand));
          setPerDose(String(m.units_per_dose ?? 1));
        }
        setLoaded(true);
      });
  }, [editing, params.id]);

  function toggle(min: number) {
    setTimes((xs) => (xs.includes(min) ? xs.filter((x) => x !== min) : [...xs, min].sort((a, b) => a - b)));
  }

  function addCustom() {
    if (needsMeridiem(custom)) return setError(`Add AM or PM, for example ${custom.trim()} PM.`);
    const m = parseClock(custom);
    if (m == null) return setError('Enter a time like 7:30 AM or 7:30 PM.');
    setError(null);
    if (!times.includes(m)) setTimes([...times, m].sort((a, b) => a - b));
    setCustom('');
  }

  function scanResult() {
    return compareToReading(scan!.reading, {
      name,
      strength,
      instructions,
      unitsPerDose: Number(perDose),
      doseTimes: times.map(minutesToTime),
    });
  }

  async function justTesting() {
    if (!scan) return;
    await recordScan(scan.reading, scanResult(), 'test_only', scan.ocrMs, Date.now() - scan.startedAt, scan.source).catch(() => undefined);
    clearPendingScan();
    setTested(true);
  }

  async function save() {
    setError(null);
    if (scan && !reviewed) return setError('Please check the details against your label and tick the box above the button.');
    if (!name.trim()) return setError('Add the medicine’s name.');
    if (perDose.trim() === '') return setError('Enter how many at each dose, for example 1.');
    if (times.length === 0) return setError('Choose at least one time of day.');
    if (times.length > 6) return setError('Choose six times or fewer.');
    const q = qty.trim() === '' ? null : Number(qty);
    if (q != null && (!Number.isFinite(q) || q < 0)) return setError('Amount on hand should be a number, or left blank.');
    const u = Number(perDose || '1');
    if (!Number.isFinite(u) || u <= 0) return setError('Units per dose should be a number like 1 or 2.');
    setBusy(true);
    const row = {
      name: name.trim(),
      strength: strength.trim() || null,
      instructions: instructions.trim() || null,
      dose_times: times.map(minutesToTime),
      quantity_on_hand: q,
      units_per_dose: u,
    };
    try {
      if (editing) {
        // Only save if nobody else changed this medicine since it was opened here; otherwise stop, so one person's
        // change never silently replaces another's.
        let q = supabase.from('medications').update(row).eq('id', params.id!);
        if (med?.updated_at) q = q.eq('updated_at', med.updated_at);
        const { data: done, error: e } = await q.select('id');
        if (e) throw e;
        if (!done?.length) {
          setError('Someone else changed this medicine while you were editing. Go back and open it again to see their change, then make yours.');
          return;
        }
      } else {
        const { error: e } = await supabase.from('medications').insert({ ...row, patient_id: patientId });
        if (e) throw e;
      }
      if (!own) setStudyFlag('family_edit');
      if (scan) {
        await recordScan(scan.reading, scanResult(), 'saved', scan.ocrMs, Date.now() - scan.startedAt, scan.source).catch(() => undefined);
        clearPendingScan();
      } else if (!editing) {
        await recordManual(Date.now() - opened.current).catch(() => undefined);
      }
      if (router.canGoBack()) router.back();
      else router.replace({ pathname: '/medicines', params: own ? {} : { patient: patientId } });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function doRefill() {
    setRefillMsg(null);
    const n = Number(refill);
    if (refill.trim() === '' || !Number.isFinite(n) || n < 0) return setRefillMsg({ kind: 'error', text: 'Enter how many you have now, for example 30.' });
    const { error: e } = await supabase.rpc('record_refill', { p_medication: params.id, p_quantity: n });
    if (e) return setRefillMsg({ kind: 'error', text: errorText(e) });
    setQty(String(n));
    setRefill('');
    // Re-read the row so its "last changed" stamp matches what the refill just wrote (otherwise the next save would look like a clash).
    const { data: fresh } = await supabase.from('medications').select('*').eq('id', params.id!).maybeSingle();
    setMed((m) => (fresh ? (fresh as Medication) : m ? { ...m, quantity_on_hand: n, quantity_set_at: new Date().toISOString() } : m));
    setRefillMsg({ kind: 'ok', text: `Saved. The estimate now counts down from ${n}, starting today.` });
  }

  async function remove() {
    const { error: e } = await supabase.from('medications').update({ active: false }).eq('id', params.id!);
    if (e) setError(errorText(e));
    else router.back();
  }

  if (!profile || !loaded || (!own && linksLoading)) return <Loading />;
  if (!allowed) {
    return (
      <Screen nav={false}>
        <BackLink />
        <Notice>Only the person and the family members they approved can add or change these medicines.</Notice>
      </Screen>
    );
  }
  const said = (f: Read<unknown> | undefined, normal?: string) => {
    if (!f) return normal;
    if (f.status === 'found') return '✓ Read from the label. Check it matches.';
    if (f.status === 'check') return `⚠ Please check: ${f.note ?? 'partly unclear in the photo'}.`;
    return `✎ Not found on the label: ${f.note ? f.note.charAt(0).toLowerCase() + f.note.slice(1) : 'please fill it in'}.`;
  };

  if (tested) {
    return (
      <Screen nav={false}>
        <T variant="title">Thanks, nothing was saved</T>
        <Notice kind="ok">This scan was only used to measure how well MedNest reads labels. No medicine was added.</Notice>
        <Button title="Scan another label" big onPress={() => router.replace({ pathname: '/scan', params: own ? {} : { patient: patientId } })} />
        <Button title="Back to medicines" kind="secondary" onPress={() => router.replace({ pathname: '/medicines', params: own ? {} : { patient: patientId } })} />
      </Screen>
    );
  }

  const left = med
    ? daysOfSupply({ quantity: med.quantity_on_hand, unitsPerDose: med.units_per_dose, dosesPerDay: med.dose_times.length, setAtIso: med.quantity_set_at })
    : null;
  return (
    <Screen nav={false}>
      <BackLink />
      <T variant="title" accessibilityRole="header">
        {editing ? 'Edit medicine' : own ? 'Add a medicine' : `Add a medicine for ${whose}`}
      </T>
      {study && !OWN_MEDICINES_ENABLED && !editing ? (
        <Notice>This test uses made-up practice medicines. Please type a practice name (like the ones on the practice labels), not one of your real medicines.</Notice>
      ) : null}
      {scan ? (
        <Card style={{ marginTop: 12 }}>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Image source={{ uri: scan.thumb }} style={{ width: 96, height: 96, borderRadius: 8, backgroundColor: C.line }} resizeMode="cover" accessibilityLabel="Your label photo" />
            <View style={{ flex: 1 }}>
              <T style={{ fontWeight: '700' }}>Check what was read</T>
              <T variant="small">Read on this phone; the photo isn’t uploaded. Fix anything that’s wrong, then choose below.</T>
            </View>
          </View>
          {scan.reading.asNeeded ? (
            <Notice kind="warn">The label says “as needed”. MedNest only schedules every-day times for now.</Notice>
          ) : null}
          {scan.reading.notDaily ? (
            <Notice kind="warn">This label isn’t an every-day schedule. MedNest only supports every-day times for now.</Notice>
          ) : null}
        </Card>
      ) : null}
      {!own ? (
        <Notice>
          {whose} will get an alert that you changed their medicines, and this change is listed with your name. Check the details with {whose} or
          their pharmacist.
        </Notice>
      ) : null}
      {!scan && !editing && Platform.OS === 'web' ? (
        <Button
          title="Scan the label instead"
          kind="secondary"
          onPress={() => router.replace({ pathname: '/scan', params: own ? {} : { patient: patientId } })}
        />
      ) : null}
      <Field label="Medicine name" value={name} onChangeText={setName} placeholder="For example, Lisinopril" autoCapitalize="words" hint={said(r?.name)} />
      <Field label="Strength (optional)" value={strength} onChangeText={setStrength} placeholder="For example, 10 mg" hint={said(r?.strength)} />
      <Field
        label="How many at each dose"
        value={perDose}
        onChangeText={setPerDose}
        keyboardType="numeric"
        inputMode="decimal"
        hint={said(r?.unitsPerDose, 'For example, 1 tablet or 2 capsules. Shown on every dose.')}
      />
      <Field
        label="Directions (optional)"
        value={instructions}
        onChangeText={setInstructions}
        placeholder="For example, with food"
        hint={said(r?.directions)}
      />

      <T variant="label" style={{ marginTop: 18 }}>
        When is it taken?
      </T>
      {r ? <T variant="small">{said(r.doseTimes)}</T> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {QUICK.map((q) => (
          <Chip key={q.min} label={q.label} on={times.includes(q.min)} onPress={() => toggle(q.min)} />
        ))}
        {times
          .filter((t) => !QUICK.some((q) => q.min === t))
          .map((t) => (
            <Chip key={t} label={`${formatClock(t)} ✕`} on onPress={() => toggle(t)} />
          ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <Field label="Another time" value={custom} onChangeText={setCustom} placeholder="7:30 PM" hint="Include AM or PM." onSubmitEditing={addCustom} />
        </View>
        <Button title="Add time" kind="secondary" onPress={addCustom} />
      </View>
      <T variant="small" style={{ marginTop: 6 }}>
        MedNest’s pilot supports medicines taken every day at set times. Don’t add every-other-day, weekly or as-needed medicines yet.
        {editing ? ' Changes apply from now on; earlier days keep the schedule they had.' : ''}
      </T>

      <Card style={{ marginTop: 18 }}>
        <T style={{ fontWeight: '700' }}>Supply estimate (optional)</T>
        {editing && med?.quantity_on_hand != null ? (
          <>
            <T variant="small">
              {left != null ? `Estimate: about ${left} days left. ` : ''}This is a countdown from the {med.quantity_on_hand} you entered on{' '}
              {new Date(med.quantity_set_at ?? Date.now()).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, assuming every dose
              is taken. Check the bottle for the real count.
            </T>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
              <View style={{ flex: 1 }}>
                <Field label="Count after refill" value={refill} onChangeText={setRefill} keyboardType="numeric" inputMode="decimal" placeholder="30" />
              </View>
              <Button title="I refilled it" kind="secondary" onPress={doRefill} />
            </View>
            {refillMsg ? <Notice kind={refillMsg.kind}>{refillMsg.text}</Notice> : null}
          </>
        ) : (
          <>
            <Field
              label="How many you have now"
              value={qty}
              onChangeText={setQty}
              keyboardType="numeric"
              inputMode="decimal"
              placeholder="30"
              hint={r?.quantity.value != null ? said(r.quantity) : undefined}
            />
            <T variant="small" style={{ marginTop: 6 }}>
              MedNest estimates when you’ll run low by counting down from this number, assuming every dose is taken.
            </T>
          </>
        )}
      </Card>

      {scan ? (
        <Card style={{ marginTop: 18 }}>
          <T style={{ fontWeight: '700' }}>Before you save</T>
          {unclearFields(scan.reading).length ? (
            <Notice kind="warn">
              These were not read clearly from the photo: {unclearFields(scan.reading).join(', ')}. MedNest never guesses, so please check each one.
            </Notice>
          ) : null}
          <T variant="small">MedNest reads labels on your phone and can make mistakes. A wrong medicine name or dose is worse than a slow one.</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
            <Chip
              label="I checked the name, how many at each dose, and the directions against my label"
              on={reviewed}
              onPress={() => setReviewed((v) => !v)}
            />
          </View>
        </Card>
      ) : null}
      {error ? <Notice kind="error">{error}</Notice> : null}
      <Button
        title={editing ? 'Save changes' : scan ? (own ? 'Add to my medicines' : `Add to ${whose}’s medicines`) : 'Save medicine'}
        big
        busy={busy}
        onPress={save}
      />
      {scan ? (
        <>
          <Button title="Just testing the scan: don’t save" kind="secondary" onPress={justTesting} />
          <Button
            title="Try another photo"
            kind="quiet"
            onPress={() => {
              clearPendingScan();
              router.replace({ pathname: '/scan', params: own ? {} : { patient: patientId } });
            }}
          />
        </>
      ) : null}
      {editing ? (
        <>
          <ConfirmButton title="Remove this medicine" confirmTitle={`Remove ${name || 'it'} from today on`} onConfirm={remove} />
          <T variant="small">Removing stops future doses. Past days and confirmations stay in the history.</T>
        </>
      ) : null}
      <T variant="small" style={{ marginTop: 12 }}>
        MedNest records what you enter and does not check doses. An interaction check of the whole list is requested automatically when you save; it runs once a licensed drug database is connected. Confirm changes with your doctor or pharmacist.
      </T>
    </Screen>
  );
}
