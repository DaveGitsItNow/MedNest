import { Platform } from 'react-native';

// iPhone-style palette with stronger contrast than the iOS defaults: secondary
// text is near-black grey (about 9:1 on white), cards and fields have visible
// edges, and the page behind cards is a shade darker so sections stand apart.
export const C = {
  page: '#E9EEF8',
  bg: '#ECECF1',
  surface: '#FFFFFF',
  ink: '#111113',
  muted: '#3F3F45',
  faint: '#5F5F66',
  line: '#D6D6DD',
  edge: '#BDBDC6',
  hairline: '#B4B4BC',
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
