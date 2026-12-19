import { expect, test } from '@playwright/test';
import { logIn, signUpAndLogIn, uniqueEmail, signUp } from './helpers';

test('shopper flow: sign up, log in, add to cart, view cart (NFR-008, AC-003, AC-006, AC-010, AC-012)', async ({
  page,
}) => {
  await signUpAndLogIn(page);
  await expect(page.getByRole('navigation', { name: 'Categories' })).toBeVisible();

  const first = page
    .getByRole('listitem')
    .filter({ has: page.getByRole('button', { name: 'Add to Cart' }) })
    .first();
  await first.getByRole('button', { name: 'Add to Cart' }).click();
  await expect(page.getByTestId('cart-count')).toHaveText('1');
  await first.getByRole('button', { name: 'Add to Cart' }).click();
  await expect(page.getByTestId('cart-count')).toHaveText('2');

  await page.getByRole('link', { name: /Cart, 2 items/ }).click();
  await expect(page.getByRole('heading', { name: 'Your Cart' })).toBeVisible();
  await expect(page.getByTestId('total-items')).toHaveText('2');
  await expect(
    page.getByRole('listitem').filter({ has: page.getByRole('button', { name: 'Remove' }) }),
  ).toHaveCount(1);
});

test('category filter shows only that category and "All" restores the list (AC-008, AC-024)', async ({
  page,
}) => {
  await signUpAndLogIn(page);
  const all = await page.getByRole('button', { name: 'Add to Cart' }).count();
  await page.getByRole('button', { name: 'Mobiles' }).click();
  await expect(page.getByRole('heading', { name: /Smartphone|Phone/ }).first()).toBeVisible();
  const mobiles = await page.getByRole('button', { name: 'Add to Cart' }).count();
  expect(mobiles).toBeGreaterThanOrEqual(5);
  expect(mobiles).toBeLessThan(all);
  await page.getByRole('button', { name: 'All' }).click();
  await expect(page.getByRole('button', { name: 'Add to Cart' })).toHaveCount(all);
});

test('wrong password shows one message and stays on the form (AC-007)', async ({ page }) => {
  const email = uniqueEmail();
  await signUp(page, email);
  await page.getByLabel('Username').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('example-wrong1');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('alert')).toHaveText('Invalid username or password');
  await logIn(page, email);
  await expect(page.getByText('Hello, Asha')).toBeVisible();
});

test('edge fixtures: "Not Found" rating and placeholder image (AC-036)', async ({ page }) => {
  await signUpAndLogIn(page);
  await expect(page.getByText('Fixture Unrated Item')).toBeVisible();
  const card = page.getByRole('listitem').filter({ hasText: 'Fixture Unrated Item' });
  await expect(card.getByText('Not Found')).toBeVisible();
  const missing = page.getByRole('listitem').filter({ hasText: 'Fixture Missing Image File Item' });
  await expect(missing.getByRole('img')).toHaveAttribute('src', '/images/placeholder.svg');
});
