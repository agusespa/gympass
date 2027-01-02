<script lang="ts">
	import '../app.css';
	import { onNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { fly } from 'svelte/transition';
	import { motion, reduceMotion } from '#lib/motion.ts';
	import { today } from '#lib/dates.ts';
	import { DEFAULT_SETTINGS, type Measurement } from '#lib/db.ts';
	import { installErrorToasts } from '#lib/errors.ts';
	import { live } from '#lib/live.svelte.ts';
	import PullToRefresh from '#lib/PullToRefresh.svelte';
	import { dueReminders } from '#lib/reminders.ts';
	import { getSettings, listMeasurements } from '#lib/repo.ts';
	import { startSync, syncNeedsAttention } from '#lib/sync.svelte.ts';
	import { dismissToast, runToastAction, toast } from '#lib/toast.svelte.ts';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	onMount(() => {
		installErrorToasts();
		startSync();
	});

	/**
	 * Offline support and record ids need a secure context, so plain http:// (e.g. a LAN IP)
	 * is not supported; say so instead of failing on the first tap.
	 */
	const insecure = typeof window !== 'undefined' && !window.isSecureContext;

	const TABS = ['/', '/profile'];
	const onProfile = $derived(page.url.pathname.startsWith('/profile'));
	/** Tabs show only on the two tab screens; workout and routine screens use their back button. */
	const showTabs = $derived(TABS.includes(page.url.pathname));

	const settings = live({ query: getSettings, initial: DEFAULT_SETTINGS, name: 'settings' });
	const checkIns = live({ query: listMeasurements, initial: [] as Measurement[], name: 'check-ins' });
	const reminding = $derived(
		// Reading showTabs looks at the date again on coming back to a tab: the app can stay open for days.
		showTabs &&
			settings.loaded &&
			checkIns.loaded &&
			dueReminders(settings.current, checkIns.current, today()).length > 0
	);

	// Switching tabs slides the page toward the tab that was tapped (Safari 18+, Chrome);
	// browsers without view transitions just switch.
	onNavigate((nav) => {
		// Going back is usually a swipe, which iOS animates itself: a slide after it looks like a reload.
		if (nav.type === 'popstate') return;
		const from = TABS.indexOf(nav.from?.url.pathname ?? '');
		const to = TABS.indexOf(nav.to?.url.pathname ?? '');
		if (from < 0 || to < 0 || from === to || reduceMotion || !document.startViewTransition) return;
		document.documentElement.dataset.tabDir = to > from ? 'forward' : 'back';
		return new Promise((resolve) => {
			const t = document.startViewTransition(async () => {
				resolve();
				await nav.complete;
			});
			t.finished.finally(() => delete document.documentElement.dataset.tabDir);
		});
	});
</script>

<svelte:head>
	<title>Gym</title>
</svelte:head>

<main class:with-tabs={showTabs}>
	{#if insecure}
		<div class="banner" role="alert">
			<span>This app needs a secure connection. Open it through its https:// address.</span>
		</div>
	{/if}
	{@render children()}
</main>

{#if toast.current}
	{@const t = toast.current}
	<div
		class="toast glass floating"
		class:above-tabs={showTabs}
		role="status"
		in:fly={{ y: 24, duration: motion(220) }}
		out:fly={{ y: 12, duration: motion(160) }}
	>
		<span>{t.message}</span>
		{#if t.action}
			<button onclick={runToastAction}>{t.action.label}</button>
		{/if}
		{#if t.sticky}
			<button class="close" aria-label="Close" onclick={dismissToast}>
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
			</button>
		{/if}
	</div>
{/if}

{#if showTabs}
	<!-- Only on the tab screens: a pull on a workout screen would get in the way of editing sets. -->
	<PullToRefresh />
	<nav class="tabbar glass floating" style="--tab: {onProfile ? 1 : 0}">
		<span class="indicator" aria-hidden="true"></span>
		<a href="/" class:active={!onProfile} aria-current={!onProfile ? 'page' : undefined}>
			<!-- The app icon's dumbbell (scripts/icon.svg) scaled down, filled like the icon. -->
			<svg class="solid" viewBox="1 3.5 26 21.5" aria-hidden="true">
				<rect x="7.94" y="12.86" width="12.12" height="2.78" rx="0.63" />
				<rect x="1.5" y="10.72" width="2.4" height="7.07" rx="1.01" />
				<rect x="4.28" y="6.93" width="4.04" height="14.64" rx="1.39" />
				<rect x="19.68" y="6.93" width="4.04" height="14.64" rx="1.39" />
				<rect x="24.1" y="10.72" width="2.4" height="7.07" rx="1.01" />
			</svg>
			<span>Workout</span>
		</a>
		<a href="/profile" class:active={onProfile} aria-current={onProfile ? 'page' : undefined}>
			<svg viewBox="1 3.5 26 21.5" aria-hidden="true">
				<circle cx="14" cy="9.5" r="4.75" />
				<path d="M5 24c.8-4.6 4.5-7.5 9-7.5s8.2 2.9 9 7.5" />
			</svg>
			{#if syncNeedsAttention()}
				<!-- Sync needs a look; Settings (under Profile) says why. -->
				<span class="sync-dot" data-testid="sync-badge" aria-hidden="true"></span>
			{:else if reminding}
				<span class="reminder-dot" data-testid="reminder-badge" aria-hidden="true"></span>
			{/if}
			<span>Profile</span>
		</a>
	</nav>
{/if}

<style>
	main {
		max-width: 640px;
		margin: 0 auto;
		padding: calc(env(safe-area-inset-top) + 1rem) 1rem calc(env(safe-area-inset-bottom) + 2rem);
	}

	main.with-tabs {
		/*
		 * Extra room at the top: in the home-screen app iOS draws its own soft blur just below the
		 * status bar, which caught the top of the date at 1rem.
		 */
		padding-top: calc(env(safe-area-inset-top) + 1.6rem);
		padding-bottom: calc(env(safe-area-inset-bottom) + 6rem);
	}

	.banner {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		background: var(--surface);
		border: 1px solid var(--danger);
		border-radius: var(--radius);
		padding: 0.75rem;
		margin-bottom: 0.75rem;
	}

	.toast {
		position: fixed;
		left: 50%;
		/* Above a screen's bottom buttons, if it has any; 4rem of their panel is off screen (see BottomActions). */
		bottom: calc(max(env(safe-area-inset-bottom), var(--actions-height, 0px) - 4rem) + 16px);
		transform: translateX(-50%);
		z-index: 20;
		display: flex;
		align-items: center;
		gap: 0.75rem;
		width: min(calc(100% - 32px), 400px);
		padding: 0.4rem 0.4rem 0.4rem 1rem;
		border-radius: 14px;
		font-size: 0.95rem;
	}

	.toast.above-tabs {
		bottom: calc(env(safe-area-inset-bottom) + 84px);
	}

	.toast span {
		flex: 1;
	}

	.toast button {
		background: transparent;
		color: var(--accent);
		font-weight: 600;
	}

	.toast .close {
		display: grid;
		place-items: center;
		min-width: 44px;
		padding: 0;
		color: var(--muted);
	}

	.toast .close svg {
		width: 20px;
		height: 20px;
		stroke-width: 2.2;
	}

	/* Floating pill tab bar, centered above the home indicator. */
	.tabbar {
		position: fixed;
		left: 50%;
		bottom: calc(env(safe-area-inset-bottom) + 2px);
		transform: translateX(-50%);
		z-index: 10;
		display: flex;
		width: min(calc(100% - 48px), 300px);
		/* Gap between the bar's edge and the active tab's pill. */
		--inset: 3px;
		padding: var(--inset);
		/* Kept out of the page slide; only its live state is shown so the pill can glide. */
		view-transition-name: tabbar;
		border-radius: 999px;
	}

	.tabbar a {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		position: relative;
		z-index: 1;
		gap: 4px;
		padding: 7px 0 8px;
		border-radius: 999px;
		color: var(--text);
		font-size: 13px;
		font-weight: 500;
		line-height: 1;
		transition:
			color 0.3s,
			transform 0.15s;
		-webkit-user-select: none;
		user-select: none;
	}

	/* viewBox is cropped to the drawing so padding alone sets the spacing. */
	.sync-dot,
	.reminder-dot {
		position: absolute;
		top: 6px;
		left: calc(50% + 9px);
	}

	.tabbar a:active {
		transform: scale(0.94);
	}

	.tabbar svg {
		width: 29px;
		height: 24px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.7;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.tabbar svg.solid {
		fill: currentColor;
		stroke: none;
	}

	.tabbar a.active {
		color: var(--accent);
	}

	/* The active tab's background, sliding under whichever tab is selected. */
	.indicator {
		position: absolute;
		top: var(--inset);
		bottom: var(--inset);
		left: var(--inset);
		width: calc(50% - var(--inset));
		border-radius: 999px;
		background: var(--bar-active);
		transform: translateX(calc(var(--tab) * 100%));
		transition: transform 0.38s cubic-bezier(0.3, 1.3, 0.5, 1);
	}
</style>
