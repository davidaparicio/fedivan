<script lang="ts">
  import '../app.css';
  import { page } from '$app/state';
  import type { Snippet } from 'svelte';

  let { children }: { children: Snippet } = $props();
  const links = [
    { href: '/', label: 'Timeline' },
    { href: '/accounts', label: 'Accounts' }
  ];
</script>

<div class="frame">
  <header>
    <span class="name">Fedivan</span>
    <nav>
      {#each links as { href, label } (href)}
        <a {href} aria-current={page.url.pathname === href ? 'page' : undefined}>{label}</a>
      {/each}
    </nav>
  </header>
  <main>{@render children()}</main>
</div>

<style>
  .frame {
    max-width: 40rem;
    margin: 0 auto;
    padding: 0 0.75rem 4rem;
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.75rem 0.25rem;
  }

  .name {
    font-size: 1.25rem;
    font-weight: 700;
  }

  nav {
    display: flex;
    gap: 0.25rem;
  }

  nav a {
    padding: 0.5rem 0.75rem;
    border-radius: 999px;
    color: var(--muted);
    text-decoration: none;
  }

  nav a[aria-current] {
    background: var(--surface);
    color: var(--text);
  }
</style>
