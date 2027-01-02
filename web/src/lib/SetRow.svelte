<script lang="ts">
	import { backOut } from 'svelte/easing';
	import { scale } from 'svelte/transition';
	import { onDismiss } from './dismiss';
	import {
		durationLabel,
		kg,
		parseDuration,
		parseReps,
		parseWeight,
		repRange,
		repTarget,
		REST_CHOICES
	} from './format';
	import { motion } from './motion';
	import { deleteSet, updateSet, updateWorkoutSet, type EditedKind, type SetView } from './repo';

	/** The cells of one set in the editor's table, and the rest after it. */
	let {
		kind,
		set,
		number,
		tag,
		timed,
		resting
	}: {
		kind: EditedKind;
		set: SetView;
		/** Its place among the exercise's sets, from 1. */
		number: number;
		/** What the Set column shows: a count of the working sets, or W. */
		tag: string | number;
		timed: boolean;
		/** There is a rest after this set to show. */
		resting: boolean;
	} = $props();

	/** Workout sets are checked off as they are performed; only checked sets count. */
	const checkable = $derived(kind === 'workout');
	const done = $derived(checkable && set.done);

	/** The type picker (normal / warm-up) is open. */
	let typing = $state(false);

	function setType(warmup: boolean) {
		typing = false;
		if (set.warmup !== warmup) updateSet(kind, set.id, { warmup });
	}

	let maxInput = $state<HTMLInputElement>();
	/** Save a routine set's reps and max reps, and show what was kept (a max alone becomes the reps). */
	function saveRepTarget(reps: number, max: number) {
		const target = repTarget(reps, max);
		maxInput!.value = target.rep_max ? String(target.rep_max) : '';
		updateSet(kind, set.id, target);
	}

	/** Picker options, keeping an off-list value (e.g. synced from elsewhere) selectable. */
	const restOptions = $derived(
		REST_CHOICES.includes(set.rest_seconds)
			? REST_CHOICES
			: [...REST_CHOICES, set.rest_seconds].sort((a, b) => a - b)
	);
</script>

