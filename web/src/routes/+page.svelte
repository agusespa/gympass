<script lang="ts">
	import type { Workout } from '#lib/db.ts';
	import { goto } from '$app/navigation';
	import { addDays, today } from '#lib/dates.ts';
	import { agoLabel, plural } from '#lib/format.ts';
	import { live } from '#lib/live.svelte.ts';
	import RoutineIcon from '#lib/RoutineIcon.svelte';
	import { splitLabel } from '#lib/splits.ts';
	import {
		createWorkout,
		listRoutines,
		listRunningWorkouts,
		startWorkoutFromRoutine,
		type RoutineSummary
	} from '#lib/repo.ts';

	const routines = live({ query: listRoutines, initial: [] as RoutineSummary[], name: 'routines' });
	/** Not remembered: it decides where to go, so it has to be current. */
	const running = live({ query: listRunningWorkouts, initial: [] as Workout[] });

	const todayLabel = new Date().toLocaleDateString(undefined, {
		weekday: 'long',
		day: 'numeric',
		month: 'short'
	});

	const todayIso = today();
	/** Whole weeks, so routines kept to fixed weekdays compare fairly. */
	const WEEKS = 4;
	const since = addDays(todayIso, 1 - WEEKS * 7);
	/** Each routine with its sessions in the last WEEKS weeks and the date of the last one ever. */
	const cards = $derived(
		routines.current.map((r) => ({
			...r,
			sessions: r.workoutDates.filter((d) => d >= since && d <= todayIso).length,
			last: r.workoutDates.reduce((a, d) => (d > a ? d : a), '')
		}))
	);
	/** The most trained routine fills its bar; the others are drawn relative to it. */
	const most = $derived(Math.max(1, ...cards.map((c) => c.sessions)));

	/** Stable hue per routine name, so each routine keeps its colour. */
	function hue(name: string): number {
		let h = 0;
		for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
		return h;
	}

	/** True while a button here is creating something and navigating to it. */
	let busy = $state(false);

	// A running workout can only be finished or discarded, so opening the app goes straight back to it.
	// Skipped while starting one here, which navigates by itself.
	$effect(() => {
		const w = running.current[0];
		if (w && !busy) goto(`/workouts/${w.id}`, { replaceState: true });
	});

	/** Create something and open it, ignoring repeat taps. Failures reach the error toast. */
	async function open(create: () => Promise<string>, path: string) {
		if (busy) return;
		busy = true;
		try {
			const id = await create();
			await goto(`${path}/${id}`);
		} finally {
			busy = false;
		}
	}

	const startEmpty = () => open(() => createWorkout(), '/workouts');
	/** Nothing is created until the new routine is saved. */
	const newRoutine = () => goto('/routines/new');
	const start = (id: string) => open(() => startWorkoutFromRoutine(id), '/workouts');
</script>

