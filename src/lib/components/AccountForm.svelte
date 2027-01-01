<script lang="ts">
  import { NETWORK_NAMES } from '#lib/timeline/types.ts';
  import type { AccountView } from '#lib/server/accounts.ts';
  import type { Problem } from '../../routes/accounts/+page.server.ts';

  let { view, identifier = '', problem }: { view: AccountView; identifier?: string; problem?: Problem } = $props();

  const name = $derived(NETWORK_NAMES[view.network]);
  const messages: Record<Problem, string> = $derived({
    empty: 'Type the address of your server first.',
    not_found: 'No server was found at this address. Check how it is written, for example mastodon.social.',
    not_supported: 'This address answers, but not as a Mastodon server. Use the address where you read Mastodon.',
    unreachable: `${name} did not answer. Nothing was connected. Try again in a moment.`,
    refused: 'You did not allow the access, so nothing was connected.',
    expired: 'This sign-in was already used or is too old. Connect again.'
  });
</script>

<section class="panel">
  <h2>{name}</h2>
  {#if view.account}
    <p>Connected as <strong>@{view.account.handle}</strong></p>
    <form method="POST" action="?/disconnect">
      <input type="hidden" name="network" value={view.network} />
      <button>Disconnect</button>
    </form>
  {:else if !view.supported}
    <p class="muted">Fedivan cannot read {name} yet.</p>
  {:else}
    <form method="POST" action="?/connect">
      <input type="hidden" name="network" value={view.network} />
      <label for="server">Your server</label>
      <input
        id="server"
        name="identifier"
        value={identifier}
        placeholder="mastodon.social"
        autocomplete="off"
        autocapitalize="none"
        spellcheck="false"
        aria-describedby={problem ? 'server-problem' : 'server-hint'}
        aria-invalid={problem ? true : undefined}
      />
      {#if problem}<p id="server-problem" role="alert">{messages[problem]}</p>{/if}
      <p id="server-hint" class="muted">
        You sign in on your server’s own page, which asks you to let Fedivan read. Fedivan never sees your password and cannot post.
      </p>
      <button class="primary">Connect {name}</button>
    </form>
  {/if}
</section>

<style>
  section,
  form {
    display: grid;
    justify-items: start;
    gap: 0.625rem;
  }

  form {
    width: 100%;
  }

  h2 {
    font-size: 1.125rem;
  }

  label {
    font-weight: 600;
  }

  [role='alert'] {
    font-weight: 600;
    color: var(--accent);
  }
</style>
