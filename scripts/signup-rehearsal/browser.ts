import assert from 'node:assert/strict';
import { expectApprovedPolicy } from '../../tests/browser/approved-policies.ts';
import { chromium, expect, type Browser, type Page } from '@playwright/test';
import type { useClerk } from '@clerk/react';
import { origin } from './run.ts';
import { readiness, versionB } from './local.ts';
import { password, verificationCode, type Account, type Development } from './development.ts';

declare global {
  interface Window {
    Clerk: ReturnType<typeof useClerk>;
  }
}

export function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true });
}

export function dialog(page: Page, name: string) {
  return page.getByRole('dialog', { name, exact: true });
}

export function field(page: Page, name: string) {
  return page.getByLabel(name, { exact: true });
}

export function browsers(dev: Development) {
  let browser: Browser | undefined;

  async function open(locale = 'en-GB') {
    const context = await browser!.newContext({ locale });
    const { token } = await dev.clerk.testingTokens.createTestingToken();
    // Keep the testing token on this Development instance's Frontend API requests.
    await context.route(dev.frontend() + '/v1/**', route => {
      const url = new URL(route.request().url());
      url.searchParams.set('__clerk_testing_token', token);
      return route.continue({ url: url.href });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    await page.goto(origin);
    await page.waitForFunction(() => window.Clerk?.loaded);
    await expect(page.getByRole('button', { name: /^(Account|帳號)$/ })).toBeVisible();
    return page;
  }

  return {
    open,
    async start() {
      browser = await chromium.launch();
      const page = await open();
      await page.context().close();
    },
    async stop() {
      await browser?.close();
    },
  };
}

export async function checkReaders(open: ReturnType<typeof browsers>['open']) {
  for (const [locale, language, titles] of [
    ['en-GB', 'en', { terms: 'Terms of Service', privacy: 'Privacy Policy' }],
    ['zh-TW', 'zh-Hant', { terms: '服務條款', privacy: '隱私權政策' }],
  ] as const) {
    const page = await open(locale);
    for (const kind of ['terms', 'privacy'] as const) {
      await page.goto(origin + '/?policy=' + kind);
      await expectApprovedPolicy(dialog(page, titles[kind]), kind, language);
    }
    await page.context().close();
  }
}

export async function accountMenu(page: Page) {
  const menu = button(page, 'Account');
  if (await menu.getAttribute('aria-expanded') !== 'true') await menu.click();
}

export async function signupForm(page: Page, version: string | null) {
  await accountMenu(page);
  await button(page, 'Create an account').click();
  const form = dialog(page, 'Create an account');
  await expect(button(page, 'Send code')).toBeEnabled();
  const response = await page.request.get(readiness);
  assert.equal(response.status(), 200);
  assert.deepEqual(await response.json(), { termsVersion: version });
  const agreement = form.getByRole('checkbox');
  if (version === null) {
    await expect(field(page, 'Email address')).toBeVisible();
    await expect(agreement).toHaveCount(0);
    await expect(form.getByRole('button', { name: /Terms of Service|Privacy Policy/ })).toHaveCount(0);
  } else {
    await expect(form.getByRole('button', { name: 'Terms of Service' })).toBeVisible();
    await expect(form.getByRole('button', { name: 'Privacy Policy' })).toBeVisible();
    await expect(agreement).not.toBeChecked();
  }
  return form;
}

export async function checkNextVersion(page: Page) {
  await page.goto(origin + '/?policy=terms');
  await expect(dialog(page, 'Terms of Service')).toContainText(versionB);
  await page.goto(origin);
  await signupForm(page, versionB);
  await page.context().close();
}

export async function checkMissingConsent(page: Page, account: Account) {
  const result = await page.evaluate(async ({ email, username, password, code }) => {
    let attempt = await window.Clerk.client.signUp.create({ emailAddress: email });
    attempt = await attempt.prepareEmailAddressVerification({ strategy: 'email_code' });
    attempt = await attempt.attemptEmailAddressVerification({ code });
    attempt = await attempt.update({ username, password });
    return { status: attempt.status, missing: attempt.missingFields, created: Boolean(attempt.createdUserId) };
  }, { ...account, code: verificationCode });
  assert.deepEqual(result, { status: 'missing_requirements', missing: ['legal_accepted'], created: false });
  await page.context().close();
}

export async function signOut(page: Page) {
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await accountMenu(page);
  await button(page, 'Sign out').click();
  await dialog(page, 'Sign out?').getByRole('button', { name: 'Sign out' }).click();
  await page.waitForFunction(() => !window.Clerk.user);
  await page.context().close();
}

export async function recover(open: ReturnType<typeof browsers>['open'], account: Account, userId: string) {
  const signIn = await open();
  await accountMenu(signIn);
  await button(signIn, 'Sign in').click();
  await field(signIn, 'Username or email').fill(account.username);
  await field(signIn, 'Password').fill(account.password);
  await dialog(signIn, 'Sign in').getByRole('button', { name: 'Sign in' }).click();
  await signIn.waitForFunction(id => window.Clerk.user?.id === id, userId);
  await signOut(signIn);

  const reset = await open();
  await accountMenu(reset);
  await button(reset, 'Sign in').click();
  await button(reset, 'Forgot password?').click();
  await field(reset, 'Email address').fill(account.email);
  await button(reset, 'Send reset code').click();
  await field(reset, 'Verification code').fill(verificationCode);
  await button(reset, 'Verify code').click();
  await field(reset, 'New password').fill(password());
  await button(reset, 'Reset password and sign in').click();
  await reset.waitForFunction(id => window.Clerk.user?.id === id, userId);
  await signOut(reset);
}
