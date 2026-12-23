import { createContext, useContext } from 'react';
import { publishedPolicies, type PublishedPolicies } from './policy-publication';

export const PublishedPoliciesContext = createContext<PublishedPolicies>(publishedPolicies);

export function usePublishedPolicies() {
  return useContext(PublishedPoliciesContext);
}
