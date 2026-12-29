import legal from './legal.json';

/**
 * The privacy policy page in the reader's language, or null while docs/legal is not online yet.
 * `pagesUrl` (legal.json) is the folder address where docs/legal is published; scripts/store-check.js
 * stops a store build while it is empty.
 */
export function privacyPolicyUrl(locale: string, pagesUrl: string = legal.pagesUrl): string | null {
  if (!pagesUrl) return null;
  const folder = pagesUrl.endsWith('/') ? pagesUrl : `${pagesUrl}/`;
  return folder + (locale.startsWith('tr') ? 'privacy-tr.html' : 'privacy.html');
}
