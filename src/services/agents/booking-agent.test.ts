import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockMentorPool = vi.hoisted(() => vi.fn());
const mockMentorSingle = vi.hoisted(() => vi.fn());
const mockBookingInsert = vi.hoisted(() => vi.fn());
const mockBookingInsertRow = vi.hoisted(() => vi.fn());
const mockOfferMaybeSingle = vi.hoisted(() => vi.fn());
const mockIncrementOfferCounter = vi.hoisted(() => vi.fn());
const mockAuditInsert = vi.hoisted(() => vi.fn());
const mockGenerateStructuredJson = vi.hoisted(() => vi.fn());
const mockReserveSlot = vi.hoisted(() => vi.fn());
const mockReleaseSlot = vi.hoisted(() => vi.fn());
const mockIsStripePaymentsSkipped = vi.hoisted(() => vi.fn());
const mockStripePaymentIntentsCreate = vi.hoisted(() => vi.fn());
const mockStripePaymentIntentsUpdate = vi.hoisted(() => vi.fn());
const mockGetOrCreateStripeCustomerForMentee = vi.hoisted(() => vi.fn());
const mockAvailabilityWindows = vi.hoisted(() => vi.fn());

vi.mock('@/lib/supabase', () => ({
  supabaseAdmin: {
    from: vi.fn((table: string) => {
      if (table === 'mentors') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => mockMentorPool()),
              single: mockMentorSingle,
            })),
          })),
        };
      }
      if (table === 'bookings') {
        return {
          insert: vi.fn((row: unknown) => {
            mockBookingInsertRow(row);
            return {
              select: vi.fn(() => ({
                single: mockBookingInsert,
              })),
            };
          }),
        };
      }
      if (table === 'expert_offers') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: mockOfferMaybeSingle,
              })),
            })),
          })),
        };
      }
      if (table === 'audit_log') {
        return { insert: mockAuditInsert };
      }
      if (table === 'mentor_availability_windows') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => mockAvailabilityWindows()),
          })),
        };
      }
      return { select: vi.fn() };
    }),
  },
}));

vi.mock('@/lib/llm', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/llm')>();
  return {
    ...actual,
    callLlmWithBackoff: (fn: () => Promise<unknown>) => fn(),
    generateStructuredJson: (...args: unknown[]) => mockGenerateStructuredJson(...args),
    llmFlashModel: 'test-model',
  };
});

vi.mock('@/lib/post-payment', () => ({
  confirmBookingWithoutPayment: vi.fn().mockResolvedValue({ bookingId: 'booking-1' }),
}));

vi.mock('@/lib/chris-campaign/chris-campaign-slots', () => ({
  ChrisCampaignSoldOutError: class ChrisCampaignSoldOutError extends Error {
    name = 'ChrisCampaignSoldOutError';
  },
  reserveChrisCampaignSlot: (...args: unknown[]) => mockReserveSlot(...args),
  releaseChrisCampaignSlot: (...args: unknown[]) => mockReleaseSlot(...args),
}));

vi.mock('@/lib/booking-payments', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/booking-payments')>();
  return {
    ...actual,
    isStripePaymentsSkipped: (...args: unknown[]) => mockIsStripePaymentsSkipped(...args),
  };
});

vi.mock('@/lib/stripe', () => ({
  stripe: {
    paymentIntents: {
      create: (...args: unknown[]) => mockStripePaymentIntentsCreate(...args),
      update: (...args: unknown[]) => mockStripePaymentIntentsUpdate(...args),
    },
  },
}));

vi.mock('@/lib/stripe-customer', () => ({
  getOrCreateStripeCustomerForMentee: (...args: unknown[]) =>
    mockGetOrCreateStripeCustomerForMentee(...args),
}));

vi.mock('@/lib/expert-offers/counters', () => ({
  incrementOfferCounter: (...args: unknown[]) => mockIncrementOfferCounter(...args),
}));

import { ExpertOfferBookingError } from '@/lib/expert-offer/load-windows';
import * as offerSchema from '@/lib/expert-offer/schema';
import { BookingAgent } from '@/services/agents/booking-agent';

const mentorPool = [
  {
    id: 'mentor-1',
    full_name: 'Ada Expert',
    employer: 'Orbit Labs',
    expertise: ['propulsion'],
    bio: 'Rocket engineer',
  },
];

