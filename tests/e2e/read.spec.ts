import type { Page } from '@playwright/test';
import { account, bo, edgeCases, manyPosts, share, status } from '../fixtures/mastodon.ts';
import { connect, expect, test } from './fixtures.ts';

// User Story 1 with Mastodon. The scenarios that need both networks join with the Bluesky module:
// 2 (both mixed), 4 (older posts from both), 9 (the other account keeps working) and 10 (broad access).

const MINUTE = 60_000;
const articles = (page: Page) => page.getByRole('article');

/** The content may never be wider than the screen (FR-016, SC-007). */
async function expectNoSidewaysScrolling(page: Page) {
  const [content, screen] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(content).toBeLessThanOrEqual(screen!);
}

test('without an account, the reader is invited to connect (scenario 1)', async ({ page, fedivan }) => {
  await page.goto(fedivan.origin);
  await expect(page.getByRole('heading', { name: 'Welcome to Fedivan' })).toBeVisible();
  await expectNoSidewaysScrolling(page);
  await page.getByRole('link', { name: 'Connect an account' }).click();
  await expect(page.getByRole('button', { name: 'Connect Mastodon' })).toBeVisible();
  await expect(page.getByText('Fedivan cannot read Bluesky yet.')).toBeVisible();
  await expectNoSidewaysScrolling(page);
});

test('with Mastodon alone, its posts show newest first, within 3 seconds (scenarios 2 and 3, SC-002)', async ({ page, fedivan, mastodon }) => {
  const now = Date.now();
  mastodon.posts = manyPosts(10, now - MINUTE, MINUTE);
  await connect(page, fedivan);
  const began = Date.now();
  await page.goto(fedivan.origin);
  await expect(articles(page).first()).toBeVisible();
  expect(Date.now() - began).toBeLessThan(3000);
  await expect(articles(page)).toHaveCount(10);
  await expect(articles(page).locator('p')).toHaveText(Array.from({ length: 10 }, (_, i) => `Post ${i + 1}`));
  await expect(articles(page).first()).toContainText('Mastodon');
  await expect(articles(page).first()).toContainText('@ana@social.test');
  await expect(page.getByText('Mastodon has no older posts.')).toBeVisible();
});

test('scrolling to the end adds older posts below (scenario 4)', async ({ page, fedivan, mastodon }) => {
  mastodon.posts = manyPosts(130, Date.now() - MINUTE, MINUTE);
  await connect(page, fedivan);
  await expect(articles(page).first()).toBeVisible();
  const before = await articles(page).locator('p').allTextContents();
  expect(before.length).toBeLessThan(130);
  await expect(async () => {
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(articles(page)).toHaveCount(130, { timeout: 200 });
  }).toPass();
  const after = await articles(page).locator('p').allTextContents();
  expect(after).toEqual(Array.from({ length: 130 }, (_, i) => `Post ${i + 1}`));
});

test('new posts wait, and the reading position does not move (scenario 5)', async ({ page, fedivan, mastodon }) => {
  const now = Date.now();
  mastodon.posts = manyPosts(30, now - 10 * MINUTE, MINUTE);
  await connect(page, fedivan);
  await articles(page).nth(20).scrollIntoViewIfNeeded();
  const reading = page.getByText('Post 21', { exact: true });
  const before = await reading.boundingBox();

  mastodon.posts = [...manyPosts(3, now, MINUTE, 'Fresh'), ...mastodon.posts];
  // The button is out of sight: what is tested is that the reader is not moved.
  await page.getByRole('button', { name: 'Refresh' }).dispatchEvent('click');
  const show = page.getByRole('button', { name: '3 new posts' });
  await expect(show).toBeInViewport();
  const after = await reading.boundingBox();
  expect(Math.abs(after!.y - before!.y)).toBeLessThan(2);

  await show.click();
  await expect(articles(page).first()).toContainText('Fresh 1');
  await expect(articles(page).first()).toBeInViewport();
  await expect(articles(page)).toHaveCount(33);
});

