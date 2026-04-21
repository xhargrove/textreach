/**
 * Normalizes a phone string to E.164 when possible.
 * Accepts values that are already E.164, or 10/11-digit US-style input.
 */
export function normalizeToE164(input: string): string | null {
  const trimmed = input.trim();
  if (/^\+[1-9]\d{1,14}$/.test(trimmed)) {
    return trimmed;
  }
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length === 10) {
    return `+1${digits}`;
  }
  if (digits.length === 11 && digits.startsWith("1")) {
    return `+${digits}`;
  }
  return null;
}
