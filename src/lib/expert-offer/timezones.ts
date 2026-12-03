/** Hours menus. Values stay IANA names because booking math uses them. */
export const OFFER_TIMEZONE_OPTIONS = [
  { id: 'America/New_York', label: 'Eastern Time (ET)' },
  { id: 'America/Chicago', label: 'Central Time (CT)' },
  { id: 'America/Denver', label: 'Mountain Time (MST/MDT)' },
  { id: 'America/Phoenix', label: 'Arizona (MST, no daylight saving)' },
  { id: 'America/Los_Angeles', label: 'Pacific Time (PT)' },
  { id: 'America/Anchorage', label: 'Alaska Time' },
  { id: 'Pacific/Honolulu', label: 'Hawaii Time' },
  { id: 'UTC', label: 'UTC' },
] as const;

export type OfferTimezoneId = (typeof OFFER_TIMEZONE_OPTIONS)[number]['id'];

export function offerTimezoneChoices(current: string): { id: string; label: string }[] {
  const known = OFFER_TIMEZONE_OPTIONS.some((zone) => zone.id === current);
  if (known || current.trim() === '') return [...OFFER_TIMEZONE_OPTIONS];
  return [{ id: current, label: current }, ...OFFER_TIMEZONE_OPTIONS];
}
