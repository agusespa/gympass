<script lang="ts">
	import { onDismiss } from './dismiss';
	import { kg } from './format';
	import type { Progression } from './progression';
	import {
		addSet,
		applyProgression,
		linkToAbove,
		moveBlock,
		moveWithinSuperset,
		unlink,
		type Block,
		type EditedKind
	} from './repo';

	/** An exercise's ⋯ button in the editor, and the menu it opens. */
	let {
		kind,
		parentId,
		block,
		index,
		first,
		last,
		progression,
		ondelete
	}: {
		kind: EditedKind;
		parentId: string;
		/** The block the exercise is in, and its place there. */
		block: Block;
		index: number;
		/** The block is the first or last one on the screen. */
		first: boolean;
		last: boolean;
		/** What adding a step of weight would do, when there is a last time to go by. */
		progression: Progression | undefined;
		/** Delete was tapped; nothing is deleted yet. */
		ondelete: () => void;
	} = $props();

	const ex = $derived(block.items[index]);

	let open = $state(false);
	/** It opens upward: there was no room for it below the ⋯ button. */
	let up = $state(false);

	const UP_ICON = 'M12 19V5M6 11l6-6 6 6';
	const DOWN_ICON = 'M12 5v14M6 13l6 6 6-6';

	/** The menu's move items: a lone exercise moves as a block; one in a superset moves within it, or moves the whole superset. */
	const moves = $derived.by(() => {
		const moveAll = (dir: -1 | 1) => () => moveBlock(kind, parentId, ex.id, dir);
		if (!block.superset) {
			return [
				{ text: 'Move up', label: `Move ${ex.name} up`, icon: UP_ICON, disabled: first, run: moveAll(-1) },
				{ text: 'Move down', label: `Move ${ex.name} down`, icon: DOWN_ICON, disabled: last, run: moveAll(1) }
			];
		}
		const within = (dir: -1 | 1) => () => moveWithinSuperset(kind, parentId, ex.id, dir);
		return [
			{
				text: 'Up in superset',
				label: `Move ${ex.name} up in superset`,
				icon: UP_ICON,
				disabled: index === 0,
				run: within(-1)
			},
			{
				text: 'Down in superset',
				label: `Move ${ex.name} down in superset`,
				icon: DOWN_ICON,
				disabled: index === block.items.length - 1,
				run: within(1)
			},
			{
				text: 'Move superset up',
				label: 'Move superset up',
				icon: UP_ICON,
				disabled: first,
				run: moveAll(-1)
			},
			{
				text: 'Move superset down',
				label: 'Move superset down',
				icon: DOWN_ICON,
				disabled: last,
				run: moveAll(1)
			}
		];
	});

	/** Run a menu action and close the menu. */
	function pick(action: () => unknown) {
		open = false;
		void action();
	}

	/**
	 * The menu opens over its ⋯ button, growing down from it. Near the bottom of the screen
	 * it grows up instead, and if neither way fits it is scrolled into view.
	 */
	function placeMenu(menu: HTMLElement) {
		const margin = 8;
		// offsetHeight, not the bounding box: the grow-in animation starts scaled down.
		const height = menu.offsetHeight;
		const button = menu.parentElement!.getBoundingClientRect();
		if (button.top + height <= innerHeight - margin) return;
		if (button.bottom - height >= margin) up = true;
		else menu.scrollIntoView({ block: 'nearest' });
	}
</script>

<div class="ex-menu" {@attach onDismiss(() => (open = false))}>
	<button
		class="menu-button"
		aria-label="Exercise options"
		aria-haspopup="menu"
		aria-expanded={open}
		onclick={() => {
			up = false;
			open = !open;
		}}
	>
		<svg viewBox="0 0 24 24" aria-hidden="true">
			<circle cx="12" cy="5" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="12" cy="19" r="2" />
		</svg>
		<!-- Last time every set reached the top of its rep range: the menu offers more weight. -->
		{#if progression?.suggested}
			<span class="menu-badge" data-testid="progression-badge"></span>
		{/if}
	</button>
	{#if open}
		<div class="menu" class:up role="menu" aria-label="{ex.name} options" {@attach placeMenu}>
			{#if progression}
				<button
					role="menuitem"
					class:suggested={progression.suggested}
					onclick={() => pick(() => applyProgression(progression))}
				>
					<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17l6-6 4 4 8-8M15 7h6v6" /></svg>
					Add {kg(progression.step_kg)} kg
				</button>
			{/if}
			<!-- Extra sets are rare in a workout, so there it lives here instead of under the sets. -->
			{#if kind === 'workout'}
				<button role="menuitem" onclick={() => pick(() => addSet(kind, ex.id))}>
					<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
					Add set
				</button>
			{/if}
			{#each moves as m (m.text)}
				<button role="menuitem" aria-label={m.label} disabled={m.disabled} onclick={() => pick(m.run)}>
					<svg viewBox="0 0 24 24" aria-hidden="true"><path d={m.icon} /></svg>
					{m.text}
				</button>
			{/each}
			{#if index === 0 && !first}
				<button role="menuitem" onclick={() => pick(() => linkToAbove(kind, parentId, ex.id))}>
					<svg viewBox="0 0 24 24" aria-hidden="true"
						><path
							d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"
						/></svg
					>
					Superset with above
				</button>
			{/if}
			{#if block.superset}
				<button role="menuitem" onclick={() => pick(() => unlink(kind, parentId, ex.id))}>
					<svg viewBox="0 0 24 24" aria-hidden="true"
						><path d="M15 9l-6 6M9 9l6 6" /><circle cx="12" cy="12" r="9" /></svg
					>
					Remove from superset
				</button>
			{/if}
			<button role="menuitem" class="danger-item" onclick={() => pick(ondelete)}>
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></svg>
				Delete exercise
			</button>
		</div>
	{/if}
</div>

<style>
	.ex-menu {
		position: relative;
		flex: none;
	}

	/* Opens over the ⋯ button, which it hides, and grows out of its corner. */
	.menu {
		top: 0;
		right: 0;
		min-width: 220px;
		transform-origin: top right;
		animation: menu-in 0.16s cubic-bezier(0.2, 0.9, 0.3, 1.1);
	}

	.menu.up {
		top: auto;
		bottom: 0;
		transform-origin: bottom right;
	}

	@keyframes menu-in {
		from {
			opacity: 0;
			transform: scale(0.85);
		}
	}

	.menu svg {
		width: 18px;
		height: 18px;
		flex: none;
	}

	/* Delete sits apart at the bottom. */
	.menu .danger-item {
		margin-top: 4px;
		border-top: 1px solid var(--border);
		border-radius: 0 0 8px 8px;
	}

	.menu-button {
		position: relative;
		background: transparent;
		padding: 0;
		min-width: 40px;
		color: var(--text);
	}

	.menu-button[aria-expanded='true'] {
		visibility: hidden;
	}

	.menu-badge {
		position: absolute;
		top: 6px;
		right: 6px;
		width: 9px;
		height: 9px;
		border-radius: 50%;
		background: var(--accent);
	}

	.menu .suggested {
		color: var(--accent);
		font-weight: 600;
	}

	.menu-button svg {
		width: 22px;
		height: 22px;
		fill: currentColor;
		stroke: none;
	}
</style>
