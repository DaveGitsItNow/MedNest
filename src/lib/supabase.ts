import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
export const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';
export const VAPID_PUBLIC_KEY = process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY ?? '';
export const BASE_URL = process.env.EXPO_PUBLIC_BASE_URL ?? '';

export const isConfigured = SUPABASE_URL.startsWith('https://') && SUPABASE_ANON_KEY.length > 20;

export const supabase = createClient(
  isConfigured ? SUPABASE_URL : 'https://not-configured.invalid',
  isConfigured ? SUPABASE_ANON_KEY : 'not-configured',
  {
    auth: {
      storage: Platform.OS === 'web' ? undefined : AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: Platform.OS === 'web',
    },
  },
);

/** Turns database and network errors into a sentence a person can act on. */
export function errorText(err: unknown): string {
  if (!err) return 'Something went wrong. Please try again.';
  const e = err as { message?: string; code?: string };
  const msg = e.message ?? String(err);
  if (/Failed to fetch|Network request failed|NetworkError/i.test(msg)) {
    return 'No connection. Check your internet and try again.';
  }
  if (/Invalid login credentials/i.test(msg)) return 'That email and password don’t match.';
  if (/User already registered/i.test(msg)) return 'An account with that email already exists. Try signing in.';
  if (/row-level security|permission denied/i.test(msg)) return 'You don’t have permission to do that.';
  if (/duplicate key/i.test(msg)) return 'That’s already been recorded.';
  return msg;
}
