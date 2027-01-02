<script lang="ts">
	import { beforeNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import { onDestroy, onMount } from 'svelte';
	import ConfirmButton from '#lib/ConfirmButton.svelte';
	import ExerciseEditor from '#lib/ExerciseEditor.svelte';
	import Modal from '#lib/Modal.svelte';
	import NameInput from '#lib/NameInput.svelte';
	import RoutineIcon from '#lib/RoutineIcon.svelte';
	import { SPLITS, type Split } from '#lib/splits.ts';
	import TopBar from '#lib/TopBar.svelte';
	import { live } from '#lib/live.svelte.ts';
	import {
		clearDraft,
		deleteRoutine,
		draftContent,
		getDraft,
		loadExercises,
		openDraft,
		saveDraft,
		updateDraft,
		type ExerciseView
	} from '#lib/repo.ts';
	import type { Routine } from '#lib/db.ts';

	/** /routines/new edits a routine that does not exist until it is saved. */
	const isNew = page.params.id === 'new';

	let id = $state('');
	let missing = $state(false);
	/** The draft's content as it was opened, to tell whether there is anything to save. */
	let opened = '';
	const routine = live({
		key: () => id,
		query: async (id) => (id ? getDraft(id) : undefined),
		initial: undefined as Routine | undefined
	});
	const exercises = live({
		key: () => id,
		query: async (id) => (id ? loadExercises('draft', id) : []),
		initial: [] as ExerciseView[]
	});

	onMount(async () => {
		const draft = await openDraft(isNew ? undefined : page.params.id);
		if (!draft) {
			missing = true;
			return;
		}
		opened = await draftContent(draft);
		id = draft;
	});
	onDestroy(() => {
		if (id) void clearDraft(id);
	});

	/** Something in the editor was tapped or changed, so the draft may differ from the routine. */
	let touched = false;
	function watch(node: HTMLElement) {
		const touch = () => (touched = true);
		node.addEventListener('click', touch);
		node.addEventListener('change', touch);
	}

	/** Fields save when they lose focus, which going back or tapping Save need not cause. */
	function commitField() {
		if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
	}

	/** Leaving is settled: the edits are saved, discarded or absent. */
	let leaving = false;
	let leaveModal: Modal;
	/** Carries on with the navigation that was held back to ask about the edits. */
	let leave = () => {};

	beforeNavigate((nav) => {
		if (leaving || !id) return;
		commitField();
		if (!touched) return;
		// Whether anything changed takes a database read, so hold the navigation until it is known.
		nav.cancel();
		// Closing or reloading the page: the browser asks by itself.
		if (nav.willUnload) return;
		const { type, to } = nav;
		const delta = type === 'popstate' ? nav.delta : undefined;
		leave = () => {
			leaving = true;
			if (delta) history.go(delta);
			else if (to) void goto(to.url);
		};
		// A cancelled back is undone by going forward again; let that land first.
		const settled = delta
			? new Promise((resolve) => addEventListener('popstate', resolve, { once: true }))
			: Promise.resolve();
		void settled.then(async () => {
			if ((await draftContent(id)) === opened) leave();
			else leaveModal.open();
		});
	});

	async function save() {
		commitField();
		await saveDraft(id);
		leaving = true;
		// Replaced, so going back from the start screen does not reopen the editor.
		await goto('/', { replaceState: true });
	}

	async function remove() {
		await deleteRoutine(id);
		leaving = true;
		await goto('/', { replaceState: true });
	}
</script>

{#if routine.current}
	<TopBar title={isNew ? 'New routine' : 'Edit routine'} fallback="/" />
	<div {@attach watch}>
		<div class="page-details">
			<NameInput
				label="Routine name"
				value={routine.current.name}
				onsave={(name) => updateDraft(id, { name })}
			/>
		</div>

		<!-- The split picks the routine's icon; a custom one is named here too. -->
		<section class="split">
			<span class="tile"><RoutineIcon split={routine.current.split} /></span>
			<label class="field">
				<span class="field-label">Split</span>
				<select
					aria-label="Split"
					value={routine.current.split}
					onchange={(e) => {
						const split = e.currentTarget.value as Split | '';
						updateDraft(id, { split, split_name: split === 'custom' ? routine.current!.split_name : '' });
					}}
				>
					<option value="">None</option>
					{#each SPLITS as s (s.id)}
						<option value={s.id}>{s.label}</option>
					{/each}
				</select>
			</label>
			{#if routine.current.split === 'custom'}
				<input
					class="custom-name"
					aria-label="Split name"
					placeholder="Split name, e.g. Arms"
					value={routine.current.split_name}
					onchange={(e) => updateDraft(id, { split_name: e.currentTarget.value.trim() })}
				/>
			{/if}
		</section>

		<!-- fresh, not loaded: until the draft is open the list is an empty one. -->
		{#if exercises.fresh}
			<ExerciseEditor kind="draft" parentId={id} exercises={exercises.current} />
		{/if}
	</div>

	<div class="row page-actions">
		{#if !isNew}
			<ConfirmButton label="Delete routine" onconfirm={remove} />
		{/if}
		<span class="spacer"></span>
		<button class="primary" onclick={save}>Save</button>
	</div>
{:else if missing}
	<p class="muted">Routine not found. <a href="/">Back to routines</a></p>
{/if}

<!-- Tapping outside it stays in the editor. -->
<Modal bind:this={leaveModal} title="Save changes?" message="You have unsaved changes to this routine.">
	{#snippet buttons(close)}
		<button
			class="destructive"
			onclick={() => {
				close();
				leave();
			}}>Discard</button
		>
		<button
			class="primary"
			onclick={async () => {
				close();
				await saveDraft(id);
				leave();
			}}>Save</button
		>
	{/snippet}
</Modal>

<style>
	.split {
		display: grid;
		grid-template-columns: auto 1fr;
		align-items: center;
		gap: 0.6rem 0.75rem;
		margin: 0.9rem 0 1rem;
		padding: 0.6rem 0.75rem;
		border-radius: 14px;
		background: var(--surface);
	}

	.tile {
		width: 44px;
		height: 44px;
		padding: 5px;
		border-radius: 12px;
		background: color-mix(in srgb, var(--accent) 15%, transparent);
		color: var(--accent);
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
		min-width: 0;
	}

	.field-label {
		font-size: 0.75rem;
		font-weight: 600;
		color: var(--muted);
	}

	/* Reads as a value with a chevron, not a form box. */
	select {
		appearance: none;
		width: 100%;
		min-height: 28px;
		padding: 0 1.4rem 0 0;
		border: none;
		background: transparent
			url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M7 10l5 5 5-5'/%3E%3C/svg%3E")
			right center / 18px no-repeat;
		font-size: 1.05rem;
		font-weight: 600;
	}

	.custom-name {
		grid-column: 1 / -1;
	}
</style>
