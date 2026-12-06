<script lang="ts">
	import { page } from '$app/state';
	import ConfirmButton from '#lib/ConfirmButton.svelte';
	import type { Measurement } from '#lib/db.ts';
	import { today } from '#lib/dates.ts';
	import { live } from '#lib/live.svelte.ts';
	import { goBack } from '#lib/navigation.ts';
	import { FORM_ROWS, latest, measure, parseMeasure, type MeasureKey } from '#lib/measurements.ts';
	import { deleteMeasurement, getMeasurement, listMeasurements, saveMeasurement } from '#lib/repo.ts';
	import TopBar from '#lib/TopBar.svelte';

	const id = $derived(page.params.id === 'new' ? null : (page.params.id ?? null));
	const existing = live(
		() => id,
		async (k) => (k ? ((await getMeasurement(k)) ?? null) : null),
		null as Measurement | null
	);
	const checkIns = live(listMeasurements, [] as Measurement[]);

	/** The last value of each measurement from other check-ins. */
	const last = $derived(
		new Map(latest(checkIns.current.filter((c) => c.id !== id)).map((l) => [l.measure.key, l.value]))
	);

	/** An existing check-in's date, editable; a new one is always today's. */
	let date = $state('');
	let typed = $state<Partial<Record<MeasureKey, string>>>({});
	/**
	 * Fill an existing check-in's form once, so a sync mid-edit doesn't overwrite typing. A new one
	 * starts empty: only what was measured is logged, and the last values show as placeholders.
	 */
	let filled = $state(false);
	$effect(() => {
		if (filled || !id) return;
		const row = existing.current;
		if (!row) return;
		date = row.date;
		typed = Object.fromEntries(
			FORM_ROWS.flatMap((r) => r.keys).map((k) => [k, row[k] > 0 ? String(row[k]) : ''])
		);
		filled = true;
	});

	const values = $derived(
		Object.fromEntries(
			Object.entries(typed).map(([k, s]) => [k, parseMeasure(measure(k as MeasureKey), s ?? '')])
		) as Partial<Record<MeasureKey, number>>
	);
	const anything = $derived(Object.values(values).some((v) => v > 0));
	/** Another check-in on the date saved to, which saving merges into. */
	const merging = $derived(checkIns.current.some((c) => c.date === (id ? date : today()) && c.id !== id));

	async function save() {
		await saveMeasurement(id, id ? date : today(), values);
		goBack('/profile/body');
	}

	async function remove() {
		if (id) await deleteMeasurement(id);
		goBack('/profile/body');
	}

	const sideLabel = (k: MeasureKey) => (k.includes('_left_') ? 'Left' : k.includes('_right_') ? 'Right' : '');
</script>

<TopBar title={id ? 'Check-in' : 'New check-in'} fallback="/profile/body">
	<!-- Like a finished workout's date, under the back button. A new check-in is always today. -->
	{#if id && existing.current}
		<input class="date" type="date" aria-label="Check-in date" bind:value={date} max={today()} required />
	{/if}
</TopBar>

{#if !id || existing.current}
	<form
		id="check-in"
		onsubmit={(e) => {
			e.preventDefault();
			if (anything) save();
		}}
	>
		<!-- One box; a left or right one is labelled by its side, under the row's name. -->
		{#snippet field(key: MeasureKey)}
			{@const m = measure(key)}
			{@const side = sideLabel(key)}
			<label class="field">
				<span class:name={!side} class:side class:muted={side}>{side || m.label}</span>
				<span class="box">
					<input
						inputmode="decimal"
						autocomplete="off"
						placeholder={last.get(key)?.toString() ?? ''}
						aria-label="{m.label} ({m.unit})"
						bind:value={typed[key]}
					/>
					<span class="unit muted">{m.unit}</span>
				</span>
			</label>
		{/snippet}

		<div class="card fields">
			{#each FORM_ROWS as row (row.label)}
				<div class="field-row">
					{#if row.keys.length === 1}
						{@render field(row.keys[0])}
					{:else}
						<span class="name">{row.label === 'Body' ? '' : row.label}</span>
						<div class="pair">
							{#each row.keys as key (key)}
								{@render field(key)}
							{/each}
						</div>
					{/if}
				</div>
			{/each}
		</div>

		<p class="muted hint">
			{#if merging}
				This date already has a check-in: what you fill in is added to it.
			{:else if id}
				Clear a box for a measurement you didn't take.
			{:else}
				Fill in only what you measured; the rest keep their last values, shown in grey.
			{/if}
		</p>
	</form>

	<!-- Outside the form, so the delete button (and its dialog) can't submit it. -->
	<div class="end-actions">
		<button class="primary" type="submit" form="check-in" disabled={!anything || (!!id && !date)}>Save</button
		>
		{#if id}
			<ConfirmButton label="Delete check-in" confirmLabel="Delete" onconfirm={remove} />
		{/if}
	</div>
{:else if existing.loaded}
	<p class="muted">Check-in not found. <a href="/profile/body">Back to body</a></p>
{/if}

<style>
	form {
		margin-top: var(--below-bar);
	}

	.date {
		width: auto;
		background: var(--surface);
		border-color: transparent;
		margin-top: 0.4rem;
	}

	.fields {
		padding: 0.25rem 0.9rem;
	}

	.field-row {
		padding: 0.6rem 0;
	}

	.field-row + .field-row {
		border-top: 1px solid var(--border);
	}

	/* A single measurement: name on the left, box on the right. */
	.field-row > .field {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
	}

	.name {
		font-weight: 500;
	}

	.field-row > .name:not(:empty) {
		display: block;
		margin-bottom: 0.35rem;
	}

	.pair {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.75rem;
	}

	.pair .field {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
	}

	.side {
		font-size: 0.8rem;
	}

	.box {
		position: relative;
		display: block;
		width: 8.5rem;
	}

	.pair .box {
		width: 100%;
	}

	.box input {
		padding-right: 2.2rem;
		text-align: right;
		font-variant-numeric: tabular-nums;
	}

	.unit {
		position: absolute;
		right: 0.6rem;
		top: 50%;
		transform: translateY(-50%);
		font-size: 0.85rem;
		pointer-events: none;
	}

	.hint {
		font-size: 0.85rem;
		margin: 0 0.25rem;
	}

	.end-actions {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.75rem;
		margin-top: 1.5rem;
	}

	.end-actions > :global(button) {
		width: 100%;
	}
</style>
