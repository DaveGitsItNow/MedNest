import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';

import { BackLink, Button, Card, Chip, ConfirmButton, Field, Loading, Notice, Screen, T } from '@/components/ui';
import { useSession } from '@/lib/session';
import { errorText, supabase } from '@/lib/supabase';
import { formatClock, minutesToTime, needsMeridiem, parseClock, timeToMinutes } from '@/lib/time';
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
  const params = useLocalSearchParams<{ id?: string; patient?: string }>();
  const patientId = params.patient || profile?.id;
  const editing = !!params.id;

  const [loaded, setLoaded] = useState(!editing);
  const [name, setName] = useState('');
  const [strength, setStrength] = useState('');
  const [instructions, setInstructions] = useState('');
  const [times, setTimes] = useState<number[]>([8 * 60]);
  const [custom, setCustom] = useState('');
  const [qty, setQty] = useState('');
  const [perDose, setPerDose] = useState('1');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  async function save() {
    setError(null);
    if (!name.trim()) return setError('Add the medicine’s name.');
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
      const { error: e } = editing
        ? await supabase.from('medications').update(row).eq('id', params.id!)
        : await supabase.from('medications').insert({ ...row, patient_id: patientId });
      if (e) throw e;
      router.back();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    const { error: e } = await supabase.from('medications').update({ active: false }).eq('id', params.id!);
    if (e) setError(errorText(e));
    else router.back();
  }

  if (!profile || !loaded) return <Loading />;
  return (
    <Screen nav={false}>
      <BackLink />
      <T variant="title" accessibilityRole="header">
        {editing ? 'Edit medicine' : 'Add a medicine'}
      </T>
      <Field label="Medicine name" value={name} onChangeText={setName} placeholder="For example, Lisinopril" autoCapitalize="words" />
      <Field label="Strength (optional)" value={strength} onChangeText={setStrength} placeholder="For example, 10 mg · 1 tablet" />
      <Field
        label="Directions (optional)"
        value={instructions}
        onChangeText={setInstructions}
        placeholder="For example, with food"
      />

      <T variant="label" style={{ marginTop: 18 }}>
        When is it taken?
      </T>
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

      <Card style={{ marginTop: 18 }}>
        <T style={{ fontWeight: '700' }}>Refill tracking (optional)</T>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Field label="Amount on hand" value={qty} onChangeText={setQty} keyboardType="numeric" inputMode="decimal" placeholder="30" />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Units per dose" value={perDose} onChangeText={setPerDose} keyboardType="numeric" inputMode="decimal" />
          </View>
        </View>
        <T variant="small" style={{ marginTop: 6 }}>
          Update the amount after each refill. MedNest counts down from there.
        </T>
      </Card>

      {error ? <Notice kind="error">{error}</Notice> : null}
      <Button title={editing ? 'Save changes' : 'Save medicine'} big busy={busy} onPress={save} />
      {editing ? (
        <ConfirmButton title="Remove this medicine" confirmTitle={`Remove ${name || 'it'} for everyone`} onConfirm={remove} />
      ) : null}
      <T variant="small" style={{ marginTop: 12 }}>
        MedNest records what you enter and does not check doses or interactions. Confirm changes with your doctor or pharmacist.
      </T>
    </Screen>
  );
}
