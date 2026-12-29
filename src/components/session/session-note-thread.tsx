'use client';

import { useState } from 'react';

import { BOOKING_MESSAGE_MAX_CHARS } from '@/lib/booking-messages';

type NoteMessage = {
  id: string;
  body: string;
  createdAt: string;
  authorRole: 'mentor' | 'mentee';
  mine: boolean;
};

export function SessionNoteThread({
  bookingId,
  viewerRole,
  expertName,
  buyerName,
  initiallyUnread = false,
}: {
  bookingId: string;
  viewerRole: 'mentor' | 'mentee';
  expertName: string;
  buyerName: string;
  initiallyUnread?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(initiallyUnread);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [messages, setMessages] = useState<NoteMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const title =
    viewerRole === 'mentee' ? `Note from ${expertName}` : `Note for ${buyerName}`;

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/session/${bookingId}/messages`);
      const payload = (await response.json()) as { messages?: NoteMessage[]; error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? 'Could not load notes');
      }
      setMessages(payload.messages ?? []);
      setLoaded(true);
      setUnread(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not load notes');
    } finally {
      setLoading(false);
    }
  }

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next && !loaded) {
      void load();
    }
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/session/${bookingId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: draft }),
      });
      const payload = (await response.json()) as { message?: NoteMessage; error?: string };
      if (!response.ok || !payload.message) {
        throw new Error(payload.error ?? 'Could not save the note');
      }
      setMessages((current) => [...current, payload.message!]);
      setDraft('');
      setLoaded(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not save the note');
    } finally {
      setSaving(false);
    }
  }

  const tooLong = draft.trim().length > BOOKING_MESSAGE_MAX_CHARS;
  const canSave = draft.trim().length > 0 && !tooLong && !saving;
  const showComposer = loaded && (viewerRole === 'mentor' || messages.length > 0);

  return (
    <div className="mt-3 w-full" data-testid={`session-note-${bookingId}`}>
      <button
        type="button"
        onClick={toggle}
        className="text-[10px] font-semibold uppercase tracking-wider text-primary hover:underline cursor-pointer"
        data-testid={`session-note-toggle-${bookingId}`}
      >
        {title}
        {unread ? (
          <span className="ml-2 normal-case tracking-normal text-on-surface" data-testid="session-note-unread">
            New
          </span>
        ) : null}
      </button>
      {open ? (
        <div className="mt-3 space-y-3 text-left">
          {loading ? <p className="text-body-md text-on-surface-variant">Loading note…</p> : null}
          {loaded && messages.length === 0 ? (
            <p className="text-body-md text-on-surface-variant" data-testid="session-note-empty">
              {viewerRole === 'mentee'
                ? `No note yet. ${expertName} can leave one after the session.`
                : `Leave a note for ${buyerName}. They can read it on their dashboard.`}
            </p>
          ) : null}
          {messages.map((message) => (
            <article key={message.id} className="rounded-md border border-outline-variant bg-surface px-3 py-2">
              <p className="text-[10px] uppercase tracking-wider text-on-surface-variant">
                {message.authorRole === 'mentor' ? expertName : buyerName}
                {' · '}
                <time dateTime={message.createdAt}>
                  {new Date(message.createdAt).toLocaleString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                </time>
              </p>
              <p className="mt-1 whitespace-pre-wrap text-body-md text-on-surface">{message.body}</p>
            </article>
          ))}
          {showComposer ? (
            <div>
              <label className="text-[10px] uppercase tracking-wider text-on-surface-variant" htmlFor={`session-note-body-${bookingId}`}>
                {messages.length === 0 ? 'Add a note' : 'Reply'}
              </label>
              <textarea
                id={`session-note-body-${bookingId}`}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                rows={4}
                maxLength={BOOKING_MESSAGE_MAX_CHARS + 200}
                className="mt-1 w-full rounded-md border border-outline-variant bg-surface px-3 py-2 text-body-md text-on-surface"
                data-testid={`session-note-body-${bookingId}`}
              />
              <div className="mt-1 flex items-center justify-between gap-3">
                <p className="text-[11px] text-on-surface-variant" data-testid="session-note-count">
                  {draft.trim().length} / {BOOKING_MESSAGE_MAX_CHARS}
                </p>
                <button
                  type="button"
                  onClick={() => void save()}
                  disabled={!canSave}
                  className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-4 text-label-sm font-semibold text-on-primary disabled:opacity-50"
                  data-testid={`session-note-save-${bookingId}`}
                >
                  {saving ? 'Saving…' : 'Save'}
                </button>
              </div>
            </div>
          ) : null}
          {error ? (
            <p className="text-body-md text-error" data-testid="session-note-error">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
