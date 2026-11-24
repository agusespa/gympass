<script lang="ts">
	import { goto } from '$app/navigation';
	import type { Snippet } from 'svelte';

	/**
	 * Sticky screen header with a back button; `fallback` is used when there is no history to go back to.
	 * `action` renders on the right (e.g. a Finish button). `back={false}` hides the back button.
	 * `progress` (0 to 1) draws a line that far along the bar's bottom edge.
	 * `lead` sits before the title, taking the room left (e.g. a running workout's name before its clock).
	 * Children render under the row, inside the bar, so they stay on screen too (e.g. a workout's name).
	 */
	let {
		title = '',
		fallback,
		titleLabel,
		back: showBack = true,
		action,
		lead,
		progress,
		children
	}: {
		title?: string;
		/** Accessible name for the title, e.g. "Elapsed time" for a running workout's clock. */
		titleLabel?: string;
		fallback: string;
		back?: boolean;
		action?: Snippet;
		lead?: Snippet;
		progress?: number;
		children?: Snippet;
	} = $props();

	function back() {
		if (history.length > 1) history.back();
		else goto(fallback);
	}
</script>

<div class="topbar">
	<div class="row">
		{#if showBack}
			<button class="back" aria-label="Back" onclick={back}>
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
			</button>
		{/if}
		{#if lead}
			<span class="lead">{@render lead()}</span>
		{/if}
		<!-- No whitespace around the text, so the timer reads exactly "0:42". -->
		<span
			class="title"
			class:shrink={lead}
			class:timer={!!titleLabel}
			role={titleLabel ? 'timer' : undefined}
			aria-label={titleLabel}
			>{#if titleLabel && title}<svg class="clock" viewBox="0 0 24 24" aria-hidden="true"
					><circle cx="12" cy="13.5" r="7.5" /><path
						d="M12 13.5V10M10 2.5h4M12 2.5V6M18.5 6.5l1.5-1.5"
					/></svg
				>{/if}{title}</span
		>
		{#if action}
			<span class="action">{@render action()}</span>
		{/if}
	</div>
	{#if children}
		<div class="below">{@render children()}</div>
	{/if}
	{#if progress !== undefined}
		<!-- Decorative: whoever passes it also says the same in words. -->
		<span class="progress" data-testid="progress-line" style:width="{progress * 100}%" aria-hidden="true"
		></span>
	{/if}
</div>

<style>
	.topbar {
		position: sticky;
		top: 0;
		z-index: 5;
		margin: calc(-1 * (env(safe-area-inset-top) + 1rem)) -1rem 0;
		/* The 44px row lines up with the tab screens' title row (e.g. the Profile settings icon). */
		padding: calc(env(safe-area-inset-top) + 1.55rem) 1rem 0.35rem;
		background: var(--bar);
		-webkit-backdrop-filter: var(--bar-filter);
		backdrop-filter: var(--bar-filter);
		border-bottom: 1px solid var(--border);
	}

	.row {
		display: flex;
		align-items: center;
		gap: 0.25rem;
	}

	.below {
		padding: 0 0 0.15rem;
	}

	/* Children that render nothing (e.g. a running workout's) leave no gap. */
	.below:empty {
		display: none;
	}

	/* iOS-style back chevron: no background, tinted like a link. */
	.back {
		display: grid;
		place-items: center;
		width: 36px;
		height: 44px;
		min-height: 0;
		margin-left: -0.5rem;
		padding: 0;
		background: transparent;
		color: var(--accent);
	}

	.back svg {
		width: 26px;
		height: 26px;
		fill: none;
		stroke: currentColor;
		stroke-width: 2.4;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	/* Keeps the bar the same height when there is no back button. */
	.title {
		flex: 1;
		display: flex;
		align-items: center;
		min-height: 44px;
		font-size: 1.15rem;
		font-weight: 500;
		/* Digits keep their width so a ticking clock doesn't jitter. */
		font-variant-numeric: tabular-nums;
	}

	/* A running clock is a quiet readout, not a heading. */
	.title.timer {
		font-size: 0.95rem;
		color: var(--muted);
	}

	/* Just as wide as the clock, leaving the rest of the row to `lead`. */
	.title.shrink {
		flex: none;
		margin-right: 0.5rem;
	}

	.lead {
		flex: 1;
		display: flex;
		min-width: 0;
		margin-right: 0.75rem;
	}

	.clock {
		width: 16px;
		height: 16px;
		margin-right: 0.3rem;
		fill: none;
		stroke: var(--accent);
		stroke-width: 2.2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	/* Over the bar's bottom border. */
	.progress {
		position: absolute;
		left: 0;
		bottom: -1px;
		height: 2px;
		background: var(--accent);
		transition: width 0.3s ease;
	}

	.action {
		display: flex;
		margin-right: -0.25rem;
	}
</style>