test('Fedivan looks for new posts by itself every minute', async ({ page, fedivan, mastodon }) => {
  const now = Date.now();
  mastodon.posts = manyPosts(3, now - 10 * MINUTE, MINUTE);
  await connect(page, fedivan);
  await page.clock.install();
  await page.goto(fedivan.origin);
  await expect(articles(page)).toHaveCount(3);
  mastodon.posts = [...manyPosts(1, now, MINUTE, 'Fresh'), ...mastodon.posts];
  await page.clock.runFor(66_000);
  await expect(page.getByRole('button', { name: '1 new post' })).toBeVisible();
});

test('too many new posts to join restart the timeline from the newest', async ({ page, fedivan, mastodon }) => {
  const now = Date.now();
  mastodon.posts = manyPosts(3, now - 1000 * MINUTE, MINUTE);
  await connect(page, fedivan);
  await expect(articles(page)).toHaveCount(3);
  mastodon.posts = [...manyPosts(450, now, MINUTE, 'Fresh'), ...mastodon.posts];
  await page.getByRole('button', { name: 'Refresh' }).click();
  await page.getByRole('button', { name: 'Show the newest posts' }).click();
  await expect(articles(page).first()).toContainText('Fresh 1');
  await expect(page.getByText(/^Post 1$/)).toHaveCount(0);
});

test('a click opens the post in a new tab, and links keep their own address (scenario 6)', async ({ page, context, fedivan, mastodon }) => {
  const now = Date.now();
  const linked = status(now, { content: '<p>Read <a href="https://news.test/a">news.test/a</a> today</p>' });
  mastodon.posts = [linked, share(now - MINUTE, account('ana'), status(now - 90 * MINUTE, { account: bo, content: '<p>Long ago</p>' }))];
  await connect(page, fedivan);

  const open = async (click: () => Promise<void>) => {
    const [tab] = await Promise.all([context.waitForEvent('page'), click()]);
    await tab.waitForLoadState();
    const address = tab.url();
    expect(await tab.evaluate(() => [window.opener, document.referrer])).toEqual([null, '']);
    await tab.close();
    return address;
  };
  /** Where the reader sees the words, whatever element receives the click. */
  const clickOn = async (words: string) => {
    const box = (await page.getByText(words).boundingBox())!;
    await page.mouse.click(box.x + 3, box.y + box.height / 2);
  };
  // Anywhere on the post, not only on its words.
  expect(await open(() => articles(page).first().click({ position: { x: 5, y: 5 } }))).toBe(`https://social.test/@ana/${linked.id}`);
  expect(await open(() => clickOn('today'))).toBe(`https://social.test/@ana/${linked.id}`);
  expect(await open(() => page.getByRole('link', { name: 'news.test/a' }).click())).toBe('https://news.test/a');
  expect(await open(() => clickOn('Long ago'))).toMatch(/^https:\/\/social\.test\/@bo@elsewhere\.test\/\d+$/);
  await expect(page).toHaveURL(`${fedivan.origin}/`);
  await expect(articles(page)).toHaveCount(2);
});

test('a shared post says who shared, who wrote, and when (scenario 7)', async ({ page, fedivan, mastodon }) => {
  const original = status('2026-03-04T10:00:00Z', { account: bo, content: '<p>An older post</p>' });
  mastodon.posts = [share(Date.now() - MINUTE, account('ana'), original), status(Date.now() - 2 * MINUTE)];
  await connect(page, fedivan);
  const first = articles(page).first();
  await expect(first).toContainText('Shared by Ana');
  await expect(first).toContainText('@bo@elsewhere.test');
  await expect(first.locator('time').last()).toHaveAttribute('datetime', '2026-03-04T10:00:00.000Z');
});

test('the account is still connected after Fedivan restarts (scenario 8)', async ({ page, fedivan, mastodon }) => {
  mastodon.posts = manyPosts(2, Date.now(), MINUTE);
  await connect(page, fedivan);
  await fedivan.stop();
  await fedivan.start();
  await page.goto(fedivan.origin);
  await expect(articles(page)).toHaveCount(2);
});

test('disconnecting removes the posts, in another open tab as well (scenario 9)', async ({ page, context, fedivan, mastodon }) => {
  mastodon.posts = manyPosts(2, Date.now(), MINUTE);
  await connect(page, fedivan);
  await expect(articles(page)).toHaveCount(2);
  const other = await context.newPage();
  await other.goto(`${fedivan.origin}/accounts`);
  await other.getByRole('button', { name: 'Disconnect' }).click();
  await expect(other.getByText('Mastodon is disconnected')).toBeVisible();
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome to Fedivan' })).toBeVisible();
  await expect(articles(page)).toHaveCount(0);
});

