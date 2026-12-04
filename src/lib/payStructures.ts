// "Only if it is free" cannot be combined with a way of paying, so choosing it clears the others
// and choosing another way of paying clears it. Pure, so it can be unit tested in Node.
export function togglePayStructure(current: string[], value: string): string[] {
  if (current.includes(value)) return current.filter((x) => x !== value);
  if (value === 'free_only') return ['free_only'];
  return [...current.filter((x) => x !== 'free_only'), value];
}
