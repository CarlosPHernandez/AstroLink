import { describe, expect, it } from 'vitest';
import { offerTimezoneChoices } from '@/lib/expert-offer/timezones';

describe('offerTimezoneChoices', () => {
  it('includes Arizona MST and labeled Mountain Time', () => {
    const choices = offerTimezoneChoices('America/Chicago');
    expect(choices.map((zone) => zone.label)).toContain('Mountain Time (MST/MDT)');
    expect(choices.map((zone) => zone.id)).toContain('America/Phoenix');
  });

  it('keeps a saved timezone that is not in the menu', () => {
    const choices = offerTimezoneChoices('Europe/London');
    expect(choices[0]).toEqual({ id: 'Europe/London', label: 'Europe/London' });
  });
});
