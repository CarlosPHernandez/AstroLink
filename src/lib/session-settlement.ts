export const SETTLEMENT_DECISIONS = [
  'completed',
  'no_show_buyer',
  'no_show_expert',
  'too_short',
  'dispute_hold',
] as const;

export type SettlementDecision = (typeof SETTLEMENT_DECISIONS)[number];

export type SettlementPolicy = {
  payoutEligible: boolean;
  refundRecommended: boolean;
};

export function isSettlementDecision(value: unknown): value is SettlementDecision {
  return (
    typeof value === 'string' &&
    (SETTLEMENT_DECISIONS as readonly string[]).includes(value)
  );
}

/** Money rules are deterministic. Gemini chooses the decision; this applies it. */
export function applySettlementPolicy(decision: SettlementDecision): SettlementPolicy {
  switch (decision) {
    case 'completed':
      return { payoutEligible: true, refundRecommended: false };
    case 'no_show_buyer':
      return { payoutEligible: true, refundRecommended: false };
    case 'no_show_expert':
      return { payoutEligible: false, refundRecommended: true };
    case 'too_short':
      return { payoutEligible: false, refundRecommended: true };
    case 'dispute_hold':
      return { payoutEligible: false, refundRecommended: false };
  }
}

export type SettlementFacts = {
  bookedDurationMinutes: number;
  actualDurationMinutes: number | null;
  menteeJoined: boolean | null;
  mentorJoined: boolean | null;
  transcriptAvailable: boolean;
  utteranceCount: number;
  amountCents: number;
};

/**
 * ASL has no speech transcript. Zero utterances are not a failed call.
 * Both people present → completed. Unknown attendance stays on hold so a
 * no-show is not paid. meeting.ended does not record who joined.
 */
export function decideAslSettlement(facts: {
  menteeJoined: boolean | null;
  mentorJoined: boolean | null;
}): { decision: SettlementDecision; confidence: number; rationale: string } {
  const aslNote = 'This session was in ASL, so a speech transcript was not used.';

  if (facts.menteeJoined === true && facts.mentorJoined === true) {
    return {
      decision: 'completed',
      confidence: 1,
      rationale: `Both people attended. ${aslNote}`,
    };
  }
  if (facts.menteeJoined === false && facts.mentorJoined !== false) {
    return {
      decision: 'no_show_buyer',
      confidence: 1,
      rationale: `The buyer was recorded as not present. ${aslNote}`,
    };
  }
  if (facts.mentorJoined === false && facts.menteeJoined !== false) {
    return {
      decision: 'no_show_expert',
      confidence: 1,
      rationale: `The expert was recorded as not present. ${aslNote}`,
    };
  }
  if (facts.menteeJoined === false && facts.mentorJoined === false) {
    return {
      decision: 'dispute_hold',
      confidence: 1,
      rationale: `Neither person was recorded as present. ${aslNote}`,
    };
  }
  return {
    decision: 'dispute_hold',
    confidence: 1,
    rationale:
      'Attendance was not recorded. This session was in ASL, so a missing speech transcript is not a failed call. Payout stays on hold until both people are confirmed present.',
  };
}

export function buildSettlementPrompt(facts: SettlementFacts): string {
  return [
    `Booked duration minutes: ${facts.bookedDurationMinutes}`,
    `Actual duration minutes: ${facts.actualDurationMinutes ?? 'unknown'}`,
    `Buyer joined: ${facts.menteeJoined ?? 'unknown'}`,
    `Expert joined: ${facts.mentorJoined ?? 'unknown'}`,
    `Stored transcript available: ${facts.transcriptAvailable}`,
    `Utterance count: ${facts.utteranceCount}`,
    `Amount cents: ${facts.amountCents}`,
    'Decide exactly one of: completed, no_show_buyer, no_show_expert, too_short, dispute_hold.',
    'Do not invent what was said. Use only these facts.',
  ].join('\n');
}
