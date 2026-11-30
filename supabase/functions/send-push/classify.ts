// How to treat a push service response. Kept separate so it can be unit tested.
export type Outcome = 'delivered' | 'retry' | 'failed';
export const MAX_ATTEMPTS = 4;

export function classify(statusCode: number | undefined): Outcome {
  if (statusCode !== undefined && statusCode >= 200 && statusCode < 300) return 'delivered';
  // No response at all (network error, timeout), rate limiting or a server error: try again later.
  if (statusCode === undefined || statusCode === 408 || statusCode === 429 || statusCode >= 500) return 'retry';
  // 404/410: the device unsubscribed. 400/401/403/413: the request can never succeed.
  return 'failed';
}

/** Minutes to wait before the next attempt: 2, 4, 8. */
export function backoffMinutes(attempt: number): number {
  return 2 ** Math.max(1, attempt);
}

export interface Summary {
  finished: boolean;
  error: string | null;
}

/** Decide whether a notification is done, given every device's latest outcome. */
export function summarize(outcomes: Outcome[], attempts: number): Summary {
  if (outcomes.length === 0) return { finished: true, error: 'no devices' };
  const delivered = outcomes.filter((o) => o === 'delivered').length;
  const retrying = outcomes.some((o) => o === 'retry');
  if (!retrying) return { finished: true, error: delivered ? null : 'all devices refused' };
  if (attempts >= MAX_ATTEMPTS) return { finished: true, error: delivered ? null : `gave up after ${MAX_ATTEMPTS} tries` };
  return { finished: false, error: null };
}
