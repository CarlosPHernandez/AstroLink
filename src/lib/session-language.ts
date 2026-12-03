import type { PostSessionOutput } from '@/lib/types';

export type SessionLanguage = 'spoken' | 'asl';

/** Fixed recap. It states the language and does not summarize signs. */
export const ASL_SESSION_RECAP_SUMMARY =
  'This session was in ASL. There is no speech summary.';

export const ASL_NO_SPEECH_TRANSCRIPT =
  'This session was in ASL. There is no speech transcript.';

export function aslSessionRecap(): PostSessionOutput {
  return {
    session_summary: ASL_SESSION_RECAP_SUMMARY,
    key_insights: [],
    action_items: [],
    mentor_feedback_prompt: '',
    recommended_next_session: '',
  };
}

export function sessionLanguageNotice(language: string | null | undefined): {
  sentence: string;
  captionNote: string | null;
} {
  if (language === 'asl') {
    return {
      sentence: 'This session is in ASL.',
      captionNote: 'Captions are speech, not a translation of signs.',
    };
  }
  return { sentence: 'This session is spoken.', captionNote: null };
}

export function mentorOffersAsl(languages: readonly string[] | null | undefined): boolean {
  return (languages ?? []).includes('asl');
}

/** Live 1:1 only. Packaged offers and spoken-only experts store spoken. */
export function resolveBookingSessionLanguage(params: {
  serviceType: string;
  isPackagedOffer: boolean;
  offered: readonly string[] | null | undefined;
  requested?: string | null;
}): { ok: true; language: SessionLanguage } | { ok: false; message: string } {
  const offered = params.offered ?? ['spoken'];
  const requiresChoice =
    params.serviceType === 'session_1on1' &&
    !params.isPackagedOffer &&
    offered.includes('asl');

  if (!requiresChoice) {
    if (params.requested === 'asl') {
      return { ok: false, message: 'This expert does not offer ASL for this session.' };
    }
    return { ok: true, language: 'spoken' };
  }

  if (params.requested !== 'spoken' && params.requested !== 'asl') {
    return { ok: false, message: 'Choose Spoken or ASL for this session.' };
  }
  if (!offered.includes(params.requested)) {
    return { ok: false, message: 'This expert does not offer that session language.' };
  }
  return { ok: true, language: params.requested };
}
