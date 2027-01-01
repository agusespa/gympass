<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import ConfirmButton from '#lib/ConfirmButton.svelte';
	import Modal from '#lib/Modal.svelte';
	import NameInput from '#lib/NameInput.svelte';
	import TopBar from '#lib/TopBar.svelte';
	import {
		deleteWorkout,
		finishWorkout,
		loadExercises,
		resumeWorkout,
		updateWorkout,
		type ExerciseView,
		type SetView
	} from '#lib/repo.ts';
	import { forget } from '#lib/live.svelte.ts';
	import { showToast } from '#lib/toast.svelte.ts';
	import { plural, setLabel } from '#lib/format.ts';
	import { liveWorkout, workoutName } from '#lib/workout.svelte.ts';

	const id = $derived(page.params.id ?? '');
	const { workout, exercises } = liveWorkout(() => id);

	/** A set counts once it is checked off; warm-ups don't count toward the totals. */
	const logged = (s: SetView) => s.done;
	const working = (e: ExerciseView) => e.sets.filter((s) => logged(s) && !s.warmup);

	const done = $derived(exercises.current.filter((e) => e.sets.some(logged)));
	const sets = $derived(done.flatMap(working));
	const unchecked = $derived(exercises.current.reduce((n, e) => n + e.sets.filter((s) => !s.done).length, 0));
	const totals = $derived({
		exercises: done.length,
		sets: sets.length,
		reps: sets.reduce((n, s) => n + s.reps, 0)
	});

	/** Heaviest working set, ties broken by reps (or time, for timed exercises). */
	function best(e: ExerciseView): SetView | undefined {
		const effort = (s: SetView) => (e.timed ? s.duration_seconds : s.reps);
		return working(e).sort((a, b) => b.weight_kg - a.weight_kg || effort(b) - effort(a))[0];
	}

	/** e.g. "3 sets · best 100 kg × 5" or "3 sets · best 0:45"; bodyweight rep sets show no best. */
	function summary(e: ExerciseView): string {
		const n = working(e).length;
		const top = best(e);
		const sets = `${n} ${plural(n, 'set')}`;
		if (!top || (!e.timed && !top.weight_kg)) return sets;
		return `${sets} · best ${setLabel(top, e.timed)}`;
	}

	/** Set while saving, so finishing doesn't trigger the redirect below. */
	let saving = false;

	// Opening this page for a workout that is already in history goes back to it.
	$effect(() => {
		if (!saving && workout.fresh && workout.current?.finished_at != null) {
			goto(`/workouts/${id}`, { replaceState: true });
		}
	});

	let nothingLogged = $state<Modal>();
	/** Height of the button panel, kept free at the end of the page so the list can scroll clear of it. */
	let actionsHeight = $state(0);

	/** No confirmation: the toast offers an undo instead. An empty workout asks first. */
	async function save() {
		// Read the sets now rather than trusting `done`, which may not have loaded yet.
		const current = await loadExercises('workout', id);
		if (!current.some((e) => e.sets.some(logged))) {
			nothingLogged?.open();
			return;
		}
		const finished = id;
		saving = true;
		await finishWorkout(finished);
		await goto('/profile');
		showToast({
			message: 'Workout finished',
			action: {
				label: 'Undo',
				run: async () => {
					await resumeWorkout(finished);
					// Remembered as finished, which would show its summary for a moment.
					forget(workoutName(finished));
					await goto(`/workouts/${finished}`);
				}
			}
		});
	}

	async function discard() {
		await deleteWorkout(id);
		await goto('/');
	}
</script>

{#if workout.current}
	{@const w = workout.current}
	<div class="screen" style:--actions-height="{actionsHeight}px">
		<TopBar title="Finish workout" fallback={`/workouts/${id}`} />

		<div class="page-details">
			<NameInput label="Workout name" value={w.name} onsave={(name) => updateWorkout(id, { name })} />
		</div>

		<dl class="stats">
			<div>
				<dt>Exercises</dt>
				<dd>{totals.exercises}</dd>
			</div>
			<div>
				<dt>Sets</dt>
				<dd>{totals.sets}</dd>
			</div>
			<div>
				<dt>Reps</dt>
				<dd>{totals.reps}</dd>
			</div>
		</dl>

		<!-- Above the list: Save is always in reach, so a warning further down could be missed. -->
		{#if done.length > 0 && unchecked > 0}
			<p class="muted unchecked" data-testid="unchecked">
				{unchecked} unchecked {plural(unchecked, 'set')} won't count.
			</p>
		{/if}

		{#if done.length > 0}
			<ul class="card exercises" aria-label="Exercises done">
				{#each done as e (e.id)}
					<li>
						<span>{e.name}</span>
						<span class="muted">{summary(e)}</span>
					</li>
				{/each}
			</ul>
		{:else if exercises.loaded}
			<p class="muted empty">No sets checked off yet.</p>
		{/if}
	</div>

	<!-- Fixed to the bottom of the screen: neither button moves as the list scrolls behind them. -->
	<div class="actions" data-testid="finish-actions" bind:offsetHeight={actionsHeight}>
		<button class="primary" onclick={save}>Save workout</button>
		<ConfirmButton
			label="Discard workout"
			confirmLabel="Discard"
			message="Nothing from this workout will be saved."
			onconfirm={discard}
		/>
	</div>

	<Modal
		bind:this={nothingLogged}
		title="Nothing logged yet"
		message="No sets are checked off. Discard this workout, or keep logging?"
	>
		{#snippet buttons(close)}
			<button
				onclick={async () => {
					close();
					await goto(`/workouts/${id}`);
				}}>Keep logging</button
			>
			<button
				class="destructive"
				onclick={async () => {
					close();
					await discard();
				}}>Discard</button
			>
		{/snippet}
	</Modal>
{:else if workout.loaded}
	<p class="muted">Workout not found. <a href="/profile">Back to history</a></p>
{/if}

<style>
	/* Room for the part of the button panel on screen, less the bottom padding <main> already has (see +layout.svelte). */
	.screen {
		padding-bottom: max(0px, calc(var(--actions-height) - 4rem - env(safe-area-inset-bottom) - 2rem));
	}

	.stats {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 0.5rem;
		margin: 1rem 0;
	}

	.stats div {
		background: var(--surface);
		border-radius: var(--radius);
		padding: 0.7rem 0.5rem;
		text-align: center;
	}

	.stats dt {
		font-size: 0.75rem;
		color: var(--muted);
	}

	.stats dd {
		margin: 0.2rem 0 0;
		font-size: 1.1rem;
		font-weight: 600;
		white-space: nowrap;
	}

	.exercises {
		list-style: none;
		padding: 0.25rem 0.9rem;
	}

	.exercises li {
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
		padding: 0.6rem 0;
	}

	.exercises li + li {
		border-top: 1px solid var(--border);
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

	.empty {
		text-align: center;
		margin: 1.5rem 0;
	}

	.unchecked {
		text-align: center;
		font-size: 0.9rem;
		margin: 0 0 1rem;
	}
</style>
