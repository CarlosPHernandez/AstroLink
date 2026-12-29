import { getAppBaseUrl } from '@/lib/app-url';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/** Buyer email. The note text stays on the dashboard. */
export function bookingNoteEmail(expertName: string): { subject: string; html: string } {
  const name = expertName.trim() || 'Your expert';
  const href = `${getAppBaseUrl()}/dashboard/mentee`;
  return {
    subject: `${name} left you a note`,
    html: `<p>${escapeHtml(name)} left you a note about your session.</p><p><a href="${href}">Read it on your dashboard</a></p>`,
  };
}
