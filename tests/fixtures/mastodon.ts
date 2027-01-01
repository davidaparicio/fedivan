// Invented posts in Mastodon's own format. Nobody and nothing here is real.
// Field names follow https://docs.joinmastodon.org/entities/Status/.

export const SERVER = 'social.test';

type Json = Record<string, unknown>;

/** Mastodon builds identifiers from a time in milliseconds, followed by 16 bits. */
export function snowflake(time: string | number, sequence = 0): string {
  return String((BigInt(new Date(time).getTime()) << 16n) | BigInt(sequence));
}

export function account(name: string, overrides: Json = {}): Json {
  const local = name.split('@')[0]!;
  return {
    id: `acc-${name}`,
    username: local,
    acct: name,
    display_name: local[0]!.toUpperCase() + local.slice(1),
    url: `https://${name.split('@')[1] ?? SERVER}/@${local}`,
    avatar: `https://files.social.test/avatars/${local}.png`,
    emojis: [],
    ...overrides
  };
}

export const ana = account('ana');
export const bo = account('bo@elsewhere.test');

let sequence = 0;

export function status(at: string | number, overrides: Json = {}): Json {
  const createdAt = new Date(at).toISOString();
  const id = (overrides.id as string | undefined) ?? snowflake(createdAt, ++sequence % 65536);
  const author = (overrides.account ?? ana) as Json;
  return {
    id,
    created_at: createdAt,
    account: author,
    content: '<p>Hello</p>',
    visibility: 'public',
    sensitive: false,
    spoiler_text: '',
    url: `https://${String(author.acct).split('@')[1] ?? SERVER}/@${author.username}/${id}`,
    in_reply_to_id: null,
    in_reply_to_account_id: null,
    reblog: null,
    media_attachments: [],
    mentions: [],
    tags: [],
    emojis: [],
    card: null,
    poll: null,
    quote: null,
    filtered: [],
    ...overrides
  };
}

export function share(at: string | number, by: Json, original: Json, overrides: Json = {}): Json {
  return status(at, { account: by, reblog: original, content: original.content, ...overrides });
}

export function image(overrides: Json = {}): Json {
  return {
    id: 'm1',
    type: 'image',
    url: 'https://files.social.test/media/cat.png',
    preview_url: 'https://files.social.test/media/cat-small.png',
    remote_url: null,
    description: 'A cat on a sofa',
    meta: { original: { width: 1200, height: 800 } },
    ...overrides
  };
}

export const T0 = Date.parse('2026-12-31T12:00:00.000Z');
const MINUTE = 60_000;

/** One post for each edge case of spec.md, newest first. */
export const edgeCases = {
  warning: status(T0 - MINUTE, { content: '<p>The ending is sad</p>', spoiler_text: 'Film spoiler', sensitive: true }),
  sensitiveMedia: status(T0 - 2 * MINUTE, { content: '<p>Look</p>', sensitive: true, media_attachments: [image()] }),
  onlyImage: status(T0 - 3 * MINUTE, { content: '', media_attachments: [image()] }),
  reply: status(T0 - 4 * MINUTE, {
    in_reply_to_id: '1',
    in_reply_to_account_id: bo.id,
    mentions: [{ id: bo.id, username: 'bo', acct: bo.acct, url: bo.url }]
  }),
  followersOnly: status(T0 - 5 * MINUTE, { content: '<p>Just for followers</p>', visibility: 'private' }),
  direct: status(T0 - 6 * MINUTE, { content: '<p>Just for you</p>', visibility: 'direct' }),
  share: share(T0 - 7 * MINUTE, ana, status(T0 - 9000 * MINUTE, { account: bo, content: '<p>An older post</p>' })),
  quote: status(T0 - 8 * MINUTE, {
    content: '<p class="quote-inline">RE: <a href="https://x.test/1">x</a></p><p>So true</p>',
    quote: { state: 'accepted', quoted_status: status(T0 - 5000 * MINUTE, { account: bo, content: '<p>Quoted words</p>' }) }
  }),
  filtered: status(T0 - 9 * MINUTE, {
    content: '<p>About football</p>',
    filtered: [{ filter: { id: '1', title: 'Sports', filter_action: 'hide' }, keyword_matches: ['football'] }]
  }),
  unreadable: { ...status(T0 - 10 * MINUTE), content: 42 } as Json
};

/** Any number of posts, newest first, `step` milliseconds apart. */
export function manyPosts(count: number, newest: number, step: number, label = 'Post'): Json[] {
  return Array.from({ length: count }, (_, i) =>
    status(newest - i * step, { content: `<p>${label} ${i + 1}</p>` })
  );
}
