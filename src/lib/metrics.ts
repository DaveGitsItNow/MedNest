// Anonymous measurements for the testing round (see migration entry_metrics).
// Never includes names, label text or photos.
import type { compareToReading, LabelReading } from './label';
import { deviceKind } from './ocr';
import { setStudyFlag, studyId } from './study';
import { supabase } from './supabase';

type Compare = ReturnType<typeof compareToReading>;

export async function recordScan(r: LabelReading, result: Compare, outcome: 'saved' | 'test_only', ocrMs: number, totalMs: number, source: 'photo' | 'picked' = 'photo') {
  setStudyFlag('scan');
  const sid = studyId();
  await supabase.from('entry_metrics').insert({
    ...(sid ? { study_id: sid } : {}),
    method: source === 'picked' ? 'scan_picked' : 'scan',
    outcome,
    kind: r.kind,
    device: deviceKind(),
    ocr_ms: Math.min(600000, ocrMs),
    total_ms: Math.min(7200000, totalMs),
    confidence: Math.max(0, Math.min(100, r.confidence)),
    name_read: r.name.status,
    name_result: result.name,
    strength_read: r.strength.status,
    strength_result: result.strength,
    directions_read: r.directions.status,
    directions_result: result.directions,
    units_read: r.unitsPerDose.status,
    units_result: result.units,
    times_read: r.doseTimes.status,
    times_result: result.times,
  });
}

export async function recordManual(totalMs: number) {
  setStudyFlag('typed');
  const sid = studyId();
  await supabase
    .from('entry_metrics')
    .insert({ ...(sid ? { study_id: sid } : {}), method: 'manual', outcome: 'saved', device: deviceKind(), total_ms: Math.min(7200000, totalMs) });
}
