import { calendarQuery, fetchCalendarObjects, fetchCalendars, fetchHomeUrl, fetchPrincipalUrl } from 'tsdav';

export const ICLOUD_URL = 'https://caldav.icloud.com/';

export class AuthError extends Error {
  constructor() {
    super('Apple refused the password.');
  }
}

/** Only requests that read. Nothing this app sends to CalDAV changes anything. */
const READ_METHODS = ['PROPFIND', 'REPORT', 'GET'];
const isApple = (url: URL) => url.protocol === 'https:' && /(^|\.)icloud\.com$/.test(url.hostname);

/**
 * Wraps fetch for the CalDAV library: read methods only, Apple hosts only (the password goes
 * with each request), and any incomplete answer is an error, so a bad response never looks empty.
 */
export function readOnlyFetch(base: typeof fetch): typeof fetch {
  return async (input, init = {}) => {
    const method = (init.method ?? 'GET').toUpperCase();
    if (!READ_METHODS.includes(method)) throw new Error(`CalDAV ${method} is not allowed. iCloud is read only.`);
    let url = new URL(input instanceof Request ? input.url : String(input));
    for (let hop = 0; hop < 5; hop++) {
      if (!isApple(url)) throw new Error(`Refusing to send the Apple password to ${url.hostname}.`);
      const response = await base(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(30_000) });
      if (response.status === 401) throw new AuthError();
      // The library reads redirects itself during discovery.
      if (init.redirect === 'manual') return response;
      const location = response.headers.get('location');
      if (response.status >= 300 && response.status < 400 && location) {
        url = new URL(location, url);
        continue;
      }
      const isXml = response.headers.get('content-type')?.includes('xml');
      if (method !== 'GET' && (response.status !== 207 || !isXml)) {
        throw new Error(`iCloud answered ${response.status} to ${method}.`);
      }
      return response;
    }
    throw new Error('iCloud redirected too many times.');
  };
}

export interface RemoteCalendar {
  url: string;
  name: string;
  ctag: string | null;
}

export interface CaldavClient {
  calendars(): Promise<RemoteCalendar[]>;
  /** Every event in a calendar with its ETag. */
  list(calendarUrl: string): Promise<{ href: string; etag: string }[]>;
  fetch(calendarUrl: string, hrefs: string[]): Promise<{ href: string; etag: string; ics: string }[]>;
}

export function icloudClient(username: string, password: string, base: typeof fetch = fetch): CaldavClient {
  const request = readOnlyFetch(base);
  const headers = { authorization: `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}` };
  const account = { serverUrl: ICLOUD_URL, rootUrl: ICLOUD_URL, accountType: 'caldav' as const };
  let home: Promise<string> | undefined;
  const homeUrl = () =>
    (home ??= (async () => {
      const principalUrl = await fetchPrincipalUrl({ account, headers, fetch: request });
      return fetchHomeUrl({ account: { ...account, principalUrl }, headers, fetch: request });
    })());

  return {
    async calendars() {
      const found = await fetchCalendars({
        account: { ...account, homeUrl: await homeUrl() },
        headers,
        fetch: request,
      });
      return found
        .filter((c) => !c.components?.length || c.components.includes('VEVENT'))
        .map((c) => ({
          url: c.url,
          name: typeof c.displayName === 'string' && c.displayName ? c.displayName : 'Calendar',
          ctag: c.ctag ? String(c.ctag) : null,
        }));
    },

    async list(calendarUrl) {
      const responses = await calendarQuery({
        url: calendarUrl,
        props: { 'd:getetag': {} },
        filters: [
          {
            'comp-filter': {
              _attributes: { name: 'VCALENDAR' },
              'comp-filter': { _attributes: { name: 'VEVENT' } },
            },
          },
        ],
        depth: '1',
        headers,
        fetch: request,
      });
      return responses.flatMap((r) => {
        if (!r.href) return [];
        if (!r.ok) throw new Error(`iCloud could not list an event (${r.status}).`);
        const href = new URL(r.href, calendarUrl).pathname;
        const etag: unknown = r.props?.getetag;
        return href.endsWith('.ics') && etag ? [{ href, etag: String(etag) }] : [];
      });
    },

    async fetch(calendarUrl, hrefs) {
      const result = [];
      for (let i = 0; i < hrefs.length; i += 50) {
        const objects = await fetchCalendarObjects({
          calendar: { url: calendarUrl },
          objectUrls: hrefs.slice(i, i + 50),
          headers,
          fetch: request,
        });
        for (const object of objects) {
          if (typeof object.data !== 'string' || !object.etag) throw new Error('iCloud sent an event without data.');
          result.push({ href: new URL(object.url).pathname, etag: String(object.etag), ics: object.data });
        }
      }
      return result;
    },
  };
}
