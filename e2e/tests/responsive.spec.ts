import { expect, test, type Page } from '@playwright/test';
import { signUpAndLogIn } from './helpers';

// Runs in both projects: 1280 px and 360 px viewports (NFR-006).
async function hasHorizontalScroll(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
}

test('no page-level horizontal scroll on Login, Sign-up, Home and Cart (NFR-006)', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByLabel('Username')).toBeVisible();
  expect(await hasHorizontalScroll(page)).toBe(false);
  await page.goto('/signup');
  await expect(page.getByLabel('First Name')).toBeVisible();
  expect(await hasHorizontalScroll(page)).toBe(false);

  await signUpAndLogIn(page);
  await expect(page.getByRole('button', { name: 'Add to Cart' }).first()).toBeVisible();
  expect(await hasHorizontalScroll(page)).toBe(false);
  await page.getByRole('button', { name: 'Add to Cart' }).first().click();
  await page.getByRole('link', { name: /Cart,/ }).click();
  await expect(page.getByRole('heading', { name: 'Your Cart' })).toBeVisible();
  expect(await hasHorizontalScroll(page)).toBe(false);
});
