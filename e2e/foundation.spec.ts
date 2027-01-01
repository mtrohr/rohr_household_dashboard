import { type Browser, expect, type Page, test } from '@playwright/test';

const WALL = { width: 1920, height: 1080 };
const SMALL_WALL = { width: 1366, height: 768 };
const PHONE = { width: 390, height: 844 };

const shot = (page: Page, name: string) => page.screenshot({ path: `screenshots/${name}.png` });

/** Design rules a machine can check: target size, text size, no sideways scroll. */
async function checkRules(page: Page, minTarget: number, minText: number) {
  const problems = await page.evaluate(
    ({ minTarget, minText }) => {
      const found: string[] = [];
      for (const el of document.querySelectorAll<HTMLElement>('button, input, select')) {
        const box = el.getBoundingClientRect();
        if (!box.width) continue;
        if (box.height < minTarget - 0.5 || box.width < minTarget - 0.5) {
          found.push(`target ${el.textContent || el.ariaLabel}: ${Math.round(box.width)}x${Math.round(box.height)}`);
        }
      }
      for (const el of document.querySelectorAll<HTMLElement>('#root *')) {
        const own = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
        const size = parseFloat(getComputedStyle(el).fontSize);
        if (own && el.getBoundingClientRect().width && size < minText) found.push(`text ${el.textContent}: ${size}px`);
      }
      if (document.documentElement.scrollWidth > window.innerWidth) found.push('page scrolls sideways');
      return found;
    },
    { minTarget, minText },
  );
  expect(problems).toEqual([]);
}

/** Types on the built-in wall keyboard. */
async function typeOnKeyboard(page: Page, text: string) {
  const keyboard = page.getByRole('group', { name: 'Keyboard' });
  for (const char of text) await keyboard.getByRole('button', { name: char, exact: true }).tap();
}

async function pin(page: Page, digits: string) {
  const dialog = page.getByRole('dialog', { name: 'Parent PIN' });
  for (const d of digits) await dialog.getByRole('button', { name: d, exact: true }).tap();
  await dialog.getByRole('button', { name: 'Unlock' }).tap();
}

const newPage = async (browser: Browser, viewport: typeof WALL) =>
  (await browser.newContext({ viewport, hasTouch: true, serviceWorkers: 'block' })).newPage();

test('setup on the wall, pair a phone, and see changes live', async ({ browser }) => {
  const wall = await newPage(browser, WALL);
  await wall.goto('/?wall=1');
  await expect(wall.getByRole('heading', { name: 'Set up Family Hub' })).toBeVisible();

  await wall.getByLabel('Name').first().tap();
  await typeOnKeyboard(wall, 'Alex');
  await expect(wall.getByLabel('Name').first()).toHaveValue('Alex');
  await wall.getByLabel('PIN, 4 to 8 digits').tap();
  await typeOnKeyboard(wall, '1234');
  await shot(wall, 'setup-wall-keyboard');
  await wall.getByRole('button', { name: 'Done' }).tap();

  for (const name of ['Sam', 'Robin', 'Juno', 'Theo']) {
    await wall.getByRole('button', { name: 'Add another person' }).tap();
    await wall.getByLabel('Name').first().fill(name);
  }
  await wall.getByLabel('Name').first().blur();
  await checkRules(wall, 56, 18);
  await wall.getByRole('button', { name: 'Finish setup' }).tap();

  await expect(wall.getByRole('heading', { name: 'Theo' })).toBeVisible();
  await checkRules(wall, 56, 18);
  await shot(wall, 'home-wall-1920');
  await wall.setViewportSize(SMALL_WALL);
  await checkRules(wall, 56, 18);
  await shot(wall, 'home-wall-1366');
  await wall.setViewportSize(WALL);

  // Parent PIN opens settings, where a phone gets its code.
  await wall.getByRole('button', { name: 'Settings' }).tap();
  await pin(wall, '0000');
  await expect(wall.getByText('Wrong PIN.')).toBeVisible();
  await pin(wall, '1234');
  await wall.getByRole('button', { name: 'Pair a phone' }).tap();
  const code = await wall.locator('.code').innerText();
  await checkRules(wall, 56, 18);
  await shot(wall, 'settings-wall');

  const phone = await newPage(browser, PHONE);
  await phone.goto('/');
  await expect(phone.getByRole('heading', { name: 'Pair this screen' })).toBeVisible();
  await checkRules(phone, 44, 15);
  await shot(phone, 'pair-phone');
  for (const d of code) await phone.getByRole('button', { name: d, exact: true }).tap();
  await phone.getByRole('button', { name: 'Pair', exact: true }).tap();
  await expect(phone.getByRole('button', { name: 'This week' })).toBeVisible();
  await checkRules(phone, 44, 15);
  await shot(phone, 'home-phone');

  // A change on the wall reaches the phone within 2 seconds.
  await wall.getByRole('button', { name: /^Sam ?Kid$/ }).tap();
  await wall.getByLabel('Name').first().fill('Samira');
  await wall.getByRole('button', { name: 'Save' }).tap();
  await expect(phone.getByRole('button', { name: /Samira/ })).toBeVisible({ timeout: 2000 });

  await wall.getByRole('button', { name: 'Lock and go home' }).tap();
  await wall.getByRole('button', { name: 'Settings' }).tap();
  await expect(wall.getByRole('dialog', { name: 'Parent PIN' })).toBeVisible();
});

test('board test page shows its meters', async ({ browser }) => {
  const page = await newPage(browser, WALL);
  await page.goto('/board-test');
  await expect(page.getByText('Frames/s')).toBeVisible();
  const stage = page.locator('.stage');

  // Real touch events: a cancelled gesture would leave the week where it was.
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: 600 }] });
  await touch('touchStart', 1500);
  for (let x = 1500; x > 600; x -= 30) {
    await touch('touchMove', x);
    await page.waitForTimeout(16);
  }
  await touch('touchEnd', 600);
  await expect(stage.locator('.test-week').nth(1).getByText('week 1').first()).toBeAttached();
  await expect(page.getByText(/fps of 1/)).toBeVisible();
  expect(await page.evaluate(() => String(getSelection()))).toBe('');
  await shot(page, 'board-test-week');
  // Chromium drops a tap that lands in the same instant a flick ends.
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Photo loop' }).tap();
  await expect(stage.locator('img').first()).toBeAttached();
  await shot(page, 'board-test-photos');
});
