import { expect, type Page } from '@playwright/test';

export const PASSWORD = 'example-pass1';

export function uniqueEmail(prefix = 'shopper'): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
}

export async function signUp(page: Page, email: string, firstName = 'Asha'): Promise<void> {
  await page.goto('/signup');
  await page.getByLabel('First Name').fill(firstName);
  await page.getByLabel('Last Name').fill('Rao');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Confirm Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign up' }).click();
  await expect(page.getByText('Account created. Please log in.')).toBeVisible();
}

export async function logIn(page: Page, email: string): Promise<void> {
  await page.getByLabel('Username').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
}

export async function signUpAndLogIn(page: Page, email = uniqueEmail(), firstName = 'Asha'): Promise<string> {
  await signUp(page, email, firstName);
  await logIn(page, email);
  await expect(page.getByText(`Hello, ${firstName}`)).toBeVisible();
  return email;
}
