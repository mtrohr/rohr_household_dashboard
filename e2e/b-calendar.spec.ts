import { addDays, dateIn, weekOf } from '../packages/shared/src/dates';
import { type APIRequestContext, type Browser, expect, type Page, test } from '@playwright/test';
import { checkRules, PHONE, shot, SMALL_WALL, WALL } from './helpers';

const HEADERS = { 'x-family-hub': '1' };
const ZONE = 'America/Chicago';

const open = async (browser: Browser, viewport: typeof WALL, storageState?: string) =>
  (
    await browser.newContext({
      viewport,
      hasTouch: true,
      serviceWorkers: 'block',
      ...(storageState ? { storageState } : {}),
    })
  ).newPage();

/** Made-up events: five people, a long title, and twelve events on one day. */
async function seed(api: APIRequestContext) {
  const members = (await (await api.get('/api/members')).json()) as { id: string; name: string }[];
  const id = (i: number) => members[i % members.length]!.id;
  const today = dateIn(ZONE, new Date());
  const week = weekOf(today);
  const add = (title: string, date: string, time: string | null, who: number | null, repeat = 'none') =>
    api.post('/api/hub-events', {
      headers: HEADERS,
      data: {
        title,
        memberId: who === null ? null : id(who),
        allDay: time === null,
        startDate: date,
        endDate: date,
        ...(time
          ? { startTime: time, endTime: `${String(Number(time.slice(0, 2)) + 1).padStart(2, '0')}${time.slice(2)}` }
          : {}),
        repeat,
      },
    });
  const busy = [
    'Zero hour band',
    'Furnace inspection',
    'Dentist',
    'Orthodontist follow-up for the lower retainer',
    'Speech',
    'Art club',
    'Basketball',
    'Math tutoring',
    'Pick up dry cleaning',
    'Swim lesson',
    'Parent teacher conferences, gym B',
  ];
  const times = ['07:15', '08:00', '09:30', '11:00', '13:45', '15:00', '15:45', '16:15', '17:00', '17:30', '19:00'];
  for (const [i, title] of busy.entries()) await add(title, today, times[i]!, i === 10 ? null : i);
  await add('Early dismissal 1:30', today, null, null);
  await add('Piano lesson', week[1]!, '16:15', 1, 'weekly');
  await add('Brunch with the neighbors', week[0]!, '10:30', null);
  await add('Gymnastics meet', week[6]!, '09:00', 3);
  await add('No school: teacher work day', week[5]!, null, null);
  await add('Scouts', addDays(week[3]!, 7), '18:00', 1, 'weekly');
}

