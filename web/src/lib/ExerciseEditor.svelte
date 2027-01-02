<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { flip } from 'svelte/animate';
	import { fade, slide, type SlideParams } from 'svelte/transition';
	import { setTag, supersetColors } from './blocks';
	import ConfirmModal from './ConfirmModal.svelte';
	import EquipmentIcon from './EquipmentIcon.svelte';
	import ExerciseMenu from './ExerciseMenu.svelte';
	import ExercisePicker from './ExercisePicker.svelte';
	import { plural } from './format';
	import { live } from './live.svelte';
	import { motion } from './motion';
	import type { Progression } from './progression';
	import {
		addExercise,
		addSet,
		allSetsDone,
		deleteExercise,
		loadProgressions,
		toBlocks,
		type EditedKind,
		type ExerciseView
	} from './repo';
	import SetRow from './SetRow.svelte';

	let {
		kind,
		parentId,
		exercises,
		collapseDone = false
	}: {
		kind: EditedKind;
		/** The workout or draft the exercises are in. */
		parentId: string;
		exercises: ExerciseView[];
		/** Fold an exercise down to its name once every set is checked off (a running workout). */
		collapseDone?: boolean;
	} = $props();

	/** What adding a step of weight would do, by exercise entry id; only a running workout has any. */
	const progressions = live({
		key: () => [kind, parentId] as const,
		query: async ([k, id]): Promise<Record<string, Progression>> =>
			k === 'workout' ? loadProgressions(id) : {},
		initial: {} as Record<string, Progression>,
		name: ([k, id]) => (k === 'workout' ? `progressions:${id}` : undefined)
	});

	const blocks = $derived(toBlocks(exercises));

	const colors = $derived(supersetColors(blocks));

	/** Finished exercises the user opened again. */
	let expanded = $state<Record<string, boolean>>({});

	// Folding an exercise slides its sets away instead of cutting them.
	const foldMs = motion(250);

	// Sets and exercises slide in and out as they are added and deleted, but not while the
	// screen opens: then everything just appears.
	let settled = false;
	onMount(() => void tick().then(() => (settled = true)));
	const rowMs = () => (settled ? motion(220) : 0);
	/** Slides a deleted row away. While it goes it is only a picture: it can't be tapped or read out. */
	function slideOut(node: HTMLElement, params: SlideParams) {
		node.inert = true;
		node.setAttribute('aria-hidden', 'true');
		return slide(node, params);
	}

	function allDone(ex: ExerciseView): boolean {
		return collapseDone && allSetsDone(ex);
	}
	/** Exercise waiting for its delete to be confirmed. */
	let deleting = '';
	let deleteModal: ConfirmModal;

	/** Workout sets are checked off as they are performed; only checked sets count. */
	const checkable = $derived(kind === 'workout');
</script>

