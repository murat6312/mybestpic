/** The Settings link to the privacy policy: hidden until the pages have an address, then in the user's language. */
import { privacyPolicyUrl } from './links';

it('shows no link while the pages have no address', () => {
  expect(privacyPolicyUrl('tr', '')).toBeNull();
});

it('opens the Turkish page for Turkish and the English page for everyone else', () => {
  expect(privacyPolicyUrl('tr', 'https://example.com/golden-frame/')).toBe('https://example.com/golden-frame/privacy-tr.html');
  expect(privacyPolicyUrl('tr-TR', 'https://example.com/golden-frame')).toBe('https://example.com/golden-frame/privacy-tr.html');
  expect(privacyPolicyUrl('en', 'https://example.com/golden-frame/')).toBe('https://example.com/golden-frame/privacy.html');
  expect(privacyPolicyUrl('de', 'https://example.com/golden-frame/')).toBe('https://example.com/golden-frame/privacy.html');
});
