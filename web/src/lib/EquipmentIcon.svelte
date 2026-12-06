<script lang="ts">
	import type { Equipment } from './catalog';

	let { equipment }: { equipment: Equipment } = $props();
</script>

<svg viewBox="0 0 24 24" aria-hidden="true">
	{#if equipment === 'barbell'}
		<!-- A long bar with a big and a small plate at each end. -->
		<path d="M1 12h1.5M7.5 12h9M21.5 12h1.5" />
		<rect x="2.5" y="8.5" width="2" height="7" rx=".75" />
		<rect x="5" y="5" width="2.5" height="14" rx="1" />
		<rect x="16.5" y="5" width="2.5" height="14" rx="1" />
		<rect x="19.5" y="8.5" width="2" height="7" rx=".75" />
	{:else if equipment === 'dumbbell'}
		<!-- Tilted, so it is not mistaken for a short barbell. -->
		<g transform="rotate(-45 12 12)">
			<path d="M9 12h6" />
			<rect x="2.5" y="8.5" width="3" height="7" rx="1" />
			<rect x="5.5" y="6.5" width="3.5" height="11" rx="1.25" />
			<rect x="15" y="6.5" width="3.5" height="11" rx="1.25" />
			<rect x="18.5" y="8.5" width="3" height="7" rx="1" />
		</g>
	{:else if equipment === 'machine'}
		<!-- A weight stack between its guide rails, hanging from the cable. -->
		<path d="M5 21V3h14v18M12 3v4.5" />
		<rect x="8" y="7.5" width="8" height="3.5" rx="1" />
		<rect x="8" y="12.5" width="8" height="3.5" rx="1" />
		<rect x="8" y="17.5" width="8" height="3.5" rx="1" />
	{:else if equipment === 'plate'}
		<!-- A plate with its centre hole and grip slots. -->
		<circle cx="12" cy="12" r="9.25" />
		<circle cx="12" cy="12" r="2" />
		<path d="M9.25 6.75a6 6 0 0 1 5.5 0M14.75 17.25a6 6 0 0 1-5.5 0" />
	{:else if equipment === 'cable'}
		<!-- A mounted pulley with the cable running down to a handle. -->
		<path d="M8.5 2.5h7M12 2.5v1" />
		<circle cx="12" cy="6.5" r="3" />
		<path d="M15 6.5v8.5M15 15l-3.25 5.5h6.5z" />
	{:else if equipment === 'kettlebell'}
		<path d="M8 20.5a6.5 6.5 0 1 1 8 0z" />
		<path d="M8.6 9.9V7.5a3.4 3.4 0 0 1 6.8 0v2.4" />
	{:else if equipment === 'smith'}
		<!-- A barbell running in two upright guide rails. -->
		<path d="M7.5 2.5v19M16.5 2.5v19M5.5 21.5h4M14.5 21.5h4M4.5 10h15" />
		<rect x="2" y="6.5" width="2.5" height="7" rx="1" />
		<rect x="19.5" y="6.5" width="2.5" height="7" rx="1" />
	{:else}
		<circle cx="12" cy="4" r="2" />
		<path d="M12 8v7M6.5 12 12 8.5l5.5 3.5M9 21.5l3-6.5 3 6.5" />
	{/if}
</svg>

<style>
	svg {
		width: 22px;
		height: 22px;
		flex: none;
		stroke-width: 1.75;
	}
</style>
