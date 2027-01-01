<script lang="ts">
	import { setTag, supersetColors } from './blocks';
	import EquipmentIcon from './EquipmentIcon.svelte';
	import { setLabel } from './format';
	import { toBlocks, type ExerciseView } from './repo';

	/** A finished workout as it was done, to read: only the sets checked off, and nothing to tap. */
	let { exercises }: { exercises: ExerciseView[] } = $props();

	const blocks = $derived(
		toBlocks(
			exercises.map((e) => ({ ...e, sets: e.sets.filter((s) => s.done) })).filter((e) => e.sets.length > 0)
		)
	);
	const colors = $derived(supersetColors(blocks));
</script>

{#each blocks as block, bi (block.items[0].id)}
	<div class="card" class:superset={block.superset} style:--ss={colors[bi]}>
		{#if block.superset}
			<span class="badge">Superset</span>
		{/if}
		{#each block.items as ex (ex.id)}
			<section aria-label={ex.name}>
				<header>
					{#if ex.equipment}
						<span class="equipment"><EquipmentIcon equipment={ex.equipment} /></span>
					{/if}
					<h2>{ex.name}</h2>
				</header>
				<ul aria-label="Sets">
					{#each ex.sets as set, si (set.id)}
						<li>
							<span class="tag" class:warmup={set.warmup} aria-label={set.warmup ? 'Warm-up' : undefined}
								>{setTag(ex.sets, si)}</span
							>
							<span>{setLabel(set, ex.timed)}</span>
						</li>
					{/each}
				</ul>
			</section>
		{/each}
	</div>
{:else}
	<p class="muted empty">No sets were checked off.</p>
{/each}

<style>
	.card.superset {
		border-left: 3px solid var(--ss);
	}

	.badge {
		display: block;
		margin-bottom: 0.4rem;
		color: var(--ss);
		font-weight: 700;
		font-size: 0.8rem;
		text-transform: uppercase;
		letter-spacing: 0.04em;
	}

	section + section {
		margin-top: 0.9rem;
		padding-top: 0.9rem;
		border-top: 1px solid var(--border);
	}

	header {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.equipment {
		display: flex;
		flex: none;
		color: var(--muted);
	}

	h2 {
		min-width: 0;
		font-weight: 600;
	}

	ul {
		list-style: none;
		margin: 0.5rem 0 0;
		padding: 0;
	}

	li {
		display: flex;
		gap: 0.5rem;
		padding: 0.2rem 0;
		font-variant-numeric: tabular-nums;
	}

	/* As wide as the equipment icon, so the sets line up under the name. */
	.tag {
		width: 22px;
		flex: none;
		text-align: center;
		color: var(--muted);
		font-weight: 600;
	}

	.tag.warmup {
		color: var(--warmup);
	}

	.empty {
		text-align: center;
		margin: 1.5rem 0;
	}
</style>
