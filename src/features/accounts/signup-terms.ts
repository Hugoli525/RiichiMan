import { createClerkClient } from '@clerk/backend';
import { isClerkAPIResponseError } from '@clerk/backend/errors';
import { signupTerms, type PublishedPolicies } from '../policies/policy-publication';
import type { AccountWorkerEnv } from './account-worker';

export const termsReceiptPrefix = 'riichiman-terms:';

interface PendingTerms {
  receipt_id: string;
  terms_version: string;
  accepted_at: number;
}

export function authorizedOrigins(env: AccountWorkerEnv) {
  return env.ACCOUNT_AUTHORIZED_ORIGINS?.split(',').map((origin) => origin.trim()).filter(Boolean) ?? [];
}

export function termsCutoverAt(env: AccountWorkerEnv) {
  const cutover = Date.parse(env.ACCOUNT_TERMS_CUTOVER_AT ?? '');
  if (!Number.isFinite(cutover) && (env.ACCOUNT_SIGNUP_TERMS_READY === 'true' || env.ACCOUNT_TERMS_CUTOVER_AT)) {
    throw new Error('Invalid Terms cutover.');
  }
  return cutover;
}

async function clerkRequiresConsent(env: AccountWorkerEnv, origin: string) {
  const key = env.CLERK_PUBLISHABLE_KEY ?? '';
  const development = key.startsWith('pk_test_');
  const host = atob(key.slice('pk_test_'.length));
  if (development ? !/^[a-z0-9-]+\.clerk\.accounts\.dev\$$/.test(host)
      : !key.startsWith('pk_live_') || host !== 'clerk.riichiman.com$') {
    throw new Error('Invalid Clerk frontend configuration.');
  }
  const api = 'https://' + host.slice(0, -1) + '/v1/';
  const options = { headers: { Origin: origin }, redirect: 'manual' } as const;
  const environment = new URL(api + 'environment');
  if (development) {
    // Clerk's Development Frontend API requires a browser token. Keep it within this request.
    const browser = await fetch(api + 'dev_browser', { ...options, method: 'POST' });
    if (!browser.ok) throw new Error('Clerk Development unavailable.');
    const { token } = await browser.json();
    if (typeof token !== 'string' || !token) throw new Error('Clerk Development unavailable.');
    environment.searchParams.set('__dev_session', token);
  }
  const response = await fetch(environment, options);
  if (!response.ok) throw new Error('Clerk legal settings unavailable.');
  const { user_settings, display_config } = await response.json();
  const enabled = user_settings?.sign_up?.legal_consent_enabled;
  if (typeof enabled !== 'boolean') throw new Error('Clerk legal settings unavailable.');
  if (enabled && (display_config?.privacy_policy_url !== origin + '/?policy=privacy'
      || display_config?.terms_url !== origin + '/?policy=terms')) {
    throw new Error('Clerk legal documents do not match this site.');
  }
  return enabled;
}

async function activeSignupTerms(env: AccountWorkerEnv, policies: PublishedPolicies, origin: string) {
  const terms = signupTerms(policies);
  if (env.ACCOUNT_SIGNUP_TERMS_READY !== 'true' || !terms || termsCutoverAt(env) > Date.now()) return;
  if (!authorizedOrigins(env).includes(origin)) {
    throw new Error('Invalid Terms rollout configuration.');
  }
  if (await clerkRequiresConsent(env, origin)) return terms;
}

function result(status: number, error?: string) {
  const headers = { 'Cache-Control': 'no-store' };
  return error ? Response.json({ error }, { status, headers }) : new Response(null, { status, headers });
}

async function getSignupAttempt(env: AccountWorkerEnv, signupId: string) {
  if (!env.CLERK_SECRET_KEY) throw new Error('Clerk Worker configuration is incomplete.');
  const clerk = createClerkClient({ secretKey: env.CLERK_SECRET_KEY });
  try {
    return await clerk.signUps.get(signupId);
  } catch (error) {
    if (isClerkAPIResponseError(error) && error.status === 404) return null;
    throw error;
  }
}

