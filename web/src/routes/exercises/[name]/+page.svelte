<script lang="ts">
	import { page } from '$app/state';
	import ProgressChart from '#lib/ProgressChart.svelte';
	import TopBar from '#lib/TopBar.svelte';
	import { durationLabel, kg, kg1, longDate, setLabel } from '#lib/format.ts';
	import { live } from '#lib/live.svelte.ts';
	import { exerciseSessions, exerciseStats, loadHistory, type History } from '#lib/stats.ts';

	const key = $derived(page.params.name ?? '');
	const history = live({
		query: loadHistory,
		initial: { workoutDates: [], performances: [] } as History,
		name: 'history'
	});

	const stats = $derived(exerciseStats(history.current).find((x) => x.key === key));
	const sessions = $derived(exerciseSessions(history.current, key));
	const timed = $derived(stats?.timed ?? false);
	// Bodyweight exercises have no weight to estimate a max from: chart reps (or time) instead.
	const weighted = $derived(sessions.some((s) => s.bestE1rm > 0));
	const points = $derived(
		[...sessions]
			.reverse()
			.map((s) => ({
				date: s.date,
				value: weighted
					? s.bestE1rm
					: Math.max(0, ...s.sets.map((x) => (timed ? x.duration_seconds : x.reps)))
			}))
			.filter((p) => p.value > 0)
	);
	const chartLabel = $derived(weighted ? 'Est. 1RM' : timed ? 'Longest' : 'Most reps');
	const chartFormat = $derived(
		weighted ? (v: number) => `${kg1(v)} kg` : timed ? durationLabel : (v: number) => `${v} reps`
	);
</script>

<TopBar fallback="/profile" title={stats?.name ?? ''} />

{#if stats}
	<dl class="stats" aria-label="Bests">
		{#if stats.heaviest}
			<div>
				<dt>Heaviest</dt>
				<dd data-testid="best-weight">
					{kg(stats.heaviest.set.weight_kg)} kg<small
						>× {timed ? durationLabel(stats.heaviest.set.duration_seconds) : stats.heaviest.set.reps}</small
					>
				</dd>
			</div>
		{/if}
		{#if stats.bestE1rm}
			<div>
				<dt>Est. 1RM</dt>
				<dd data-testid="best-e1rm">{kg1(stats.bestE1rm.value)} kg</dd>
			</div>
		{/if}
		{#if timed}
			<div>
				<dt>Longest</dt>
				<dd data-testid="best-time">{durationLabel(stats.longest?.set.duration_seconds ?? 0)}</dd>
			</div>
		{:else}
			<div>
				<dt>Most reps</dt>
				<dd>{stats.mostReps?.set.reps ?? 0}</dd>
			</div>
		{/if}
		<div>
			<dt>Sessions</dt>
			<dd>{stats.sessions}</dd>
		</div>
	</dl>

	{#if points.length > 1}
		<ProgressChart {points} label={chartLabel} format={chartFormat} />
		{#if weighted}
			<p class="muted note">Estimated from your best set each session (weight × reps, up to 12 reps).</p>
		{/if}
	{/if}

	<h2 class="section-title">History</h2>
	{#each sessions as s (s.workoutId + s.date)}
		<a class="card session" href="/workouts/{s.workoutId}">
			<span class="when">
				<strong>{longDate(s.date)}</strong>
				<span class="muted">{s.workoutName}</span>
			</span>
			<span class="sets">
				{#each s.sets as set, i (i)}
					<span>{setLabel(set, timed)}</span>
				{/each}
			</span>
		</a>
	{/each}
{:else if history.loaded}
	<p class="muted empty">No finished sets of this exercise yet. <a href="/profile">Back to profile</a></p>
{/if}

<style>
	.stats {
		grid-template-columns: repeat(auto-fit, minmax(0, 1fr));
		grid-auto-flow: column;
		margin-top: var(--below-bar);
	}

	.stats small {
		display: block;
		font-size: 0.8rem;
		font-weight: 500;
		color: var(--muted);
	}

	.note {
		font-size: 0.8rem;
		margin: -0.25rem 0.25rem 0;
	}

	.session {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
	}

	.when {
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
		min-width: 0;
	}

	.when .muted {
		font-size: 0.88rem;
	}

	.sets {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 0.1rem;
		font-size: 0.92rem;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.empty {
		text-align: center;
		margin-top: 2rem;
	}
</style>
