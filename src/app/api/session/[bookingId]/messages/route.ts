import { NextResponse } from 'next/server';

import { bookingNoteEmail } from '@/lib/email/booking-note-email';
import { sendEmail } from '@/lib/email/resend-client';
import {
  expertHasPostedNote,
  insertBookingMessage,
  listBookingMessages,
  loadBuyerNoteRecipient,
  loadNoteBooking,
  markBookingMessagesRead,
  countBookingMessages,
  type BookingMessageRow,
} from '@/lib/booking-message-store';
import { canPostBookingMessage, normalizeBookingMessageBody } from '@/lib/booking-messages';
import { getSession } from '@/lib/session';

type RouteContext = {
  params: Promise<{ bookingId: string }>;
};

function authorRole(row: BookingMessageRow, mentorId: string): 'mentor' | 'mentee' {
  return row.author_user_id === mentorId ? 'mentor' : 'mentee';
}

function toClientMessage(row: BookingMessageRow, mentorId: string, viewerId: string) {
  return {
    id: row.id,
    body: row.body,
    createdAt: row.created_at,
    authorRole: authorRole(row, mentorId),
    mine: row.author_user_id === viewerId,
  };
}

async function participantBooking(bookingId: string, viewerId: string) {
  const booking = await loadNoteBooking(bookingId);
  if (!booking) {
    return null;
  }
  if (viewerId !== booking.mentor_id && viewerId !== booking.mentee_id) {
    return null;
  }
  return booking;
}

export async function GET(_request: Request, context: RouteContext) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { bookingId } = await context.params;
  try {
    const booking = await participantBooking(bookingId, session.userId);
    if (!booking) {
      return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
    }
    await markBookingMessagesRead(bookingId, session.userId);
    const rows = await listBookingMessages(bookingId);
    return NextResponse.json({
      messages: rows.map((row) => toClientMessage(row, booking.mentor_id, session.userId)),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Could not load notes';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request, context: RouteContext) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { bookingId } = await context.params;
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const rawBody =
    payload && typeof payload === 'object' && 'body' in payload && typeof payload.body === 'string'
      ? payload.body
      : '';
  const normalized = normalizeBookingMessageBody(rawBody);
  if (!normalized.ok) {
    return NextResponse.json({ error: normalized.message }, { status: 400 });
  }

  try {
    const booking = await loadNoteBooking(bookingId);
    if (!booking) {
      return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
    }

    const [messageCount, expertHasPosted] = await Promise.all([
      countBookingMessages(bookingId),
      expertHasPostedNote(bookingId, booking.mentor_id),
    ]);
    const allowed = canPostBookingMessage({
      status: booking.status,
      viewerId: session.userId,
      mentorId: booking.mentor_id,
      menteeId: booking.mentee_id,
      messageCount,
      expertHasPosted,
    });
    if (!allowed.ok) {
      return NextResponse.json({ error: allowed.message }, { status: allowed.status });
    }

    const saved = await insertBookingMessage({
      bookingId,
      authorUserId: session.userId,
      body: normalized.body,
    });

    if (allowed.role === 'mentor') {
      const recipient = await loadBuyerNoteRecipient(booking);
      if (recipient) {
        const mail = bookingNoteEmail(recipient.expertName);
        const result = await sendEmail({ to: recipient.email, ...mail });
        if ('ok' in result && result.ok === false) {
          console.error('booking note email:', result.error);
        }
      }
    }

    return NextResponse.json({
      message: toClientMessage(saved, booking.mentor_id, session.userId),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Could not save the note';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
