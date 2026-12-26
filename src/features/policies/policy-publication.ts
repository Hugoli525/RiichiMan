import type { Language } from '../../i18n/language';
import { privacyPolicy } from './privacy-policy';
import { termsOfService } from './terms-of-service';

export const policyTitles = { privacy: 'Privacy Policy', terms: 'Terms of Service' } as const;
export type PolicyKind = keyof typeof policyTitles;
export const policyOrder = ['privacy', 'terms'] as const;

type PolicySection = Readonly<{ heading: string; paragraphs: readonly [string, ...string[]] }>;

export type PublishedPolicy = Readonly<{
  version: string;
  effectiveDate: string;
  sections: Readonly<Record<Language, readonly [PolicySection, ...PolicySection[]]>>;
}>;

export type PublishedPolicies = Readonly<Partial<Record<PolicyKind, PublishedPolicy>>>;

export function signupTerms(policies: PublishedPolicies) {
  return policies.privacy && policies.terms;
}

// Add a document only once both translations and their shared version/date are approved.
// Keep earlier approved texts in docs/policies as described in its publication guide.
export const publishedPolicies: PublishedPolicies = {
  privacy: privacyPolicy,
  terms: termsOfService,
};
