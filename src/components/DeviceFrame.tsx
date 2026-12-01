import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Platform, Pressable, Text, View, useWindowDimensions } from 'react-native';

import { C, F } from './theme';

const W = 393; // iPhone 15/16 screen in points
const H = 852;
const BEZEL = 12;

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(t);
  }, []);
  return now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M$/, '');
}

function readOptOut() {
  try {
    return typeof window !== 'undefined' && (window.localStorage.getItem('mednest-frame') === 'off' || /[?&]frame=off\b/.test(window.location.search));
  } catch {
    return false;
  }
}

/**
 * On a computer's wide screen, show MedNest inside an iPhone outline (for demos
 * and for testers on a laptop). Phones, narrow windows and anyone who turns it
 * off get the app full-width as usual.
 */
export function DeviceFrame({ children }: { children: React.ReactNode }) {
  const { width, height } = useWindowDimensions();
  const [off, setOff] = useState(readOptOut);
  const clock = useClock();
  // The printable practice-label sheet is shown full-page so it prints cleanly.
  const printable = typeof window !== 'undefined' && /\/labels\/?$/.test(window.location.pathname);
  const framed = Platform.OS === 'web' && !off && !printable && width >= 900 && height >= 640;
  useEffect(() => {
    if (!framed || typeof document === 'undefined') return;
    const style = document.createElement('style');
    style.textContent = '* { scrollbar-width: none; } *::-webkit-scrollbar { display: none; }';
    document.head.appendChild(style);
    return () => style.remove();
  }, [framed]);
  if (!framed) return <>{children}</>;

  const scale = Math.min(1, (height - 40) / (H + BEZEL * 2));
  const toggle = () => {
    try {
      window.localStorage.setItem('mednest-frame', 'off');
    } catch {
      // private mode: still turn it off for this visit
    }
    setOff(true);
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#DCE3EF', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 56, overflow: 'hidden' }}>
      <View
        style={{
          width: W + BEZEL * 2,
          height: H + BEZEL * 2,
          borderRadius: 68,
          backgroundColor: '#0B0B0F',
          padding: BEZEL,
          transform: [{ scale }],
          shadowColor: '#14213D',
          shadowOpacity: 0.35,
          shadowRadius: 40,
          shadowOffset: { width: 0, height: 24 },
        }}
        accessibilityLabel="MedNest shown in an iPhone frame"
      >
        <View style={{ flex: 1, borderRadius: 56, overflow: 'hidden', backgroundColor: C.bg }}>
          <View style={{ height: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 34, paddingTop: 6 }}>
            <Text style={{ fontFamily: F.body, fontSize: 17, fontWeight: '600', color: C.ink }}>{clock}</Text>
            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
              <Ionicons name="cellular" size={16} color={C.ink} />
              <Ionicons name="wifi" size={17} color={C.ink} />
              <Ionicons name="battery-full" size={24} color={C.ink} />
            </View>
          </View>
          <View style={{ flex: 1 }}>{children}</View>
          <View style={{ height: 22, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 134, height: 5, borderRadius: 3, backgroundColor: C.ink }} />
          </View>
        </View>
        <View
          style={{ position: 'absolute', top: BEZEL + 11, left: (W + BEZEL * 2) / 2 - 62, width: 124, height: 36, borderRadius: 20, backgroundColor: '#000' }}
        />
      </View>
      {width >= 1100 ? (
        <View style={{ width: 300, gap: 10 }}>
          <Text style={{ fontFamily: F.head, fontSize: 28, fontWeight: '700', color: C.ink }}>MedNest on iPhone</Text>
          <Text style={{ fontFamily: F.body, fontSize: 16, lineHeight: 22, color: C.muted }}>
            This is the same app your family uses on their phones. On an iPhone, open this page in Safari, tap Share, then Add to Home Screen, so it
            opens full-screen with notifications.
          </Text>
          <Pressable onPress={toggle} accessibilityRole="button" style={{ paddingVertical: 8 }}>
            <Text style={{ fontFamily: F.body, fontSize: 16, fontWeight: '600', color: C.primary }}>Show without the iPhone frame</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}