const approvedMentor = {
  stripe_connect_account_id: 'acct_123',
  live_session_price_cents: 15000,
  is_listed: true,
  compliance_status: 'approved',
  slug: 'ada-expert',
  full_name: 'Ada Expert',
  expert_offers_enabled: true,
};

const publishedOffer = {
  id: 'offer-1',
  title: 'Strategy call',
  slug: 'strategy-call',
  duration_minutes: 45,
  price_cents: 1000,
  status: 'published' as const,
};

describe('BookingAgent (immediate-capture payments, platform-only)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuditInsert.mockResolvedValue({ error: null });
    mockMentorPool.mockResolvedValue({ data: mentorPool, error: null });
    mockMentorSingle.mockResolvedValue({ data: approvedMentor, error: null });
    mockBookingInsert.mockResolvedValue({
      data: { id: 'booking-1' },
      error: null,
    });
    mockReserveSlot.mockResolvedValue(true);
    mockReleaseSlot.mockResolvedValue(undefined);
    mockIsStripePaymentsSkipped.mockReturnValue(true);
    mockStripePaymentIntentsCreate.mockResolvedValue({
      id: 'pi_test_123',
      client_secret: 'pi_test_secret_123',
    });
    mockStripePaymentIntentsUpdate.mockResolvedValue({ id: 'pi_test_123' });
    mockGetOrCreateStripeCustomerForMentee.mockResolvedValue('cus_test_123');
    mockOfferMaybeSingle.mockResolvedValue({ data: null, error: null });
    mockIncrementOfferCounter.mockResolvedValue(undefined);
    mockBookingInsertRow.mockReset();
    mockAvailabilityWindows.mockResolvedValue({ data: [], error: null });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('accepts a mentor id returned by the LLM when it exists in the pool', async () => {
    mockGenerateStructuredJson.mockResolvedValue({
      mentor_id: 'mentor-1',
      match_score: 0.92,
      match_reason: 'Strong propulsion fit.',
    });

    const agent = new BookingAgent();
    const result = await agent.bookSession({
      menteeId: 'mentee-1',
      serviceType: 'session_1on1',
      scheduledAt: '2030-01-15T18:00:00.000Z',
      menteeGoals: 'Learn about propulsion',
      menteeBackground: 'Early-career engineer',
    });

    expect(result.bookingId).toBe('booking-1');
    expect(result).toEqual(
      expect.objectContaining({
        matchedByGemini: true,
        mentorId: 'mentor-1',
        mentorSlug: 'ada-expert',
        mentorName: 'Ada Expert',
        aiMatchReason: 'Strong propulsion fit.',
      }),
    );
    expect(mockGenerateStructuredJson).toHaveBeenCalled();
  });

  it('throws when the LLM returns an id outside the mentor pool', async () => {
    mockGenerateStructuredJson.mockResolvedValue({
      mentor_id: 'hallucinated-mentor',
      match_score: 0.88,
      match_reason: 'Looks credible.',
    });

    const agent = new BookingAgent();
    await expect(
      agent.bookSession({
        menteeId: 'mentee-1',
        serviceType: 'session_1on1',
        scheduledAt: '2030-01-15T18:00:00.000Z',
        menteeGoals: 'Learn about propulsion',
        menteeBackground: 'Early-career engineer',
      }),
    ).rejects.toThrow('Gemini could not match you to a listed expert');
  });

  it('throws when the mentor pool is empty', async () => {
    mockMentorPool.mockResolvedValue({ data: [], error: null });

    const agent = new BookingAgent();
    await expect(
      agent.bookSession({
        menteeId: 'mentee-1',
        serviceType: 'session_1on1',
        scheduledAt: '2030-01-15T18:00:00.000Z',
        menteeGoals: 'Learn about propulsion',
        menteeBackground: 'Early-career engineer',
      }),
    ).rejects.toThrow('No listed experts are available to match');
    expect(mockGenerateStructuredJson).not.toHaveBeenCalled();
  });

  it('reserves a campaign slot before creating the booking', async () => {
    const agent = new BookingAgent();
    await agent.bookSession({
      menteeId: 'mentee-1',
      mentorId: 'mentor-1',
      serviceType: 'session_1on1',
      scheduledAt: '2030-01-15T18:00:00.000Z',
      menteeGoals: 'Learn about propulsion',
      menteeBackground: 'Early-career engineer',
      campaignId: 'chris-sembroski',
    });

    expect(mockReserveSlot).toHaveBeenCalledWith('chris-sembroski');
    expect(mockReleaseSlot).not.toHaveBeenCalled();
  });

  it('releases campaign slot when booking insert fails', async () => {
    mockBookingInsert.mockResolvedValue({
      data: null,
      error: { message: 'insert failed' },
    });

    const agent = new BookingAgent();
    await expect(
      agent.bookSession({
        menteeId: 'mentee-1',
        mentorId: 'mentor-1',
        serviceType: 'session_1on1',
        scheduledAt: '2030-01-15T18:00:00.000Z',
        menteeGoals: 'Learn about propulsion',
        menteeBackground: 'Early-career engineer',
        campaignId: 'chris-sembroski',
      }),
    ).rejects.toThrow('Failed to create database booking');

    expect(mockReleaseSlot).toHaveBeenCalledWith('chris-sembroski');
  });

  it('rejects scheduled times inside the 2-day lead window', async () => {
    const agent = new BookingAgent();
    await expect(
      agent.bookSession({
        menteeId: 'mentee-1',
        mentorId: 'mentor-1',
        serviceType: 'session_1on1',
        scheduledAt: new Date().toISOString(),
        menteeGoals: 'Learn about propulsion',
        menteeBackground: 'Early-career engineer',
      }),
    ).rejects.toThrow(/at least 2 days/i);
    expect(mockReserveSlot).not.toHaveBeenCalled();
  });

  it('throws sold out when campaign reserve returns false', async () => {
    mockReserveSlot.mockResolvedValue(false);
    const { ChrisCampaignSoldOutError } = await import('@/lib/chris-campaign/chris-campaign-slots');

    const agent = new BookingAgent();
    await expect(
      agent.bookSession({
        menteeId: 'mentee-1',
        mentorId: 'mentor-1',
        serviceType: 'session_1on1',
        scheduledAt: '2030-01-15T18:00:00.000Z',
        menteeGoals: 'Learn about propulsion',
        menteeBackground: 'Early-career engineer',
        campaignId: 'chris-sembroski',
      }),
    ).rejects.toBeInstanceOf(ChrisCampaignSoldOutError);
  });

  it('confirms free ($0) mentors without Stripe PaymentIntent', async () => {
    mockIsStripePaymentsSkipped.mockReturnValue(false);
    mockMentorSingle.mockResolvedValue({
      data: {
        ...approvedMentor,
        live_session_price_cents: 0,
      },
      error: null,
    });

    const agent = new BookingAgent();
    const result = await agent.bookSession({
      menteeId: 'mentee-1',
      mentorId: 'mentor-1',
      serviceType: 'session_1on1',
      scheduledAt: '2030-01-01T18:00:00.000Z',
      menteeGoals: 'Dry-run dual device',
      menteeBackground: 'Ops',
      durationMinutes: 15,
    });

    expect(result).toEqual(
      expect.objectContaining({
        bookingId: 'booking-1',
        stripeClientSecret: null,
        skipPayment: true,
        amountCents: 0,
      }),
    );
    expect(mockStripePaymentIntentsCreate).not.toHaveBeenCalled();
    expect(mockGetOrCreateStripeCustomerForMentee).not.toHaveBeenCalled();
  });

  it('creates Chris campaign PaymentIntent at full $190/45-min menu for social/public ref', async () => {
    mockIsStripePaymentsSkipped.mockReturnValue(false);

    const agent = new BookingAgent();
    const result = await agent.bookSession({
      menteeId: 'mentee-1',
      mentorId: 'mentor-1',
      serviceType: 'session_1on1',
      scheduledAt: '2030-01-01T18:00:00.000Z',
      menteeGoals: 'Learn about propulsion',
      menteeBackground: 'Early-career engineer',
      campaignId: 'chris-sembroski',
      marketingReferrer: 'chris-social',
    });

    expect(result).toEqual(
      expect.objectContaining({
        bookingId: 'booking-1',
        stripeClientSecret: 'pi_test_secret_123',
        skipPayment: false,
        amountCents: 19000,
      }),
    );
    expect(mockGetOrCreateStripeCustomerForMentee).toHaveBeenCalledWith('mentee-1');
    expect(mockStripePaymentIntentsCreate).toHaveBeenCalledTimes(1);

    const [paymentIntentParams, requestOptions] = mockStripePaymentIntentsCreate.mock.calls[0];
    expect(paymentIntentParams).toEqual(
      expect.objectContaining({
        amount: 19000,
        currency: 'usd',
        customer: 'cus_test_123',
        metadata: expect.objectContaining({
          app: 'astrolink',
          mentor_id: 'mentor-1',
          mentee_id: 'mentee-1',
          service_type: 'session_1on1',
          campaign_id: 'chris-sembroski',
          marketing_referrer: 'chris-social',
          pricing_mode: 'chris_full_250',
          pricing_tier: 'full',
          original_amount_cents: '19000',
          charged_amount_cents: '19000',
        }),
      }),
    );
    expect(paymentIntentParams.metadata).not.toHaveProperty('discount_label');
    expect(paymentIntentParams).not.toHaveProperty('discounts');
    expect(requestOptions.idempotencyKey).toMatch(
      /^astrolink_book_mentee-1_mentor-1_2030-01-01T18:00:00\.000Z_/,
    );
  });

  it('charges leftover early-signups refs at the public 45-min menu', async () => {
    mockIsStripePaymentsSkipped.mockReturnValue(false);

    const agent = new BookingAgent();
    const result = await agent.bookSession({
      menteeId: 'mentee-1',
      mentorId: 'mentor-1',
      serviceType: 'session_1on1',
      scheduledAt: '2030-01-01T19:00:00.000Z',
      menteeGoals: 'Learn about propulsion',
      menteeBackground: 'Early-career engineer',
      campaignId: 'chris-sembroski',
      marketingReferrer: 'early-signups',
    });

    expect(result.amountCents).toBe(19000);
    const [paymentIntentParams] = mockStripePaymentIntentsCreate.mock.calls[0];
    expect(paymentIntentParams).toEqual(
      expect.objectContaining({
        amount: 19000,
        metadata: expect.objectContaining({
          marketing_referrer: 'early-signups',
          pricing_mode: 'chris_full_250',
          pricing_tier: 'full',
          charged_amount_cents: '19000',
          original_amount_cents: '19000',
        }),
      }),
    );
    expect(paymentIntentParams.metadata).not.toHaveProperty('discount_label');
    expect(paymentIntentParams.metadata).not.toHaveProperty('discount_percent');
  });

  it('keeps non-campaign PaymentIntent amount server-calculated without Chris pricing metadata', async () => {
    mockIsStripePaymentsSkipped.mockReturnValue(false);

    const agent = new BookingAgent();
    const result = await agent.bookSession({
      menteeId: 'mentee-1',
      mentorId: 'mentor-1',
      serviceType: 'session_1on1',
      scheduledAt: '2030-01-02T18:00:00.000Z',
      menteeGoals: 'Learn about propulsion',
      menteeBackground: 'Early-career engineer',
      durationMinutes: 30,
    });

    expect(result.amountCents).toBe(7500);
    expect(result.matchedByGemini).toBe(false);
    expect(result.aiMatchReason).toBeNull();
    expect(mockReserveSlot).not.toHaveBeenCalled();
    const [paymentIntentParams] = mockStripePaymentIntentsCreate.mock.calls[0];
    expect(paymentIntentParams).toEqual(
      expect.objectContaining({
        amount: 7500,
        currency: 'usd',
        customer: 'cus_test_123',
        metadata: expect.objectContaining({
          app: 'astrolink',
          mentor_id: 'mentor-1',
          mentee_id: 'mentee-1',
          service_type: 'session_1on1',
        }),
      }),
    );
    expect(paymentIntentParams).not.toHaveProperty('discounts');
    expect(paymentIntentParams.metadata).not.toHaveProperty('pricing_mode');
  });

  it('locks offer price and duration, writes snapshot, and increments checkout_starts', async () => {
    mockIsStripePaymentsSkipped.mockReturnValue(false);
    mockOfferMaybeSingle.mockResolvedValue({ data: publishedOffer, error: null });

    const agent = new BookingAgent();
    const result = await agent.bookSession({
      menteeId: 'mentee-1',
      mentorId: 'mentor-1',
      serviceType: 'packaged_offer',
      scheduledAt: '2030-01-02T18:00:00.000Z',
      menteeGoals: 'Learn about propulsion',
      menteeBackground: 'Early-career engineer',
      durationMinutes: 15,
      offerSlug: 'strategy-call',
    });

    expect(result.amountCents).toBe(1000);
    expect(result.matchedByGemini).toBe(false);
    expect(mockGenerateStructuredJson).not.toHaveBeenCalled();
    expect(mockReserveSlot).not.toHaveBeenCalled();
    expect(mockIncrementOfferCounter).toHaveBeenCalledWith('offer-1', 'checkout_starts');
    expect(mockBookingInsertRow).toHaveBeenCalledWith(
      expect.objectContaining({
        service_type: 'packaged_offer',
        include_pre_call_brief: true,
        duration_minutes: 45,
        expert_offer_id: 'offer-1',
        offer_snapshot: {
          offer_id: 'offer-1',
          title: 'Strategy call',
          slug: 'strategy-call',
          duration_minutes: 45,
          price_cents: 1000,
        },
      }),
    );
    const [paymentIntentParams] = mockStripePaymentIntentsCreate.mock.calls[0];
    expect(paymentIntentParams).toEqual(
      expect.objectContaining({
        amount: 1000,
        metadata: expect.objectContaining({
          service_type: 'packaged_offer',
          offer_id: 'offer-1',
        }),
      }),
    );
    expect(paymentIntentParams.metadata).not.toHaveProperty('pricing_mode');
  });

  it('rejects unpublished offers and campaign or comp-grant combinations', async () => {
    mockOfferMaybeSingle.mockResolvedValue({
      data: { ...publishedOffer, status: 'unpublished' },
      error: null,
    });

    const agent = new BookingAgent();
    await expect(
      agent.bookSession({
        menteeId: 'mentee-1',
        mentorId: 'mentor-1',
        serviceType: 'packaged_offer',
        scheduledAt: '2030-01-02T18:00:00.000Z',
        menteeGoals: 'Learn about propulsion',
        menteeBackground: 'Early-career engineer',
        offerSlug: 'strategy-call',
      }),
    ).rejects.toThrow('This session is not available.');

    mockOfferMaybeSingle.mockResolvedValue({ data: publishedOffer, error: null });
    await expect(
      agent.bookSession({
        menteeId: 'mentee-1',
        mentorId: 'mentor-1',
        serviceType: 'packaged_offer',
        scheduledAt: '2030-01-02T18:00:00.000Z',
        menteeGoals: 'Learn about propulsion',
        menteeBackground: 'Early-career engineer',
        offerSlug: 'strategy-call',
        campaignId: 'chris-sembroski',
      }),
    ).rejects.toThrow('This session is booked from its share link, not the campaign checkout.');

    await expect(
      agent.bookSession({
        menteeId: 'mentee-1',
        mentorId: 'mentor-1',
        serviceType: 'packaged_offer',
        scheduledAt: '2030-01-02T18:00:00.000Z',
        menteeGoals: 'Learn about propulsion',
        menteeBackground: 'Early-career engineer',
        offerSlug: 'strategy-call',
        applyCompGrantId: 'a0000003-0000-4000-8000-000000000003',
      }),
    ).rejects.toThrow('Complimentary sessions do not apply to packaged offers.');
  });

  describe('saved offer hours', () => {
    const tuesdayWindow = [{ weekday: 2, start_minute: 9 * 60, end_minute: 12 * 60 }];
    const goals = 'Learn about propulsion';
    const background = 'Early-career engineer';

    beforeEach(() => {
      // Brief instants are 2026-09-29. Freeze before that week so the 2-day lead does not reject them.
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-09-24T12:00:00.000Z'));
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('books a future slot when the mentor has no saved windows', async () => {
      const contains = vi.spyOn(offerSchema, 'windowContains');
      mockMentorSingle.mockResolvedValue({
        data: { ...approvedMentor, timezone: null, offered_services: null },
        error: null,
      });
      mockAvailabilityWindows.mockResolvedValue({ data: [], error: null });

      const agent = new BookingAgent();
      const result = await agent.bookSession({
        menteeId: 'mentee-1',
        mentorId: 'mentor-1',
        serviceType: 'session_1on1',
        scheduledAt: '2030-01-15T18:00:00.000Z',
        menteeGoals: goals,
        menteeBackground: background,
      });

      expect(result.bookingId).toBe('booking-1');
      expect(contains).not.toHaveBeenCalled();
    });

    it('books a 25-minute session inside Tuesday 09:00–12:00 Chicago', async () => {
      const contains = vi.spyOn(offerSchema, 'windowContains');
      mockMentorSingle.mockResolvedValue({
        data: { ...approvedMentor, timezone: 'America/Chicago' },
        error: null,
      });
      mockAvailabilityWindows.mockResolvedValue({ data: tuesdayWindow, error: null });

      const agent = new BookingAgent();
      const result = await agent.bookSession({
        menteeId: 'mentee-1',
        mentorId: 'mentor-1',
        serviceType: 'session_1on1',
        scheduledAt: '2026-09-29T15:00:00.000Z',
        menteeGoals: goals,
        menteeBackground: background,
        durationMinutes: 25,
      });

      expect(result.bookingId).toBe('booking-1');
      expect(contains).toHaveBeenCalledWith(
        [{ weekday: 2, startMinute: 9 * 60, endMinute: 12 * 60 }],
        'America/Chicago',
        '2026-09-29T15:00:00.000Z',
        25,
      );
    });

    it('rejects a 25-minute session that runs past the Tuesday window', async () => {
      mockMentorSingle.mockResolvedValue({
        data: { ...approvedMentor, timezone: 'America/Chicago' },
        error: null,
      });
      mockAvailabilityWindows.mockResolvedValue({ data: tuesdayWindow, error: null });

      const agent = new BookingAgent();
      const error = await agent
        .bookSession({
          menteeId: 'mentee-1',
          mentorId: 'mentor-1',
          serviceType: 'session_1on1',
          scheduledAt: '2026-09-29T16:50:00.000Z',
          menteeGoals: goals,
          menteeBackground: background,
          durationMinutes: 25,
        })
        .catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(ExpertOfferBookingError);
      expect((error as Error).message).toBe("That time is outside this expert's hours.");
      expect(mockBookingInsert).not.toHaveBeenCalled();
    });

    it('allows pre_call_brief when timezone is unset even if offered services omit it', async () => {
      mockMentorSingle.mockResolvedValue({
        data: {
          ...approvedMentor,
          timezone: null,
          offered_services: ['session_1on1'],
        },
        error: null,
      });
      mockAvailabilityWindows.mockResolvedValue({ data: [], error: null });

      const agent = new BookingAgent();
      const result = await agent.bookSession({
        menteeId: 'mentee-1',
        mentorId: 'mentor-1',
        serviceType: 'pre_call_brief',
        scheduledAt: '2030-01-15T18:00:00.000Z',
        menteeGoals: goals,
        menteeBackground: background,
      });

      expect(result.bookingId).toBe('booking-1');
    });

    it('requires Spoken or ASL when the expert offers both', async () => {
      mockMentorSingle.mockResolvedValue({
        data: {
          ...approvedMentor,
          timezone: null,
          offered_session_languages: ['spoken', 'asl'],
        },
        error: null,
      });

      const agent = new BookingAgent();
      const error = await agent
        .bookSession({
          menteeId: 'mentee-1',
          mentorId: 'mentor-1',
          serviceType: 'session_1on1',
          scheduledAt: '2030-01-15T18:00:00.000Z',
          menteeGoals: goals,
          menteeBackground: background,
        })
        .catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(ExpertOfferBookingError);
      expect((error as Error).message).toBe('Choose Spoken or ASL for this session.');
      expect(mockBookingInsert).not.toHaveBeenCalled();
    });

    it('stores asl when the guest chooses it', async () => {
      mockMentorSingle.mockResolvedValue({
        data: {
          ...approvedMentor,
          timezone: null,
          offered_session_languages: ['spoken', 'asl'],
        },
        error: null,
      });

      const agent = new BookingAgent();
      const result = await agent.bookSession({
        menteeId: 'mentee-1',
        mentorId: 'mentor-1',
        serviceType: 'session_1on1',
        scheduledAt: '2030-01-15T18:00:00.000Z',
        menteeGoals: goals,
        menteeBackground: background,
        sessionLanguage: 'asl',
      });

      expect(result.bookingId).toBe('booking-1');
      expect(mockBookingInsertRow).toHaveBeenCalledWith(
        expect.objectContaining({ session_language: 'asl' }),
      );
    });

    it('rejects session_1on1 when offered services omit it', async () => {
      mockMentorSingle.mockResolvedValue({
        data: {
          ...approvedMentor,
          timezone: 'America/Chicago',
          offered_services: ['extended_session'],
        },
        error: null,
      });

      const agent = new BookingAgent();
      const error = await agent
        .bookSession({
          menteeId: 'mentee-1',
          mentorId: 'mentor-1',
          serviceType: 'session_1on1',
          scheduledAt: '2030-01-15T18:00:00.000Z',
          menteeGoals: goals,
          menteeBackground: background,
        })
        .catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(ExpertOfferBookingError);
      expect((error as Error).message).toBe('This expert does not offer that service.');
      expect(mockBookingInsert).not.toHaveBeenCalled();
    });
  });
});
