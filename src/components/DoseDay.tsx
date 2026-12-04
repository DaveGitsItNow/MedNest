import React, { useState } from 'react';
import { Pressable, View } from 'react-native';

import { confirmSlot, undoSlot, unitsText, zoneName, type SlotView } from '@/lib/data';
import { setStudyFlag } from '@/lib/study';
import { errorText } from '@/lib/supabase';
import { formatClock, slotName } from '@/lib/time';
import { C } from './theme';
import { Badge, Button, Notice, T } from './ui';

// Status is always spelled out in words and an icon, never by color alone.
const BADGE: Record<SlotView['status'], { kind: 'taken' | 'due' | 'missed' | 'later'; text: string }> = {
  taken: { kind: 'taken', text: '✓ Done' },
  due: { kind: 'due', text: '● Due now' },
  missed: { kind: 'missed', text: '! Not confirmed' },
  later: { kind: 'later', text: 'Later' },
};

export function timeIn(iso: string, tz: string) {
  try {
    return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz });
  } catch {
    return new Date(iso).toLocaleTimeString();
  }
}

/**
 * One dose time with its medicines. Every time shown is the patient's own time;
 * when the viewer is in another zone it is labeled, e.g. "(Eastern Time)".
 * `canConfirm` shows the one-tap button (the patient, or someone they allowed).
 */
export function SlotCard({
  slot,
  patientId,
  patientTz,
  viewerTz,
  viewerId,
  canConfirm,
  big,
  hero,
  eyebrow,
  onChanged,
}: {
  slot: SlotView;
  patientId: string;
  patientTz: string;
  viewerTz: string;
  viewerId: string;
  canConfirm: boolean;
  big?: boolean;
  /** The single "next dose" card at the top of Today: larger type and a heavier edge. */
  hero?: boolean;
  /** A short line above the time, e.g. "Due now" or "Next · in 2 hr". */
  eyebrow?: string;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const b = BADGE[slot.status];
  const border = { taken: C.done, due: C.due, missed: C.missed, later: C.edge }[slot.status];
  const zone = viewerTz !== patientTz ? ` (${zoneName(patientTz)})` : '';
  const label = `${slotName(slot.minutes)} · ${formatClock(slot.minutes)}`;

  // Study steps: any confirmation counts; one made after the dose was already marked missed is the "late confirmation".
  function flagConfirm() {
    setStudyFlag('confirm');
    if (slot.status === 'missed') setStudyFlag('late_confirm');
  }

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
  const who = (id: string | null, name: string | null) => (id && id === viewerId ? 'you' : name ?? 'someone in the circle');

  return (
    <View
      style={{
        backgroundColor: C.surface,
        borderWidth: hero ? 3 : 2,
        borderColor: hero && slot.status === 'later' ? C.primary : border,
        borderRadius: 20,
        padding: hero ? 20 : 16,
        marginBottom: 14,
      }}
      accessibilityLabel={`${eyebrow ? eyebrow + ': ' : ''}${label}${zone}, ${b.text.replace(/^[✓●!] /, '')}`}
    >
      {eyebrow ? (
        <T style={{ fontSize: 15, fontWeight: '800', letterSpacing: 0.6, textTransform: 'uppercase', color: C.primary, marginBottom: 2 }}>
          {eyebrow}
        </T>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <T
            variant="h2"
            style={{ marginTop: 0, marginBottom: 0, fontSize: hero ? 30 : big ? 24 : 21, lineHeight: hero ? 36 : big ? 30 : 27 }}
          >
            {label}
          </T>
          {zone ? <T variant="small">{zone.trim()}</T> : null}
        </View>
        {hero && slot.status === 'later' ? null : <Badge kind={b.kind} text={b.text} />}
      </View>
      <View style={{ marginTop: 8, gap: 2 }}>
        {slot.meds.map(({ med, event }) => (
          <Pressable
            key={med.id}
            disabled={!canConfirm || busy}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: !!event, disabled: !canConfirm }}
            accessibilityLabel={`${med.name}${med.strength ? ', ' + med.strength : ''}, ${unitsText(med.units_per_dose)}, ${event ? 'confirmed' : 'not confirmed'}`}
            onPress={() =>
              run(async () => {
                if (event) return undoSlot(slot, med.id);
                await confirmSlot(patientId, slot, med.id);
                flagConfirm();
              })
            }
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, minHeight: 48 }}
          >
            <View
              style={{
                width: 30,
                height: 30,
                borderRadius: 15,
                borderWidth: 3,
                borderColor: event ? C.done : C.edge,
                backgroundColor: event ? C.done : 'transparent',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {event ? <T style={{ color: '#fff', fontWeight: '700', fontSize: 15, lineHeight: 18 }}>✓</T> : null}
            </View>
            <View style={{ flex: 1 }}>
              <T style={{ fontWeight: '700', fontSize: hero ? 22 : big ? 20 : 19 }}>{med.name}</T>
              <T variant="small">
                {[med.strength, unitsText(med.units_per_dose), med.instructions].filter(Boolean).join(' · ')}
              </T>
              {event && slot.status !== 'taken' ? (
                <T variant="small" style={{ color: C.done }}>
                  ✓ {timeIn(event.recorded_at, patientTz)}
                  {zone} · {who(event.recorded_by, event.recorded_by_name)}
                </T>
              ) : null}
            </View>
          </Pressable>
        ))}
      </View>

      {slot.status === 'taken' && slot.takenAt ? (
        <T style={{ color: C.done, fontWeight: '700', marginTop: 8 }}>
          ✓ Confirmed at {timeIn(slot.takenAt, patientTz)}
          {zone} by {who(slot.recordedBy, slot.recordedByName)}
        </T>
      ) : null}

      {canConfirm && pending > 0 ? (
        <Button
          big={big || hero}
          busy={busy}
          title={pending === slot.meds.length ? `I took my ${slotName(slot.minutes).toLowerCase()} medicines` : `Confirm the other ${pending}`}
          onPress={() => run(async () => {
            await confirmSlot(patientId, slot);
            flagConfirm();
          })}
        />
      ) : null}
      {canConfirm && slot.status === 'taken' ? (
        <Button title="Undo" kind="quiet" busy={busy} onPress={() => run(() => undoSlot(slot))} />
      ) : null}
      {error ? <Notice kind="error">{error}</Notice> : null}
    </View>
  );
}
