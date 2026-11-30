const clean = (s: string) => s.replace(/[^A-Za-z0-9]/g, '').toUpperCase();

/**
 * The 8-character code from whatever was typed or pasted: the code itself,
 * the code with spaces or dashes, a pasted invite link, or a pasted message
 * containing the code. Applied on submit, never while typing.
 */
export function cleanCode(raw: string) {
  const link = raw.match(/[?&]code=([A-Za-z0-9-]+)/);
  if (link) return clean(link[1]);
  const whole = clean(raw);
  if (whole.length === 8) return whole;
  const words = raw.split(/\s+/).map(clean).filter((w) => w.length === 8);
  return words.length ? words[words.length - 1] : whole;
}
