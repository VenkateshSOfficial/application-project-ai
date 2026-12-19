import { expect, test } from '@playwright/test';
import { createTestPool, expireSession } from '../../server/test/setup/testDb.js';
import { PASSWORD, logIn, signUp, signUpAndLogIn, uniqueEmail } from './helpers';

test('logout returns to /login without an expiry message and blocks protected routes (FR-021, AC-016)', async ({
  page,
}) => {
  await signUpAndLogIn(page);
  await page.getByRole('button', { name: 'Logout' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText('Your session has expired. Please log in again.')).toHaveCount(0);
  await page.goto('/cart');
  await expect(page).toHaveURL(/\/login$/);
});

test('deep link while logged out goes to /login, then back to the requested route (FR-022, AC-017)', async ({
  page,
}) => {
  const email = uniqueEmail();
  await signUp(page, email);
  await page.goto('/cart');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText('Your session has expired. Please log in again.')).toHaveCount(0);
  await logIn(page, email);
  await expect(page).toHaveURL(/\/cart$/);
  await expect(page.getByRole('heading', { name: 'Your Cart' })).toBeVisible();
});

test('an expired session shows the message and returns to the requested route after login (FR-035, AC-032)', async ({
  page,
}) => {
  const email = await signUpAndLogIn(page);
  await page.getByRole('link', { name: /Cart,/ }).click();
  await expect(page.getByRole('heading', { name: 'Your Cart' })).toBeVisible();

  const pool = createTestPool();
  try {
    const user = await pool.query<{ id: string }>('SELECT id FROM users WHERE email = $1', [email]);
    await expireSession(pool, { userId: user.rows[0]!.id });
  } finally {
    await pool.end();
  }

  await page.getByRole('link', { name: /ShopEasy Demo/ }).click(); // next API call returns 401
  await expect(page.getByText('Your session has expired. Please log in again.')).toBeVisible();
  await page.getByLabel('Username').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByText('Hello, Asha')).toBeVisible();
});

test('the cart persists across logout and login (FR-026, AC-014)', async ({ page }) => {
  const email = await signUpAndLogIn(page);
  await page.getByRole('button', { name: 'Add to Cart' }).first().click();
  await expect(page.getByTestId('cart-count')).toHaveText('1');
  await page.getByRole('button', { name: 'Logout' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await logIn(page, email);
  await expect(page.getByTestId('cart-count')).toHaveText('1');
});
