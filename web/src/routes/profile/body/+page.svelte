<script lang="ts">
	import type { Measurement } from '#lib/db.ts';
	import { today } from '#lib/dates.ts';
	import { longDate, plural, shortDate } from '#lib/format.ts';
	import { live } from '#lib/live.svelte.ts';
	import {
		deltaLabel,
		latest,
		measure,
		measureLabel,
		MEASURES,
		series,
		type MeasureKey
	} from '#lib/measurements.ts';
	import ProgressChart from '#lib/ProgressChart.svelte';
	import { listMeasurements } from '#lib/repo.ts';
	import TopBar from '#lib/TopBar.svelte';

	const checkIns = live(listMeasurements, [] as Measurement[]);
	const current = $derived(latest(checkIns.current));

	// Logging again today adds to today's check-in instead of starting a second one.
	const todays = $derived(checkIns.current.findLast((c) => c.date === today()));
	const logHref = $derived(`/profile/body/${todays?.id ?? 'new'}`);

	let picked = $state<MeasureKey | null>(null);
	const chosen = $derived(measure(picked ?? current[0]?.measure.key ?? 'weight_kg'));
	const points = $derived(series(checkIns.current, chosen.key));

	const newestFirst = $derived([...checkIns.current].reverse());

	/** "Weight 82.4 kg · 13 measurements" */
	function checkInLine(c: Measurement): string {
		const taken = MEASURES.filter((m) => c[m.key] > 0);
		const parts = taken.slice(0, 2).map((m) => `${m.label} ${measureLabel(m, c[m.key])}`);
		if (taken.length > 2) parts.push(`${taken.length} ${plural(taken.length, 'measurement')}`);
		return parts.join(' · ');
	}
</script>

<TopBar title="Body" fallback="/profile">
	{#snippet action()}
		{#if checkIns.current.length > 0}
			<a class="log" href={logHref}>{todays ? 'Edit today' : 'Log'}</a>
		{/if}
	{/snippet}
</TopBar>

{#if checkIns.loaded && checkIns.current.length === 0}
	<div class="empty">
		<p class="muted">Track your weight, body fat and circumferences to see how they change.</p>
		<a class="button primary" href="/profile/body/new">Log measurements</a>
	</div>
{:else if checkIns.current.length > 0}
	<div class="chart">
		{#if points.length > 1}
			{#key chosen.key}
				<ProgressChart {points} label={chosen.label} format={(v) => measureLabel(chosen, v)} />
			{/key}
		{:else}
			<p class="card muted single">
				{chosen.label}: log it at another check-in to see a trend.
			</p>
		{/if}
	</div>

	<h2 class="section-title">Latest</h2>
	<ul class="card list" aria-label="Latest measurements">
		{#each current as l (l.measure.key)}
			<li>
				<button
					class="pick"
					class:selected={l.measure.key === chosen.key}
					aria-pressed={l.measure.key === chosen.key}
					onclick={() => (picked = l.measure.key)}
				>
					<span class="label">{l.measure.label}</span>
					<span class="side">
						<strong data-testid="latest-{l.measure.key}">{measureLabel(l.measure, l.value)}</strong>
						<span class="muted small">
							{#if l.delta !== null}{deltaLabel(l.measure, l.delta)}{/if}
							{#if l.date !== checkIns.current.at(-1)?.date}· {shortDate(l.date)}{/if}
						</span>
					</span>
				</button>
			</li>
		{/each}
	</ul>

	<h2 class="section-title">Check-ins</h2>
	<ul class="card list" aria-label="Check-ins">
		{#each newestFirst as c (c.id)}
			<li>
				<a href="/profile/body/{c.id}">
					<span class="row-main">
						<strong>{longDate(c.date)}</strong>
						<span class="muted small">{checkInLine(c)}</span>
					</span>
					<svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
				</a>
			</li>
		{/each}
	</ul>
{/if}

<style>
	.log {
		display: grid;
		place-items: center;
		min-height: 32px;
		padding: 0 0.95rem;
		margin-right: -0.25rem;
		border-radius: 999px;
		background: var(--accent);
		color: var(--accent-text);
		font-size: 0.95rem;
		font-weight: 600;
	}

	.empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1rem;
		margin-top: 2.5rem;
		text-align: center;
	}

	.button {
		display: inline-grid;
		place-items: center;
		min-height: 44px;
		padding: 0 1.2rem;
		border-radius: 8px;
	}

	.button.primary {
		background: var(--accent);
		color: var(--accent-text);
		font-weight: 600;
	}

	.chart {
		margin-top: 1rem;
	}

	.single {
		margin-bottom: 0.75rem;
	}

	.section-title {
		font-size: 1.3rem;
		font-weight: 600;
		margin: 1.25rem 0 0.75rem;
	}

	.list {
		list-style: none;
		margin: 0 0 0.75rem;
		padding: 0 0.9rem;
	}

	.list li + li {
		border-top: 1px solid var(--border);
	}

	.pick,
	.list a {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		width: 100%;
		padding: 0.7rem 0;
		color: inherit;
		text-align: left;
	}

	.pick {
		min-height: 0;
		border-radius: 0;
		background: none;
	}

	.pick:active,
	.list a:active {
		opacity: 0.7;
	}

	.label {
		flex: 1;
		font-weight: 500;
	}

	/* The measurement on the chart. */
	.pick.selected .label,
	.pick.selected strong {
		color: var(--accent);
	}

	.side {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.side strong {
		font-weight: 600;
	}

	.small {
		font-size: 0.85rem;
	}

	.row-main {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
	}

	.row-main strong {
		font-weight: 600;
	}

	.chevron {
		width: 18px;
		height: 18px;
		flex: none;
		fill: none;
		stroke: var(--muted);
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
</style>
