/**
 * Clamp OG text to at most `max` UTF-16 code units without splitting a
 * leading surrogate from its trailing pair.
 */
export function clampOgText(value: string, max = 200): string {
  if (max <= 0) return '';
  if (value.length <= max) return value;
  const code = value.charCodeAt(max - 1);
  return code >= 0xd800 && code <= 0xdbff
    ? value.slice(0, max - 1)
    : value.slice(0, max);
}
