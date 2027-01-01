<script lang="ts">
  import { NETWORK_NAMES, type Author, type Cover, type Entry, type Media as MediaItem, type TextPart } from '#lib/timeline/types.ts';
  import Media from './Media.svelte';
  import Text from './Text.svelte';
  import { fullTime, shortTime } from './time.ts';

  let { entry }: { entry: Entry } = $props();
  let revealed = $state(false);

  const post = $derived(entry.post);
  const networkName = $derived(NETWORK_NAMES[entry.network]);
</script>

{#snippet byline(author: Author)}
  <span class="author"><strong>{author.name}</strong> {#if author.handle}<span class="muted">@{author.handle}</span>{/if}</span>
{/snippet}

{#snippet time(at: string)}<time datetime={at} title={fullTime(at)}>{shortTime(at)}</time>{/snippet}

{#snippet content(text: TextPart[], media: MediaItem[], cover: Cover | undefined)}
  {const hides = $derived(revealed ? undefined : cover?.hides)}
  {#if cover}
    <div class="cover">
      <p>{cover.reason}</p>
      <button type="button" aria-expanded={revealed} onclick={() => (revealed = !revealed)}>{revealed ? 'Hide' : 'Show'}</button>
    </div>
  {/if}
  {#if text.length > 0 && hides !== 'all'}<Text parts={text} />{/if}
  {#if media.length > 0 && !hides}<Media {media} />{/if}
{/snippet}

<article aria-label={`${post.author.name} on ${networkName}`}>
  {#if entry.sharedBy}
    <p class="context muted">Shared by {@render byline(entry.sharedBy.author)} · {@render time(entry.sharedBy.at)}</p>
  {/if}
  <header>
    {#if post.author.avatar}
      <img src={post.author.avatar} alt="" width="40" height="40" loading="lazy" />
    {:else}
      <span class="no-avatar"></span>
    {/if}
    <div class="who">
      {@render byline(post.author)}
      <span class="facts muted">
        <span class="network {entry.network}">{networkName}</span>
        <!-- This link covers the post, so a click anywhere that is not a link of its own opens it. -->
        <a class="open" href={post.url} target="_blank" rel="noopener noreferrer" aria-label={`Open on ${networkName}, ${fullTime(post.publishedAt)}`}
          >{@render time(post.publishedAt)}</a>
        {#if !post.isPublic}<span class="private">Not public</span>{/if}
      </span>
    </div>
  </header>

  {#if post.replyTo}
    <p class="context muted">Reply{post.replyTo.handle ? ` to @${post.replyTo.handle}` : ''}</p>
  {/if}

  {#if post.unreadable}
    <p class="muted">Fedivan could not read this post. Open it on {networkName} to see it.</p>
  {:else}
    {@render content(post.text, post.media, post.cover)}
    {#if post.cover?.hides !== 'all' || revealed}
      {#if post.quote && 'unavailable' in post.quote}
        <p class="quote muted">Quotes a post that is not available.</p>
      {:else if post.quote}
        {const quote = $derived(post.quote)}
        <section class="quote" aria-label={`Quoted post by ${quote.author.name}`}>
          <a class="quoted" href={quote.url} target="_blank" rel="noopener noreferrer">{@render byline(quote.author)}</a>
          {@render content(quote.text, quote.media, quote.cover)}
        </section>
      {:else if post.link}
        <a class="link" href={post.link.url} target="_blank" rel="noopener noreferrer">
          {#if post.link.image && !post.cover}<img src={post.link.image} alt="" loading="lazy" />{/if}
          <span><strong>{post.link.title}</strong><span class="muted">{new URL(post.link.url).host}</span></span>
        </a>
      {/if}
    {/if}
  {/if}
</article>

<style>
  article {
    position: relative;
    display: grid;
    gap: 0.625rem;
    padding: 1rem;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
  }

  article:hover {
    border-color: var(--muted);
  }

  header {
    display: flex;
    gap: 0.625rem;
  }

  header > img,
  .no-avatar {
    flex: none;
    width: 40px;
    height: 40px;
    border-radius: 50%;
    background: var(--line);
    object-fit: cover;
  }

  .who {
    display: grid;
    min-width: 0;
  }

  .facts {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 0.625rem;
    font-size: 0.875rem;
  }

  .network {
    font-weight: 600;
  }

  .network.mastodon {
    color: var(--mastodon);
  }

  .network.bluesky {
    color: var(--bluesky);
  }

  .private {
    padding: 0 0.5rem;
    border: 1px solid currentColor;
    border-radius: 999px;
  }

  .open {
    color: inherit;
    text-decoration: none;
  }

  .open::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
  }

  article:has(.open:focus-visible) {
    outline: 3px solid var(--accent);
  }

  .context {
    font-size: 0.875rem;
  }

  .cover {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.5rem 0.75rem;
    border-radius: 8px;
    background: var(--background);
  }

  /* Above the link that covers the whole post. */
  .cover button,
  .link,
  .quoted {
    position: relative;
    z-index: 1;
  }

  .quote,
  .link {
    display: grid;
    gap: 0.5rem;
    padding: 0.75rem;
    border: 1px solid var(--line);
    border-radius: 8px;
  }

  .link,
  .quoted {
    color: inherit;
    text-decoration: none;
  }

  .link:hover,
  .quoted:hover {
    text-decoration: underline;
  }

  .link > span {
    display: grid;
  }

  .link img {
    width: 100%;
    max-height: 16rem;
    border-radius: 6px;
    object-fit: cover;
  }
</style>
