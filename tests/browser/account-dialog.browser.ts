import { expect, test, type Locator } from '@playwright/test';
import { expectApprovedPolicy } from './approved-policies';

test('keeps the Account and Language panels open when clicking inside them', async ({ page }) => {
  await page.goto('/tests/browser/accounts.html');
  const account = page.getByRole('button', { name: 'Account', exact: true });
  const language = page.getByRole('button', { name: 'Language', exact: true });

  await account.click();
  await page.getByRole('heading', { name: 'Account', exact: true }).click();
  await expect(account).toHaveAttribute('aria-expanded', 'true');

  await language.click();
  await expect(account).toHaveAttribute('aria-expanded', 'false');
  const options = page.getByRole('list').filter({ has: page.getByRole('button', { name: 'English', exact: true }) });
  await options.click({ position: { x: 15, y: 2 } });
  await expect(language).toHaveAttribute('aria-expanded', 'true');

  await page.keyboard.press('Escape');
  await expect(language).toHaveAttribute('aria-expanded', 'false');
  await expect(language).toBeFocused();
});

test('lets a player complete Clerk’s challenge before entering the email code', async ({ page }) => {
  await page.goto('/tests/browser/accounts.html?signup-challenge');
  await page.getByRole('button', { name: 'Account', exact: true }).click();
  await page.getByRole('button', { name: 'Create an account' }).click();
  const signup = page.getByRole('dialog', { name: 'Create an account' });
  await signup.getByLabel('Email address').fill('draft@example.com');
  await signup.getByRole('button', { name: 'Send code' }).click();
  await page.getByRole('button', { name: 'Confirm verification' }).click({ timeout: 3000 });
  await expect(page.getByLabel('Verification code')).toBeFocused();
  await expect(page.getByRole('dialog', { name: 'Check your email' })).toContainText('draft@example.com');
});

test('focuses each destination when navigating history during sign-in', async ({ page }) => {
  await page.goto('/tests/browser/accounts.html?pending-sign-in');
  await page.getByRole('link', { name: 'Scoring Tables', exact: true }).first().click();
  const main = page.getByRole('main');
  await expect(main).toBeFocused();

  const account = page.getByRole('button', { name: 'Account', exact: true });
  await account.click();
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Sign in' });
  await dialog.getByLabel('Username or email').fill('fixture_player');
  await dialog.getByLabel('Password', { exact: true }).fill('demo-password');
  const submit = dialog.getByRole('button', { name: 'Sign in', exact: true });
  await submit.click();
  await expect(submit).toBeDisabled();

  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(dialog).toBeHidden();
  await expect(main).toBeFocused();

  await account.click();
  await expect(page.getByRole('region', { name: 'Account' }).getByRole('status')).toHaveText('Signing in…');
  await page.goForward();
  await expect(page).toHaveURL(/scoring-tables$/);
  await expect(account).toHaveAttribute('aria-expanded', 'false');
  await expect(main).toBeFocused();
});

test('returns to Change password and stays signed in when cancelling password reset', async ({ page }) => {
  const username = 'fixture_player';
  await page.goto('/tests/browser/accounts.html?account=signed-in');
  const account = page.getByRole('button', { name: 'Account', exact: true });
  await account.click();
  await page.getByRole('button', { name: 'Account settings' }).click();

  const settings = page.getByRole('dialog', { name: 'Account settings' });
  await expect(settings.getByRole('textbox', { name: 'Username' })).toHaveValue(username);
  await settings.getByRole('button', { name: 'Change password' }).click();

  const changePassword = page.getByRole('dialog', { name: 'Change password' });
  await changePassword.getByRole('button', { name: 'Forgot password?' }).click();

  const confirmation = page.getByRole('dialog', { name: 'Reset your password?' });
  await expect(confirmation.getByRole('button', { name: 'Sign out and continue' })).toBeVisible();
  await confirmation.getByRole('button', { name: 'Cancel' }).click();
  await expect(changePassword).toBeVisible();

  await page.keyboard.press('Escape');
  await account.click();
  const accountPanel = page.getByRole('region', { name: 'Account' });
  await expect(accountPanel.getByText('Fixture Player', { exact: true })).toBeVisible();
  await expect(accountPanel.getByText(username, { exact: true })).toBeVisible();
  await expect(accountPanel.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible();
});

test('dismisses an Account dialog only when the pointer starts and ends on the backdrop', async ({ page }) => {
  await page.goto('/tests/browser/accounts.html');
  const account = page.getByRole('button', { name: 'Account', exact: true });
  await account.click();
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Sign in' });
  const field = dialog.getByRole('textbox', { name: 'Username or email' });
  await field.fill('east_wind');
  await field.hover();
  await page.mouse.down();
  await page.mouse.move(5, 5);
  await page.mouse.up();
  await expect(dialog).toBeVisible();
  await expect(field).toHaveValue('east_wind');

  await page.mouse.down();
  const bounds = (await field.boundingBox())!;
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.up();
  await expect(dialog).toBeVisible();

  await page.mouse.click(5, 5);
  await expect(dialog).toBeHidden();
  await expect(account).toBeFocused();
});

async function expectCentered(dialog: Locator) {
  await expect.poll(() => dialog.evaluate(element => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return Math.max(
      Math.abs(x + width / 2 - window.innerWidth / 2),
      Math.abs(y + height / 2 - window.innerHeight / 2),
    );
  })).toBeLessThanOrEqual(1);
}

