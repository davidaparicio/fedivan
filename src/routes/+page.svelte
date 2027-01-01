<script lang="ts">
  import { onMount } from 'svelte';
  import Post from '#lib/components/Post.svelte';
  import { TimelineLoader } from '#lib/timeline-loader.svelte.ts';
  import { networksToExtend } from '#lib/timeline/timeline.ts';
  import { NETWORK_NAMES, NETWORKS } from '#lib/timeline/types.ts';

  let { data } = $props();

  const loader = new TimelineLoader();
  let started = $state(false);

  onMount(() => {
    const stop = loader.start(data.accounts.filter((a) => a.account).map((a) => a.network));
    started = true;
    return stop;
  });

  const networks = $derived(
    NETWORKS.flatMap((network) => {
      const status = loader.timeline.networks[network];
      return status ? [{ name: NETWORK_NAMES[network], ...status }] : [];
    })
  );
  const isConnected = $derived(started ? networks.length > 0 : data.accounts.some((a) => a.account));
  const late = $derived(networks.filter((n) => n.phase === 'loading' || n.phase === 'slow'));
  const failed = $derived(networks.filter((n) => n.phase === 'failed'));
  const preparing = $derived(networks.filter((n) => n.incomplete));
  const skipped = $derived(networks.filter((n) => n.skipped > 0));
  const finished = $derived(networks.filter((n) => n.phase === 'ready' && n.exhausted && !n.incomplete));
  const waiting = $derived(loader.timeline.waiting.size);
  const hasOlder = $derived(networksToExtend(loader.timeline, Infinity).length > 0);

  function showNew() {
    loader.showNew();
    window.scrollTo({ top: 0 });
  }

  /** Loads older posts as the end comes near, and again as long as it stays in view. */
  function loadWhenNear(element: HTMLElement) {
    // Read here so that the observer starts again after each load.
    if (loader.loadingOlder || loader.serverDown) return;
    const observer = new IntersectionObserver(
      ([end]) => {
        if (end?.isIntersecting) void loader.loadOlder();
      },
      { rootMargin: '800px' }
    );
    observer.observe(element);
    return () => observer.disconnect();
  }
</script>

<svelte:head><title>Fedivan</title></svelte:head>

{#if !isConnected}
  <section class="panel invitation">
    <h1>Welcome to Fedivan</h1>
    <p>Connect an account to read the people you follow, newest first.</p>
    <a class="button primary" href="/accounts">Connect an account</a>
  </section>
{:else}
  <div class="bar">
    <h1>Timeline</h1>
    <button type="button" onclick={() => loader.refresh()} disabled={loader.refreshing}>
      {loader.refreshing ? 'Refreshing…' : 'Refresh'}
    </button>
  </div>

  <div class="notices" role="status">
    {#if loader.serverDown}
      <p class="panel">Fedivan is not answering. Check that it is still running on your machine, then refresh.</p>
    {:else}
      {#each failed as { name } (name)}
        <p class="panel">{name} could not be loaded, so its posts may be missing. Refresh to try again.</p>
      {/each}
      {#each late as { name, phase } (name)}
        <p class="muted">{phase === 'slow' ? `${name} is slow to answer…` : `Loading ${name}…`}</p>
      {/each}
    {/if}
    {#each preparing as { name } (name)}
      <p class="panel">{name} is still preparing your timeline. Posts will appear in the next minutes.</p>
    {/each}
    {#each skipped as { name, skipped: count } (name)}
      <p class="panel">{count === 1 ? '1 post' : `${count} posts`} from {name} could not be read and {count === 1 ? 'is' : 'are'} missing here.</p>
    {/each}
  </div>

  {#if waiting > 0 || loader.needsRestart}
    <div class="new">
      <button type="button" class="primary" onclick={showNew}>
        {loader.needsRestart ? 'Show the newest posts' : waiting === 1 ? '1 new post' : `${waiting} new posts`}
      </button>
    </div>
  {/if}

  <ol>
    {#each loader.shown as entry (entry.key)}
      <li><Post {entry} /></li>
    {/each}
  </ol>

  {#if loader.shown.length === 0 && !hasOlder && late.length === 0 && failed.length === 0 && preparing.length === 0 && !loader.serverDown}
    <p class="panel">There is nothing to show. The people you follow have not posted yet, or you do not follow anyone.</p>
  {/if}

  {#if loader.shown.length > 0}
    {#each finished as { name } (name)}
      <p class="end muted">{name} has no older posts.</p>
    {/each}
  {/if}
  {#if hasOlder}
    <div class="end" {@attach loadWhenNear}>
      <button type="button" onclick={() => loader.loadOlder()} disabled={loader.loadingOlder}>
        {loader.loadingOlder ? 'Loading older posts…' : 'Load older posts'}
      </button>
    </div>
  {/if}
{/if}

<style>
  .invitation {
    display: grid;
    justify-items: start;
    gap: 1rem;
  }

  .bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 0.75rem;
  }

  .bar h1 {
    font-size: 1.125rem;
  }

  .notices {
    display: grid;
    gap: 0.5rem;
  }

  .notices > :global(:last-child) {
    margin-bottom: 0.75rem;
  }

  .new {
    position: sticky;
    top: 0.75rem;
    z-index: 2;
    display: flex;
    justify-content: center;
    margin-bottom: 0.75rem;
  }

  ol {
    display: grid;
    /* Without this, one wide post would widen the column. */
    grid-template-columns: minmax(0, 1fr);
    gap: 0.75rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .end {
    padding: 1.5rem 0 0;
    text-align: center;
  }
</style>
