<script lang="ts">
  import AccountForm from '#lib/components/AccountForm.svelte';
  import { NETWORK_NAMES } from '#lib/timeline/types.ts';

  let { data, form } = $props();

  const attempt = $derived(form && 'action' in form ? form : undefined);
  const connecting = $derived(attempt?.action === 'connect' ? attempt : undefined);
  const disconnected = $derived(attempt?.action === 'disconnect' ? attempt : undefined);
</script>

<svelte:head><title>Accounts · Fedivan</title></svelte:head>

<div class="accounts">
  <h1>Accounts</h1>

  {#if disconnected}
    {const name = $derived(NETWORK_NAMES[disconnected.network])}
    <p class="panel" role="status">
      {name} is disconnected, and its access is erased from Fedivan.
      {#if !disconnected.told}
        {name} could not be told, so it may still list Fedivan.
        {#if disconnected.removeAt}
          You can <a href={disconnected.removeAt} target="_blank" rel="noopener noreferrer">remove it there yourself</a>.
        {/if}
      {/if}
    </p>
  {/if}

  {#each data.accounts as view (view.network)}
    {const mine = $derived(connecting?.network === view.network ? connecting : undefined)}
    {const returned = $derived(data.returned?.network === view.network && !attempt ? data.returned.problem : undefined)}
    <AccountForm {view} identifier={mine?.identifier} problem={mine?.problem ?? returned} />
  {/each}
</div>

<style>
  .accounts {
    display: grid;
    gap: 0.75rem;
  }

  h1 {
    font-size: 1.125rem;
  }
</style>
