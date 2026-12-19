import { expect, test } from '@playwright/test';
import { signUpAndLogIn } from './helpers';

/**
 * FR-033: no checkout, buy, order or payment anywhere. Whole-word phrases on visible text and accessible
 * names only (DR-018): a bare "order" or "buy" substring is not a violation.
 */
const FORBIDDEN = /\b(checkout|check out|buy now|place order|proceed to payment|pay now|payment)\b/i;
const ROUTES = ['/checkout', '/payment', '/order'];

async function assertClean(page: import('@playwright/test').Page): Promise<void> {
  const visible = await page.evaluate(() => document.body.innerText);
  expect(visible).not.toMatch(FORBIDDEN);
  const names = await page.evaluate(() =>
    [...document.querySelectorAll('button, a, [role="button"], [role="link"]')].map(
      (el) => `${el.getAttribute('aria-label') ?? ''} ${(el as HTMLElement).innerText ?? ''}`,
    ),
  );
  for (const n of names) expect(n).not.toMatch(FORBIDDEN);
}

test('no checkout or payment text on Login, Sign-up, Home or Cart (FR-033, AC-015)', async ({ page }) => {
  for (const p of ['/login', '/signup']) {
    await page.goto(p);
    await expect(page.getByRole('button').first()).toBeVisible();
    await assertClean(page);
  }
  await signUpAndLogIn(page);
  await assertClean(page);
  await page.getByRole('button', { name: 'Add to Cart' }).first().click();
  await page.getByRole('link', { name: /Cart,/ }).click();
  await expect(page.getByRole('heading', { name: 'Your Cart' })).toBeVisible();
  await assertClean(page);
});

test('/checkout, /payment and /order are not routes (FR-033)', async ({ page, request }) => {
  await signUpAndLogIn(page);
  for (const route of ROUTES) {
    await page.goto(route);
    await expect(page).toHaveURL(/\/$/); // unknown route redirects to home
    const api = await request.get(`/api${route}`);
    expect(api.status()).toBe(404);
  }
});

test('the app does not claim a real brand (FR-034)', async ({ page }) => {
  await page.goto('/login');
  const html = (await page.content()).toLowerCase();
  expect(html).not.toContain('amazon');
});
