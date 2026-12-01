import React from 'react';
import { Platform, View } from 'react-native';

import { BackLink, Screen, T } from '@/components/ui';
import { PRACTICE_MEDICINES, type PracticeMedicine } from '@/lib/practice';

/** A printable sheet of made-up practice labels, for demos and for testers without bottles to hand. */
function Label({ m, i }: { m: PracticeMedicine; i: number }) {
  const rx = m.kind === 'prescription';
  return (
    <View
      style={{
        width: 330,
        padding: 14,
        borderWidth: 2,
        borderStyle: 'dashed',
        borderColor: '#163FA0',
        backgroundColor: '#FFFFFF',
        alignItems: rx ? 'flex-start' : 'center',
      }}
    >
      <T style={{ fontSize: 11, fontWeight: '700', color: '#163FA0' }}>MEDNEST PRACTICE LABEL · NOT A REAL MEDICINE</T>
      {rx ? (
        <>
          <T style={{ fontSize: 13, color: '#111' }}>Rx# 00012{i} · Practice Pharmacy</T>
          <T style={{ fontSize: 22, fontWeight: '700', color: '#111', marginTop: 6 }}>
            {m.name.toUpperCase()} {m.strength.toUpperCase()} {m.directions.toLowerCase().includes('capsule') ? 'CAPSULE' : 'TABLET'}
          </T>
          <T style={{ fontSize: 17, color: '#111' }}>{m.directions}</T>
          <T style={{ fontSize: 13, color: '#111', marginTop: 4 }}>QTY: {m.count} · REFILLS: 2</T>
        </>
      ) : (
        <>
          <T style={{ fontSize: 13, letterSpacing: 2, color: '#111' }}>PRACTICE NUTRITION</T>
          <T style={{ fontSize: 30, fontWeight: '700', color: '#111' }}>{m.name}</T>
          <T style={{ fontSize: 18, color: '#111' }}>{m.strength}</T>
          <T style={{ fontSize: 15, fontWeight: '700', color: '#111', marginTop: 4 }}>
            {m.count} {m.directions.includes('softgel') ? 'Softgels' : 'Capsules'}
          </T>
          <T style={{ fontSize: 13, color: '#111', marginTop: 4 }}>Suggested use: {m.directions}.</T>
        </>
      )}
    </View>
  );
}

export default function Labels() {
  return (
    <Screen nav={false}>
      {Platform.OS === 'web' ? <BackLink /> : null}
      <T variant="title">Practice labels</T>
      <T variant="muted">
        Print this page, or show it on another screen, and scan any label with MedNest. The names are made up. These are the only medicines the simulated
        interaction check responds to.
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 12, justifyContent: 'center' }}>
        {PRACTICE_MEDICINES.map((m, i) => (
          <Label key={m.name} m={m} i={i} />
        ))}
      </View>
    </Screen>
  );
}