test('refusing access on the network’s page connects nothing', async ({ page, fedivan }) => {
  await page.goto(`${fedivan.origin}/accounts`);
  await page.getByLabel('Your server').fill('social.test');
  await page.getByRole('button', { name: 'Connect Mastodon' }).click();
  await page.getByRole('link', { name: 'Deny' }).click();
  await expect(page.getByRole('alert')).toContainText('You did not allow the access');
});

test('every edge case shows, covered where it must be', async ({ page, fedivan, mastodon, outside }) => {
  const long = status(Date.now(), { content: `<p>${'long'.repeat(80)} <a href="https://a.test/${'x'.repeat(200)}">https://a.test/${'x'.repeat(200)}</a></p>` });
  mastodon.posts = [long, ...Object.values(edgeCases)];
  await connect(page, fedivan);
  await expect(articles(page)).toHaveCount(1 + Object.keys(edgeCases).length);
  await expectNoSidewaysScrolling(page);

  await expect(page.getByText('The ending is sad')).toHaveCount(0);
  const warned = articles(page).filter({ hasText: 'Film spoiler' });
  await warned.getByRole('button', { name: 'Show' }).click();
  await expect(page.getByText('The ending is sad')).toBeVisible();
  await warned.getByRole('button', { name: 'Hide' }).click();
  await expect(page.getByText('The ending is sad')).toHaveCount(0);

  const sensitive = articles(page).filter({ hasText: 'Sensitive media' });
  await expect(sensitive.getByText('Look')).toBeVisible();
  await expect(sensitive.getByRole('img', { name: 'A cat on a sofa' })).toHaveCount(0);
  await sensitive.getByRole('button', { name: 'Show' }).click();
  await expect(sensitive.getByRole('img', { name: 'A cat on a sofa' })).toBeVisible();

  await expect(page.getByText('About football')).toHaveCount(0);
  await expect(page.getByText('Matches your Mastodon filter “Sports”')).toBeVisible();
  await expect(articles(page).filter({ hasText: 'Just for followers' })).toContainText('Not public');
  await expect(page.getByText('Reply to @bo@elsewhere.test')).toBeVisible();
  await expect(page.getByText('Quoted words')).toBeVisible();
  await expect(page.getByText('Fedivan could not read this post')).toBeVisible();
  // FR-014: reading is all there is.
  const labels = await articles(page).getByRole('button').allTextContents();
  expect(new Set(labels)).toEqual(new Set(['Show', 'Hide'].filter((label) => labels.includes(label))));
  expect(new Set(outside.map((address) => new URL(address).host))).toEqual(new Set(['social.test', 'files.social.test']));
});

test('nothing to show, a network that failed, and Fedivan stopped are three different messages', async ({ page, fedivan, mastodon }) => {
  await connect(page, fedivan);
  await expect(page.getByText('There is nothing to show')).toBeVisible();

  mastodon.behaviour = 'broken';
  await page.goto(fedivan.origin);
  await expect(page.getByText('Mastodon could not be loaded')).toBeVisible();
  await expect(page.getByText('There is nothing to show')).toHaveCount(0);

  mastodon.behaviour = 'normal';
  mastodon.posts = manyPosts(2, Date.now(), MINUTE);
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(articles(page)).toHaveCount(2);
  await expect(page.getByText('Mastodon could not be loaded')).toHaveCount(0);

  await fedivan.stop();
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByText('Fedivan is not answering')).toBeVisible();
  await expect(articles(page)).toHaveCount(2);
});

test('times are in the reader’s time zone', async ({ browser, fedivan, mastodon, page }) => {
  mastodon.posts = [status('2026-07-01T22:30:00Z')];
  await connect(page, fedivan);
  const context = await browser.newContext({ timezoneId: 'Asia/Tokyo', locale: 'en-GB' });
  const abroad = await context.newPage();
  await abroad.goto(fedivan.origin);
  await expect(articles(abroad).locator('time')).toContainText(/2 Jul.*07:30/);
  await context.close();
});