{#each blocks as block, bi (block.items[0].id)}
	<div
		class:superset={block.superset}
		class="block"
		style:--ss={colors[bi]}
		in:slide={{ duration: rowMs() }}
		out:slideOut={{ duration: rowMs() }}
		animate:flip={{ duration: rowMs() }}
	>
		{#if block.superset}
			<span class="superset-badge">Superset</span>
		{/if}

		{#each block.items as ex, ei (ex.id)}
			{@const finished = allDone(ex)}
			{@const collapsed = finished && !expanded[ex.id]}
			<section
				aria-label={ex.name}
				class:collapsed
				in:slide={{ duration: rowMs() }}
				out:slideOut={{ duration: rowMs() }}
				animate:flip={{ duration: rowMs() }}
			>
				<header>
					{#if ex.equipment}
						<span class="row muted"><EquipmentIcon equipment={ex.equipment} /></span>
					{/if}
					{#if finished}
						<!-- Every set is checked off: the name folds the sets away and opens them again. -->
						<h2>
							<button
								class="fold"
								aria-expanded={!collapsed}
								onclick={() => (expanded[ex.id] = !expanded[ex.id])}
							>
								<span class="fold-name">{ex.name}</span>
								{#if collapsed}
									<span class="fold-summary" transition:fade={{ duration: foldMs }}>
										<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
										{ex.sets.length}
										{plural(ex.sets.length, 'set')}
									</span>
								{/if}
								<svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
							</button>
						</h2>
					{:else}
						<h2>{ex.name}</h2>
					{/if}
					<ExerciseMenu
						{kind}
						{parentId}
						{block}
						index={ei}
						first={bi === 0}
						last={bi === blocks.length - 1}
						progression={progressions.current[ex.id]}
						ondelete={() => {
							deleting = ex.id;
							deleteModal.open();
						}}
					/>
				</header>

				{#if !collapsed}
					<!-- A routine plans sets without weights: a workout takes them from the last session. -->
					<div class="fold-body" transition:slide={{ duration: foldMs }}>
						<div class="sets" class:plan={!checkable}>
							<span class="th">Set</span>
							{#if checkable}
								<span class="th">
									<svg class="kg-icon" viewBox="0 0 24 24" aria-hidden="true">
										<path d="M2 12h20M6 8v8M18 8v8M9 9.5v5M15 9.5v5" />
									</svg>
									kg
								</span>
							{/if}
							<span class="th">{ex.timed ? 'Time' : 'Reps'}</span>
							<span class="th"></span>

							{#each ex.sets as set, si (set.id)}
								<div class="set-row" in:slide={{ duration: rowMs() }} out:slideOut={{ duration: rowMs() }}>
									<!-- In a superset you only rest after the last exercise of the round; nothing follows the last set. -->
									<SetRow
										{kind}
										{set}
										number={si + 1}
										tag={setTag(ex.sets, si)}
										timed={ex.timed}
										resting={si < ex.sets.length - 1 && (!block.superset || ei === block.items.length - 1)}
									/>
								</div>
							{/each}
						</div>
					</div>
				{/if}

				{#if !checkable}
					<button class="add-set" onclick={() => addSet(kind, ex.id)}>
						<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
						Add set
					</button>
				{/if}
			</section>
		{/each}
	</div>
{/each}

<ExercisePicker onpick={(exerciseId) => addExercise(kind, parentId, exerciseId)} />

<!-- One confirm for every exercise; the menu that asked has closed by the time it shows. -->
<ConfirmModal
	bind:this={deleteModal}
	title="Delete exercise?"
	message={checkable ? undefined : 'It is gone once you save the routine.'}
	onconfirm={() => deleteExercise(kind, parentId, deleting)}
/>

<style>
	section {
		padding: 1.25rem 0 1.5rem;
		border-bottom: 1px solid var(--border);
		transition: padding-bottom 0.25s;
	}

	/* The gap under the header lives inside the sliding part, so it folds away with the sets. */
	.fold-body {
		padding-top: 0.75rem;
	}

	.block.superset {
		border-left: 3px solid var(--ss);
		padding-left: 0.75rem;
		margin-top: 0.75rem;
	}

	.superset-badge {
		padding-top: 0.25rem;
	}

	header {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	h2 {
		flex: 1;
		min-width: 0;
		color: var(--accent);
		font-size: 1.3rem;
		font-weight: 600;
	}

	/* A finished exercise's name: tapping it shows or hides the sets. */
	.fold {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		width: 100%;
		min-height: 0;
		padding: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		text-align: left;
	}

	.fold-name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.fold-summary {
		display: flex;
		align-items: center;
		gap: 0.2rem;
		flex: none;
		color: var(--muted);
		font-size: 0.9rem;
		font-weight: 500;
	}

	.fold-summary svg {
		width: 16px;
		height: 16px;
		stroke: var(--accent);
		stroke-width: 3;
	}

	.fold .chevron {
		width: 20px;
		height: 20px;
		flex: none;
		margin-left: auto;
		color: var(--muted);
		transition: transform 0.2s;
	}

	.fold[aria-expanded='true'] .chevron {
		transform: rotate(180deg);
	}

	/* Folded, the header sits in the middle: as much room below it as above. */
	section.collapsed {
		padding-bottom: 1.25rem;
	}

	/* Set table as a grid: Set | kg | Reps | check, or in a routine Set | Reps | delete */
	.sets {
		display: grid;
		grid-template-columns: 44px 1fr 1fr 44px;
		align-items: center;
		column-gap: 0.6rem;
	}

	/* One set across the columns. The gap above it is padding, so it folds away with the row. */
	.set-row {
		grid-column: 1 / -1;
		display: grid;
		grid-template-columns: subgrid;
		align-items: center;
		gap: 0.6rem;
		padding-top: 0.6rem;
	}

	.sets.plan {
		grid-template-columns: 44px 1fr 44px;
	}

	.th {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.3rem;
		font-size: 0.8rem;
		font-weight: 500;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--muted);
	}

	.kg-icon {
		width: 16px;
		height: 16px;
		stroke-width: 2.5;
	}

	.add-set {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.4rem;
		width: 100%;
		min-height: 48px;
		margin-top: 1rem;
		background: var(--surface);
		border-radius: 12px;
		font-size: 1.05rem;
		font-weight: 500;
	}

	.add-set svg {
		width: 20px;
		height: 20px;
	}
</style>
