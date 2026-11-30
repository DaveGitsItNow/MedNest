import { Platform } from 'react-native';

import { BASE_URL, supabase } from './supabase';

/**
 * Stops this device receiving the signed-in account's alerts. Called before
 * signing out, so the next person to use the device doesn't see them.
 * The browser keeps its push subscription; whoever turns notifications on
 * next takes it over.
 */
export async function forgetThisDevice(): Promise<void> {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration(`${BASE_URL}/`);
    const sub = await reg?.pushManager.getSubscription();
    if (sub) await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
  } catch {
    // Signing out must never fail because of this.
  }
}