for (const review of [
  {
    viewport: { width: 1440, height: 900 }, locale: 'en', account: 'Account', signup: 'Create an account',
    email: 'Email address', agreement: 'I agree to the Terms of Service', send: 'Send code',
    missing: 'Agree to the Terms of Service to continue.', privacy: 'Privacy Policy',
    terms: 'Terms of Service', back: 'Back to sign-up',
    verify: 'Check your email', code: 'Verification code', verifyButton: 'Verify code', details: 'Set up your account',
    username: 'Username', nickname: 'Nickname (optional)', password: 'Password',
  },
  {
    viewport: { width: 375, height: 667 }, locale: 'zh-Hant', account: '帳號', signup: '建立帳號',
    email: '電子郵件', agreement: '我同意服務條款', send: '傳送驗證碼', missing: '請同意服務條款後再繼續。',
    privacy: '隱私權政策', terms: '服務條款', back: '返回註冊',
    verify: '查看電子郵件', code: '驗證碼', verifyButton: '驗證代碼', details: '設定帳號',
    username: '使用者名稱', nickname: '暱稱 （選填）', password: '密碼',
  },
] as const) {
  test(`reads both policies inside sign-up and returns focus in ${review.locale}`, async ({ page }) => {
    await page.setViewportSize(review.viewport);
    await page.addInitScript(language => localStorage.setItem('riichiman.language', language), review.locale);
    await page.goto('/tests/browser/accounts.html?published=both&signup-terms=ready');
    await page.getByRole('button', { name: review.account, exact: true }).click();
    await page.getByRole('button', { name: review.signup, exact: true }).click();

    const signup = page.getByRole('dialog', { name: review.signup });
    const email = signup.getByRole('textbox', { name: review.email });
    const privacy = signup.getByRole('button', { name: review.privacy });
    const terms = signup.getByRole('button', { name: review.terms });
    const agreement = signup.getByRole('checkbox', { name: review.agreement });
    await email.fill('draft@example.com');
    await expect(agreement).not.toBeChecked();

    await email.press('Tab');
    await expect(privacy).toBeFocused();
    await page.keyboard.press('Enter');
    const privacyReader = page.getByRole('dialog', { name: review.privacy });
    await expect(privacyReader.getByRole('heading', { name: review.privacy })).toBeFocused();
    await expectApprovedPolicy(privacyReader, 'privacy', review.locale);
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await expect(privacyReader.getByRole('textbox')).toHaveCount(0);
    await privacyReader.getByRole('button', { name: review.back }).click();
    await expect(privacy).toBeFocused();
    await expect(email).toHaveValue('draft@example.com');
    await expect(agreement).not.toBeChecked();

    await signup.getByRole('button', { name: review.send }).click();
    await expect(signup.getByRole('alert')).toHaveText(review.missing);
    await expect(agreement).toBeFocused();
    await page.keyboard.press('Space');
    await terms.click();
    const termsReader = page.getByRole('dialog', { name: review.terms });
    await expect(termsReader.getByRole('heading', { name: review.terms })).toBeFocused();
    await expectApprovedPolicy(termsReader, 'terms', review.locale);
    await page.keyboard.press('Escape');
    await expect(terms).toBeFocused();
    await expect(email).toHaveValue('draft@example.com');
    await expect(agreement).toBeChecked();

    await signup.getByRole('button', { name: review.send }).click();
    const verification = page.getByRole('dialog', { name: review.verify });
    await expect(verification.getByRole('checkbox')).toHaveCount(0);
    await expect(verification.getByRole('button', { name: review.privacy })).toHaveCount(0);
    await expect(verification.getByRole('button', { name: review.terms })).toHaveCount(0);
    await verification.getByRole('textbox', { name: review.code }).fill('424242');
    await verification.getByRole('button', { name: review.verifyButton }).click();
    const details = page.getByRole('dialog', { name: review.details });
    await expect(details.getByLabel(review.username)).toBeFocused();
    await expect(details.getByLabel(review.nickname)).toBeVisible();
    await expect(details.getByLabel(review.password, { exact: true })).toBeVisible();
    await expect(details.getByRole('checkbox')).toHaveCount(0);
    await expect(details.getByRole('button', { name: review.privacy })).toHaveCount(0);
    await expect(details.getByRole('button', { name: review.terms })).toHaveCount(0);
  });
}

test('keeps the Account dialog centered, scrollable, and focused across viewport changes', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/tests/browser/accounts.html');
  const account = page.getByRole('button', { name: 'Account', exact: true });
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  await account.click();
  await expect(menu).toBeHidden();
  await page.getByRole('button', { name: 'Create an account' }).click();

  const dialog = page.getByRole('dialog', { name: 'Create an account' });
  const email = dialog.getByRole('textbox', { name: 'Email address' });
  const draft = 'draft@example.com';
  await expect(dialog).toBeVisible();
  await expectCentered(dialog);
  await expect(email).toBeFocused();
  await email.fill(draft);

  await page.setViewportSize({ width: 390, height: 700 });
  await expect(menu).toBeVisible();
  await expect(dialog).toBeVisible();
  await expectCentered(dialog);
  await expect(email).toHaveValue(draft);
  await expect(email).toBeFocused();

  await page.setViewportSize({ width: 390, height: 180 });
  await expectCentered(dialog);
  const submit = dialog.getByRole('button', { name: 'Send code' });
  await expect(submit).not.toBeInViewport({ ratio: 1 });
  const pageScroll = await page.evaluate(() => window.scrollY);
  await dialog.hover();
  await page.mouse.wheel(0, 300);
  await expect(submit).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => window.scrollY)).toBe(pageScroll);
  await expect(email).toHaveValue(draft);
  await expect(email).toBeFocused();

  await submit.click();
  const verification = page.getByRole('dialog', { name: 'Check your email' });
  const code = verification.getByRole('textbox', { name: 'Verification code' });
  await expect(code).toBeFocused();
  await expect(code).toBeInViewport({ ratio: 1 });

  await page.keyboard.press('Escape');
  await expect(verification).toBeHidden();
  await expect(account).toBeFocused();
});
