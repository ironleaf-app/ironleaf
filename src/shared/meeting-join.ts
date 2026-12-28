// SPDX-License-Identifier: AGPL-3.0-or-later
// End-to-end Meeting Hub pure helpers: safe HTTPS video call URL extraction (`parseMeetingJoinUrl`)
// and plain-English follow-up & client document chase email draft builders.


export type MeetingPlatform = 'teams' | 'meet' | 'zoom' | 'webex';

export interface MeetingJoinInfo {
  url: string;
  platform: MeetingPlatform;
  label: string;
}

export interface MeetingJoinSource {
  onlineMeetingUrl?: string | null;
  meetingLink?: string | null;
  location?: string | null;
  where?: string | null;
  description?: string | null;
}



function classifyMeetingUrl(rawUrl: string): MeetingJoinInfo | null {
  const trimmed = rawUrl.trim().replace(/[),.;\]>"']+$/g, '');
  if (!trimmed || trimmed.length > 2048) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  // Strict HTTPS only, never credentials or javascript/data/http schemes.
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null;
  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname;

  if (host === 'teams.microsoft.com' && /^\/(?:l\/meetup-join\/|meet\/)/i.test(pathname)) {
    return { url: parsed.toString(), platform: 'teams', label: 'Microsoft Teams' };
  }
  if (host === 'teams.live.com' && /^\/meet\/[A-Za-z0-9._-]+/i.test(pathname)) {
    return { url: parsed.toString(), platform: 'teams', label: 'Microsoft Teams' };
  }
  if (host === 'meet.google.com' && /^\/[a-z]{3}-[a-z]{4}-[a-z]{3}(?:\/|$)|^\/lookup\/[A-Za-z0-9_-]+/i.test(pathname)) {
    return { url: parsed.toString(), platform: 'meet', label: 'Google Meet' };
  }
  if ((host === 'zoom.us' || host.endsWith('.zoom.us')) && /^\/(?:j|my|w|wc\/join|s)\/[A-Za-z0-9._-]+/i.test(pathname)) {
    return { url: parsed.toString(), platform: 'zoom', label: 'Zoom' };
  }
  if ((host === 'webex.com' || host.endsWith('.webex.com')) && /^\/(?:meet|join|wbxmjs|webappng|[a-z0-9_-]+\/(?:j|e)\.php)\b/i.test(pathname)) {
    return { url: parsed.toString(), platform: 'webex', label: 'Webex' };
  }
  return null;
}

/**
 * Extracts a safe HTTPS video-call join URL (Microsoft Teams, Google Meet, Zoom, Webex) from a
 * calendar event's `onlineMeetingUrl`, `meetingLink`, `location`, `where`, or `description`.
 * Rejects non-HTTPS, `javascript:`, credentialed, malformed, or unrecognised URLs.
 */
export function parseMeetingJoinUrl(event: MeetingJoinSource | null | undefined): MeetingJoinInfo | null {
  if (!event) return null;
  const fields = [event.onlineMeetingUrl, event.meetingLink, event.location, event.where, event.description];
  for (const field of fields) {
    if (typeof field !== 'string' || !field.trim()) continue;
    // Direct URL field first
    const direct = classifyMeetingUrl(field);
    if (direct) return direct;
    // Extract embedded HTTPS URLs from free-form text
    for (const match of field.matchAll(/https:\/\/[^\s<>"{}|\\^`[\]]+/gi)) {
      const info = classifyMeetingUrl(match[0]);
      if (info) return info;
    }
  }
  return null;
}