export async function bindTermsReceipt(env: AccountWorkerEnv, subject: string, acceptedAt: number) {
  // A verified binding survives a failed profile write even if Clerk later removes the attempt.
  const bound = await env.ACCOUNTS.prepare(
    'SELECT clerk_signup_id FROM pending_signup_terms WHERE clerk_user_id = ? AND accepted_at = ?',
  ).bind(subject, acceptedAt).first<string>('clerk_signup_id');
  if (bound) return bound;

  // The timestamp narrows the search. Only Clerk's completed attempt proves ownership.
  const { results: candidates } = await env.ACCOUNTS.prepare(
    'SELECT clerk_signup_id FROM pending_signup_terms WHERE accepted_at = ? AND clerk_user_id IS NULL',
  ).bind(acceptedAt).all<{ clerk_signup_id: string }>();
  let match: string | undefined;
  for (const { clerk_signup_id: id } of candidates) {
    const attempt = await getSignupAttempt(env, id);
    if (attempt?.id !== id || attempt.status !== 'complete' || attempt.createdUserId !== subject
        || attempt.legalAcceptedAt !== acceptedAt) continue;
    if (match) return;
    match = id;
  }
  if (!match) return;

  const saved = await env.ACCOUNTS.prepare(
    'UPDATE pending_signup_terms SET clerk_user_id = ? WHERE clerk_signup_id = ? AND accepted_at = ? ' +
    'AND (clerk_user_id IS NULL OR clerk_user_id = ?) RETURNING clerk_signup_id',
  ).bind(subject, match, acceptedAt, subject).first<string>('clerk_signup_id');
  return saved;
}

export async function handleSignupTerms(request: Request, env: AccountWorkerEnv, policies: PublishedPolicies) {
  const origin = new URL(request.url).origin;
  if (request.method === 'GET') {
    if (!authorizedOrigins(env).includes(origin)) return result(403, 'originForbidden');
    const terms = await activeSignupTerms(env, policies, origin);
    return Response.json({ termsVersion: terms?.version ?? null }, {
      headers: { 'Cache-Control': 'no-store' },
    });
  }
  if (request.method !== 'POST') {
    return new Response(null, { status: 405, headers: { Allow: 'GET, POST', 'Cache-Control': 'no-store' } });
  }
  if (request.headers.get('Origin') !== origin || !authorizedOrigins(env).includes(origin)) {
    return result(403, 'originForbidden');
  }
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') {
    return result(400, 'invalidRequest');
  }

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== 'object' || !('signupId' in body) || !('termsVersion' in body)) {
    return result(400, 'invalidRequest');
  }
  const { signupId, termsVersion } = body;
  if (typeof signupId !== 'string' || !/^sua_[a-zA-Z0-9]{1,128}$/.test(signupId)
      || typeof termsVersion !== 'string' || !termsVersion || termsVersion.length > 128) {
    return result(400, 'invalidRequest');
  }

  const attempt = await getSignupAttempt(env, signupId);
  if (!attempt || attempt.id !== signupId || attempt.status !== 'missing_requirements'
      || attempt.createdUserId || !attempt.emailAddress || attempt.legalAcceptedAt == null
      || !Number.isSafeInteger(attempt.legalAcceptedAt) || attempt.legalAcceptedAt <= 0) {
    return result(422, 'invalidSignup');
  }

  const findReceipt = () => env.ACCOUNTS.prepare(
    'SELECT receipt_id, terms_version, accepted_at FROM pending_signup_terms WHERE clerk_signup_id = ?',
  ).bind(signupId).first<PendingTerms>();
  let receipt = await findReceipt();
  if (!receipt) {
    if (attempt.externalId != null) return result(422, 'invalidSignup');
    if (termsVersion !== (await activeSignupTerms(env, policies, origin))?.version) return result(409, 'termsChanged');
    if (!attempt.requiredFields.includes('legal_accepted') || attempt.legalAcceptedAt < termsCutoverAt(env)) {
      return result(422, 'invalidSignup');
    }
    // Concurrent requests must bind the same first-written receipt, even across a policy rollout.
    await env.ACCOUNTS.prepare(
      'INSERT INTO pending_signup_terms (clerk_signup_id, receipt_id, terms_version, accepted_at) VALUES (?, ?, ?, ?) ' +
      'ON CONFLICT (clerk_signup_id) DO NOTHING',
    ).bind(signupId, termsReceiptPrefix + crypto.randomUUID(), termsVersion, attempt.legalAcceptedAt).run();
    receipt = await findReceipt();
    if (!receipt) throw new Error('The pending Terms receipt is unavailable.');
  }
  if (receipt.terms_version !== termsVersion) return result(409, 'termsChanged');
  if (receipt.accepted_at !== attempt.legalAcceptedAt) return result(422, 'invalidSignup');
  if (attempt.externalId != null && attempt.externalId !== receipt.receipt_id) {
    return result(422, 'invalidSignup');
  }
  return result(204);
}
