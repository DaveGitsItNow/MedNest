import React, { useState } from 'react';
import { Pressable, View } from 'react-native';

import { confirmSlot, undoSlot, type SlotView } from '@/lib/data';
import { errorText } from '@/lib/supabase';
import { formatClock, slotName } from '@/lib/time';
import { C } from './theme';
import { Badge, Button, Notice, T } from './ui';

const BADGE: Record<SlotView['status'], { kind: 'taken' | 'due' | 'missed' | 'later'; text: string }> = {
  taken: { kind: 'taken', text: 'Done' },
  due: { kind: 'due', text: 'Due now' },
  missed: { kind: 'missed', text: 'Not confirmed' },
  later: { kind: 'later', text: 'Later' },
};

function timeOf(iso: string, tz: string) {
  try {
    return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz });
  } catch {
    return new Date(iso).toLocaleTimeString();
  }
}

/**
 * One dose time with its medicines. `canConfirm` shows the big one-tap button
 * (patient, or a caregiver the patient allowed to manage medicines).
 */
export function SlotCard({
  slot,
  patientId,
  timeZone,
  canConfirm,
  big,
  names,
  onChanged,
}: {
  slot: SlotView;
  patientId: string;
  timeZone: string;
  canConfirm: boolean;
  big?: boolean;
  names?: Record<string, string>;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const b = BADGE[slot.status];
  const border = { taken: C.done, due: C.due, missed: C.missed, later: C.line }[slot.status];
  const label = `${slotName(slot.minutes)} · ${formatClock(slot.minutes)}`;

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onChanged();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const pending = slot.meds.filter((r) => !r.event).length;
  const by = slot.recordedBy && names?.[slot.recordedBy];

  return (
    <View
      style={{
        backgroundColor: C.surface,
        borderWidth: 2,
        borderColor: border,
        borderRadius: 20,
        padding: 16,
        marginBottom: 14,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <T variant="h2" style={{ marginTop: 0, marginBottom: 0, fontSize: big ? 22 : 19 }}>
          {label}
        </T>
        <Badge kind={b.kind} text={b.text} />
      </View>
      <View style={{ marginTop: 8, gap: 2 }}>
        {slot.meds.map(({ med, event }) => (
          <Pressable
            key={med.id}
            disabled={!canConfirm || busy}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: !!event, disabled: !canConfirm }}
            accessibilityLabel={`${med.name}${med.strength ? ' ' + med.strength : ''}, ${event ? 'confirmed' : 'not confirmed'}`}
            onPress={() => run(() => (event ? undoSlot(slot, med.id) : confirmSlot(patientId, slot, med.id)))}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, minHeight: 44 }}
          >
            <View
              style={{
                width: 28,
                height: 28,
                borderRadius: 14,
                borderWidth: 3,
                borderColor: event ? C.done : C.line,
                backgroundColor: event ? C.done : 'transparent',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {event ? <T style={{ color: '#fff', fontWeight: '700', fontSize: 15, lineHeight: 18 }}>✓</T> : null}
            </View>
            <View style={{ flex: 1 }}>
              <T style={{ fontWeight: '700', fontSize: big ? 18 : 17 }}>{med.name}</T>
              {med.strength || med.instructions ? (
                <T variant="small">{[med.strength, med.instructions].filter(Boolean).join(' · ')}</T>
              ) : null}
            </View>
          </Pressable>
        ))}
      </View>

      {slot.status === 'taken' && slot.takenAt ? (
        <T style={{ color: C.done, fontWeight: '700', marginTop: 8 }}>
          ✓ Confirmed at {timeOf(slot.takenAt, timeZone)}
          {by ? ` by ${by}` : ''}
        </T>
      ) : null}

      {canConfirm && pending > 0 ? (
        <Button
          big={big}
          busy={busy}
          title={pending === slot.meds.length ? `I took my ${slotName(slot.minutes).toLowerCase()} medicines` : `Confirm the other ${pending}`}
          onPress={() => run(() => confirmSlot(patientId, slot))}
        />
      ) : null}
      {canConfirm && slot.status === 'taken' ? (
        <Button title="Undo" kind="quiet" busy={busy} onPress={() => run(() => undoSlot(slot))} />
      ) : null}
      {error ? <Notice kind="error">{error}</Notice> : null}
    </View>
  );
}
