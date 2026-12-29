import { describe, expect, it } from 'vitest';
import { canPostBookingMessage, normalizeBookingMessageBody } from '@/lib/booking-messages';

const base = {
  status: 'completed',
  viewerId: 'mentor-1',
  mentorId: 'mentor-1',
  menteeId: 'mentee-1',
  messageCount: 0,
  expertHasPosted: false,
};

describe('normalizeBookingMessageBody', () => {
  it('rejects an empty note and a note over 4,000 characters', () => {
    expect(normalizeBookingMessageBody('   ').ok).toBe(false);
    expect(normalizeBookingMessageBody('x'.repeat(4001)).ok).toBe(false);
  });

  it('trims a note that fits', () => {
    expect(normalizeBookingMessageBody('  Bring the checklist.  ')).toEqual({
      ok: true,
      body: 'Bring the checklist.',
    });
  });
});

describe('canPostBookingMessage', () => {
  it('lets the expert post on a completed booking', () => {
    expect(canPostBookingMessage(base)).toEqual({ ok: true, role: 'mentor' });
  });

  it('hides the booking from a stranger', () => {
    expect(canPostBookingMessage({ ...base, viewerId: 'other' })).toEqual({
      ok: false,
      status: 404,
      message: 'Booking not found',
    });
  });

  it('rejects a note before the session is completed', () => {
    expect(canPostBookingMessage({ ...base, status: 'confirmed' }).ok).toBe(false);
  });

  it('requires the expert to write first', () => {
    expect(
      canPostBookingMessage({ ...base, viewerId: 'mentee-1', expertHasPosted: false }),
    ).toMatchObject({ ok: false, message: 'The expert leaves the first note.' });
  });

  it('lets the buyer reply after the expert has written', () => {
    expect(
      canPostBookingMessage({
        ...base,
        viewerId: 'mentee-1',
        expertHasPosted: true,
        messageCount: 1,
      }),
    ).toEqual({ ok: true, role: 'mentee' });
  });

  it('stops the thread at 30 messages', () => {
    expect(canPostBookingMessage({ ...base, messageCount: 30 }).ok).toBe(false);
  });
});
