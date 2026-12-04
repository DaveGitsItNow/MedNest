// The optional ZIP code in the before-survey: exactly five digits, or left blank.
// Keeps only digits as the person types, so "97 201" or "97201" both work.
export function zipDigits(text: string): string {
  return text.replace(/\D/g, '').slice(0, 5);
}

/** null = left blank (fine); 'bad' = something was typed that is not five digits. */
export function checkZip(text: string): string | null | 'bad' {
  const d = zipDigits(text);
  if (!d) return null;
  return d.length === 5 ? d : 'bad';
}
