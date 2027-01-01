<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import BottomActions from '#lib/BottomActions.svelte';
	import ConfirmButton from '#lib/ConfirmButton.svelte';
	import ExerciseEditor from '#lib/ExerciseEditor.svelte';
	import NameInput from '#lib/NameInput.svelte';
	import TopBar from '#lib/TopBar.svelte';
	import WorkoutSummary from '#lib/WorkoutSummary.svelte';
	import { compactDate, elapsed } from '#lib/format.ts';
	import { allSetsDone, deleteWorkout, updateWorkout } from '#lib/repo.ts';
	import { liveWorkout, openAsRoutine } from '#lib/workout.svelte.ts';

	const id = $derived(page.params.id ?? '');
	const { workout, exercises } = liveWorkout(() => id);
	/** Exercises with every set checked off: the ones the editor folds away. */
	const finished = $derived(exercises.current.filter(allSetsDone).length);

	/** Share of all sets, warm-ups included, that are checked off. */
	const setsDone = $derived.by(() => {
		const sets = exercises.current.flatMap((e) => e.sets);
		return sets.length > 0 ? sets.filter((s) => s.done).length / sets.length : 0;
	});

	// Ticks once a second while a running workout is open.
	let now = $state(Date.now());
	$effect(() => {
		const w = workout.current;
		if (!w || w.finished_at != null) return;
		now = Date.now();
		const timer = setInterval(() => (now = Date.now()), 1000);
		return () => clearInterval(timer);
	});

	/** The finished workout opened for editing; any other finished workout is only to read. */
	let editingId = $state('');

	async function remove() {
		await deleteWorkout(id);
		await goto('/profile');
	}
</script>

{#if workout.current}
	{@const w = workout.current}
	{@const running = w.finished_at == null}
	{@const editing = !running && editingId === id}
	{#if running}
		<!-- A running workout is left by finishing or discarding it, not by going back. -->
		<TopBar
			fallback="/profile"
			back={false}
			title={elapsed(now - w.started_at)}
			titleLabel="Elapsed time"
			progress={setsDone}
		>
			{#snippet action()}
				{#if exercises.current.length > 0}
					<span class="progress" aria-label="{finished} of {exercises.current.length} exercises done">
						<svg class="done-icon" viewBox="0 0 24 24" aria-hidden="true"
							><circle cx="12" cy="12" r="8.5" /><path d="M8.5 12.2l2.4 2.4 4.6-4.8" /></svg
						>{finished}/{exercises.current.length}
					</span>
				{/if}
				<button class="primary pill" onclick={() => goto(`/workouts/${id}/finish`)}>Finish</button>
			{/snippet}
			<!-- The name shares the row with the clock, so the bar stays one line; a long name gets "…". -->
			{#snippet lead()}
				<NameInput
					compact
					label="Workout name"
					value={w.name}
					onsave={(name) => updateWorkout(id, { name })}
				/>
			{/snippet}
		</TopBar>
	{:else if editing}
		<!-- Changes save as they are made, so Done only goes back to the summary. -->
		<TopBar fallback="/profile" back={false} title="Edit workout">
			{#snippet action()}
				<button class="primary pill" onclick={() => (editingId = '')}>Done</button>
			{/snippet}
		</TopBar>
		<div class="page-details">
			<NameInput label="Workout name" value={w.name} onsave={(name) => updateWorkout(id, { name })} />
			<input
				class="date"
				type="date"
				aria-label="Workout date"
				value={w.date}
				onchange={(e) => {
					if (e.currentTarget.value) updateWorkout(id, { date: e.currentTarget.value });
				}}
			/>
		</div>
	{:else}
		<TopBar fallback="/profile">
			{#snippet lead()}
				<h1>{w.name}</h1>
			{/snippet}
			{#snippet action()}
				<time datetime={w.date}>{compactDate(w.date)}</time>
			{/snippet}
		</TopBar>
	{/if}

	{#if running || editing}
		{#key id}
			<ExerciseEditor kind="workout" parentId={id} collapseDone={running} />
		{/key}
	{:else if exercises.loaded}
		<div class="summary">
			<WorkoutSummary exercises={exercises.current} />
		</div>
		<BottomActions>
			<div class="pair">
				<button onclick={() => (editingId = id)}>Edit</button>
				<button onclick={() => openAsRoutine(id)}>Save as routine</button>
			</div>
			<ConfirmButton label="Delete workout" onconfirm={remove} />
		</BottomActions>
	{/if}
{:else if workout.loaded}
	<p class="muted">Workout not found. <a href="/profile">Back to history</a></p>
{/if}

<style>
	.date {
		width: auto;
		background: var(--surface);
		border-color: transparent;
		margin-top: 0.4rem;
	}

	/* Same size as the name in a running workout's bar (.page-name.compact). */
	h1 {
		margin: 0;
		min-width: 0;
		overflow: hidden;
		font-size: 1.15rem;
		font-weight: 600;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.summary {
		margin-top: 1rem;
	}

	.pair {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.75rem;
	}

	/* The quiet readouts in the bar are styled like the clock: same size, weight and icon. */
	.progress,
	time {
		align-self: center;
		color: var(--muted);
		font-size: 0.95rem;
		font-weight: 500;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.progress {
		display: flex;
		align-items: center;
		margin-right: 0.75rem;
	}

	.done-icon {
		width: 16px;
		height: 16px;
		margin-right: 0.3rem;
		stroke: var(--accent);
		stroke-width: 2.2;
	}

	.pill {
		min-height: 32px;
		padding: 0 0.95rem;
		border-radius: 999px;
		font-size: 0.95rem;
	}
</style>
