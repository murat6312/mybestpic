// The web privacy policy (docs/legal) promises what the app does. Whoever adds a library or code that sends
// anything off the phone changes both pages the same day; these checks fail until they do.
import fs from 'fs';
import path from 'path';

const ROOT = path.join(__dirname, '..', '..', '..');
const read = (...p: string[]) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const files = (dir: string, pattern: RegExp) =>
  (fs.readdirSync(path.join(ROOT, dir), { recursive: true }) as string[]).filter((f) => pattern.test(f)).map((f) => path.join(dir, f));

const PAGES = ['privacy.html', 'privacy-tr.html'].map((name) => [name, read('docs', 'legal', name)] as const);

/** Libraries that talk to a service of their own, and the name the reader finds in the policy. */
const SERVICES: [RegExp, string][] = [
  [/com\.google\.mlkit|GoogleMLKit/, 'ML Kit'],
  [/firebase/i, 'Firebase'],
  [/react-native-purchases|revenuecat/i, 'RevenueCat'],
  [/google-mobile-ads/, 'AdMob'],
  [/posthog/i, 'PostHog'],
  [/sentry/i, 'Sentry'],
  [/expo-updates|expo-insights/, 'Expo'],
];
/** Ways the app's own code could reach the internet. The policy says it never does. */
const NETWORK = /\bfetch\(|XMLHttpRequest|WebSocket|URLSession|HttpURLConnection|okhttp|getExpoPushTokenAsync|getDevicePushTokenAsync|Linking\.openURL/i;
/** The one allowed exception: Settings hands the policy page's address to the browser. */
const POLICY_LINK = /Linking\.openURL\(policyUrl\)/g;

const code = [...files('src', /\.tsx?$/), ...files('modules', /\.(tsx?|kt|swift)$/)].filter((f) => !/\.test\.|[\\/]test[\\/]/.test(f));
const libraries = [
  ...Object.keys(JSON.parse(read('package.json')).dependencies),
  ...[...files('modules', /build\.gradle$|\.podspec$/)].flatMap((f) => [...read(f).matchAll(/(?:implementation|dependency)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1])),
];
const services = [...new Set(libraries.flatMap((lib) => SERVICES.filter(([of]) => of.test(lib)).map(([, name]) => name)))];
const hosts = [...new Set(code.flatMap((f) => [...read(f).matchAll(/\b(?:https?|wss?):\/\/([\w.-]+)/g)].map((m) => m[1])))];

describe('the privacy policy pages', () => {
  it('the scan reads the app code and the native libraries', () => {
    expect(code.some((f) => f.endsWith('FrameAnalyzerModule.kt'))).toBe(true);
    expect(services).toContain('ML Kit');
  });

  it.each(PAGES)('names every service and web address the app can reach (%s)', (_, page) => {
    expect([...services, ...hosts].filter((name) => !page.includes(name))).toEqual([]);
  });

  it('the app code itself makes no internet connection, as both pages say', () => {
    expect(code.filter((f) => NETWORK.test(read(f).replace(POLICY_LINK, '')))).toEqual([]);
  });

  it('the in-app privacy text names the same services as the pages', () => {
    for (const lang of ['en', 'tr']) {
      const inApp = JSON.parse(read('src', 'i18n', `${lang}.json`)).settings.privacy as string;
      expect(services.filter((name) => !inApp.includes(name))).toEqual([]);
    }
  });

  it('the two pages link to each other and carry the same date', () => {
    const [en, tr] = PAGES.map(([, page]) => page);
    expect(en).toContain('href="privacy-tr.html"');
    expect(tr).toContain('href="privacy.html"');
    const MONTHS = {
      en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
      tr: ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'],
    };
    const date = (page: string, months: string[]) => {
      const [, day, month, year] = page.match(/class="date">[^<\d]*(\d+) (\S+) (\d{4})</) ?? [];
      return [Number(day), months.indexOf(month), Number(year)];
    };
    expect(date(en, MONTHS.en)).toEqual(date(tr, MONTHS.tr));
    expect(date(en, MONTHS.en)[1]).toBeGreaterThanOrEqual(0);
  });
});
