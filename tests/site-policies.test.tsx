import { render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import App from '../src/App';
import { policyOrder, type PublishedPolicies } from '../src/features/policies/policy-publication';
import { policyFixtures } from './site-policy-fixtures';

afterEach(() => window.history.replaceState(null, '', '/'));

it.each<{ name: string; published: PublishedPolicies; links: string[] }>([
  { name: 'Privacy Policy only', published: { privacy: policyFixtures.privacy }, links: ['Privacy Policy'] },
  { name: 'Terms of Service only', published: { terms: policyFixtures.terms }, links: ['Terms of Service'] },
  { name: 'both policies', published: policyFixtures, links: ['Privacy Policy', 'Terms of Service'] },
])('offers the published documents with $name', ({ published, links }) => {
  render(<App policies={published} />);
  const policies = within(screen.getByRole('navigation', { name: 'Site policies' }));
  expect(policies.getAllByRole('link').map(link => link.textContent)).toEqual(links);
  for (const [name, path] of [['Privacy Policy', '/?policy=privacy'], ['Terms of Service', '/?policy=terms']]) {
    if (links.includes(name)) expect(policies.getByRole('link', { name })).toHaveAttribute('href', path);
  }
});

it.each(policyOrder)('keeps the site policies group and unpublished %s reader hidden', kind => {
  window.history.replaceState(null, '', `/?policy=${kind}`);
  render(<App policies={{}} />);
  expect(screen.queryByRole('navigation', { name: 'Site policies' })).not.toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
