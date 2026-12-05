import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { C } from './theme';
import { T } from './ui';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];

/** A section heading with a small icon in front. The icon is decoration only. */
export function Head({ icon, color, children }: { icon: IconName; color: string; children: string }) {
  return (
    <View style={v.head}>
      <View aria-hidden>
        <Ionicons name={icon} size={28} color={color} />
      </View>
      <T variant="h2" style={{ marginTop: 0, flex: 1 }}>
        {children}
      </T>
    </View>
  );
}

/**
 * One line of a section: an icon (in a tinted circle for the steps), the words, and an optional time chip.
 * With `onPress` the whole line is a link: its words are underlined and an arrow shows at the end.
 */
export function Row({
  icon,
  color = C.muted,
  circle,
  chip,
  onPress,
  children,
}: {
  icon: IconName;
  color?: string;
  circle?: boolean;
  chip?: string;
  onPress?: () => void;
  children: React.ReactNode;
}) {
  const line = (
    <View style={v.row}>
      <View style={circle ? v.circle : v.plain} aria-hidden>
        <Ionicons name={icon} size={circle ? 22 : 26} color={color} />
      </View>
      <T style={onPress ? { flex: 1, color: C.primary, fontWeight: '700', textDecorationLine: 'underline' } : { flex: 1 }}>{children}</T>
      {chip ? (
        <View style={v.chip} aria-hidden>
          <Text style={v.chipText}>{chip}</Text>
        </View>
      ) : null}
      {onPress ? (
        <View aria-hidden>
          <Ionicons name="chevron-forward" size={22} color={C.faint} />
        </View>
      ) : null}
    </View>
  );
  return onPress ? (
    <Pressable accessibilityRole="link" onPress={onPress}>
      {line}
    </Pressable>
  ) : (
    line
  );
}

const v = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.line },
  plain: { width: 34, alignItems: 'center' },
  circle: { width: 38, height: 38, borderRadius: 19, backgroundColor: C.primaryTint, alignItems: 'center', justifyContent: 'center' },
  chip: { backgroundColor: C.bg, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 3 },
  chipText: { color: C.muted, fontSize: 15, fontWeight: '700' },
});
