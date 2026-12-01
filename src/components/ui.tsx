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
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useNotifications } from '@/lib/notifications';
import { useSession } from '@/lib/session';
import { useStudy } from '@/lib/useStudy';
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
  const body = (
    <View style={s.inner}>
      {children}
      <FeedbackLink />
    </View>
  );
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
      accessibilityLabel={`‹ ${label}`}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Ionicons name="chevron-back" size={26} color={C.primary} style={{ marginLeft: -6 }} />
        <T style={{ color: C.primary }}>{label}</T>
      </View>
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
            kind === 'quiet' && { fontWeight: '400' },
            kind === 'danger' && { color: C.missed },
            big && { fontSize: 20 },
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
        placeholderTextColor={C.faint}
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
      accessibilityLabel={label}
      accessibilityState={radio ? { selected: on, checked: on } : { checked: on }}
      onPress={onPress}
      style={[s.chip, on && s.chipOn]}
    >
      <Text style={[s.chipText, on && { color: '#fff' }]}>
        {on && !radio ? '✓ ' : ''}
        {label}
      </Text>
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
      accessibilityLabel={sub ? `${label}. ${sub}` : label}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => onChange(!value)}
      style={[s.toggleRow, disabled && { opacity: 0.55 }]}
    >
      <View style={{ flex: 1 }}>
        <T style={{ fontWeight: '700' }}>{label}</T>
        {sub ? <T variant="small">{sub}</T> : null}
      </View>
      <View style={[s.sw, value && { backgroundColor: C.switchOn }]}>
        <View style={[s.knob, value && { transform: [{ translateX: 20 }] }]} />
      </View>
    </Pressable>
  );
}

export function Badge({ kind, text }: { kind: 'taken' | 'due' | 'missed' | 'later' | 'info'; text: string }) {
  const bg = { taken: C.done, due: C.due, missed: C.missed, later: 'transparent', info: C.primary }[kind];
  const fg = { taken: '#fff', due: C.ink, missed: '#fff', later: C.muted, info: '#fff' }[kind];
  return (
    <View style={[s.badge, { backgroundColor: bg }, kind === 'later' && { borderWidth: 2, borderColor: C.edge }]}>
      <Text style={{ color: fg, fontWeight: '700', fontSize: 15 }}>{text}</Text>
    </View>
  );
}

