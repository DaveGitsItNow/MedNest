import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { useSession } from './session';
import { BASE_URL, supabase, VAPID_PUBLIC_KEY } from './supabase';
import type { AppNotification } from './types';

interface NotificationsState {
  items: AppNotification[];
  unread: number;
  banner: AppNotification | null;
  dismissBanner: () => void;
  markAllRead: () => Promise<void>;
  reload: () => Promise<void>;
}

const Ctx = createContext<NotificationsState>({
  items: [],
  unread: 0,
  banner: null,
  dismissBanner: () => {},
  markAllRead: async () => {},
  reload: async () => {},
});

function showBrowserNotification(n: AppNotification) {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    // Prefer the service worker so the notification survives tab switches.
    navigator.serviceWorker?.getRegistration?.().then((reg) => {
      const opts = { body: n.body, tag: n.id, icon: `${BASE_URL}/icon-192.png` };
      if (reg) reg.showNotification(n.title, opts);
      else new Notification(n.title, opts);
    });
  } catch {
    // Some browsers refuse page-created notifications; the in-app banner still shows.
  }
}

export function NotificationsProvider({ children }: { children: React.ReactNode }) {
  const { session } = useSession();
  const me = session?.user.id;
  const [items, setItems] = useState<AppNotification[]>([]);
  const [banner, setBanner] = useState<AppNotification | null>(null);
  const seen = useRef<Set<string>>(new Set());
  const first = useRef(true);

  const reload = useCallback(async () => {
    if (!me) return;
    const { data } = await supabase
      .from('notifications')
      .select('*')
      .eq('recipient_id', me)
      .order('created_at', { ascending: false })
      .limit(100);
    const list = (data ?? []) as AppNotification[];
    // Anything new since the last load (and recent) becomes a banner.
    if (!first.current) {
      const fresh = list.filter((n) => !seen.current.has(n.id) && Date.now() - Date.parse(n.created_at) < 10 * 60000);
      if (fresh[0]) {
        setBanner(fresh[0]);
        showBrowserNotification(fresh[0]);
      }
    }
    list.forEach((n) => seen.current.add(n.id));
    first.current = false;
    setItems(list);
  }, [me]);

  useEffect(() => {
    first.current = true;
    seen.current = new Set();
    setItems([]);
    if (!me) return;
    reload();
    const ch = supabase
      .channel(`inbox-${me}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${me}` }, () => reload())
      .subscribe();
    const poll = setInterval(reload, 30000);
    return () => {
      clearInterval(poll);
      supabase.removeChannel(ch);
    };
  }, [me, reload]);

  useEffect(() => {
    if (!banner) return;
    const t = setTimeout(() => setBanner(null), 9000);
    return () => clearTimeout(t);
  }, [banner]);

  const markAllRead = useCallback(async () => {
    if (!me) return;
    const unreadIds = items.filter((n) => !n.read_at).map((n) => n.id);
    if (!unreadIds.length) return;
    const now = new Date().toISOString();
    setItems((xs) => xs.map((n) => (n.read_at ? n : { ...n, read_at: now })));
    await supabase.from('notifications').update({ read_at: now }).in('id', unreadIds);
  }, [items, me]);

  const value = useMemo(
    () => ({
      items,
      unread: items.filter((n) => !n.read_at).length,
      banner,
      dismissBanner: () => setBanner(null),
      markAllRead,
      reload,
    }),
    [items, banner, markAllRead, reload],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useNotifications() {
  return useContext(Ctx);
}

// ---------------------------------------------------------------------------
// Device notification setup (web). Two levels:
//  1. Browser notifications while MedNest is open in a tab.
//  2. Web push, which also arrives when MedNest is closed, if the server's
//     push sender is configured and the browser supports it.
// ---------------------------------------------------------------------------
export type DeviceNotifyState = {
  supported: boolean;
  permission: 'granted' | 'denied' | 'default' | 'unsupported';
  pushReady: boolean; // permission granted, the browser has a subscription, and the server has it saved
  needsRepair: boolean; // the browser is subscribed but the server no longer has it (or permission was withdrawn)
  subscriptionId: string | null; // the server's id for this device, when saved
  pushAvailable: boolean; // this build has a push key and the browser supports push
  iosNeedsInstall: boolean; // iPhone Safari only supports web push from the Home Screen
};

let vapidKey: string | null = VAPID_PUBLIC_KEY || null;
/** The push key is published by the server once the push sender is set up. */
async function getVapidKey(): Promise<string | null> {
  if (vapidKey) return vapidKey;
  const { data } = await supabase.from('app_config').select('value').eq('key', 'vapid_public_key').maybeSingle();
  vapidKey = (data as { value?: string } | null)?.value ?? null;
  return vapidKey;
}

function b64ToBytes(b64: string) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export async function getDeviceNotifyState(): Promise<DeviceNotifyState> {
  const none: DeviceNotifyState = {
    supported: false,
    permission: 'unsupported',
    pushReady: false,
    needsRepair: false,
    subscriptionId: null,
    pushAvailable: false,
    iosNeedsInstall: false,
  };
  if (Platform.OS !== 'web' || typeof window === 'undefined') return none;
  const ua = navigator.userAgent || '';
  const isIOS = /iPhone|iPad|iPod/.test(ua);
  const standalone = (window.matchMedia?.('(display-mode: standalone)').matches ?? false) || (navigator as unknown as { standalone?: boolean }).standalone === true;
  const hasNotification = 'Notification' in window;
  const hasPush = 'serviceWorker' in navigator && 'PushManager' in window;
  const permission = hasNotification ? Notification.permission : 'unsupported';
  let subscribed = false;
  let subscriptionId: string | null = null;
  if (hasPush) {
    try {
      const reg = await navigator.serviceWorker.getRegistration(`${BASE_URL}/`);
      const sub = await reg?.pushManager.getSubscription();
      subscribed = !!sub;
      if (sub) {
        // Check the server still has this device; it removes devices the push service rejects.
        const { data } = await supabase.from('push_subscriptions').select('id').eq('endpoint', sub.endpoint).maybeSingle();
        subscriptionId = (data as { id?: string } | null)?.id ?? null;
      }
    } catch {
      subscribed = false;
    }
  }
  const pushReady = subscribed && !!subscriptionId && permission === 'granted';
  return {
    supported: hasNotification,
    permission,
    pushReady,
    needsRepair: subscribed && !pushReady && permission !== 'denied',
    subscriptionId,
    pushAvailable: hasPush && !!(await getVapidKey().catch(() => null)),
    iosNeedsInstall: isIOS && !standalone,
  };
}

export async function enableDeviceNotifications(userId: string): Promise<DeviceNotifyState> {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !('Notification' in window)) {
    return getDeviceNotifyState();
  }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return getDeviceNotifyState();
  if ('serviceWorker' in navigator) {
    const reg = await navigator.serviceWorker.register(`${BASE_URL}/sw.js`, { scope: `${BASE_URL}/` });
    await navigator.serviceWorker.ready;
    const key = await getVapidKey().catch(() => null);
    if (key && 'PushManager' in window) {
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
      }
      const json = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
      if (json.endpoint && json.keys?.p256dh && json.keys?.auth) {
        // Replace any earlier copy of this device's subscription.
        await supabase.from('push_subscriptions').delete().eq('endpoint', json.endpoint);
        const { error } = await supabase.from('push_subscriptions').insert({
          user_id: userId,
          endpoint: json.endpoint,
          p256dh: json.keys.p256dh,
          auth: json.keys.auth,
          user_agent: navigator.userAgent.slice(0, 200),
        });
        if (error) throw error;
      }
    }
  }
  return getDeviceNotifyState();
}

export async function disableDevicePush(): Promise<void> {
  if (Platform.OS !== 'web' || !('serviceWorker' in navigator)) return;
  const reg = await navigator.serviceWorker.getRegistration(`${BASE_URL}/`);
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
    await sub.unsubscribe();
  }
}

export interface DeviceDelivery {
  status: 'delivered' | 'retry' | 'failed';
  updated_at: string;
  last_error: string | null;
}

/** The most recent push outcome for this device, if any. */
export async function lastDeviceDelivery(subscriptionId: string): Promise<DeviceDelivery | null> {
  const { data } = await supabase
    .from('push_deliveries')
    .select('status, updated_at, last_error')
    .eq('subscription_id', subscriptionId)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as DeviceDelivery | null) ?? null;
}

/** Queues a test notification to all of this person's devices (sent within about a minute). */
export async function sendTestNotification(): Promise<void> {
  const { error } = await supabase.rpc('send_test_notification');
  if (error) throw error;
}
