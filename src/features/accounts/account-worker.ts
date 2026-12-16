import { createClerkClient } from '@clerk/backend';
import { isClerkAPIResponseError } from '@clerk/backend/errors';
import type { D1Database } from '@cloudflare/workers-types/index';
import { isUsername, nicknameDetails, nicknameIssue } from './account-policy';

export interface AccountWorkerEnv {
  ACCOUNTS: D1Database;
  CLERK_PUBLISHABLE_KEY?: string;
  CLERK_SECRET_KEY?: string;
  ACCOUNT_AUTHORIZED_ORIGINS?: string;
}

interface AccountIdentity {
  subject: string;
  username: string;
}

type AuthenticateAccount = (request: Request, env: AccountWorkerEnv) => Promise<AccountIdentity | null>;

async function authenticateClerkAccount(request: Request, env: AccountWorkerEnv): Promise<AccountIdentity | null> {
  const authorization = request.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return null;
  const authorizedParties = env.ACCOUNT_AUTHORIZED_ORIGINS?.split(',').map((origin) => origin.trim()).filter(Boolean);
  if (authorizedParties?.length && !authorizedParties.includes(new URL(request.url).origin)) return null;
  if (!env.CLERK_PUBLISHABLE_KEY || !env.CLERK_SECRET_KEY || !authorizedParties?.length) {
    throw new Error('Clerk Worker configuration is incomplete.');
  }

  const clerk = createClerkClient({ publishableKey: env.CLERK_PUBLISHABLE_KEY, secretKey: env.CLERK_SECRET_KEY });
  const sessionRequest = new Request(request.url, { headers: { Authorization: authorization } });
  const session = await clerk.authenticateRequest(sessionRequest, { acceptsToken: 'session_token', authorizedParties });
  const auth = session.toAuth({ treatPendingAsSignedOut: true });
  if (!auth?.isAuthenticated || !auth.userId || !auth.sessionClaims?.azp
      || !authorizedParties.includes(auth.sessionClaims.azp)) {
    return null;
  }

  const user = await clerk.users.getUser(auth.userId);
  if (user.id !== auth.userId || user.primaryEmailAddress?.verification?.status !== 'verified'
      || !user.username || !isUsername(user.username)) {
    return null;
  }
  return { subject: auth.userId, username: user.username };
}

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function findProfile(database: D1Database, subject: string) {
  return database.prepare('SELECT nickname FROM account_profiles WHERE clerk_user_id = ?')
    .bind(subject).first<{ nickname: string }>();
}

function usernameError(error: 'usernameInvalid' | 'usernameTaken', nicknameInvalid = false) {
  const fieldErrors = nicknameInvalid ? { username: error, nickname: 'nicknameInvalid' } : { username: error };
  return json({ error: 'validationFailed', fieldErrors }, 422);
}

async function updateProfile(env: AccountWorkerEnv, identity: AccountIdentity, body: Record<string, unknown>) {
  const { subject } = identity;
  let username = identity.username.toLowerCase();
  const editsNickname = 'nickname' in body;
  const details = typeof body.nickname === 'string' ? nicknameDetails(body.nickname) : undefined;
  const nicknameInvalid = editsNickname && (!details || Boolean(nicknameIssue(details)));
  let candidate: string | undefined;
  if ('username' in body) {
    if (typeof body.username !== 'string' || !isUsername(body.username)) {
      return usernameError('usernameInvalid', nicknameInvalid);
    }
    candidate = body.username.toLowerCase();
  }
  const clerk = candidate && candidate !== username ? createClerkClient({ secretKey: env.CLERK_SECRET_KEY }) : undefined;

  if (nicknameInvalid) {
    if (clerk && candidate) {
      const matches = await clerk.users.getUserListWithoutCount({ username: [candidate], limit: 1 });
      if (matches.data.some((user) => user.id !== subject)) return usernameError('usernameTaken', true);
    }
    return json({ error: 'nicknameInvalid' }, 422);
  }
  if (candidate === undefined && !editsNickname) return json({ error: 'invalidRequest' }, 400);

  let profile: { nickname: string } | null = null;
  if (clerk && candidate) {
    profile = await findProfile(env.ACCOUNTS, subject);
    if (!profile) return json({ error: 'profileMissing' }, 404);
    try {
      const user = await clerk.users.updateUser(subject, { username: candidate });
      if (user.id !== subject || !user.username) throw new Error('Clerk did not confirm the Username.');
      username = user.username.toLowerCase();
    } catch (error) {
      if (isClerkAPIResponseError(error) && error.errors.some(({ code, meta }) =>
        code === 'username_exists' || (code === 'form_identifier_exists' && meta?.paramName === 'username'))) {
        return usernameError('usernameTaken');
      }
      throw error;
    }
  }

  if (details) {
    try {
      const updated = await env.ACCOUNTS.prepare(
        'UPDATE account_profiles SET nickname = ? WHERE clerk_user_id = ? RETURNING nickname',
      ).bind(details.nickname, subject).first<{ nickname: string }>();
      if (updated) return json({ nickname: updated.nickname, username });
    } catch (error) {
      if (!profile) throw error;
    }
    return profile
      ? json({ error: 'nicknameUnavailableAfterUsernameSaved', profile: { nickname: profile.nickname, username } }, 503)
      : json({ error: 'profileMissing' }, 404);
  }
  profile ??= await findProfile(env.ACCOUNTS, subject);
  return profile ? json({ nickname: profile.nickname, username }) : json({ error: 'profileMissing' }, 404);
}

export function createAccountWorker(authenticate: AuthenticateAccount = authenticateClerkAccount) {
  return {
    async fetch(request: Request, env: AccountWorkerEnv): Promise<Response> {
      if (new URL(request.url).pathname !== '/api/account/profile') return json({ error: 'notFound' }, 404);
      if (!['GET', 'POST', 'PATCH'].includes(request.method)) {
        return new Response(null, { status: 405, headers: { Allow: 'GET, POST, PATCH', 'Cache-Control': 'no-store' } });
      }

      try {
        const identity = await authenticate(request, env);
        if (!identity) return json({ error: 'unauthorized' }, 401);
        const username = identity.username.toLowerCase();

        if (request.method !== 'GET') {
          let body: unknown;
          try {
            body = await request.json();
          } catch {
            return json({ error: 'invalidRequest' }, 400);
          }
          if (request.method === 'PATCH') {
            if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'invalidRequest' }, 400);
            return await updateProfile(env, identity, body as Record<string, unknown>);
          }
          const nickname = body && typeof body === 'object' && 'nickname' in body ? body.nickname : undefined;
          if (typeof nickname !== 'string') return json({ error: 'nicknameInvalid' }, 422);
          const details = nicknameDetails(nickname);
          if (nicknameIssue(details)) {
            return json({ error: 'nicknameInvalid' }, 422);
          }

          const saved = await env.ACCOUNTS.prepare(
            'INSERT INTO account_profiles (account_id, clerk_user_id, nickname) VALUES (?, ?, ?) ' +
            'ON CONFLICT (clerk_user_id) DO NOTHING RETURNING nickname',
          ).bind(crypto.randomUUID(), identity.subject, details.nickname).first<{ nickname: string }>();
          if (saved) return json({ nickname: saved.nickname, username }, 201);
        }

        const profile = await findProfile(env.ACCOUNTS, identity.subject);
        return profile ? json({ nickname: profile.nickname, username }) : json({ error: 'profileMissing' }, 404);
      } catch {
        return json({ error: 'accountUnavailable' }, 503);
      }
    },
  };
}

export default createAccountWorker();
