import { Parser } from 'htmlparser2';
import type { Author, Cover, Entry, Media, Page, Post, Quote, TextPart } from '../../../timeline/types.ts';

// Turns Mastodon's posts into Fedivan's. Field rules are in specs/001-merged-timeline/data-model.md.
// The server is the reader's own, but posts come from anywhere, so nothing here trusts a shape.

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const objects = (value: unknown): Json[] => (Array.isArray(value) ? value.filter(isObject) : []);
const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const size = (value: unknown) => (typeof value === 'number' && value > 0 ? value : undefined);

/** The address if it is `https`, and nothing otherwise. */
function https(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function time(value: unknown): number | undefined {
  const ms = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isNaN(ms) ? undefined : ms;
}

/** Mastodon's identifiers contain a time. Other software with the same interface uses other identifiers. */
function timeInId(id: string, receivedAt: number): number | undefined {
  if (!/^\d{15,20}$/.test(id)) return undefined;
  const ms = Number(BigInt(id) >> 16n);
  // Before Mastodon existed, or well after now: not a time.
  return ms > Date.UTC(2016, 0) && ms < receivedAt + 24 * 60 * 60 * 1000 ? ms : undefined;
}

export function normalizePage(statuses: unknown[], server: string, receivedAt: number): Pick<Page, 'entries' | 'skipped'> {
  const entries: Entry[] = [];
  let skipped = 0;
  for (const status of statuses) {
    const entry = normalizeStatus(status, server, receivedAt);
    if (entry) entries.push(entry);
    else skipped++;
  }
  return { entries, skipped };
}

/** Nothing when even the identifier or the time is missing. */
function normalizeStatus(status: unknown, server: string, receivedAt: number): Entry | undefined {
  if (!isObject(status)) return undefined;
  const id = text(status.id);
  const createdAt = time(status.created_at);
  if (!id || createdAt === undefined) return undefined;

  // The earlier of both, so that a post dated in the future does not stay at the top (research R5).
  const sortTime = new Date(Math.min(createdAt, timeInId(id, receivedAt) ?? receivedAt)).toISOString();
  const place = { key: `mastodon:${id}`, network: 'mastodon' as const, sortTime };
  const reblog = status.reblog;
  try {
    if (reblog === null || reblog === undefined) return { ...place, post: normalizePost(status, server) };
    if (!isObject(reblog)) throw new Error('unreadable share');
    return {
      ...place,
      post: normalizePost(reblog, server, filterCover(status)),
      sharedBy: { author: normalizeAuthor(status.account, server), at: new Date(createdAt).toISOString() }
    };
  } catch {
    return { ...place, post: unreadablePost(isObject(reblog) ? reblog : status, server, sortTime) };
  }
}

function unreadablePost(status: Json, server: string, sortTime: string): Post {
  const id = text(status.id);
  let author: Author = { name: 'Unknown author', handle: '' };
  try {
    author = normalizeAuthor(status.account, server);
  } catch {
    // The post is listed without its author.
  }
  return {
    id,
    url: postUrl(status, server) ?? https(status.url) ?? `https://${server}/`,
    author,
    publishedAt: new Date(time(status.created_at) ?? Date.parse(sortTime)).toISOString(),
    text: [],
    media: [],
    isPublic: isPublic(status),
    unreadable: true
  };
}

/** The post on the reader's own server, where they can reply (research R7). */
function postUrl(status: Json, server: string): string | undefined {
  const acct = isObject(status.account) ? text(status.account.acct) : '';
  const id = text(status.id);
  return acct && id ? `https://${server}/@${encodeURIComponent(acct).replaceAll('%40', '@')}/${encodeURIComponent(id)}` : undefined;
}

const isPublic = (status: Json) => status.visibility === 'public' || status.visibility === 'unlisted';

/** Throws when something essential is missing. */
function normalizePost(status: Json, server: string, outerCover?: Cover): Post {
  const url = postUrl(status, server);
  const publishedAt = time(status.created_at);
  if (!url || publishedAt === undefined || typeof status.content !== 'string') throw new Error('unreadable post');

  const media = normalizeMedia(status.media_attachments, url);
  const post: Post = {
    id: text(status.id),
    url,
    author: normalizeAuthor(status.account, server),
    publishedAt: new Date(publishedAt).toISOString(),
    text: [...readHtml(status.content, emojis(status.emojis), isObject(status.quote)), ...pollText(status.poll)],
    media,
    isPublic: isPublic(status)
  };

  const link = normalizeCard(status.card);
  if (link) post.link = link;
  if (status.in_reply_to_id) post.replyTo = { handle: repliedHandle(status, server) };
  if (isObject(status.quote)) post.quote = normalizeQuote(status.quote, server);
  const cover = joinCovers(normalizeCover(status, media), outerCover);
  if (cover) post.cover = cover;
  return post;
}

const fullHandle = (acct: string, server: string) => (acct.includes('@') ? acct : `${acct}@${server}`);

function normalizeAuthor(account: unknown, server: string): Author {
  const acct = isObject(account) ? text(account.acct) : '';
  if (!isObject(account) || !acct) throw new Error('unreadable author');
  // Custom emoji in names are decoration, and a name is plain text here.
  const custom = emojis(account.emojis);
  const name = text(account.display_name)
    .replace(/:(\w+):/g, (whole, code: string) => (custom.has(code) ? '' : whole))
    .trim();
  const author: Author = { name: name || text(account.username) || acct, handle: fullHandle(acct, server) };
  const avatar = https(account.avatar);
  if (avatar) author.avatar = avatar;
  return author;
}

function repliedHandle(status: Json, server: string): string | null {
  const target = status.in_reply_to_account_id;
  const own = isObject(status.account) ? status.account : undefined;
  const person = own?.id === target ? own : objects(status.mentions).find((mention) => mention.id === target);
  const acct = person && target ? text(person.acct) : '';
  return acct ? fullHandle(acct, server) : null;
}

function normalizeMedia(attachments: unknown, postAddress: string): Media[] {
  const types: Record<string, Media['type']> = { image: 'image', gifv: 'video', video: 'video', audio: 'audio' };
  return objects(attachments).map((attachment) => {
    const url = https(attachment.url) ?? https(attachment.remote_url);
    // Still listed when it has no usable address, with a way to the original.
    const media: Media = { type: (url && types[text(attachment.type)]) || 'other', url: url ?? postAddress };
    const preview = https(attachment.preview_url);
    if (preview) media.preview = preview;
    const description = text(attachment.description).trim();
    if (description) media.description = description;
    const original = isObject(attachment.meta) && isObject(attachment.meta.original) ? attachment.meta.original : {};
    const [width, height] = [size(original.width), size(original.height)];
    if (width && height) Object.assign(media, { width, height });
    return media;
  });
}

function normalizeCard(card: unknown): Post['link'] {
  const url = isObject(card) ? https(card.url) : undefined;
  if (!isObject(card) || !url) return undefined;
  const link = { url, title: text(card.title).trim() || new URL(url).host, description: text(card.description).trim() };
  const image = https(card.image);
  return image ? { ...link, image } : link;
}

function normalizeQuote(quote: Json, server: string): Quote | { unavailable: true } {
  // Every other state means that the quoted post must not be shown.
  if (quote.state !== 'accepted' || !isObject(quote.quoted_status)) return { unavailable: true };
  try {
    const { url, author, text, media, cover } = normalizePost(quote.quoted_status, server);
    return cover ? { url, author, text, media, cover } : { url, author, text, media };
  } catch {
    return { unavailable: true };
  }
}

function normalizeCover(status: Json, media: Media[]): Cover | undefined {
  const warning = text(status.spoiler_text).trim();
  const own: Cover | undefined = warning
    ? { hides: 'all', reason: warning }
    : status.sensitive === true && media.length > 0
      ? { hides: 'media', reason: 'Sensitive media' }
      : undefined;
  return joinCovers(own, filterCover(status));
}

/** Mastodon leaves the hiding to the app. Fedivan hides nothing, so it covers (FR-008, research R7). */
function filterCover(status: Json): Cover | undefined {
  const titles = objects(status.filtered).map((result) => (isObject(result.filter) ? text(result.filter.title) : ''));
  if (titles.length === 0) return undefined;
  const names = [...new Set(titles.filter(Boolean))].map((title) => `“${title}”`).join(', ');
  return { hides: 'all', reason: `Matches your Mastodon filter ${names}`.trim() };
}

function joinCovers(a: Cover | undefined, b: Cover | undefined): Cover | undefined {
  if (!a || !b) return a ?? b;
  const reason = a.reason === b.reason ? a.reason : `${a.reason} · ${b.reason}`;
  return { hides: a.hides === 'all' || b.hides === 'all' ? 'all' : 'media', reason };
}

function emojis(list: unknown): Map<string, string> {
  const found = new Map<string, string>();
  for (const emoji of objects(list)) {
    const image = https(emoji.static_url) ?? https(emoji.url);
    if (image) found.set(text(emoji.shortcode), image);
  }
  return found;
}

/** The choices of a poll, so that the question makes sense. Voting happens on Mastodon. */
function pollText(poll: unknown): TextPart[] {
  if (!isObject(poll)) return [];
  return objects(poll.options).flatMap((option): TextPart[] => [
    { type: 'break' },
    { type: 'text', text: `○ ${text(option.title)}` }
  ]);
}

const PARAGRAPHS = new Set(['p', 'blockquote', 'pre', 'ul', 'ol', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'div']);
const IGNORED = new Set(['script', 'style', 'template', 'iframe', 'object', 'noscript', 'title', 'textarea']);

/**
 * Reads HTML into the few kinds of parts the page knows. No HTML ever reaches the page, so whatever is not
 * understood is only text.
 */
export function readHtml(html: string, custom: Map<string, string> = new Map(), hasQuote = false): TextPart[] {
  const parts: TextPart[] = [];
  /** Breaks wanted before the next words. Kept apart so that none is left at the start or the end. */
  let breaks = 0;
  let link: { url?: string; type: 'link' | 'mention' | 'hashtag'; text: string } | undefined;
  /** One item for each open element: how many of them hide their content is what matters. */
  const open: { name: string; skipped: boolean; invisible: boolean; ellipsis: boolean }[] = [];
  let skipping = 0;
  let invisible = 0;

  const add = (part: TextPart) => {
    if (parts.length > 0) for (let i = 0; i < breaks; i++) parts.push({ type: 'break' });
    breaks = 0;
    const last = parts.at(-1);
    if (part.type === 'text' && last?.type === 'text') last.text += part.text;
    else parts.push(part);
  };

  const addText = (value: string) => {
    let from = 0;
    for (const match of value.matchAll(/:(\w+):/g)) {
      const image = custom.get(match[1]!);
      if (!image) continue;
      if (match.index > from) add({ type: 'text', text: value.slice(from, match.index) });
      add({ type: 'emoji', code: match[1]!, image });
      from = match.index + match[0].length;
    }
    if (from < value.length) add({ type: 'text', text: value.slice(from) });
  };

  const closeLink = () => {
    if (!link) return;
    const { url, type, text: label } = link;
    link = undefined;
    if (!label) return;
    if (url) add({ type, text: label, url });
    else addText(label);
  };

  const parser = new Parser(
    {
      onopentag(name, attributes) {
        const classes = (attributes.class ?? '').split(/\s+/);
        // Servers add "RE: <address>" for apps that cannot show quotes. Fedivan shows the quote itself.
        const skipped = IGNORED.has(name) || (hasQuote && classes.includes('quote-inline'));
        // Mastodon hides the ends of long addresses this way.
        const element = { name, skipped, invisible: classes.includes('invisible'), ellipsis: classes.includes('ellipsis') };
        open.push(element);
        if (skipped) skipping++;
        if (element.invisible) invisible++;
        if (skipping) return;
        if (name === 'br') breaks++;
        else if (PARAGRAPHS.has(name)) breaks = Math.max(breaks, 2);
        else if (name === 'li') {
          breaks = Math.max(breaks, 1);
          addText('• ');
        } else if (name === 'a') {
          closeLink();
          const type = classes.includes('hashtag') ? 'hashtag' : classes.includes('mention') ? 'mention' : 'link';
          link = { url: https(attributes.href), type, text: '' };
        }
      },
      ontext(value) {
        if (skipping) return;
        // A link that leads nowhere is shown in full, since its text is all there is.
        if (invisible && link?.url) return;
        if (link) link.text += value.replace(/\s+/g, ' ');
        else if (value.trim() || (breaks === 0 && parts.length > 0)) {
          const inPre = open.some((element) => element.name === 'pre');
          if (!inPre) return addText(value.replace(/\s+/g, ' '));
          value.split('\n').forEach((line, i) => {
            if (i > 0) breaks++;
            if (line) addText(line);
          });
        }
      },
      onclosetag(name) {
        const element = open.pop();
        if (element?.ellipsis && link?.url && !skipping) link.text += '…';
        if (element?.invisible) invisible--;
        if (element?.skipped) {
          skipping--;
          return;
        }
        if (skipping) return;
        if (name === 'a') closeLink();
        else if (PARAGRAPHS.has(name)) breaks = Math.max(breaks, 2);
      }
    },
    { decodeEntities: true }
  );
  parser.write(html);
  parser.end();
  closeLink();
  return parts;
}
