import { NextResponse } from 'next/server';
import { BookBodySchema } from '@/lib/book-request-schema';
import { formLevelSummary, toFieldErrors } from '@/lib/zod-field-errors';
import {
  assertBookingRateLimit,
  getBookingClientKey,
  isBookingRateLimitError,
} from '@/lib/booking-rate-limit';
import { screenBookingIntake } from '@/lib/intake-moderation';
import { isLlmRateLimitError } from '@/lib/llm';
import { CHRIS_SESSION_DURATION_MINUTES } from '@/lib/chris-campaign/chris-campaign-constants';
import { GUEST_INVITE_DURATION_MINUTES } from '@/lib/guest-invite-constants';
import { clampSessionDurationMinutes } from '@/lib/session-duration';
import { ChrisCampaignSoldOutError } from '@/lib/chris-campaign/chris-campaign-slots';
import { resolveChrisCampaignForBooking } from '@/lib/chris-campaign/validate-chris-booking';
import { getSession } from '@/lib/session';
import { ExpertMatchFailedError } from '@/lib/expert-match';
import { ExpertOfferBookingError } from '@/lib/expert-offer/load-windows';
import { BookingAgent } from '@/services/agents/booking-agent';
import {
  readClientIp,
  readMetaBrowserIds,
  sendMetaCapiInitiateCheckout,
} from '@/lib/meta-capi';

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'mentee') {
      return NextResponse.json({ success: false, error: 'Sign in as a buyer to book.' }, { status: 401 });
    }

    const clientKey = getBookingClientKey(request, session.userId);
    try {
      assertBookingRateLimit(clientKey);
    } catch (rateErr) {
      if (isBookingRateLimitError(rateErr)) {
        return NextResponse.json(
          { success: false, error: rateErr.message },
          {
            status: 429,
            headers: { 'Retry-After': String(Math.ceil(rateErr.retryAfterMs / 1000)) },
          },
        );
      }
      throw rateErr;
    }

    const parsed = BookBodySchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: formLevelSummary(),
          fieldErrors: toFieldErrors(parsed.error),
        },
        { status: 400 },
      );
    }
    const body = parsed.data;
    const isOffer = Boolean(body.offerSlug);
    const serviceType = isOffer ? 'packaged_offer' : body.serviceType;
    if (!serviceType) {
      return NextResponse.json({ success: false, error: 'Select a session type.' }, { status: 400 });
    }

    const moderation = await screenBookingIntake({
      goals: body.goals,
      background: body.background,
    });
    if (!moderation.allowed) {
      return NextResponse.json({ success: false, error: moderation.reason }, { status: 422 });
    }

    const scheduledAt = body.scheduledAt.includes('T')
      ? new Date(body.scheduledAt).toISOString()
      : new Date(body.scheduledAt).toISOString();

    let chrisCampaign: Awaited<ReturnType<typeof resolveChrisCampaignForBooking>>;
    try {
      chrisCampaign = await resolveChrisCampaignForBooking({
        campaign: body.campaign,
        mentorId: body.mentorId,
      });
    } catch (campaignError: unknown) {
      const message =
        campaignError instanceof Error ? campaignError.message : 'Invalid booking campaign.';
      return NextResponse.json({ success: false, error: message }, { status: 400 });
    }

    const durationMinutes = body.guestInviteId
      ? GUEST_INVITE_DURATION_MINUTES
      : chrisCampaign && !isOffer
        ? clampSessionDurationMinutes(
            body.durationMinutes ?? CHRIS_SESSION_DURATION_MINUTES,
          )
        : body.durationMinutes;

    const agent = new BookingAgent();
    const browserIds = readMetaBrowserIds(request);
    const clientIp = readClientIp(request);
    const clientUserAgent = request.headers.get('user-agent');

    const result = await agent.bookSession({
      menteeId: session.userId,
      mentorId: chrisCampaign?.mentorId ?? body.mentorId,
      serviceType,
      includePreCallBrief: body.includePreCallBrief ?? false,
      scheduledAt,
      menteeGoals: body.goals,
      menteeBackground: body.background,
      durationMinutes,
      campaignId: chrisCampaign?.campaignId,
      marketingReferrer: body.marketingReferrer,
      applyCompGrantId: body.applyCompGrantId,
      guestInviteId: body.guestInviteId,
      menteeEmail: session.email,
      assessmentToken: body.assessmentToken,
      offerSlug: body.offerSlug,
      sessionLanguage: body.sessionLanguage,
    });

    if (!result.skipPayment) {
      void sendMetaCapiInitiateCheckout({
        bookingId: result.bookingId,
        amountCents: result.amountCents,
        email: session.email,
        externalId: session.userId,
        clientIp,
        clientUserAgent,
        fbp: browserIds.fbp,
        fbc: browserIds.fbc,
      });
    }

    return NextResponse.json({
      success: true,
      data: {
        bookingId: result.bookingId,
        clientSecret: result.stripeClientSecret,
        skipPayment: result.skipPayment,
        matchReason: result.matchReason,
        amountCents: result.amountCents,
        mentorId: result.mentorId,
        mentorSlug: result.mentorSlug,
        mentorName: result.mentorName,
        aiMatchReason: result.aiMatchReason,
        matchedByGemini: result.matchedByGemini,
      },
    });
  } catch (error: unknown) {
    if (error instanceof ExpertMatchFailedError) {
      return NextResponse.json(
        { success: false, error: error.message, code: error.code },
        { status: 422 },
      );
    }
    if (error instanceof ChrisCampaignSoldOutError) {
      return NextResponse.json({ success: false, error: error.message }, { status: 409 });
    }
    if (error instanceof ExpertOfferBookingError) {
      return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    }
    if (isLlmRateLimitError(error)) {
      return NextResponse.json(
        { success: false, error: error.message },
        {
          status: 429,
          headers: { 'Retry-After': String(Math.ceil(error.retryAfterMs / 1000)) },
        },
      );
    }
    const message = error instanceof Error ? error.message : "We couldn't complete your booking. Try again.";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

