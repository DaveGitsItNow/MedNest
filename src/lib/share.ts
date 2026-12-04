import { Platform, Share } from 'react-native';

import { BASE_URL } from './supabase';

export function webAppUrl(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') return `${window.location.origin}${BASE_URL}`;
  return process.env.EXPO_PUBLIC_WEB_URL ?? '';
}

/**
 * The link in an invite. When the person inviting is in the study, the link opens the study start page instead, so the
 * person they invite sees the same information, answers the 1-minute questions and joins the study too. The code is kept
 * and filled in after they create an account. `channel` keeps the inviter's recruiting channel (E2E for test accounts).
 */
export function inviteLink(code: string, study?: { channel: string | null }) {
  const c = encodeURIComponent(code);
  if (study) return `${webAppUrl()}/start?${study.channel ? `c=${encodeURIComponent(study.channel)}&` : ''}code=${c}`;
  return `${webAppUrl()}/join?code=${c}`;
}

/** The link a tester passes on so someone else can take part. Keeps the tester's recruiting channel; none for an ordinary tester. */
export function studyLink(channel: string | null) {
  return `${webAppUrl()}/start${channel ? `?c=${encodeURIComponent(channel)}` : ''}`;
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
