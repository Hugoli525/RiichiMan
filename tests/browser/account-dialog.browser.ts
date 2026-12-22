import { expect, test, type Locator } from '@playwright/test';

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
