import { describe, expect, test } from 'vitest';
import { normalizePage, readHtml } from '../../src/lib/server/networks/mastodon/normalize.ts';
import type { Entry } from '../../src/lib/timeline/types.ts';
import { account, ana, bo, edgeCases, image, SERVER, share, snowflake, status, T0 } from '../fixtures/mastodon.ts';

const read = (...statuses: unknown[]) => normalizePage(statuses, SERVER, T0);
const one = (value: unknown): Entry => {
  const { entries, skipped } = read(value);
  expect(skipped).toBe(0);
  return entries[0]!;
};
const iso = (ms: number) => new Date(ms).toISOString();

describe('time and place', () => {
  test('a post is placed at its publication time', () => {
    const entry = one(status(T0 - 1000));
    expect(entry.sortTime).toBe(iso(T0 - 1000));
    expect(entry.post.publishedAt).toBe(iso(T0 - 1000));
  });

  test('a post dated in the future is placed when its server received it', () => {
    const entry = one(status(T0 + 86_400_000 * 365, { id: snowflake(T0 - 5000) }));
    expect(entry.sortTime).toBe(iso(T0 - 5000));
  });

  test.each(['01JGABCDEFGHJKMNPQRSTVWXYZ', '42', '99999999999999999999'])(
    'an identifier without a time (%s) leaves the time of receipt as the limit',
    (id) => {
      expect(one(status(T0 + 60_000, { id })).sortTime).toBe(iso(T0));
      expect(one(status(T0 - 60_000, { id })).sortTime).toBe(iso(T0 - 60_000));
    }
  );

  test('a share is placed when it was shared, and says who shared, who wrote, and when', () => {
    const entry = one(edgeCases.share);
    expect(entry.sortTime).toBe(iso(T0 - 7 * 60_000));
    expect(entry.sharedBy).toMatchObject({ author: { name: 'Ana', handle: 'ana@social.test' }, at: entry.sortTime });
    expect(entry.post.author.handle).toBe('bo@elsewhere.test');
    expect(entry.post.publishedAt).toBe(iso(T0 - 9000 * 60_000));
  });

  test('two people sharing the same post give two entries', () => {
    const original = status(T0 - 9000);
    const { entries } = read(share(T0 - 1000, ana, original), share(T0 - 2000, bo, original));
    expect(new Set(entries.map((e) => e.key)).size).toBe(2);
    expect(new Set(entries.map((e) => e.post.id)).size).toBe(1);
  });
});

describe('opening a post', () => {
  test('posts open on the reader’s own server, whoever wrote them', () => {
    const local = one(status(T0, { id: '111111111111111111' }));
    expect(local.post.url).toBe('https://social.test/@ana/111111111111111111');
    const remote = one(status(T0, { id: '111111111111111112', account: bo }));
    expect(remote.post.url).toBe('https://social.test/@bo@elsewhere.test/111111111111111112');
  });

  test('a share opens the original post', () => {
    const original = status(T0 - 9000, { id: '111111111111111113', account: bo });
    expect(one(share(T0, ana, original)).post.url).toBe('https://social.test/@bo@elsewhere.test/111111111111111113');
  });
});

describe('what a post says about itself', () => {
  test('reply, with the person if the network says who', () => {
    expect(one(edgeCases.reply).post.replyTo).toEqual({ handle: 'bo@elsewhere.test' });
    const own = status(T0, { in_reply_to_id: '1', in_reply_to_account_id: ana.id });
    expect(one(own).post.replyTo).toEqual({ handle: 'ana@social.test' });
    const unknown = status(T0, { in_reply_to_id: '1', in_reply_to_account_id: 'acc-who' });
    expect(one(unknown).post.replyTo).toEqual({ handle: null });
    expect(one(status(T0)).post.replyTo).toBeUndefined();
  });

  test('quote, without the address servers add for older apps', () => {
    const { post } = one(edgeCases.quote);
    expect(post.text).toEqual([{ type: 'text', text: 'So true' }]);
    expect(post.quote).toMatchObject({ author: { handle: 'bo@elsewhere.test' }, text: [{ text: 'Quoted words' }] });
  });

  test.each(['pending', 'revoked', 'muted_account', 'something_new'])('a quote that is %s is not shown', (state) => {
    const quoted = status(T0 - 1000, { content: '<p>Secret</p>' });
    const entry = one(status(T0, { quote: { state, quoted_status: quoted } }));
    expect(entry.post.quote).toEqual({ unavailable: true });
  });

  test('a covered quoted post stays covered', () => {
    const quote = { state: 'accepted', quoted_status: edgeCases.warning };
    expect(one(status(T0, { quote })).post.quote).toMatchObject({ cover: { hides: 'all', reason: 'Film spoiler' } });
  });

  test('posts that are not public', () => {
    expect(one(edgeCases.followersOnly).post.isPublic).toBe(false);
    expect(one(edgeCases.direct).post.isPublic).toBe(false);
    expect(one(status(T0, { visibility: 'unlisted' })).post.isPublic).toBe(true);
    expect(one(status(T0, { visibility: 'something_new' })).post.isPublic).toBe(false);
  });

  test('a poll shows its choices', () => {
    const poll = { options: [{ title: 'Tea' }, { title: 'Coffee' }] };
    expect(one(status(T0, { content: '<p>Which?</p>', poll })).post.text).toEqual([
      { type: 'text', text: 'Which?' },
      { type: 'break' },
      { type: 'text', text: '○ Tea' },
      { type: 'break' },
      { type: 'text', text: '○ Coffee' }
    ]);
  });
});