<span class="set-cell" {@attach onDismiss(() => (typing = false))}>
	<button
		class="set-num"
		class:warmup={set.warmup}
		aria-label="Set {number} type: {set.warmup ? 'warm-up' : 'normal'}"
		aria-expanded={typing}
		onclick={() => (typing = !typing)}>{tag}</button
	>
	{#if typing}
		<span class="menu" role="menu">
			<button role="menuitem" onclick={() => setType(false)}>
				<span class="tag">1</span> Normal set
			</button>
			<button role="menuitem" onclick={() => setType(true)}>
				<span class="tag warmup">W</span> Warm-up set
			</button>
			{#if checkable}
				<button
					role="menuitem"
					class="danger-item"
					aria-label="Delete set {number}"
					onclick={() => {
						typing = false;
						deleteSet(kind, set.id);
					}}
				>
					<span class="tag">×</span> Delete set
				</button>
			{/if}
		</span>
	{/if}
</span>
{#if checkable}
	<input
		class:done
		inputmode="decimal"
		aria-label="Weight set {number}"
		placeholder="0"
		value={set.weight_kg ? kg(set.weight_kg) : ''}
		onchange={(e) => updateWorkoutSet(set.id, { weight_kg: parseWeight(e.currentTarget.value) })}
	/>
{/if}
{#if timed}
	<!-- Seconds or m:ss; the decimal keypad's separator works as the colon. -->
	<input
		class:done
		inputmode="decimal"
		aria-label="Time set {number}"
		placeholder="0:00"
		value={set.duration_seconds ? durationLabel(set.duration_seconds) : ''}
		onchange={(e) => {
			const duration_seconds = parseDuration(e.currentTarget.value);
			e.currentTarget.value = duration_seconds ? durationLabel(duration_seconds) : '';
			if (checkable) updateWorkoutSet(set.id, { duration_seconds });
			else updateSet(kind, set.id, { duration_seconds });
		}}
	/>
{:else if checkable}
	<!-- The rep range, when the routine set one, sits under the reps done. -->
	<span class="reps-cell" class:ranged={set.rep_max > 0}>
		<input
			class:done
			inputmode="numeric"
			pattern="[0-9]*"
			aria-label="Reps set {number}"
			placeholder={set.rep_max > 0 ? repRange(set) : '0'}
			value={set.reps ? String(set.reps) : ''}
			onchange={(e) => updateWorkoutSet(set.id, { reps: parseReps(e.currentTarget.value) })}
		/>
		{#if set.rep_max > 0 && set.reps}
			<span class="target" data-testid="rep-range">{repRange(set)}</span>
		{/if}
	</span>
{:else}
	<!-- Reps, and optionally a max that makes them a range (8 and 12 plan 8–12). -->
	<span class="rep-range">
		<input
			inputmode="numeric"
			pattern="[0-9]*"
			aria-label="Reps set {number}"
			placeholder="0"
			value={set.reps ? String(set.reps) : ''}
			onchange={(e) => saveRepTarget(parseReps(e.currentTarget.value), set.rep_max)}
		/>
		<span class="dash" aria-hidden="true">–</span>
		<input
			bind:this={maxInput}
			inputmode="numeric"
			pattern="[0-9]*"
			aria-label="Maximum reps for set {number}"
			placeholder="0"
			value={set.rep_max ? String(set.rep_max) : ''}
			onchange={(e) => saveRepTarget(set.reps, parseReps(e.currentTarget.value))}
		/>
	</span>
{/if}
{#if checkable}
	<button
		class="check-set"
		class:done
		aria-label="Complete set {number}"
		aria-pressed={set.done}
		onclick={() => updateSet(kind, set.id, { done: !set.done })}
	>
		<!-- Ticking a set off pops the tick in. -->
		{#key set.done}
			<svg
				viewBox="0 0 24 24"
				aria-hidden="true"
				in:scale={{ start: 0.4, duration: set.done ? motion(320) : 0, easing: backOut }}
				><path d="M5 12.5l4.5 4.5L19 7.5" /></svg
			>
		{/key}
	</button>
{:else}
	<button class="delete-set" aria-label="Delete set {number}" onclick={() => deleteSet(kind, set.id)}>
		<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg>
	</button>
{/if}
{#if resting}
	<label class="rest" class:warmup={set.warmup} class:none={set.rest_seconds === 0}>
		<span class="rest-pill">
			<svg viewBox="0 0 24 24" aria-hidden="true">
				<circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 2.5M10 2.5h4" />
			</svg>
			{durationLabel(set.rest_seconds)}
		</span>
		<select
			aria-label="Rest after set {number}"
			value={set.rest_seconds}
			onchange={(e) => updateSet(kind, set.id, { rest_seconds: Number(e.currentTarget.value) })}
		>
			{#each restOptions as sec (sec)}
				<option value={sec}>{sec === 0 ? 'No rest' : durationLabel(sec)}</option>
			{/each}
		</select>
	</label>
{/if}

<style>
	.set-cell {
		position: relative;
	}

	.set-num {
		display: grid;
		place-items: center;
		width: 100%;
		height: 44px;
		min-height: 0;
		padding: 0;
		border-radius: 10px;
		background: var(--surface);
		font-weight: 600;
		font-size: 1.05rem;
	}

	.set-num.warmup,
	.tag.warmup {
		color: var(--warmup);
	}

	.menu {
		top: calc(100% + 6px);
		left: 0;
		min-width: 180px;
	}

	.tag {
		width: 1.2rem;
		text-align: center;
		font-weight: 700;
	}

	input {
		height: 44px;
		text-align: center;
		font-size: 1.05rem;
		background: transparent;
		border: 1px solid var(--border);
		border-radius: 10px;
		padding: 0 0.25rem;
		transition:
			background-color 0.2s,
			border-color 0.2s;
	}

	.delete-set {
		display: grid;
		place-items: center;
		height: 44px;
		padding: 0;
		border-radius: 10px;
		background: var(--surface);
		color: var(--muted);
	}

	.check-set {
		display: grid;
		place-items: center;
		height: 44px;
		padding: 0;
		border-radius: 10px;
		background: var(--surface);
		color: var(--muted);
		transition:
			background-color 0.2s,
			color 0.2s,
			transform 0.1s;
	}

	.check-set:active {
		transform: scale(0.92);
	}

	.check-set.done {
		background: var(--accent);
		color: var(--accent-text);
	}

	.check-set svg {
		width: 22px;
		height: 22px;
		stroke-width: 3;
	}

	/* A checked-off row is tinted so what's left to do stands out. */
	input.done {
		background: color-mix(in srgb, var(--accent) 16%, transparent);
		border-color: transparent;
	}

	.reps-cell {
		position: relative;
		display: block;
	}

	/* Routine reps: two boxes, reps and an optional max, sharing the column. */
	.rep-range {
		display: flex;
		align-items: center;
		gap: 0.2rem;
		min-width: 0;
	}

	.rep-range input {
		flex: 1;
		min-width: 0;
	}

	.dash {
		color: var(--muted);
	}

	/* Room under the number for the range. */
	.reps-cell.ranged input {
		padding-bottom: 0.7rem;
	}

	.target {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 3px;
		text-align: center;
		font-size: 0.68rem;
		font-weight: 600;
		color: var(--muted);
		pointer-events: none;
		font-variant-numeric: tabular-nums;
	}

	.delete-set svg {
		width: 20px;
		height: 20px;
	}

	/* Rest line between sets: a centred pill on a hairline; a transparent native
	   select on top gives the iOS picker wheel when tapped. */
	.rest {
		grid-column: 1 / -1;
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		height: 22px;
		margin: -0.2rem 0;
	}

	.rest::before {
		content: '';
		position: absolute;
		left: 52px;
		right: 52px;
		top: 50%;
		border-top: 1px dashed var(--border);
	}

	.rest-pill {
		position: relative;
		display: flex;
		align-items: center;
		gap: 0.25rem;
		padding: 0.1rem 0.55rem;
		border-radius: 999px;
		background: var(--bg);
		color: var(--accent);
		font-size: 0.78rem;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}

	.rest.warmup .rest-pill {
		color: var(--warmup);
	}

	.rest.none .rest-pill {
		color: var(--muted);
	}

	.rest-pill svg {
		width: 13px;
		height: 13px;
		stroke-width: 2.2;
	}

	.rest select {
		position: absolute;
		inset: 0;
		width: 100%;
		opacity: 0;
		font-size: 16px;
	}
</style>
