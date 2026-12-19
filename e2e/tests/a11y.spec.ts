import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { signUpAndLogIn } from './helpers';

async function criticalOrSerious(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  return results.violations
    .filter((v) => v.impact === 'critical' || v.impact === 'serious')
    .map((v) => `${v.id}: ${v.help}`);
}

test('Login and Sign-up pages have no critical or serious axe violations (NFR-007)', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByLabel('Username')).toBeVisible();
  expect(await criticalOrSerious(page)).toEqual([]);
  await page.goto('/signup');
  await expect(page.getByLabel('First Name')).toBeVisible();
  expect(await criticalOrSerious(page)).toEqual([]);
});

test('Home and Cart pages have no critical or serious axe violations (NFR-007)', async ({ page }) => {
  await signUpAndLogIn(page);
  await expect(page.getByRole('button', { name: 'Add to Cart' }).first()).toBeVisible();
  expect(await criticalOrSerious(page)).toEqual([]);
  await page.getByRole('button', { name: 'Add to Cart' }).first().click();
  await page.getByRole('link', { name: /Cart,/ }).click();
  await expect(page.getByRole('heading', { name: 'Your Cart' })).toBeVisible();
  expect(await criticalOrSerious(page)).toEqual([]);
});
