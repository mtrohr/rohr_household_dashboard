import { expect, type Page } from '@playwright/test';

export const WALL = { width: 1920, height: 1080 };
export const SMALL_WALL = { width: 1366, height: 768 };
export const PHONE = { width: 390, height: 844 };

export const shot = (page: Page, name: string) => page.screenshot({ path: `screenshots/${name}.png` });

/** Design rules a machine can check: target size, text size, no sideways scroll. */
export async function checkRules(page: Page, minTarget: number, minText: number) {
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
