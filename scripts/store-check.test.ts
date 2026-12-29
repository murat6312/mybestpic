/* eslint-disable @typescript-eslint/no-require-imports -- the check is a plain Node script */
/** The build for the stores stops while the privacy policy is unpublished or unfinished. */
const { missing } = require('./store-check') as {
  missing: (input: { pagesUrl: string; pages: [string, string][] }) => string[];
};

const done: [string, string][] = [['privacy.html', '<p>Golden Frame is offered by A. B.</p>'], ['privacy-tr.html', '<p>Golden Frame’i A. B. sunar.</p>']];

it('lets a store build through once the pages are published and complete', () => {
  expect(missing({ pagesUrl: 'https://example.com/golden-frame/', pages: done })).toEqual([]);
});

it('stops it while the pages have no web address', () => {
  expect(missing({ pagesUrl: '', pages: done })).toEqual([expect.stringContaining('pagesUrl')]);
  expect(missing({ pagesUrl: 'http://example.com/', pages: done })).toEqual([expect.stringContaining('pagesUrl')]);
});

it('stops it while a page still has a placeholder', () => {
  const draft: [string, string][] = [done[0], ['privacy-tr.html', '<mark class="todo">[YAYINCI ADI: doldurulacak]</mark>']];
  expect(missing({ pagesUrl: 'https://example.com/', pages: draft })).toEqual([expect.stringContaining('privacy-tr.html')]);
});
