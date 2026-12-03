import { describe, expect, it } from 'vitest';
import {
  ASL_SESSION_RECAP_SUMMARY,
  aslSessionRecap,
  resolveBookingSessionLanguage,
  sessionLanguageNotice,
} from '@/lib/session-language';

describe('resolveBookingSessionLanguage', () => {
  it('stores spoken when the expert does not offer ASL', () => {
    expect(
      resolveBookingSessionLanguage({
        serviceType: 'session_1on1',
        isPackagedOffer: false,
        offered: ['spoken'],
      }),
    ).toEqual({ ok: true, language: 'spoken' });
  });

  it('requires a choice when the expert offers ASL', () => {
    expect(
      resolveBookingSessionLanguage({
        serviceType: 'session_1on1',
        isPackagedOffer: false,
        offered: ['spoken', 'asl'],
      }),
    ).toEqual({ ok: false, message: 'Choose Spoken or ASL for this session.' });
  });

  it('stores the guest choice when both languages are offered', () => {
    expect(
      resolveBookingSessionLanguage({
        serviceType: 'session_1on1',
        isPackagedOffer: false,
        offered: ['spoken', 'asl'],
        requested: 'asl',
      }),
    ).toEqual({ ok: true, language: 'asl' });
  });

  it('uses one sentence for spoken and adds the caption note for ASL', () => {
    expect(sessionLanguageNotice('spoken')).toEqual({
      sentence: 'This session is spoken.',
      captionNote: null,
    });
    expect(sessionLanguageNotice('asl').captionNote).toBe(
      'Captions are speech, not a translation of signs.',
    );
  });

  it('states that an ASL session has no speech summary', () => {
    const recap = aslSessionRecap();
    expect(recap.session_summary).toBe(ASL_SESSION_RECAP_SUMMARY);
    expect(recap.key_insights).toEqual([]);
    expect(recap.action_items).toEqual([]);
  });

  it('rejects ASL on a packaged offer', () => {
    expect(
      resolveBookingSessionLanguage({
        serviceType: 'packaged_offer',
        isPackagedOffer: true,
        offered: ['spoken', 'asl'],
        requested: 'asl',
      }).ok,
    ).toBe(false);
  });
});
