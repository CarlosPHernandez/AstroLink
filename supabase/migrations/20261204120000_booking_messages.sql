-- Private notes on a completed booking. Expert and buyer only.
-- Not a transcript, not a public review. Service role writes through the app.

CREATE TABLE public.booking_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings (id) ON DELETE CASCADE,
  author_user_id uuid NOT NULL,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz NULL
);

COMMENT ON TABLE public.booking_messages IS
  'Private post-session notes between the expert and the buyer on one booking.';

COMMENT ON COLUMN public.booking_messages.author_user_id IS
  'Session user id. Mentors use mentors.id. Buyers use users.id. No single foreign key.';

CREATE INDEX booking_messages_booking_created_idx
  ON public.booking_messages (booking_id, created_at);

ALTER TABLE public.booking_messages ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.booking_messages FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.booking_messages TO service_role;
