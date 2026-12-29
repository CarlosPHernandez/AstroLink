import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetSession = vi.hoisted(() => vi.fn());
const mockLoadNoteBooking = vi.hoisted(() => vi.fn());
const mockList = vi.hoisted(() => vi.fn());
const mockMarkRead = vi.hoisted(() => vi.fn());
const mockCount = vi.hoisted(() => vi.fn());
const mockExpertPosted = vi.hoisted(() => vi.fn());
const mockInsert = vi.hoisted(() => vi.fn());
const mockRecipient = vi.hoisted(() => vi.fn());
const mockSendEmail = vi.hoisted(() => vi.fn());

vi.mock('@/lib/session', () => ({
  getSession: () => mockGetSession(),
}));

vi.mock('@/lib/booking-message-store', () => ({
  loadNoteBooking: (...args: unknown[]) => mockLoadNoteBooking(...args),
  listBookingMessages: (...args: unknown[]) => mockList(...args),
  markBookingMessagesRead: (...args: unknown[]) => mockMarkRead(...args),
  countBookingMessages: (...args: unknown[]) => mockCount(...args),
  expertHasPostedNote: (...args: unknown[]) => mockExpertPosted(...args),
  insertBookingMessage: (...args: unknown[]) => mockInsert(...args),
  loadBuyerNoteRecipient: (...args: unknown[]) => mockRecipient(...args),
}));

vi.mock('@/lib/email/resend-client', () => ({
  sendEmail: (...args: unknown[]) => mockSendEmail(...args),
}));

import { GET, POST } from './route';

const booking = {
  id: 'booking-1',
  status: 'completed',
  mentor_id: 'mentor-1',
  mentee_id: 'mentee-1',
};

const context = { params: Promise.resolve({ bookingId: 'booking-1' }) };

describe('/api/session/[bookingId]/messages', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockMarkRead.mockResolvedValue(undefined);
    mockSendEmail.mockResolvedValue({ skipped: true, reason: 'disabled' });
  });

  it('returns 404 for a stranger', async () => {
    mockGetSession.mockResolvedValue({ userId: 'other', role: 'mentee' });
    mockLoadNoteBooking.mockResolvedValue(booking);

    const response = await GET(new Request('http://localhost'), context);
    expect(response.status).toBe(404);
    expect(mockList).not.toHaveBeenCalled();
  });

  it('lets the expert save a note and emails the buyer a link only', async () => {
    mockGetSession.mockResolvedValue({ userId: 'mentor-1', role: 'mentor' });
    mockLoadNoteBooking.mockResolvedValue(booking);
    mockCount.mockResolvedValue(0);
    mockExpertPosted.mockResolvedValue(false);
    mockInsert.mockResolvedValue({
      id: 'msg-1',
      author_user_id: 'mentor-1',
      body: 'Practice the signs we used.',
      created_at: '2026-12-04T00:00:00Z',
    });
    mockRecipient.mockResolvedValue({ email: 'buyer@example.com', expertName: 'Sheila' });

    const response = await POST(
      new Request('http://localhost', {
        method: 'POST',
        body: JSON.stringify({ body: 'Practice the signs we used.' }),
      }),
      context,
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.message.body).toBe('Practice the signs we used.');
    expect(mockSendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'buyer@example.com',
        subject: 'Sheila left you a note',
      }),
    );
    expect(mockSendEmail.mock.calls[0][0].html).not.toContain('Practice the signs');
  });

  it('rejects a buyer reply before the expert writes', async () => {
    mockGetSession.mockResolvedValue({ userId: 'mentee-1', role: 'mentee' });
    mockLoadNoteBooking.mockResolvedValue(booking);
    mockCount.mockResolvedValue(0);
    mockExpertPosted.mockResolvedValue(false);

    const response = await POST(
      new Request('http://localhost', {
        method: 'POST',
        body: JSON.stringify({ body: 'Thank you' }),
      }),
      context,
    );

    expect(response.status).toBe(400);
    expect(mockInsert).not.toHaveBeenCalled();
    expect(mockSendEmail).not.toHaveBeenCalled();
  });
});
