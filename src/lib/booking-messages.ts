export const BOOKING_MESSAGE_MAX_CHARS = 4000;
export const BOOKING_MESSAGE_MAX_COUNT = 30;

export function normalizeBookingMessageBody(
  raw: string,
): { ok: true; body: string } | { ok: false; message: string } {
  const body = raw.trim();
  if (!body) {
    return { ok: false, message: 'Write a note before saving.' };
  }
  if (body.length > BOOKING_MESSAGE_MAX_CHARS) {
    return { ok: false, message: 'Keep the note to 4,000 characters.' };
  }
  return { ok: true, body };
}

export function canPostBookingMessage(params: {
  status: string;
  viewerId: string;
  mentorId: string;
  menteeId: string;
  messageCount: number;
  expertHasPosted: boolean;
}):
  | { ok: true; role: 'mentor' | 'mentee' }
  | { ok: false; status: 404 | 400; message: string } {
  const isMentor = params.viewerId === params.mentorId;
  const isMentee = params.viewerId === params.menteeId;
  if (!isMentor && !isMentee) {
    return { ok: false, status: 404, message: 'Booking not found' };
  }
  if (params.status !== 'completed') {
    return { ok: false, status: 400, message: 'Notes open after the session is completed.' };
  }
  if (isMentee && !params.expertHasPosted) {
    return { ok: false, status: 400, message: 'The expert leaves the first note.' };
  }
  if (params.messageCount >= BOOKING_MESSAGE_MAX_COUNT) {
    return { ok: false, status: 400, message: 'This note thread is full.' };
  }
  return { ok: true, role: isMentor ? 'mentor' : 'mentee' };
}