describe('covers', () => {
  test('a content warning covers everything', () => {
    expect(one(edgeCases.warning).post.cover).toEqual({ hides: 'all', reason: 'Film spoiler' });
  });
  test('sensitive media alone covers the media', () => {
    expect(one(edgeCases.sensitiveMedia).post.cover).toEqual({ hides: 'media', reason: 'Sensitive media' });
    expect(one(status(T0, { sensitive: true })).post.cover).toBeUndefined();
  });
  test('the reader’s own filters cover, even those set to hide', () => {
    expect(one(edgeCases.filtered).post.cover).toEqual({ hides: 'all', reason: 'Matches your Mastodon filter “Sports”' });
  });
  test('a filter that matches the share or the shared post', () => {
    const filtered = [{ filter: { title: 'Sports' } }];
    expect(one(share(T0, ana, status(T0 - 1), { filtered })).post.cover?.hides).toBe('all');
    expect(one(share(T0, ana, status(T0 - 1, { filtered }))).post.cover?.hides).toBe('all');
  });
  test('a warning and a filter are both named', () => {
    const entry = one(status(T0, { spoiler_text: 'Film', filtered: [{ filter: { title: 'Sports' } }] }));
    expect(entry.post.cover?.reason).toBe('Film · Matches your Mastodon filter “Sports”');
  });
});

describe('media and links', () => {
  test('a post with only an image keeps its description', () => {
    const { post } = one(edgeCases.onlyImage);
    expect(post.text).toEqual([]);
    expect(post.media).toEqual([
      {
        type: 'image',
        url: 'https://files.social.test/media/cat.png',
        preview: 'https://files.social.test/media/cat-small.png',
        description: 'A cat on a sofa',
        width: 1200,
        height: 800
      }
    ]);
  });

  test('video, silent video, audio, and what is not known', () => {
    const list = ['video', 'gifv', 'audio', 'unknown'].map((type) => image({ type }));
    expect(one(status(T0, { media_attachments: list })).post.media.map((m) => m.type)).toEqual(['video', 'video', 'audio', 'other']);
  });

  test('media without a safe address is still listed, and leads to the post', () => {
    const entry = one(status(T0, { media_attachments: [image({ url: 'http://files.social.test/a.png', preview_url: 'javascript:x' })] }));
    expect(entry.post.media).toEqual([expect.objectContaining({ type: 'other', url: entry.post.url })]);
    expect(entry.post.media[0]).not.toHaveProperty('preview');
  });

  test('link preview', () => {
    const card = { url: 'https://news.test/a', title: 'News', description: 'Today', image: 'http://news.test/a.png' };
    expect(one(status(T0, { card })).post.link).toEqual({ url: 'https://news.test/a', title: 'News', description: 'Today' });
    expect(one(status(T0, { card: { url: 'javascript:alert(1)', title: 'x' } })).post.link).toBeUndefined();
  });
});

