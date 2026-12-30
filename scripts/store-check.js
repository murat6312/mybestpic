/**
 * Stops a store build while the privacy policy is not ready: its web address
 * (src/features/legal/legal.json) is empty, or a page in docs/legal still has a placeholder.
 * Runs before every EAS build ("eas-build-pre-install"); only the production profile is checked,
 * so test builds still go through. `npm run check:store` runs it by hand.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.dirname(require.resolve('../package.json'));

function missing({ pagesUrl, pages }) {
  const problems = [];
  if (!/^https:\/\/\S+$/.test(pagesUrl)) {
    problems.push('src/features/legal/legal.json: pagesUrl must be the https address where docs/legal is published');
  }
  for (const [name, html] of pages) {
    if (html.includes('class="todo"')) problems.push(`docs/legal/${name}: still has a placeholder (mark class="todo")`);
  }
  return problems;
}

function check() {
  const { pagesUrl } = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/features/legal/legal.json'), 'utf8'));
  const dir = path.join(ROOT, 'docs/legal');
  const pages = fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.html'))
    .map((name) => [name, fs.readFileSync(path.join(dir, name), 'utf8')]);
  return missing({ pagesUrl, pages });
}

if (require.main === module) {
  const profile = process.env.EAS_BUILD_PROFILE ?? 'production';
  if (profile !== 'production') process.exit(0);
  const problems = check();
  if (problems.length) {
    console.error(`Store build stopped, the privacy policy is not ready:\n- ${problems.join('\n- ')}`);
    process.exit(1);
  }
  console.log('Store check passed.');
}

module.exports = { missing, check };