<div class="pinned">
	<div class="title-row glass">
		<h1 class="large-title">Workout</h1>
		<button class="pill" aria-label="Start empty workout" disabled={busy} onclick={startEmpty}>
			<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" /></svg>
			Start empty
		</button>
	</div>
	<p class="eyebrow">{todayLabel}</p>
	<div class="section">
		<h2>Routines</h2>
		{#if routines.current.length > 0}<span class="count">{routines.current.length}</span>{/if}
		<span class="spacer"></span>
		<button class="pill" onclick={newRoutine}>
			<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6v12M6 12h12" /></svg>
			New routine
		</button>
	</div>
</div>

{#if routines.loaded && routines.current.length === 0}
	<button class="empty" onclick={newRoutine}>
		<strong>No routines yet</strong>
		<span>Create one here, or save a finished workout as a routine.</span>
	</button>
{:else}
	<ul class="routines">
		{#each cards as r (r.id)}
			<li style="--h: {hue(r.name)}">
				<div class="top">
					<a href="/routines/{r.id}">
						<span class="avatar" aria-hidden="true"><RoutineIcon split={r.split} /></span>
						<span class="info">
							<span class="name">{r.name}</span>
							<span class="meta">
								{#if splitLabel(r.split, r.split_name)}{splitLabel(r.split, r.split_name)} ·
								{/if}
								{#if r.exercise_count > 0}
									<b>{r.exercise_count}</b>
									{plural(r.exercise_count, 'exercise')}
								{:else}
									No exercises yet
								{/if}
							</span>
						</span>
					</a>
					<button class="edit" aria-label="Edit {r.name}" onclick={() => goto(`/routines/${r.id}`)}>
						<svg viewBox="0 0 24 24" aria-hidden="true"
							><path d="M4 20h4L19 9a2.83 2.83 0 0 0-4-4L4 16v4z" /><path d="M13.5 6.5l4 4" /></svg
						>
					</button>
				</div>
				<div class="bar" aria-hidden="true"><span style:width="{(r.sessions / most) * 100}%"></span></div>
				<p class="sessions">{r.sessions} {plural(r.sessions, 'session')} in the last {WEEKS} weeks</p>
				<div class="bottom">
					{#if r.last}
						<span class="stat">
							<strong>{(Math.round((r.sessions / WEEKS) * 10) / 10).toLocaleString()}×</strong>
							<span>a week</span>
						</span>
						<span class="stat">
							<strong>{agoLabel(r.last, todayIso)}</strong>
							<span>Last trained</span>
						</span>
					{:else}
						<span class="stat"><span>Not trained yet</span></span>
					{/if}
					<button class="play" aria-label="Start {r.name}" disabled={busy} onclick={() => start(r.id)}>
						<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" /></svg>
						<span class="label">Start</span>
					</button>
				</div>
			</li>
		{/each}
	</ul>
{/if}

<style>
	svg {
		stroke-width: 2.2;
	}

	/* The title bar, the date and the Routines heading stay put; only the cards scroll, behind them. */
	.pinned {
		position: sticky;
		top: 0;
		z-index: 5;
		margin: calc(-1 * (env(safe-area-inset-top) + 1.6rem)) -1rem 0.6rem;
		padding-bottom: 0.1rem;
		background: var(--bg);
	}

	/* Cards fade out under the heading instead of being cut off. Fills the gap above the first card, no more. */
	.pinned::after {
		content: '';
		position: absolute;
		inset: 100% 0 auto;
		height: 0.6rem;
		background: linear-gradient(var(--bg), transparent);
		pointer-events: none;
	}

	/* The same bar as Profile's. */
	.title-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		padding: calc(env(safe-area-inset-top) + 1.6rem) 1rem 0.5rem;
		border-bottom: 1px solid var(--border);
	}

	.title-row .large-title {
		margin: 0;
	}

	.eyebrow {
		margin: var(--below-bar) 1rem 0;
		font-size: 0.78rem;
		font-weight: 600;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--accent);
	}

	.section {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		margin: 0.25rem 1rem 0;
	}

	.section h2 {
		font-size: 1.05rem;
		font-weight: 700;
	}

	.count {
		min-width: 20px;
		padding: 0 6px;
		border-radius: 999px;
		background: var(--surface);
		color: var(--muted);
		font-size: 0.75rem;
		font-weight: 600;
		line-height: 20px;
		text-align: center;
	}

	.pill {
		display: flex;
		align-items: center;
		gap: 0.2rem;
		min-height: 34px;
		padding: 0 0.8rem 0 0.6rem;
		border-radius: 999px;
		background: color-mix(in srgb, var(--accent) 15%, transparent);
		color: var(--accent);
		font-size: 0.85rem;
		font-weight: 600;
		white-space: nowrap;
	}

	.pill svg {
		width: 18px;
		height: 18px;
	}

	.empty {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		width: 100%;
		padding: 1.1rem;
		border: 1.5px dashed var(--border);
		border-radius: 16px;
		background: transparent;
		text-align: left;
		font-size: 0.9rem;
	}

	.empty span {
		color: var(--muted);
	}

	.routines {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.8rem;
	}

	.routines li {
		--tint: hsl(var(--h) 65% 42%);
		padding: 1rem;
		border-radius: 20px;
		background: linear-gradient(160deg, hsl(var(--h) 70% 55% / 0.16), transparent 55%), var(--surface);
	}

	:global(:root[data-theme='dark']) .routines li {
		--tint: hsl(var(--h) 75% 68%);
	}

	.top {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin-bottom: 0.65rem;
	}

	.routines a {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 0.85rem;
		color: inherit;
	}

	.avatar {
		flex-shrink: 0;
		display: grid;
		place-items: center;
		width: 48px;
		height: 48px;
		border-radius: 14px;
		background: hsl(var(--h) 70% 55% / 0.2);
		color: var(--tint);
		/* Tight, as the figure has some room of its own. */
		padding: 2px;
	}

	.info {
		min-width: 0;
		display: flex;
		flex-direction: column;
	}

	.name {
		font-size: 1.2rem;
		font-weight: 700;
		letter-spacing: -0.01em;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.meta {
		font-size: 0.85rem;
		color: var(--muted);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.meta b {
		color: var(--text);
		font-weight: 600;
	}

	.bar {
		height: 6px;
		border-radius: 999px;
		background: color-mix(in srgb, var(--muted) 18%, transparent);
		overflow: hidden;
	}

	.bar span {
		display: block;
		height: 100%;
		border-radius: 999px;
		background: var(--tint);
		transition: width 0.3s ease;
	}

	.sessions {
		margin: 0.3rem 0 0;
		font-size: 0.75rem;
		color: var(--muted);
	}

	/* Always one row: Start loses its label where a narrow phone has no room for it. */
	.bottom {
		container-type: inline-size;
		display: flex;
		align-items: center;
		gap: 1.1rem;
		margin-top: 0.5rem;
	}

	.stat {
		display: flex;
		flex-direction: column;
		font-size: 0.75rem;
		line-height: 1.3;
		color: var(--muted);
		white-space: nowrap;
	}

	.stat strong {
		font-size: 1rem;
		font-weight: 700;
		color: var(--text);
	}

	/* Cut short rather than pushing Start out of the card, should a wide font not fit. */
	.stat + .stat {
		min-width: 0;
	}

	.stat + .stat > * {
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.edit,
	.play {
		flex-shrink: 0;
		min-height: 0;
		height: 44px;
		padding: 0;
		transition: transform 0.12s;
	}

	.edit:active,
	.play:active {
		transform: scale(0.94);
	}

	/* Secondary to Start: tinted, not filled. */
	.edit {
		display: grid;
		place-items: center;
		width: 44px;
		border-radius: 50%;
		background: color-mix(in srgb, var(--accent) 15%, transparent);
		color: var(--accent);
	}

	.edit svg {
		width: 20px;
		height: 20px;
		stroke-width: 2;
	}

	.play {
		display: flex;
		align-items: center;
		gap: 0.3rem;
		margin-left: auto;
		padding: 0 1.15rem 0 0.9rem;
		border-radius: 999px;
		background: var(--accent);
		color: var(--accent-text);
		font-weight: 600;
	}

	.play svg {
		width: 18px;
		height: 18px;
		fill: currentColor;
		stroke-width: 1.5;
	}

	/* Just wide enough for the longest stats, e.g. "104 weeks ago", next to a labelled Start. */
	@container (width < 300px) {
		.play {
			justify-content: center;
			width: 44px;
			padding: 0;
		}

		.play .label {
			display: none;
		}
	}
</style>
