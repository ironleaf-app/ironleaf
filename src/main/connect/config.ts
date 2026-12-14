// SPDX-License-Identifier: AGPL-3.0-or-later
// Outlook (Microsoft 365) and Google Calendar connections (4.0): which app Ironleaf signs in as at each, what it asks
// for, and where. Both are public clients: the person signs in in their own browser (authorisation code with PKCE,
// RFC 7636), and the browser comes back to a loopback address on this PC (RFC 8252; src/main/account/loopback.ts),
// http://127.0.0.1:<a free port>/callback. No password ever passes through Ironleaf.
//
// The app registrations:
//   Microsoft (Entra ID, "Accounts in any organisational directory and personal Microsoft accounts"): a "Mobile and
//     desktop applications" platform with the redirect URI http://127.0.0.1/callback. Entra ignores the port on a
//     loopback address, so the free port Ironleaf picks each time still matches. Delegated Graph permissions as in
//     MICROSOFT_SCOPES. No secret.
//   Google (Cloud console, OAuth client of type "Desktop app"): loopback redirects on 127.0.0.1 with any port are
//     allowed for that type without listing them. Scopes as in GOOGLE_SCOPES. Google gives a desktop client a
//     "secret" that its own documents say is not confidential in an installed app; it is sent with the token requests
//     because Google asks for it, and protects nothing.
//
// Until the real IDs are filled in below, each connection says plainly that this build isn't set up for it, and the
// rest of Ironleaf is unaffected. A person (or their IT) can paste their own app's client ID in Settings instead.

export type Provider = 'microsoft' | 'google';
export const PROVIDERS: readonly Provider[] = ['microsoft', 'google'];

// The built-in apps' IDs are filled in when a release is built (electron.vite.config.ts reads NV_CONNECT_APPS, a JSON
// object {microsoft, googleId, googleSecret}), so the public source carries placeholders only. Google's desktop
// "secret" is not confidential (see above), but keeping it out of the source keeps secret scanners quiet.
declare const __NV_CONNECT_APPS__: string | undefined;
const BAKED: { microsoft?: string; googleId?: string; googleSecret?: string } = (() => {
  try {
    return typeof __NV_CONNECT_APPS__ === 'string' && __NV_CONNECT_APPS__ ? JSON.parse(__NV_CONNECT_APPS__) : {};
  } catch {
    return {};
  }
})();
/** The Entra app's Application (client) ID. */
export const MICROSOFT_CLIENT_ID = BAKED.microsoft || 'REPLACE-microsoft-client-id';
/** The Google Cloud OAuth client's ID (type Desktop app). */
export const GOOGLE_CLIENT_ID = BAKED.googleId || 'REPLACE-google-client-id';
/** The same Google client's desktop "secret" (not confidential: see above). */
export const GOOGLE_CLIENT_SECRET = BAKED.googleSecret || 'REPLACE-google-client-secret';

export const isPlaceholder = (v: string | undefined): boolean => !v || v.startsWith('REPLACE-');

export const MICROSOFT_AUTHORITY = 'https://login.microsoftonline.com/common';
export const MICROSOFT_SCOPES = ['offline_access', 'User.Read', 'Calendars.ReadWrite', 'Tasks.ReadWrite', 'Mail.Read'] as const;
export const GOOGLE_SCOPES = ['https://www.googleapis.com/auth/calendar.events', 'https://www.googleapis.com/auth/calendar.readonly'] as const;
/** The loopback path the browser comes back to (the port is free-picked each sign-in). */
export const REDIRECT_PATH = '/callback';

export interface Endpoints {
  authorize: string;
  token: string;
  /** Where a token is revoked at sign-out (Google only; Microsoft has no revocation endpoint for public clients). */
  revoke?: string;
  /** The API's base, no trailing slash. */
  api: string;
}

export const MICROSOFT_ENDPOINTS: Endpoints = {
  authorize: `${MICROSOFT_AUTHORITY}/oauth2/v2.0/authorize`,
  token: `${MICROSOFT_AUTHORITY}/oauth2/v2.0/token`,
  api: 'https://graph.microsoft.com/v1.0',
};
export const GOOGLE_ENDPOINTS: Endpoints = {
  authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
  token: 'https://oauth2.googleapis.com/token',
  revoke: 'https://oauth2.googleapis.com/revoke',
  api: 'https://www.googleapis.com/calendar/v3',
};

export interface ProviderConfig {
  provider: Provider;
  clientId: string;
  /** Google's desktop "secret" (never for Microsoft). */
  clientSecret?: string;
  scope: string;
  endpoints: Endpoints;
  /** Sign-in can work in this build (a real client ID, built in or the person's own). */
  configured: boolean;
  /** The person pasted their own app's client ID (Settings, Advanced). */
  own: boolean;
}

/** A client ID as pasted: letters, digits, dots, dashes and underscores only (a GUID, or Google's
 *  "…apps.googleusercontent.com"); anything else is no ID at all. */
export function cleanClientId(raw: unknown): string {
  const v = typeof raw === 'string' ? raw.trim() : '';
  return /^[A-Za-z0-9._-]{8,200}$/.test(v) ? v : '';
}
export function cleanClientSecret(raw: unknown): string {
  const v = typeof raw === 'string' ? raw.trim() : '';
  return /^[A-Za-z0-9._~-]{8,200}$/.test(v) ? v : '';
}

/** Which app a provider signs in as: the person's own when they pasted one, else the built-in one. `endpoints` lets
 *  the checks point it at their stand-in servers. */
export function providerConfig(provider: Provider, o: { ownClientId?: string; ownClientSecret?: string; endpoints?: Endpoints } = {}): ProviderConfig {
  const ownId = cleanClientId(o.ownClientId);
  if (provider === 'microsoft') {
    const clientId = ownId || MICROSOFT_CLIENT_ID;
    return { provider, clientId, scope: MICROSOFT_SCOPES.join(' '), endpoints: o.endpoints ?? MICROSOFT_ENDPOINTS, configured: !isPlaceholder(clientId), own: !!ownId };
  }
  const ownSecret = cleanClientSecret(o.ownClientSecret);
  const clientId = ownId || GOOGLE_CLIENT_ID;
  const clientSecret = ownId ? ownSecret : GOOGLE_CLIENT_SECRET;
  return { provider, clientId, ...(clientSecret && !isPlaceholder(clientSecret) ? { clientSecret } : {}), scope: GOOGLE_SCOPES.join(' '), endpoints: o.endpoints ?? GOOGLE_ENDPOINTS, configured: !isPlaceholder(clientId), own: !!ownId };
}

/** What each connection is called where people see it. */
export const PROVIDER_NAME: Record<Provider, string> = { microsoft: 'Microsoft 365 / Outlook', google: 'Google Calendar' };
/** The calendar's own name, for actions ("Put on your Outlook calendar"). */
export const CALENDAR_NAME: Record<Provider, string> = { microsoft: 'Outlook', google: 'Google Calendar' };

/** The plain words for a build that has no app registered for a provider. */
export function notSetUpWords(provider: Provider): string {
  return provider === 'microsoft'
    ? 'This copy of Ironleaf isn’t set up to connect to Microsoft 365 yet. If your IT team has its own app for Ironleaf, paste its client ID under Advanced.'
    : 'This copy of Ironleaf isn’t set up to connect to Google Calendar yet. If you have your own Google app for Ironleaf, paste its client ID and secret under Advanced.';
}
