import { Platform, Share } from 'react-native';

import { BASE_URL } from './supabase';

export function webAppUrl(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') return `${window.location.origin}${BASE_URL}`;
  return process.env.EXPO_PUBLIC_WEB_URL ?? '';
}

export function inviteLink(code: string) {
  return `${webAppUrl()}/join?code=${encodeURIComponent(code)}`;
}

/** Opens the share sheet, or copies to the clipboard where there isn't one. Returns what happened. */
export async function shareText(message: string, url?: string): Promise<'shared' | 'copied' | 'failed'> {
  const text = url ? `${message}\n${url}` : message;
  try {
    if (Platform.OS === 'web') {
      const nav = typeof navigator !== 'undefined' ? navigator : undefined;
      if (nav?.share) {
        await nav.share({ text: message, url });
        return 'shared';
      }
      if (nav?.clipboard?.writeText) {
        await nav.clipboard.writeText(text);
        return 'copied';
      }
      return 'failed';
    }
    await Share.share({ message: text });
    return 'shared';
  } catch {
    // The person may cancel the share sheet; fall back to copying on web.
    try {
      if (Platform.OS === 'web' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return 'copied';
      }
    } catch {
      /* ignore */
    }
    return 'failed';
  }
}
