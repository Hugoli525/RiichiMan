import { createClerkClient } from '@clerk/backend';
import { isClerkAPIResponseError } from '@clerk/backend/errors';
import type { PublishedPolicies } from '../policies/policy-publication';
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
  return Date.parse(env.ACCOUNT_TERMS_CUTOVER_AT ?? '');
}

export function activeSignupTerms(env: AccountWorkerEnv, policies: PublishedPolicies) {
  if (env.ACCOUNT_SIGNUP_TERMS_READY === 'true' && Number.isFinite(termsCutoverAt(env)) && policies.privacy) {
    return policies.terms;
  }
}

function result(status: number, error?: string) {
  const headers = { 'Cache-Control': 'no-store' };
  return error ? Response.json({ error }, { status, headers }) : new Response(null, { status, headers });
}

export async function recordSignupTerms(request: Request, env: AccountWorkerEnv, policies: PublishedPolicies) {
  if (request.method !== 'POST') {
    return new Response(null, { status: 405, headers: { Allow: 'POST', 'Cache-Control': 'no-store' } });
  }
  const origin = new URL(request.url).origin;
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

  if (!env.CLERK_SECRET_KEY) throw new Error('Clerk Worker configuration is incomplete.');
  const clerk = createClerkClient({ secretKey: env.CLERK_SECRET_KEY });
  const attempt = await clerk.signUps.get(signupId).catch((error: unknown) => {
    if (isClerkAPIResponseError(error) && error.status === 404) return null;
    throw error;
  });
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
    if (termsVersion !== activeSignupTerms(env, policies)?.version) return result(409, 'termsChanged');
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
  if (attempt.externalId === receipt.receipt_id) return result(204);
  if (attempt.externalId != null) return result(422, 'invalidSignup');

  const linked = await clerk.signUps.update({ signUpAttemptId: signupId, externalId: receipt.receipt_id });
  if (linked.id !== signupId || linked.externalId !== receipt.receipt_id) {
    throw new Error('Clerk did not confirm the pending Terms receipt.');
  }
  return result(204);
}
