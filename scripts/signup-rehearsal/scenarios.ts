import assert from 'node:assert/strict';
import { expect, type Page } from '@playwright/test';
import { accountMenu, button, checkMissingConsent, checkNextVersion, dialog, field, recover, signOut, signupForm,
  type browsers } from './browser.ts';
import { verificationCode, type Account, type Development } from './development.ts';
import { catalog, readiness, versionB, type localApp } from './local.ts';
import { origin } from './run.ts';

const profile = origin + '/api/account/profile';
const nickname = 'East';

export function scenarios(dev: Development, local: ReturnType<typeof localApp>, { open }: ReturnType<typeof browsers>) {
  async function checkEmailOnly(missing?: 'terms' | 'privacy') {
    const page = await open();
    if (missing) {
      const other = missing === 'terms' ? 'privacy' : 'terms';
      await page.goto(origin + '/?policy=' + missing);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await page.goto(origin + '/?policy=' + other);
      await expect(dialog(page, other === 'terms' ? 'Terms of Service' : 'Privacy Policy')).toBeVisible();
      await page.goto(origin);
    }
    await signupForm(page, null);
    await page.context().close();
  }

  async function begin(account: Account, version: string | null) {
    const page = await open();
    const form = await signupForm(page, version);
    await field(page, 'Email address').fill(account.email);
    let requests = 0;
    page.on('request', request => {
      const url = new URL(request.url());
      if (url.origin === dev.frontend() && url.pathname.startsWith('/v1/client/sign_ups')) requests++;
    });

    if (version !== null) {
      await button(page, 'Send code').click();
      await expect(form.getByRole('alert')).toContainText('Agree to the Terms');
      assert.equal(requests, 0);
      await form.getByRole('checkbox').check();
    }
    const [response] = await Promise.all([
      version === null ? null : page.waitForResponse(response =>
        response.url() === readiness && response.request().method() === 'POST'),
      button(page, 'Send code').click(),
    ]);
    await expect(dialog(page, 'Check your email')).toBeVisible();
    assert.ok(requests > 0);
    if (!response) return { page, version, acceptedAt: null, signupId: null };

    assert.equal(response.status(), 204);
    const { signupId, termsVersion } = response.request().postDataJSON();
    assert.equal(termsVersion, version);
    const attempt = await dev.clerk.signUps.get(signupId);
    const acceptedAt = attempt.legalAcceptedAt;
    assert.ok(acceptedAt && Number.isSafeInteger(acceptedAt));
    const db = await local.database();
    const row = await db.prepare('SELECT terms_version, accepted_at, clerk_user_id FROM pending_signup_terms ' +
      'WHERE clerk_signup_id = ?').bind(signupId).first();
    assert.deepEqual(row, { terms_version: version, accepted_at: acceptedAt, clerk_user_id: null });
    return { page, version, acceptedAt, signupId };
  }

  async function retry(page: Page, userId: string) {
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.waitForFunction(id => window.Clerk?.user?.id === id, userId);
    await accountMenu(page);
    await button(page, 'Retry setup').click();
    const setup = dialog(page, 'Finish setting up your account');
    await field(page, 'Nickname').fill(nickname);
    await setup.getByRole('button', { name: /^(Finish|Retry) setup$/ }).click();
  }

  async function finish(account: Account, signup: Awaited<ReturnType<typeof begin>>, failOnce = false) {
    const { page, version, acceptedAt, signupId } = signup;
    await field(page, 'Verification code').fill(verificationCode);
    await button(page, 'Verify code').click();
    await expect(dialog(page, 'Set up your account')).toBeVisible();
    await field(page, 'Username').fill(account.username);
    await page.getByRole('textbox', { name: /Nickname/ }).fill(nickname);
    await field(page, 'Password').fill(account.password);

    const saved = () => page.waitForResponse(response =>
      response.url() === profile && response.request().method() === 'POST');
    if (failOnce) {
      await page.route(profile, route => route.request().method() === 'POST'
        ? route.fulfill({ status: 503, json: { error: 'accountUnavailable' } })
        : route.continue(), { times: 1 });
    }
    const [response] = await Promise.all([saved(), button(page, 'Create account').click()]);
    const userId = await page.evaluate(() => window.Clerk.user?.id);
    assert.ok(userId);
    const db = await local.database();
    const profiles = () => db.prepare('SELECT account_id, terms_version, terms_accepted_at, nickname FROM account_profiles ' +
      'WHERE clerk_user_id = ?').bind(userId).all();
    if (failOnce) {
      assert.equal(response.status(), 503);
      await expect(page.getByRole('alert')).toContainText('couldn’t save your account details');
      assert.equal((await profiles()).results.length, 0);
      const [retried] = await Promise.all([saved(), retry(page, userId)]);
      assert.equal(retried.status(), 201);
    } else {
      assert.equal(response.status(), 201);
    }

    const user = await dev.clerk.users.getUser(userId);
    assert.equal(user.primaryEmailAddress?.emailAddress, account.email);
    assert.equal(user.legalAcceptedAt, acceptedAt);
    if (signupId) {
      const attempt = await dev.clerk.signUps.get(signupId);
      assert.equal(attempt.status, 'complete');
      assert.equal(attempt.createdUserId, userId);
      assert.equal(attempt.legalAcceptedAt, acceptedAt);
      assert.equal(await db.prepare('SELECT 1 FROM pending_signup_terms WHERE clerk_signup_id = ?')
        .bind(signupId).first(), null);
    }
    const rows = (await profiles()).results;
    assert.equal(rows.length, 1);
    const { account_id: accountId, ...details } = rows[0];
    assert.ok(accountId);
    assert.deepEqual(details, { terms_version: version, terms_accepted_at: acceptedAt, nickname });
    await signOut(page);
    return { userId, accountId };
  }

  return async (enableConsent: () => Promise<void>) => {
    console.log('Checking the email-only flow with the gate off.');
    const existing = await dev.newAccount();
    const { userId, accountId } = await finish(existing, await begin(existing, null));

    console.log('Checking cutovers with consent disabled.');
    await local.publish(catalog, 'future');
    await checkEmailOnly();
    await local.publish(catalog, 'ready');
    await checkEmailOnly();

    await enableConsent();
    console.log('Checking each missing policy with consent enabled.');
    await local.publish({ terms: catalog.terms }, 'ready');
    await checkEmailOnly('privacy');
    await local.publish({ privacy: catalog.privacy }, 'ready');
    await checkEmailOnly('terms');
    await local.publish(catalog, 'ready');
    console.log('Checking Clerk enforcement of missing consent.');
    await checkMissingConsent(await open(), await dev.newAccount());

    console.log('Checking the original receipt across a policy change and a failed profile save.');
    const original = await dev.newAccount();
    const signup = await begin(original, catalog.terms.version);
    await local.publish({ ...catalog, terms: { ...catalog.terms, version: versionB } }, 'ready');
    await checkNextVersion(await open());
    await finish(original, signup, true);

    console.log('Checking a fresh sign-up with the new version.');
    const fresh = await dev.newAccount();
    await finish(fresh, await begin(fresh, versionB));

    console.log('Checking sign-in and email-code password recovery for the existing Account.');
    await recover(open, existing, userId);
    const db = await local.database();
    assert.equal(await db.prepare('SELECT account_id FROM account_profiles WHERE clerk_user_id = ?')
      .bind(userId).first('account_id'), accountId);
  };
}
