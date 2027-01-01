<script lang="ts">
  import type { TextPart } from '#lib/timeline/types.ts';

  let { parts }: { parts: TextPart[] } = $props();
</script>

<!-- On one line on purpose: a space between the tags would show in the text. -->
<p>{#each parts as part}{#if part.type === 'text'}{part.text}{:else if part.type === 'break'}<br />{:else if part.type === 'emoji'}<img src={part.image} alt={`:${part.code}:`} title={`:${part.code}:`} loading="lazy" />{:else}<a href={part.url} target="_blank" rel="noopener noreferrer">{part.text}</a>{/if}{/each}</p>

<style>
  p {
    white-space: pre-wrap;
  }

  a {
    /* Above the link that covers the whole post. */
    position: relative;
    z-index: 1;
  }

  img {
    height: 1.25em;
    vertical-align: -0.25em;
  }
</style>