test('calendar views, a new event, undo, and calendar settings', async ({ browser }) => {
  const wall = await open(browser, WALL, 'screenshots/wall-state.json');
  await wall.goto('/?wall=1');
  await seed(wall.request);
  await expect(wall.getByText('Furnace inspection')).toBeVisible();

  const views = async (page: Page, size: string, target: number, text: number) => {
    for (const view of ['Today', 'Week', 'Month', 'Agenda']) {
      await page.getByRole('group', { name: 'View' }).getByRole('button', { name: view }).tap();
      await checkRules(page, target, text);
      await shot(page, `calendar-${view.toLowerCase()}-${size}`);
    }
    await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Week' }).tap();
  };
  await views(wall, '1920', 56, 18);
  await wall.setViewportSize(SMALL_WALL);
  await views(wall, '1366', 56, 18);
  await wall.setViewportSize(WALL);

  // A sideways swipe changes the week without opening anything.
  const range = await wall.locator('.bar .range').innerText();
  const cdp = await wall.context().newCDPSession(wall);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: 500 }] });
  await touch('touchStart', 1500);
  for (let x = 1500; x >= 900; x -= 50) {
    await touch('touchMove', x);
    await wall.waitForTimeout(16);
  }
  // A finger that stops before lifting leaves no fling behind.
  await wall.waitForTimeout(150);
  await touch('touchEnd', 900);
  await expect(wall.locator('.bar .range')).not.toHaveText(range);
  await expect(wall.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Week' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await wall.waitForTimeout(500);
  await wall.getByRole('button', { name: /Back to today/ }).tap();
  await expect(wall.locator('.bar .range')).toHaveText(range);

  // Add an event with the on-screen keyboard and the pickers.
  await wall.getByRole('button', { name: 'Add event' }).tap();
  await wall.getByLabel('Name').tap();
  const keyboard = wall.getByRole('group', { name: 'Keyboard' });
  for (const char of 'Vet') await keyboard.getByRole('button', { name: char, exact: true }).tap();
  await keyboard.getByRole('button', { name: 'Done' }).tap();
  await wall.getByRole('button', { name: /^Starts/ }).tap();
  await wall.getByRole('group', { name: 'Hour' }).getByRole('button', { name: '3', exact: true }).tap();
  await checkRules(wall, 56, 18);
  await shot(wall, 'event-form-1920');
  await wall.getByRole('button', { name: 'Save event' }).tap();
  await expect(wall.locator('.event-line', { hasText: 'Vet' })).toBeVisible();

  // Open the day, remove the event, and undo.
  await wall
    .getByRole('button', { name: /^Open / })
    .nth(new Date(`${dateIn(ZONE, new Date())}T00:00:00Z`).getUTCDay())
    .tap();
  await wall.getByRole('button', { name: /Vet/ }).tap();
  await checkRules(wall, 56, 18);
  await shot(wall, 'event-detail-1920');
  await wall.getByRole('button', { name: 'Remove', exact: true }).tap();
  await expect(wall.getByRole('button', { name: /Vet/ })).toHaveCount(0);
  await wall.getByRole('button', { name: 'Undo' }).tap();
  await expect(wall.getByRole('button', { name: /Vet/ })).toBeVisible();

  // Calendar settings sit behind the PIN.
  await wall.getByRole('button', { name: 'Settings' }).tap();
  const pin = wall.getByRole('dialog', { name: 'Parent PIN' });
  for (const d of '1234') await pin.getByRole('button', { name: d, exact: true }).tap();
  await pin.getByRole('button', { name: 'Unlock' }).tap();
  await wall.getByRole('button', { name: 'Connect iCloud' }).tap();
  await expect(wall.getByText('account.apple.com')).toBeVisible();
  await wall.getByRole('button', { name: 'Make an address' }).tap();
  const address = await wall.locator('.address').innerText();
  expect(await (await wall.request.get(address)).text()).toContain('SUMMARY:Vet');
  await checkRules(wall, 56, 18);
  await shot(wall, 'calendar-settings-1920');

  // A refused Apple password keeps the events and says what to do. The failure is simulated here.
  await wall.getByRole('button', { name: 'Lock and go home' }).tap();
  await wall.route('**/api/calendar?*', async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as object;
    const source = { id: 'x', label: 'family@example.com', status: 'auth_failed', lastOkAt: '2026-01-01T15:00:00Z' };
    await route.fulfill({ response, json: { ...body, sources: [source] } });
  });
  await wall.reload();
  await expect(wall.getByRole('status')).toContainText('Apple refused the password');
  await expect(wall.getByRole('status')).toContainText('Last updated');
  await checkRules(wall, 56, 18);
  await shot(wall, 'calendar-sync-failed-1920');
  await wall.unroute('**/api/calendar?*');
  await wall.getByRole('button', { name: 'Settings' }).tap();
  for (const d of '1234') await pin.getByRole('button', { name: d, exact: true }).tap();
  await pin.getByRole('button', { name: 'Unlock' }).tap();

  // A phone sees the same events.
  await wall.getByRole('button', { name: 'Pair a phone' }).tap();
  const code = await wall.locator('.code').innerText();
  const phone = await open(browser, PHONE);
  await phone.goto('/');
  for (const d of code) await phone.getByRole('button', { name: d, exact: true }).tap();
  await phone.getByRole('button', { name: 'Pair', exact: true }).tap();
  await expect(phone.getByRole('button', { name: /Furnace inspection/ })).toBeVisible();
  await views(phone, 'phone', 44, 12);
});
