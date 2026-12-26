import { readFileSync } from 'node:fs';
import { expect, type Locator } from '@playwright/test';
import type { PolicyKind } from '../../src/features/policies/policy-publication';
import type { Language } from '../../src/i18n/language';

export async function expectApprovedPolicy(reader: Locator, kind: PolicyKind, language: Language) {
  const filename = kind === 'privacy' ? 'privacy-policy' : 'terms-of-service';
  const archive = readFileSync(`docs/policies/${filename}-v1.0.md`, 'utf8');
  const [metadata, english, traditionalChinese] = archive.split(/^## .+$/m);
  expect(metadata).toContain('Version 1.0. Effective date 2026-12-26.');
  const document = language === 'en' ? english : traditionalChinese;
  const copy = document!.trim().split(/\r?\n\r?\n/);
  const version = language === 'en' ? 'Version 1.0 · Effective December 26, 2026' : '版本 1.0 · 2026年12月26日生效';

  await expect(reader.getByRole('paragraph').first()).toHaveText(version);
  await expect(reader.getByRole('heading', { level: 3 })).toHaveText(
    copy.filter(line => line.startsWith('### ')).map(line => line.slice(4)),
  );
  await expect(reader.locator('h3, section p')).toHaveText(copy.map(line => line.replace(/^### /, '')));
}
