import { usePathname, useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useNotifications } from '@/lib/notifications';
import { useSession } from '@/lib/session';
import { C, F, MAX_WIDTH } from './theme';

export function T({
  children,
  style,
  variant = 'body',
  ...rest
}: {
  children?: React.ReactNode;
  style?: TextStyle | TextStyle[];
  variant?: 'title' | 'h2' | 'body' | 'small' | 'muted' | 'label';
  numberOfLines?: number;
  accessibilityRole?: 'header' | 'text' | 'alert';
}) {
  return (
    <Text style={[s.text, s[variant], style as TextStyle]} {...rest}>
      {children}
    </Text>
  );
}

export function Screen({
  children,
  nav = true,
  scroll = true,
}: {
  children: React.ReactNode;
  nav?: boolean;
  scroll?: boolean;
}) {
  const body = <View style={s.inner}>{children}</View>;
  return (
    <SafeAreaView style={s.screen} edges={['top', 'left', 'right']}>
      <Banner />
      {scroll ? (
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
          {body}
        </ScrollView>
      ) : (
        body
      )}
      {nav ? <BottomNav /> : null}
    </SafeAreaView>
  );
}

export function Logo({ size = 40 }: { size?: number }) {
  return (
    <Image
      source={require('../../assets/mednest-logo.png')}
      style={{ width: size * 3, height: size }}
      resizeMode="contain"
      accessibilityLabel="MedNest"
    />
  );
}

export function Header({ title, sub, right }: { title: string; sub?: string; right?: React.ReactNode }) {
  return (
    <View style={s.header}>
      <View style={{ flex: 1 }}>
        <T variant="title" accessibilityRole="header">
          {title}
        </T>
        {sub ? <T variant="muted">{sub}</T> : null}
      </View>
      {right}
    </View>
  );
}

export function BackLink({ label = 'Back' }: { label?: string }) {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      style={s.back}
    >
      <T style={{ color: C.primary, fontWeight: '700' }}>‹ {label}</T>
    </Pressable>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle | ViewStyle[] }) {
  return <View style={[s.card, style as ViewStyle]}>{children}</View>;
}

export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled,
  busy,
  big,
  style,
  accessibilityLabel,
}: {
  title: string;
  onPress: () => void | Promise<void>;
  kind?: 'primary' | 'secondary' | 'danger' | 'quiet';
  disabled?: boolean;
  busy?: boolean;
  big?: boolean;
  style?: ViewStyle;
  accessibilityLabel?: string;
}) {
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [
        s.btn,
        kind === 'secondary' && s.btnSecondary,
        kind === 'danger' && s.btnDanger,
        kind === 'quiet' && s.btnQuiet,
        big && s.btnBig,
        off && { opacity: 0.55 },
        pressed && { opacity: 0.85 },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={kind === 'primary' ? C.onPrimary : C.primary} />
      ) : (
        <Text
          style={[
            s.btnText,
            (kind === 'secondary' || kind === 'quiet') && { color: C.primary },
            kind === 'danger' && { color: C.missed },
            big && { fontSize: 19 },
          ]}
        >
          {title}
        </Text>
      )}
    </Pressable>
  );
}

export function Field({
  label,
  hint,
  ...props
}: TextInputProps & { label: string; hint?: string }) {
  return (
    <View style={{ marginTop: 14 }}>
      <T variant="label">{label}</T>
      <TextInput
        placeholderTextColor="#8A96AD"
        accessibilityLabel={label}
        {...props}
        style={[s.input, props.style as TextStyle]}
      />
      {hint ? <T variant="small" style={{ marginTop: 4 }}>{hint}</T> : null}
    </View>
  );
}

/** A tappable option. `radio` for pick-one groups (screen readers announce "1 of 5, selected"). */
export function Chip({ label, on, onPress, radio }: { label: string; on: boolean; onPress: () => void; radio?: boolean }) {
  return (
    <Pressable
      accessibilityRole={radio ? 'radio' : 'checkbox'}
      accessibilityState={radio ? { selected: on, checked: on } : { checked: on }}
      onPress={onPress}
      style={[s.chip, on && s.chipOn]}
    >
      <Text style={[s.chipText, on && { color: '#fff' }]}>{label}</Text>
    </Pressable>
  );
}

