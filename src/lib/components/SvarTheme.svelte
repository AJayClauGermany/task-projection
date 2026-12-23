<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Willow as GridWillow, WillowDark as GridWillowDark } from '@svar-ui/svelte-grid';
	import { Willow as GanttWillow, WillowDark as GanttWillowDark } from '@svar-ui/svelte-gantt';
	import { Willow, WillowDark } from '@svar-ui/svelte-kanban';

	let { dark, children }: { dark: boolean; children: Snippet } = $props();
	const Outer = $derived(dark ? WillowDark : Willow);
	const Grid = $derived(dark ? GridWillowDark : GridWillow);
	const Gantt = $derived(dark ? GanttWillowDark : GanttWillow);
</script>

<!-- Each SVAR widget ships its own theme variables; those of the others are only needed for their CSS. -->
<Grid fonts={false} />
<Gantt fonts={false} />
<Outer>{@render children()}</Outer>

<style>
	/*
	 * Point SVAR at our tokens, so both agree on surfaces and text. This has to sit on SVAR's own
	 * element: its other variables are computed there from these.
	 */
	:global(.wx-theme.wx-theme) {
		--wx-color-primary: var(--accent);
		--wx-color-font: var(--text);
		--wx-color-font-alt: var(--text-2);
		--wx-background: var(--surface);
		--wx-background-alt: var(--raised);
		--wx-border-color: var(--line);
		--wx-border: 1px solid var(--line);
		--wx-input-border: 1px solid var(--line);
		--wx-input-background: var(--surface);
		--wx-input-font-color: var(--text);
		--wx-input-placeholder-color: var(--text-2);
		--wx-modal-background: var(--surface);
		--wx-table-header-background: var(--raised);
		--wx-table-border: 1px solid var(--line);
		--wx-table-header-border: 1px solid var(--line);
		--wx-table-header-cell-border: none;
		--wx-table-cell-border: 1px solid var(--line);
		--wx-table-select-background: var(--raised);
		--wx-gantt-border: 1px solid var(--line);
		--wx-gantt-border-color: var(--line);
		--wx-gantt-select-color: var(--raised);
		--wx-timescale-border: 1px solid var(--line);
		--wx-kanban-bg: transparent;
		--wx-kanban-column-bg: var(--raised);
		--wx-kanban-card-bg: var(--surface);
		--wx-kanban-border-color: var(--line);
	}
</style>
