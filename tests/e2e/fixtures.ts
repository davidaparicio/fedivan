import { test as base, expect, type Page } from '@playwright/test';
import { Fedivan } from '../fakes/fedivan.ts';
import { FakeMastodon } from '../fakes/mastodon.ts';

const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

/** Each test has its own Fedivan, its own fake network, and a browser that reaches nothing else. */
export const test = base.extend<{ mastodon: FakeMastodon; fedivan: Fedivan; outside: string[] }>({
  mastodon: async ({}, use) => {
    const fake = await new FakeMastodon().start();
    await use(fake);
    await fake.stop();
  },
  fedivan: async ({ mastodon }, use) => {
    const fedivan = await new Fedivan({ 'social.test': mastodon.origin }).start();
    await use(fedivan);
    await fedivan.remove();
  },
  /** Addresses of the other sites the browser asked for. */
  outside: [
    async ({ context, mastodon }, use) => {
      const asked: string[] = [];
      await context.route(/^https:/, async (route) => {
        const url = new URL(route.request().url());
        asked.push(url.href);
        if (url.host === 'files.social.test') return route.fulfill({ contentType: 'image/png', body: PIXEL });
        if (url.host === 'social.test' && url.pathname === '/oauth/authorize') {
          const answer = await fetch(mastodon.origin + url.pathname + url.search);
          return route.fulfill({ contentType: 'text/html', body: await answer.text() });
        }
        return route.fulfill({ contentType: 'text/html', body: `<h1>${url.host}</h1>` });
      });
      // Playwright does not see where a redirect leads, so the one to the sign-in page is replaced by a page
      // that goes there. The policy that allows the real redirect is checked in server.test.ts.
      await context.route(/\/accounts\?\/connect$/, async (route) => {
        const answer = await route.fetch({ maxRedirects: 0 });
        const address = answer.headers().location;
        if (!address) return route.fulfill({ response: answer });
        const target = address.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
        return route.fulfill({ contentType: 'text/html', body: `<meta http-equiv="refresh" content="0;url=${target}">` });
      });
      await use(asked);
    },
    { auto: true }
  ]
});

export async function connect(page: Page, fedivan: Fedivan) {
  await page.goto(`${fedivan.origin}/accounts`);
  await page.getByLabel('Your server').fill('@reader@social.test');
  await page.getByRole('button', { name: 'Connect Mastodon' }).click();
  await page.getByRole('link', { name: 'Allow' }).click();
  await expect(page).toHaveURL(`${fedivan.origin}/`);
}

export { expect };
