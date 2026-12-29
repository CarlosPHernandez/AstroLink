import 'server-only';

import { supabaseAdmin } from '@/lib/supabase';

export type BookingMessageRow = {
  id: string;
  author_user_id: string;
  body: string;
  created_at: string;
};

export type NoteBooking = {
  id: string;
  status: string;
  mentor_id: string;
  mentee_id: string;
};

export async function loadNoteBooking(bookingId: string): Promise<NoteBooking | null> {
  const { data, error } = await supabaseAdmin
    .from('bookings')
    .select('id, status, mentor_id, mentee_id')
    .eq('id', bookingId)
    .maybeSingle();
  if (error) {
    throw new Error(error.message);
  }
  return data;
}

export async function listBookingMessages(bookingId: string): Promise<BookingMessageRow[]> {
  const { data, error } = await supabaseAdmin
    .from('booking_messages')
    .select('id, author_user_id, body, created_at')
    .eq('booking_id', bookingId)
    .order('created_at', { ascending: true });
  if (error) {
    throw new Error(error.message);
  }
  return data ?? [];
}

export async function markBookingMessagesRead(bookingId: string, viewerId: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from('booking_messages')
    .update({ read_at: new Date().toISOString() })
    .eq('booking_id', bookingId)
    .neq('author_user_id', viewerId)
    .is('read_at', null);
  if (error) {
    throw new Error(error.message);
  }
}

export async function countBookingMessages(bookingId: string): Promise<number> {
  const { count, error } = await supabaseAdmin
    .from('booking_messages')
    .select('id', { count: 'exact', head: true })
    .eq('booking_id', bookingId);
  if (error) {
    throw new Error(error.message);
  }
  return count ?? 0;
}

export async function expertHasPostedNote(bookingId: string, mentorId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin
    .from('booking_messages')
    .select('id')
    .eq('booking_id', bookingId)
    .eq('author_user_id', mentorId)
    .limit(1)
    .maybeSingle();
  if (error) {
    throw new Error(error.message);
  }
  return Boolean(data?.id);
}

export async function insertBookingMessage(params: {
  bookingId: string;
  authorUserId: string;
  body: string;
}): Promise<BookingMessageRow> {
  const { data, error } = await supabaseAdmin
    .from('booking_messages')
    .insert({
      booking_id: params.bookingId,
      author_user_id: params.authorUserId,
      body: params.body,
    })
    .select('id, author_user_id, body, created_at')
    .single();
  if (error || !data) {
    throw new Error(error?.message ?? 'Could not save the note');
  }
  return data;
}

export async function loadBuyerNoteRecipient(booking: NoteBooking): Promise<{
  email: string;
  expertName: string;
} | null> {
  const [buyer, expert] = await Promise.all([
    supabaseAdmin.from('users').select('email').eq('id', booking.mentee_id).maybeSingle(),
    supabaseAdmin.from('mentors').select('full_name').eq('id', booking.mentor_id).maybeSingle(),
  ]);
  const email = buyer.data?.email?.trim();
  if (!email) {
    return null;
  }
  return { email, expertName: expert.data?.full_name?.trim() || 'Your expert' };
}

/** Unread notes written by the other person. Missing table does not blank the dashboard. */
export async function unreadNoteBookingIds(
  bookingIds: string[],
  viewerId: string,
): Promise<Set<string>> {
  if (bookingIds.length === 0) {
    return new Set();
  }
  const { data, error } = await supabaseAdmin
    .from('booking_messages')
    .select('booking_id')
    .in('booking_id', bookingIds)
    .neq('author_user_id', viewerId)
    .is('read_at', null);
  if (error) {
    console.error('booking_messages unread:', error.message);
    return new Set();
  }
  return new Set((data ?? []).map((row) => row.booking_id));
}
