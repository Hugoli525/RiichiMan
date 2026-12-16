import { createClerkClient } from '@clerk/backend';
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
          const nickname = body && typeof body === 'object' && 'nickname' in body ? body.nickname : undefined;
          if (typeof nickname !== 'string') return json({ error: 'nicknameInvalid' }, 422);
          const details = nicknameDetails(nickname);
          if (nicknameIssue(details)) {
            return json({ error: 'nicknameInvalid' }, 422);
          }

          if (request.method === 'PATCH') {
            const updated = await env.ACCOUNTS.prepare(
              'UPDATE account_profiles SET nickname = ? WHERE clerk_user_id = ? RETURNING nickname',
            ).bind(details.nickname, identity.subject).first<{ nickname: string }>();
            return updated ? json({ nickname: updated.nickname, username }) : json({ error: 'profileMissing' }, 404);
          }

          const saved = await env.ACCOUNTS.prepare(
            'INSERT INTO account_profiles (account_id, clerk_user_id, nickname) VALUES (?, ?, ?) ' +
            'ON CONFLICT (clerk_user_id) DO NOTHING RETURNING nickname',
          ).bind(crypto.randomUUID(), identity.subject, details.nickname).first<{ nickname: string }>();
          if (saved) return json({ nickname: saved.nickname, username }, 201);
        }

        const profile = await env.ACCOUNTS.prepare('SELECT nickname FROM account_profiles WHERE clerk_user_id = ?')
          .bind(identity.subject).first<{ nickname: string }>();
        return profile ? json({ nickname: profile.nickname, username }) : json({ error: 'profileMissing' }, 404);
      } catch {
        return json({ error: 'accountUnavailable' }, 503);
      }
    },
  };
}

export default createAccountWorker();