export function Notice({ kind = 'info', children }: { kind?: 'info' | 'warn' | 'error' | 'ok'; children: React.ReactNode }) {
  const border = { info: C.primary, warn: C.due, error: C.missed, ok: C.done }[kind];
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

const NO_FEEDBACK_LINK = ['/feedback', '/start', '/survey', '/study-end'];

/** During the study only: a way to send a note about the screen you're on. */
function FeedbackLink() {
  const study = useStudy();
  const path = usePathname();
  const router = useRouter();
  if (!study || NO_FEEDBACK_LINK.includes(path)) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Send feedback about this screen"
      onPress={() => router.push({ pathname: '/feedback', params: { from: path } })}
      style={s.feedback}
    >
      <Ionicons name="chatbubble-ellipses-outline" size={22} color={C.primary} />
      <T style={{ color: C.primary, fontWeight: '600' }}>Send feedback about this screen</T>
    </Pressable>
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
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <View style={{ width: 20, height: 20, borderRadius: 5, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="medkit" size={12} color="#fff" />
        </View>
        <T variant="small" style={{ fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.3 }}>
          MedNest · now
        </T>
      </View>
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
  type Tab = { href: string; label: string; icon: string; badge?: number };
  const alerts: Tab = { href: '/inbox', label: 'Alerts', icon: 'notifications', badge: unread };
  const tabs: Tab[] =
    profile.role === 'patient'
      ? [
          { href: '/today', label: 'Today', icon: 'today' },
          { href: '/medicines', label: 'Medicines', icon: 'medkit' },
          { href: '/circle', label: 'Family', icon: 'people' },
          alerts,
          { href: '/settings', label: 'Settings', icon: 'settings' },
        ]
      : [{ href: '/people', label: 'My people', icon: 'people' }, alerts, { href: '/settings', label: 'Settings', icon: 'settings' }];
  return (
    <SafeAreaView edges={['bottom']} style={s.nav}>
      <View style={s.navInner} accessibilityRole="tablist">
        {tabs.map((t) => {
          const on = path === t.href;
          return (
            <Pressable
              key={t.href}
              accessibilityRole="tab"
              accessibilityLabel={t.badge ? `${t.label} (${t.badge})` : t.label}
              accessibilityState={{ selected: on }}
              onPress={() => router.replace(t.href as never)}
              style={s.navBtn}
            >
              <View>
                <Ionicons
                  name={(on ? t.icon : `${t.icon}-outline`) as keyof typeof Ionicons.glyphMap}
                  size={26}
                  color={on ? C.primary : C.faint}
                />
                {t.badge ? (
                  <View style={s.navBadge}>
                    <Text style={s.navBadgeText}>{t.badge > 9 ? '9+' : t.badge}</Text>
                  </View>
                ) : null}
              </View>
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
  text: { color: C.ink, fontFamily: F.body, fontSize: 19, lineHeight: 26, letterSpacing: -0.2 },
  title: { fontFamily: F.head, fontSize: 34, lineHeight: 41, fontWeight: '700', letterSpacing: 0.2 },
  h2: { fontFamily: F.head, fontSize: 23, lineHeight: 29, fontWeight: '700', marginTop: 26, marginBottom: 10, color: C.ink },
  body: {},
  small: { fontSize: 17, lineHeight: 23, color: C.muted, letterSpacing: -0.1 },
  muted: { color: C.muted },
  label: { fontWeight: '700', fontSize: 17, marginBottom: 6, color: C.ink },
  screen: { flex: 1, backgroundColor: C.bg },
  scroll: { flexGrow: 1, alignItems: 'center', paddingBottom: 32 },
  inner: { width: '100%', maxWidth: MAX_WIDTH, paddingHorizontal: 16, paddingTop: 8, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', marginTop: 4, marginBottom: 6, gap: 12 },
  back: { paddingVertical: 8, alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  card: { backgroundColor: C.surface, borderRadius: 14, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: C.edge },
  btn: {
    backgroundColor: C.primary,
    borderRadius: 12,
    minHeight: 54,
    paddingHorizontal: 18,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  btnSecondary: { backgroundColor: C.primaryTint, borderWidth: 1.5, borderColor: C.primary },
  btnDanger: { backgroundColor: C.missedTint, borderWidth: 1.5, borderColor: C.missed },
  btnQuiet: { backgroundColor: 'transparent', minHeight: 44, marginTop: 4 },
  btnBig: { minHeight: 62, borderRadius: 14 },
  btnText: { color: C.onPrimary, fontWeight: '600', fontSize: 19, fontFamily: F.body, textAlign: 'center' },
  input: {
    backgroundColor: C.surface,
    borderWidth: 1.5,
    borderColor: C.edge,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 19,
    color: C.ink,
    fontFamily: F.body,
    minHeight: 54,
  },
  chip: {
    borderWidth: 1.5,
    borderColor: C.edge,
    backgroundColor: C.surface,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 44,
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: C.primary, borderColor: C.primary },
  chipText: { fontWeight: '600', color: C.ink, fontSize: 17, fontFamily: F.body },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: C.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.edge,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 8,
    minHeight: 56,
  },
  sw: { width: 51, height: 31, borderRadius: 16, backgroundColor: '#C4C4CC', padding: 2 },
  knob: {
    width: 27,
    height: 27,
    borderRadius: 14,
    backgroundColor: '#fff',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 2 },
  },
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 2, alignSelf: 'flex-start' },
  notice: { borderWidth: 1, borderLeftWidth: 5, borderRadius: 12, padding: 12, marginVertical: 8 },
  banner: {
    position: 'absolute',
    top: 8,
    left: 8,
    right: 8,
    zIndex: 10,
    maxWidth: MAX_WIDTH,
    alignSelf: 'center',
    backgroundColor: 'rgba(250, 250, 252, 0.97)',
    borderRadius: 20,
    padding: 14,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  nav: { backgroundColor: 'rgba(249, 249, 249, 0.96)', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.hairline },
  navInner: { flexDirection: 'row', maxWidth: MAX_WIDTH, width: '100%', alignSelf: 'center', paddingTop: 6 },
  navBtn: { flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center', gap: 2 },
  navText: { fontWeight: '600', color: C.faint, fontSize: 12, fontFamily: F.body },
  navBadge: {
    position: 'absolute',
    top: -4,
    right: -10,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#FF3B30',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  navBadgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  feedback: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 24,
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: C.primary,
  },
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
