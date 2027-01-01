<script lang="ts">
	import type { Snippet } from 'svelte';

	/** A screen's buttons, fixed to the bottom so they stay put as the page scrolls behind them. Goes last on the page. */
	let { children }: { children: Snippet } = $props();

	let height = $state(0);

	// On the root element, so the toast in +layout.svelte can sit above the panel too.
	$effect(() => {
		document.documentElement.style.setProperty('--actions-height', `${height}px`);
		return () => document.documentElement.style.removeProperty('--actions-height');
	});
</script>

<div class="room"></div>
<div class="actions" data-testid="bottom-actions" bind:offsetHeight={height}>
	{@render children()}
</div>

<style>
	/* Lets the page scroll clear of the panel: the part of it on screen, less the bottom padding <main> already has (see +layout.svelte). */
	.room {
		height: max(0px, calc(var(--actions-height, 0px) - 4rem - env(safe-area-inset-bottom) - 2rem));
	}

	/*
	 * As wide as <main>, edge to edge on a phone. The same glass as the top bar, reaching 4rem past the
	 * bottom of the screen to cover any strip left below on iOS (see html in app.css).
	 */
	.actions {
		position: fixed;
		inset: auto 0 -4rem;
		z-index: 10;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		max-width: 640px;
		margin: 0 auto;
		padding: 0.9rem 1rem calc(env(safe-area-inset-bottom) + 5rem);
		background: var(--bar);
		-webkit-backdrop-filter: var(--bar-filter);
		backdrop-filter: var(--bar-filter);
		border-top: 1px solid var(--border);
	}
</style>
