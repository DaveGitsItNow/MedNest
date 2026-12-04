import type { ExpoConfig } from 'expo/config';

// EXPO_PUBLIC_BASE_URL is set by the web build when the app is hosted under a
// sub-path, such as https://<user>.github.io/mednest
const baseUrl = process.env.EXPO_PUBLIC_BASE_URL || '';

const config: ExpoConfig = {
  name: 'MedNest',
  slug: 'mednest',
  version: '1.23.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  scheme: 'mednest',
  userInterfaceStyle: 'light',
  ios: { bundleIdentifier: 'com.trunest.mednest', supportsTablet: false },
  android: { package: 'com.trunest.mednest' },
  web: { output: 'single', favicon: './assets/favicon.png', name: 'MedNest', shortName: 'MedNest' },
  plugins: ['expo-router'],
  experiments: { typedRoutes: false, ...(baseUrl ? { baseUrl } : {}) },
};

export default config;
