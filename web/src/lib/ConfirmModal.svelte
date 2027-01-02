<script lang="ts">
	import Modal from './Modal.svelte';

	/** Asks before something destructive; `open` shows it. */
	let {
		title,
		confirmLabel = 'Delete',
		message = "This can't be undone.",
		onconfirm
	}: { title: string; confirmLabel?: string; message?: string; onconfirm: () => unknown } = $props();

	let modal: Modal;

	export function open() {
		modal.open();
	}
</script>

<Modal bind:this={modal} {title} {message}>
	{#snippet buttons(close)}
		<button onclick={close}>Cancel</button>
		<button
			class="destructive"
			onclick={async () => {
				close();
				await onconfirm();
			}}>{confirmLabel}</button
		>
	{/snippet}
</Modal>
