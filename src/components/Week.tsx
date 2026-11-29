import React from 'react';
import { View } from 'react-native';

import { buildDay, HISTORY_DAYS, type SlotView } from '@/lib/data';
import { addDays, friendlyDate, type ZonedNow } from '@/lib/time';
import type { DoseEvent, Medication, Profile } from '@/lib/types';
import { C } from './theme';
import { T } from './ui';

export function lastDays(patient: Profile, meds: Medication[], events: DoseEvent[], now: ZonedNow) {
  const out: { date: string; slots: SlotView[] }[] = [];
  for (let i = HISTORY_DAYS - 1; i >= 0; i--) {
    const date = addDays(now.date, -i);
    out.push({ date, slots: buildDay(date, meds, events, patient, now) });
  }
  return out;
}

/** Seven boxes, oldest to today: green all confirmed, amber some, red none. */
export function WeekStrip({ days, today }: { days: { date: string; slots: SlotView[] }[]; today: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 4 }} accessibilityLabel="Last 7 days">
      {days.map(({ date, slots }) => {
        const counted = slots.filter((s) => s.status !== 'later');
        const ok = counted.filter((s) => s.status === 'taken').length;
        const tot = counted.length;
        const bg = tot === 0 ? 'transparent' : ok === tot ? C.done : ok === 0 ? C.missed : C.due;
        const fg = tot === 0 ? C.muted : ok === tot || ok === 0 ? '#fff' : C.ink;
        const label = friendlyDate(date, today);
        return (
          <View key={date} style={{ flex: 1, alignItems: 'center', gap: 4 }} accessibilityLabel={`${label}: ${ok} of ${tot} confirmed`}>
            <T variant="small" style={{ fontSize: 12 }}>
              {date === today ? 'Today' : label.split(',')[0].slice(0, 3)}
            </T>
            <View
              style={{
                width: '100%',
                borderRadius: 8,
                paddingVertical: 6,
                alignItems: 'center',
                backgroundColor: bg,
                borderWidth: 2,
                borderColor: tot === 0 ? C.line : bg,
              }}
            >
              <T style={{ color: fg, fontWeight: '700', fontSize: 12, lineHeight: 16 }}>{tot ? `${ok}/${tot}` : '–'}</T>
            </View>
          </View>
        );
      })}
    </View>
  );
}
