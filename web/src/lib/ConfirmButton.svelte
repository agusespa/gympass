<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import ConfirmModal from './ConfirmModal.svelte';

	/**
	 * Destructive button that asks in a modal instead of using window.confirm,
	 * which some browsers (and embedded webviews) block.
	 */
	let { label, ...confirm }: { label: string } & Omit<ComponentProps<typeof ConfirmModal>, 'title'> =
		$props();

	let modal: ConfirmModal;
</script>

<button class="danger" onclick={() => modal.open()}>{label}</button>

<ConfirmModal bind:this={modal} title={`${label}?`} {...confirm} />
