import { Platform } from 'react-native';

export const C = {
  page: '#E9EEF8',
  bg: '#F3F6FC',
  surface: '#FFFFFF',
  ink: '#14213D',
  muted: '#52607A',
  line: '#D3DCEB',
  primary: '#163FA0',
  onPrimary: '#FFFFFF',
  teal: '#0E8C85',
  done: '#1D7F53',
  doneTint: '#E6F4EC',
  due: '#F2B33D',
  dueTint: '#FDF4E2',
  missed: '#B3261E',
  missedTint: '#FBEAE9',
  love: '#FDF1F4',
  loveLine: '#E8A5B8',
};

export const F = {
  head: Platform.select({ web: 'Fredoka, system-ui, sans-serif', default: undefined }),
  body: Platform.select({ web: '"Atkinson Hyperlegible", system-ui, -apple-system, "Segoe UI", sans-serif', default: undefined }),
};

export const MAX_WIDTH = 560;
