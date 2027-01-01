<script lang="ts">
  import type { Media } from '#lib/timeline/types.ts';

  let { media }: { media: Media[] } = $props();
</script>

<ul class={{ several: media.length > 1 }}>
  {#each media as item}
    {const size = $derived({ width: item.width, height: item.height })}
    <li>
      {#if item.type === 'image'}
        <a href={item.url} target="_blank" rel="noopener noreferrer">
          <img src={item.preview ?? item.url} alt={item.description ?? 'Image without description'} loading="lazy" {...size} />
        </a>
      {:else if item.type === 'video'}
        <!-- Networks give a description, not captions. -->
        <!-- svelte-ignore a11y_media_has_caption -->
        <video src={item.url} poster={item.preview} aria-label={item.description} controls preload="none" playsinline {...size}
        ></video>
      {:else if item.type === 'audio'}
        <audio src={item.url} aria-label={item.description} controls preload="none"></audio>
      {:else}
        <a href={item.url} target="_blank" rel="noopener noreferrer">Open the attached file</a>
      {/if}
      {#if item.description && item.type !== 'image'}<p class="muted">{item.description}</p>{/if}
    </li>
  {/each}
</ul>

<style>
  ul {
    display: grid;
    gap: 0.5rem;
    margin: 0;
    padding: 0;
    list-style: none;
    /* Above the link that covers the whole post. */
    position: relative;
    z-index: 1;
  }

  ul.several {
    grid-template-columns: 1fr 1fr;
  }

  li {
    min-width: 0;
  }

  img,
  video {
    display: block;
    width: 100%;
    height: auto;
    max-height: 32rem;
    border-radius: 8px;
    background: var(--line);
    object-fit: contain;
  }

  audio {
    width: 100%;
  }

  p {
    font-size: 0.875rem;
  }
</style>
