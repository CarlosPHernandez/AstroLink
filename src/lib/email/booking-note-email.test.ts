import { afterEach, describe, expect, it, vi } from 'vitest';
import { bookingNoteEmail } from '@/lib/email/booking-note-email';

describe('bookingNoteEmail', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('names the expert and does not include the note', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://astro-link.space');
    const mail = bookingNoteEmail('Sheila');
    expect(mail.subject).toBe('Sheila left you a note');
    expect(mail.html).toContain('https://astro-link.space/dashboard/mentee');
    expect(mail.html).not.toContain('Bring the checklist');
  });

  it('escapes the expert name', () => {
    const mail = bookingNoteEmail('<Sheila>');
    expect(mail.html).toContain('&lt;Sheila&gt;');
    expect(mail.html).not.toContain('<Sheila>');
  });
});
