import { Platform } from 'react-native';

// iPhone-style palette (system grouped background, hairline separators), with
// MedNest blue as the tint. Status colors are darkened for contrast on white.
export const C = {
  page: '#E9EEF8',
  bg: '#F2F2F7',
  surface: '#FFFFFF',
  ink: '#1C1C1E',
  muted: '#5E5E63',
  faint: '#8E8E93',
  line: '#E3E3E8',
  hairline: '#C6C6C8',
  primary: '#163FA0',
  primaryTint: 'rgba(22, 63, 160, 0.10)',
  onPrimary: '#FFFFFF',
  teal: '#0E8C85',
  done: '#1D7F53',
  doneTint: '#E6F4EC',
  due: '#F2B33D',
  dueTint: '#FDF4E2',
  missed: '#B3261E',
  missedTint: '#FBEAE9',
  switchOn: '#34C759',
  love: '#FDF1F4',
  loveLine: '#E8A5B8',
};

// The phone's own system font: San Francisco on iPhone and Mac.
const SYSTEM = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
export const F = {
  head: Platform.select({ web: SYSTEM, default: undefined }),
  body: Platform.select({ web: SYSTEM, default: undefined }),
};

export const MAX_WIDTH = 560;
