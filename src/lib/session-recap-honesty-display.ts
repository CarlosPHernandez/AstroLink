/** A spoken recap is shown only when a stored transcript exists. An ASL recap is a fixed statement. */

export const UNGROUNDED_RECAP_COPY =
  'A written recap will appear here once a stored transcript is available. Live captions alone are not enough.';

export const ASL_RECAP_PENDING_COPY = 'Finishing your session note…';

export type RecapDisplayState = {
  showRecap: boolean;
  grounded: boolean;
  banner: string | null;
};

export function resolveRecapDisplay(input: {
  hasRecap: boolean;
  transcriptAvailable: boolean;
  sessionLanguage?: string | null;
}): RecapDisplayState {
  if (input.sessionLanguage === 'asl') {
    if (input.hasRecap) {
      return { showRecap: true, grounded: false, banner: null };
    }
    return {
      showRecap: false,
      grounded: false,
      banner: ASL_RECAP_PENDING_COPY,
    };
  }
  if (input.hasRecap && input.transcriptAvailable) {
    return { showRecap: true, grounded: true, banner: null };
  }
  return {
    showRecap: false,
    grounded: false,
    banner: UNGROUNDED_RECAP_COPY,
  };
}
