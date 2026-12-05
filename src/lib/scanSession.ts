// Hands a finished label reading from the scan screen to the medicine form,
// in memory only. Nothing here is stored or sent anywhere.
import type { LabelReading } from './label';

export interface ScanResult {
  reading: LabelReading;
  thumb: string; // data URL of a small copy of the photo, for the review screen
  ocrMs: number;
  startedAt: number; // when the person opened the scanner (for time-to-add)
  source?: 'photo' | 'picked'; // a photo of a label, or a practice label picked in the app (recorded separately)
}

let pending: ScanResult | null = null;

export function setPendingScan(s: ScanResult) {
  pending = s;
}

export function peekPendingScan(): ScanResult | null {
  return pending;
}

export function clearPendingScan() {
  pending = null;
}
