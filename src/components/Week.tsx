import React from 'react';
import { View } from 'react-native';

import type { SlotView } from '@/lib/data';
import { friendlyDate } from '@/lib/time';
import { C } from './theme';
import { T } from './ui';

/** Mon, Tue, … for a yyyy-mm-dd date. (The friendly label says "Yesterday", which cut to "Yes" in a narrow column.) */
function weekdayShort(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
}

/** Seven boxes, oldest to today, each with a count and a symbol so color isn't the only cue. */
export function WeekStrip({ days, today }: { days: { date: string; slots: SlotView[] }[]; today: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 4 }} accessibilityLabel="Last 7 days">
      {days.map(({ date, slots }) => {
        const counted = slots.filter((s) => s.status !== 'later');
        const ok = counted.filter((s) => s.status === 'taken').length;
        const tot = counted.length;
        const bg = tot === 0 ? 'transparent' : ok === tot ? C.done : ok === 0 ? C.missed : C.due;
        const fg = tot === 0 ? C.muted : ok === tot || ok === 0 ? '#fff' : C.ink;
        const mark = tot === 0 ? '' : ok === tot ? '✓ ' : '! ';
        const label = friendlyDate(date, today);
        return (
          <View key={date} style={{ flex: 1, alignItems: 'center', gap: 4 }} accessibilityLabel={`${label}: ${ok} of ${tot} dose times confirmed`}>
            <T variant="small" style={{ fontSize: 13 }}>
              {date === today ? 'Today' : weekdayShort(date)}
            </T>
            <View
              style={{
                width: '100%',
                borderRadius: 8,
                paddingVertical: 6,
                alignItems: 'center',
                backgroundColor: bg,
                borderWidth: 2,
                borderColor: tot === 0 ? C.edge : bg,
              }}
            >
              <T style={{ color: fg, fontWeight: '700', fontSize: 13, lineHeight: 17 }}>{tot ? `${mark}${ok}/${tot}` : '–'}</T>
            </View>
          </View>
        );
      })}
    </View>
  );
}