export function Toggle({
  label,
  sub,
  value,
  onChange,
  disabled,
}: {
  label: string;
  sub?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => onChange(!value)}
      style={[s.toggleRow, disabled && { opacity: 0.55 }]}
    >
      <View style={{ flex: 1 }}>
        <T style={{ fontWeight: '700' }}>{label}</T>
        {sub ? <T variant="small">{sub}</T> : null}
      </View>
      <View style={[s.sw, value && { backgroundColor: C.done }]}>
        <View style={[s.knob, value && { transform: [{ translateX: 20 }] }]} />
      </View>
    </Pressable>
  );
}

export function Badge({ kind, text }: { kind: 'taken' | 'due' | 'missed' | 'later' | 'info'; text: string }) {
  const bg = { taken: C.done, due: C.due, missed: C.missed, later: 'transparent', info: C.primary }[kind];
  const fg = { taken: '#fff', due: C.ink, missed: '#fff', later: C.muted, info: '#fff' }[kind];
  return (
    <View style={[s.badge, { backgroundColor: bg }, kind === 'later' && { borderWidth: 2, borderColor: C.line }]}>
      <Text style={{ color: fg, fontWeight: '700', fontSize: 13 }}>{text}</Text>
    </View>
  );
}

export function Notice({ kind = 'info', children }: { kind?: 'info' | 'warn' | 'error' | 'ok'; children: React.ReactNode }) {
  const border = { info: C.line, warn: C.due, error: C.missed, ok: C.done }[kind];
  const bg = { info: C.surface, warn: C.dueTint, error: C.missedTint, ok: C.doneTint }[kind];
  return (
    <View style={[s.notice, { borderColor: border, backgroundColor: bg }]} accessibilityRole={kind === 'error' ? 'alert' : undefined}>
      {typeof children === 'string' ? <T>{children}</T> : children}
    </View>
  );
}

export function Loading() {
  return (
    <View style={{ padding: 40, alignItems: 'center' }}>
      <ActivityIndicator color={C.primary} size="large" />
    </View>
  );
}

/** Asks for a second tap before a change that reaches the whole family. */
export function ConfirmButton({
  title,
  confirmTitle,
  onConfirm,
  kind = 'danger',
}: {
  title: string;
  confirmTitle: string;
  onConfirm: () => Promise<void> | void;
  kind?: 'danger' | 'secondary';
}) {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  return armed ? (
    <View style={{ gap: 8 }}>
      <Button
        title={confirmTitle}
        kind={kind}
        busy={busy}
        onPress={async () => {
          setBusy(true);
          try {
            await onConfirm();
          } finally {
            setBusy(false);
            setArmed(false);
          }
        }}
      />
      <Button title="Cancel" kind="quiet" onPress={() => setArmed(false)} />
    </View>
  ) : (
    <Button title={title} kind={kind === 'danger' ? 'quiet' : kind} onPress={() => setArmed(true)} />
  );
}

function Banner() {
  const { banner, dismissBanner } = useNotifications();
  const router = useRouter();
  if (!banner) return null;
  return (
    <Pressable
      accessibilityRole="alert"
      onPress={() => {
        dismissBanner();
        router.push('/inbox');
      }}
      style={s.banner}
    >
      <T variant="small" style={{ fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 }}>
        MedNest · now
      </T>
      <T style={{ fontWeight: '700' }}>{banner.title}</T>
      <T variant="small">{banner.body}</T>
    </Pressable>
  );
}

