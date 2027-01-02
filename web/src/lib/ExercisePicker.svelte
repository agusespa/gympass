<script lang="ts">
	import { tick } from 'svelte';
	import { CATALOG, EQUIPMENT_LABEL } from './catalog';
	import { onDismiss } from './dismiss';
	import EquipmentIcon from './EquipmentIcon.svelte';

	/** The "Add exercise" box: tapping it lists the catalogue, narrowed by what is typed. */
	let { onpick }: { onpick: (exerciseId: string) => void } = $props();

	/** The box is in use, so the matches show. */
	let picking = $state(false);
	let query = $state('');
	const matches = $derived.by(() => {
		if (!picking) return [];
		// Every word typed has to be in the name or the equipment: "machine" lists the
		// machines, "crunch machine" just the ab crunch.
		const words = query.trim().toLowerCase().split(/\s+/);
		return CATALOG.filter((c) => {
			const text = `${c.name} ${EQUIPMENT_LABEL[c.equipment]}`.toLowerCase();
			return words.every((w) => text.includes(w));
		}).sort((a, b) => a.name.localeCompare(b.name));
	});

	let findInput: HTMLInputElement;
	// The matches open below the add box: bring it up under the top bar, so they
	// have the room down to the phone's keyboard.
	$effect(() => {
		if (picking) void tick().then(() => findInput.scrollIntoView({ block: 'start' }));
	});

	function pick(exerciseId: string) {
		picking = false;
		query = '';
		onpick(exerciseId);
	}
</script>

<div class="add-exercise" class:picking {@attach onDismiss(() => (picking = false))}>
	<svg class="plus" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
	<input
		aria-label="Find exercise"
		placeholder="Add exercise"
		autocomplete="off"
		bind:value={query}
		bind:this={findInput}
		onfocus={() => (picking = true)}
		onclick={() => (picking = true)}
		oninput={() => (picking = true)}
	/>
	{#if matches.length > 0}
		<ul aria-label="Matching exercises">
			{#each matches as c (c.id)}
				<li>
					<button onclick={() => pick(c.id)} aria-label={c.name} aria-describedby="equipment-{c.id}">
						<EquipmentIcon equipment={c.equipment} />
						<span class="match-name">{c.name}</span>
						<span class="match-equipment" id="equipment-{c.id}">{EQUIPMENT_LABEL[c.equipment]}</span>
					</button>
				</li>
			{/each}
		</ul>
	{:else if picking}
		<p>No exercise with that name.</p>
	{/if}
</div>

<style>
	.add-exercise {
		position: relative;
		margin-top: 1.25rem;
	}

	/* Room below the box, so it can scroll up under the top bar even when few exercises match. */
	.add-exercise.picking {
		min-height: calc(100dvh - env(safe-area-inset-top) - 5.5rem);
	}

	/* Inside the box at its left. */
	.plus {
		position: absolute;
		left: 0.9rem;
		top: 14px;
		width: 20px;
		height: 20px;
		color: var(--muted);
		pointer-events: none;
	}

	input {
		height: 48px;
		background: var(--surface);
		border-color: transparent;
		border-radius: 12px;
		padding: 0 1rem 0 2.6rem;
		scroll-margin-top: calc(env(safe-area-inset-top) + 5.5rem);
	}

	/* The page scrolls the list, so a phone's keyboard hides none of it for good. */
	ul {
		margin: 0.5rem 0 0;
		padding: 0.25rem;
		list-style: none;
		border-radius: 12px;
		background: var(--surface);
	}

	li button {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		width: 100%;
		padding: 0.6rem 0.75rem;
		background: transparent;
		color: var(--text);
		font-weight: 500;
		text-align: left;
	}

	.match-name {
		flex: 1;
		min-width: 0;
	}

	.match-equipment {
		flex: none;
		color: var(--muted);
		font-size: 0.85rem;
		font-weight: 400;
	}

	p {
		margin: 0.5rem 0 0;
		color: var(--muted);
		font-size: 0.9rem;
	}
</style>