describe('text', () => {
  test('paragraphs, line breaks and characters written as codes', () => {
    expect(readHtml('<p>A &amp; B<br>C</p><p>&lt;b&gt; d&#39;été</p>')).toEqual([
      { type: 'text', text: 'A & B' },
      { type: 'break' },
      { type: 'text', text: 'C' },
      { type: 'break' },
      { type: 'break' },
      { type: 'text', text: "<b> d'été" }
    ]);
  });

  test('links, mentions and hashtags', () => {
    const html =
      '<p><span class="h-card"><a href="https://elsewhere.test/@bo" class="u-url mention">@<span>bo</span></a></span> see ' +
      '<a href="https://news.test/a/very/long/address"><span class="invisible">https://</span><span class="ellipsis">news.test/a/very</span><span class="invisible">/long/address</span></a> ' +
      '<a href="https://social.test/tags/sofa" class="mention hashtag" rel="tag">#<span>sofa</span></a></p>';
    expect(readHtml(html)).toEqual([
      { type: 'mention', text: '@bo', url: 'https://elsewhere.test/@bo' },
      { type: 'text', text: ' see ' },
      { type: 'link', text: 'news.test/a/very…', url: 'https://news.test/a/very/long/address' },
      { type: 'text', text: ' ' },
      { type: 'hashtag', text: '#sofa', url: 'https://social.test/tags/sofa' }
    ]);
  });

  test('custom emoji, only those the server gives with a safe address', () => {
    const entry = one(
      status(T0, {
        content: '<p>Hi :cat: :dog: 10:30:15</p>',
        emojis: [
          { shortcode: 'cat', url: 'https://files.social.test/cat.gif', static_url: 'https://files.social.test/cat.png' },
          { shortcode: 'dog', url: 'http://files.social.test/dog.png' }
        ]
      })
    );
    expect(entry.post.text).toEqual([
      { type: 'text', text: 'Hi ' },
      { type: 'emoji', code: 'cat', image: 'https://files.social.test/cat.png' },
      { type: 'text', text: ' :dog: 10:30:15' }
    ]);
  });

  test('a name loses its custom emoji and never ends up empty', () => {
    const emojis = [{ shortcode: 'cat', url: 'https://files.social.test/cat.png' }];
    expect(one(status(T0, { account: account('ana', { display_name: 'Ana :cat:', emojis }) })).post.author.name).toBe('Ana');
    expect(one(status(T0, { account: account('ana', { display_name: ':cat:', emojis }) })).post.author.name).toBe('ana');
  });

  test('lists and code', () => {
    expect(readHtml('<ul><li>a</li><li>b</li></ul><pre><code>x\n  y</code></pre>')).toEqual([
      { type: 'text', text: '• a' },
      { type: 'break' },
      { type: 'text', text: '• b' },
      { type: 'break' },
      { type: 'break' },
      { type: 'text', text: 'x' },
      { type: 'break' },
      { type: 'text', text: '  y' }
    ]);
  });

  test.each([
    ['<script>alert(1)</script>Hi', [{ type: 'text', text: 'Hi' }]],
    ['<style>p{}</style><p onclick="x()">Hi</p>', [{ type: 'text', text: 'Hi' }]],
    ['<img src=x onerror=alert(1)>Hi', [{ type: 'text', text: 'Hi' }]],
    ['<a href="javascript:alert(1)">Hi</a>', [{ type: 'text', text: 'Hi' }]],
    ['<a href="data:text/html,x">Hi</a>', [{ type: 'text', text: 'Hi' }]],
    ['<a href="/relative">Hi</a>', [{ type: 'text', text: 'Hi' }]],
    ['<a href="http://plain.test/a"><span class="invisible">http://</span>plain.test/a</a>', [{ type: 'text', text: 'http://plain.test/a' }]],
    ['<p>Hi<p><a href="https://a.test">never closed', [
      { type: 'text', text: 'Hi' }, { type: 'break' }, { type: 'break' },
      { type: 'link', text: 'never closed', url: 'https://a.test/' }
    ]],
    ['<<<p>>Hi', undefined]
  ])('hostile or broken text is harmless: %s', (html, expected) => {
    const parts = readHtml(html);
    if (expected) expect(parts).toEqual(expected);
    for (const part of parts) if ('url' in part) expect(part.url).toMatch(/^https:/);
  });
});

describe('posts that cannot be read', () => {
  test('one keeps its place, with a way to the original', () => {
    const entry = one(edgeCases.unreadable);
    expect(entry.sortTime).toBe(iso(T0 - 10 * 60_000));
    expect(entry.post).toMatchObject({ unreadable: true, text: [], author: { name: 'Ana' } });
    expect(entry.post.url).toMatch(/^https:\/\/social\.test\/@ana\/\d+$/);
  });

  test('one without an author, and a share of something unreadable', () => {
    expect(one({ ...status(T0), account: null }).post).toMatchObject({ unreadable: true, author: { name: 'Unknown author' } });
    expect(one(share(T0, ana, { ...status(T0 - 1), content: null })).post.unreadable).toBe(true);
    expect(one({ ...status(T0), reblog: 'x' }).post.unreadable).toBe(true);
  });

  test('those without identifier or time are counted', () => {
    const { entries, skipped } = read(null, 'x', { ...status(T0), id: undefined }, { ...status(T0), created_at: 'soon' }, status(T0));
    expect(entries).toHaveLength(1);
    expect(skipped).toBe(4);
  });
});
