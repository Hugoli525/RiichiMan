import { expect, test } from '@playwright/test';
import { policyOrder } from '../../src/features/policies/policy-publication';
import { expectApprovedPolicy } from './approved-policies';

for (const locale of [
  {
    language: 'en', group: 'Site policies', privacy: 'Privacy Policy', terms: 'Terms of Service',
  },
  {
    language: 'zh-Hant', group: '網站政策', privacy: '隱私權政策', terms: '服務條款',
  },
] as const) {
  for (const kind of policyOrder) {
    test(`reads the approved ${kind} from the direct URL and footer in ${locale.language}`, async ({ page }) => {
      await page.addInitScript(language => localStorage.setItem('riichiman.language', language), locale.language);
      await page.goto(`/?policy=${kind}`);
      await expect(page).toHaveURL(`/?policy=${kind}`);
      const reader = page.getByRole('dialog', { name: locale[kind] });
      await expect(reader.getByRole('heading', { level: 2 })).toBeFocused();
      await expectApprovedPolicy(reader, kind, locale.language);
      await page.keyboard.press('Escape');
      await expect(page).toHaveURL('/');
      await expect(reader).toBeHidden();
      await expect(page.getByRole('main')).toBeFocused();

      const policies = page.getByRole('navigation', { name: locale.group });
      await expect(policies.getByRole('link')).toHaveText([locale.privacy, locale.terms]);
      await policies.getByRole('link', { name: locale[kind] }).click();
      await expectApprovedPolicy(reader, kind, locale.language);
    });
  }
}

test('reads a published policy and restores focus to its footer link', async ({ page }) => {
  await page.goto('/tests/browser/accounts.html?published=privacy');
  const tools = page.getByRole('navigation', { name: 'Tools' });
  await tools.getByRole('link', { name: 'Yaku' }).click();
  await expect(page.getByRole('heading', { name: 'Yaku', exact: true, level: 1 })).toBeVisible();

  const privacy = page.getByRole('link', { name: 'Privacy Policy' });
  await privacy.focus();
  await page.keyboard.press('Enter');
  const reader = page.getByRole('dialog', { name: 'Privacy Policy' });
  await expect(reader.getByRole('heading', { name: 'Privacy Policy' })).toBeFocused();
  await expect(reader.getByText('English Privacy Policy fixture.')).toBeVisible();
  await expect(page).toHaveURL('/yaku');

  await reader.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(reader).toBeHidden();
  await expect(privacy).toBeFocused();

  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(reader).toBeHidden();
  await expect(privacy).toBeFocused();
});

test('reads Traditional Chinese Terms on mobile while signed in with only the Terms published', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/tests/browser/accounts.html?account=signed-in&published=terms&policy=privacy');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Language' }).click();
  await page.getByRole('button', { name: '繁體中文' }).click();

  const policies = page.getByRole('navigation', { name: '網站政策' });
  await expect(policies.getByRole('link', { name: '隱私權政策' })).toHaveCount(0);
  const terms = policies.getByRole('link', { name: '服務條款' });
  await terms.click();
  const reader = page.getByRole('dialog', { name: '服務條款' });
  await expect(reader.getByText('繁體中文服務條款測試內容。')).toBeVisible();
  await expect(reader.getByText('版本 terms-fixture-2', { exact: false })).toBeVisible();
  await expect(reader.getByText('2026年5月2日生效')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(terms).toBeFocused();

  await page.getByRole('button', { name: '帳號', exact: true }).click();
  await expect(page.getByText('Fixture Player')).toBeVisible();
});
