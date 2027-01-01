/** A made-up CalDAV server shaped like iCloud: discovery on one host, calendars on another. */
export function fakeIcloud() {
  const state = {
    password: 'abcd-efgh-ijkl-mnop',
    /** href to [etag, ics] */
    events: new Map<string, [string, string]>(),
    ctag: 1,
    /** Fail the next calendar-multiget. */
    breakFetch: false,
    requests: [] as { method: string; url: string }[],
  };
  const HOME = 'https://p42-caldav.icloud.com';

  const multistatus = (responses: string[]) =>
    new Response(
      `<?xml version="1.0" encoding="UTF-8"?><multistatus xmlns="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:cs="http://calendarserver.org/ns/">${responses.join('')}</multistatus>`,
      { status: 207, headers: { 'content-type': 'text/xml; charset=utf-8' } },
    );
  const response = (href: string, prop: string) =>
    `<response><href>${href}</href><propstat><prop>${prop}</prop><status>HTTP/1.1 200 OK</status></propstat></response>`;
  const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');

  const handle = async (input: string | URL | Request, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    const body = String(init.body ?? '');
    state.requests.push({ method, url: url.href });
    const auth = new Headers(init.headers).get('authorization') ?? '';
    if (atob(auth.replace('Basic ', '')) !== `family@example.com:${state.password}`) {
      return new Response('', { status: 401 });
    }
    if (url.pathname.startsWith('/.well-known')) return new Response('', { status: 404 });
    if (body.includes('current-user-principal')) {
      return multistatus([
        response('/', '<current-user-principal><href>/123/principal/</href></current-user-principal>'),
      ]);
    }
    if (body.includes('calendar-home-set')) {
      return multistatus([
        response('/123/principal/', `<c:calendar-home-set><href>${HOME}/123/calendars/</href></c:calendar-home-set>`),
      ]);
    }
    if (url.pathname === '/123/calendars/') {
      return multistatus([
        response('/123/calendars/', '<resourcetype><collection/></resourcetype>'),
        response(
          '/123/calendars/home/',
          `<displayname>Home</displayname><resourcetype><collection/><c:calendar/></resourcetype><cs:getctag>ctag-${state.ctag}</cs:getctag><c:supported-calendar-component-set><c:comp name="VEVENT"/></c:supported-calendar-component-set>`,
        ),
        response(
          '/123/calendars/tasks/',
          '<displayname>Reminders</displayname><resourcetype><collection/><c:calendar/></resourcetype><c:supported-calendar-component-set><c:comp name="VTODO"/></c:supported-calendar-component-set>',
        ),
      ]);
    }
    if (body.includes('supported-report-set')) return multistatus([response(url.pathname, '<supported-report-set/>')]);
    if (body.includes('calendar-query')) {
      return multistatus([...state.events].map(([href, [etag]]) => response(href, `<getetag>"${etag}"</getetag>`)));
    }
    if (body.includes('calendar-multiget')) {
      if (state.breakFetch) return new Response('busy', { status: 503 });
      return multistatus(
        [...state.events]
          .filter(([href]) => body.includes(href))
          .map(([href, [etag, ics]]) =>
            response(href, `<getetag>"${etag}"</getetag><c:calendar-data>${escape(ics)}</c:calendar-data>`),
          ),
      );
    }
    return new Response('', { status: 404 });
  };

  const put = (name: string, etag: string, title: string, day: string) => {
    const ics = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:${name}\r\nSUMMARY:${title}\r\nDTSTART;TZID=America/Chicago:${day}T090000\r\nDTEND;TZID=America/Chicago:${day}T100000\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
    state.events.set(`/123/calendars/home/${name}.ics`, [etag, ics]);
    state.ctag++;
  };

  return { state, fetch: handle as typeof fetch, put };
}
