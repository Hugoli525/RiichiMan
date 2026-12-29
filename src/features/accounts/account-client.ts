export interface PasswordRecovery {
  requestCode(email: string): Promise<void>;
  resendCode(): Promise<void>;
  verifyCode(code: string): Promise<void>;
  finish(password: string, expectSession: (sessionId: string) => void): Promise<void>;
}

export type ChangePassword = (currentPassword: string, newPassword: string, options: {
  signal: AbortSignal;
  onReverification(): void;
}) => Promise<'changed' | 'cancelled'>;

export interface AccountAuth {
  status: 'loading' | 'guest' | 'signedIn';
  subject?: string;
  sessionId?: string;
  signInWithPassword(identifier: string, password: string, expectSession: (sessionId: string) => void): Promise<void>;
  passwordRecovery?(): PasswordRecovery;
  changePassword?: ChangePassword;
  signOut(): Promise<void>;
  getSignupTerms?(): Promise<string | null>;
  abandonSignup?(): void;
  verifiedSignupId?: string;
  recheckSignup?(id: string): Promise<boolean>;
  leaveSignup?(id: string): void;
  beginSignup(email: string, acceptedTermsVersion?: string): Promise<void>;
  verifyEmailCode(code: string): Promise<string | void>;
  resendEmailCode(): Promise<void>;
  finishSignup(username: string, password: string, expectSession: (sessionId: string) => void,
    signupId?: string): Promise<{ subject: string; token: string | null }>;
  getToken(): Promise<string | null>;
}

export interface AccountProfile {
  nickname: string;
  username: string;
}

export async function getSignupTerms() {
  const response = await fetch('/api/account/signup-terms', { cache: 'no-store' });
  if (!response.ok) throw new Error('Sign-up status unavailable.');
  const { termsVersion } = await response.json();
  if (termsVersion !== null && (typeof termsVersion !== 'string' || !termsVersion)) {
    throw new Error('Invalid sign-up status.');
  }
  return termsVersion;
}

export function recordSignupTerms(signupId: string, termsVersion: string) {
  return fetch('/api/account/signup-terms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ signupId, termsVersion }),
  });
}

export function requestAccountProfile(token: string, nickname?: string) {
  const headers = new Headers({ Authorization: 'Bearer ' + token });
  if (nickname === undefined) return fetch('/api/account/profile', { headers });
  headers.set('Content-Type', 'application/json');
  return fetch('/api/account/profile', { method: 'POST', headers, body: JSON.stringify({ nickname }) });
}

export function updateAccountProfile(token: string, changes: Partial<AccountProfile>) {
  return fetch('/api/account/profile', {
    method: 'PATCH',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(changes),
  });
}

export async function readAccountProfile(response: Response): Promise<AccountProfile> {
  if (!response.ok) throw new Error('Could not load the Account profile.');
  return parseAccountProfile(await response.json());
}

export function parseAccountProfile(value: unknown): AccountProfile {
  if (!value || typeof value !== 'object') throw new Error('Invalid Account profile response.');
  const { nickname, username } = value as Partial<AccountProfile>;
  if (typeof nickname !== 'string' || typeof username !== 'string') {
    throw new Error('Invalid Account profile response.');
  }
  return { nickname, username };
}