function BottomNav() {
  const { profile } = useSession();
  const { unread } = useNotifications();
  const path = usePathname();
  const router = useRouter();
  if (!profile) return null;
  const tabs =
    profile.role === 'patient'
      ? [
          { href: '/today', label: 'Today' },
          { href: '/medicines', label: 'Medicines' },
          { href: '/circle', label: 'Family' },
          { href: '/inbox', label: unread ? `Alerts (${unread})` : 'Alerts' },
          { href: '/settings', label: 'Settings' },
        ]
      : [
          { href: '/people', label: 'My people' },
          { href: '/inbox', label: unread ? `Alerts (${unread})` : 'Alerts' },
          { href: '/settings', label: 'Settings' },
        ];
  return (
    <SafeAreaView edges={['bottom']} style={s.nav}>
      <View style={s.navInner} accessibilityRole="tablist">
        {tabs.map((t) => {
          const on = path === t.href;
          return (
            <Pressable
              key={t.href}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => router.replace(t.href as never)}
              style={[s.navBtn, on && s.navBtnOn]}
            >
              <Text style={[s.navText, on && { color: C.primary }]} numberOfLines={1}>
                {t.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  text: { color: C.ink, fontFamily: F.body, fontSize: 17, lineHeight: 24 },
  title: { fontFamily: F.head, fontSize: 28, lineHeight: 34, fontWeight: '600' },
  h2: { fontFamily: F.head, fontSize: 20, lineHeight: 26, fontWeight: '600', marginTop: 22, marginBottom: 8 },
  body: {},
  small: { fontSize: 14, lineHeight: 20, color: C.muted },
  muted: { color: C.muted },
  label: { fontWeight: '700', fontSize: 15, marginBottom: 6 },
  screen: { flex: 1, backgroundColor: C.bg },
  scroll: { flexGrow: 1, alignItems: 'center', paddingBottom: 32 },
  inner: { width: '100%', maxWidth: MAX_WIDTH, paddingHorizontal: 16, paddingTop: 12, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', marginTop: 6, marginBottom: 6, gap: 12 },
  back: { paddingVertical: 10, alignSelf: 'flex-start', minHeight: 44 },
  card: { backgroundColor: C.surface, borderWidth: 2, borderColor: C.line, borderRadius: 18, padding: 16, marginBottom: 12 },
  btn: {
    backgroundColor: C.primary,
    borderRadius: 14,
    minHeight: 48,
    paddingHorizontal: 18,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  btnSecondary: { backgroundColor: 'transparent', borderWidth: 2, borderColor: C.primary },
  btnDanger: { backgroundColor: 'transparent', borderWidth: 2, borderColor: C.missed },
  btnQuiet: { backgroundColor: 'transparent', minHeight: 44, marginTop: 4 },
  btnBig: { minHeight: 64, borderRadius: 18 },
  btnText: { color: C.onPrimary, fontWeight: '700', fontSize: 17, fontFamily: F.body, textAlign: 'center' },
  input: {
    backgroundColor: C.surface,
    borderWidth: 2,
    borderColor: C.line,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 17,
    color: C.ink,
    fontFamily: F.body,
    minHeight: 50,
  },
  chip: {
    borderWidth: 2,
    borderColor: C.line,
    backgroundColor: C.surface,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 8,
    minHeight: 44,
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: C.primary, borderColor: C.primary },
  chipText: { fontWeight: '700', color: C.ink, fontSize: 15, fontFamily: F.body },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: C.surface,
    borderWidth: 2,
    borderColor: C.line,
    borderRadius: 14,
    padding: 12,
    marginTop: 8,
    minHeight: 56,
  },
  sw: { width: 52, height: 32, borderRadius: 16, backgroundColor: C.line, padding: 3 },
  knob: { width: 26, height: 26, borderRadius: 13, backgroundColor: '#fff' },
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 2, alignSelf: 'flex-start' },
  notice: { borderWidth: 2, borderRadius: 14, padding: 12, marginVertical: 8 },
  banner: {
    position: 'absolute',
    top: 8,
    left: 10,
    right: 10,
    zIndex: 10,
    maxWidth: MAX_WIDTH,
    alignSelf: 'center',
    backgroundColor: C.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: C.line,
    padding: 14,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  nav: { backgroundColor: C.surface, borderTopWidth: 1, borderTopColor: C.line },
  navInner: { flexDirection: 'row', maxWidth: MAX_WIDTH, width: '100%', alignSelf: 'center' },
  navBtn: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', borderTopWidth: 3, borderTopColor: 'transparent' },
  navBtnOn: { borderTopColor: C.primary },
  navText: { fontWeight: '700', color: C.muted, fontSize: 14, fontFamily: F.body },
});

/** "Updated 8:05 PM" normally; a clear warning when the data may be out of date. */
export function SyncNote({ lastSync, offline, onRetry }: { lastSync: Date | null; offline: boolean; onRetry: () => void }) {
  const at = lastSync ? lastSync.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : null;
  const stale = !!lastSync && Date.now() - lastSync.getTime() > 2 * 60000;
  if (offline || stale) {
    return (
      <Notice kind="warn">
        <T style={{ fontWeight: '700' }}>Can’t reach MedNest right now</T>
        <T variant="small">
          {at ? `Showing information from ${at}. ` : ''}It may be out of date. Changes you make won’t save until the connection is back.
        </T>
        <Button title="Try again" kind="secondary" onPress={onRetry} />
      </Notice>
    );
  }
  return at ? (
    <T variant="small" style={{ textAlign: 'right' }} accessibilityRole="text">
      Updated {at}
    </T>
  ) : null;
}
