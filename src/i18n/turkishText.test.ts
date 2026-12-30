/**
 * Rule for Turkish app text: no semicolon chains. They read like a translated book and
 * make the app feel translated. Applies to every Turkish string and to the Turkish privacy page.
 */
import fs from 'fs';
import path from 'path';

import tr from './tr.json';

function strings(node: unknown, key = ''): [string, string][] {
  if (typeof node === 'string') return [[key, node]];
  return Object.entries(node as Record<string, unknown>).flatMap(([k, v]) => strings(v, key ? `${key}.${k}` : k));
}

it('no Turkish app string uses a semicolon', () => {
  expect(strings(tr).filter(([, text]) => text.includes(';'))).toEqual([]);
});

it('the Turkish privacy page uses no semicolon in its text', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'legal', 'privacy-tr.html'), 'utf8');
  const text = html.slice(html.indexOf('<body')).replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;|&#\d+;/g, ' ');
  expect(text.match(/[^.;]*;[^.;]*/g) ?? []).toEqual([]);
});
