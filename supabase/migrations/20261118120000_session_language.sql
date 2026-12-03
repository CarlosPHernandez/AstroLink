-- Session language for live 1:1 calls.
-- Mentors offer a menu. Each booking stores the one language chosen for that call.
-- Existing rows become spoken. text is intentionally absent until a text-thread plan.
-- This does not change transcripts, recap, or settlement.

CREATE TYPE public.session_language AS ENUM ('spoken', 'asl');

ALTER TABLE public.mentors
  ADD COLUMN IF NOT EXISTS offered_session_languages public.session_language[] NOT NULL
    DEFAULT ARRAY['spoken']::public.session_language[];

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS session_language public.session_language NOT NULL
    DEFAULT 'spoken';

COMMENT ON COLUMN public.mentors.offered_session_languages IS
  'Languages this expert can host on a live 1:1. Spoken is always included. ASL is opt-in.';

COMMENT ON COLUMN public.bookings.session_language IS
  'Language chosen for this booking. Copied at write time. Later menu edits do not rewrite it.';

-- Two enum values, so the menu is spoken, or spoken plus asl. No duplicates.
ALTER TABLE public.mentors
  DROP CONSTRAINT IF EXISTS mentors_offered_session_languages_valid;

ALTER TABLE public.mentors
  ADD CONSTRAINT mentors_offered_session_languages_valid
  CHECK (
    cardinality(offered_session_languages) BETWEEN 1 AND 2
    AND offered_session_languages[1] IS NOT NULL
    AND (
      cardinality(offered_session_languages) = 1
      OR offered_session_languages[2] IS NOT NULL
    )
    AND 'spoken'::public.session_language = ANY (offered_session_languages)
    AND (
      cardinality(offered_session_languages) = 1
      OR offered_session_languages[1] IS DISTINCT FROM offered_session_languages[2]
    )
  );

CREATE OR REPLACE FUNCTION public.bookings_session_language_is_offered()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  offered public.session_language[];
BEGIN
  IF TG_OP = 'UPDATE'
    AND NEW.session_language IS NOT DISTINCT FROM OLD.session_language
    AND NEW.mentor_id IS NOT DISTINCT FROM OLD.mentor_id THEN
    RETURN NEW;
  END IF;

  SELECT m.offered_session_languages
    INTO offered
  FROM public.mentors AS m
  WHERE m.id = NEW.mentor_id
  FOR SHARE;

  IF offered IS NULL OR NOT (NEW.session_language = ANY (offered)) THEN
    RAISE EXCEPTION 'session_language % is not offered by mentor %',
      NEW.session_language, NEW.mentor_id
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS bookings_session_language_offered ON public.bookings;

CREATE TRIGGER bookings_session_language_offered
  BEFORE INSERT OR UPDATE OF session_language, mentor_id
  ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.bookings_session_language_is_offered();

REVOKE ALL ON FUNCTION public.bookings_session_language_is_offered() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bookings_session_language_is_offered() TO service_role;
