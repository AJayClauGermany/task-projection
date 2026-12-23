<script lang="ts">
	import type { ICellProps } from '@svar-ui/svelte-gantt';
	import type { TimelineRow } from '../../timeline.ts';
	import PersonTag from '../PersonTag.svelte';

	/** Who does an item, or how much work is in a project or milestone. */
	let { row: task }: Pick<ICellProps, 'row'> = $props();
	const row = $derived(task.row as TimelineRow);
</script>

{#if row.kind === 'item'}
	<PersonTag people={task.people} />
{:else}
	<span>{row.open} open{row.withAgent ? `, ${row.withAgent} with agents` : ''}</span>
{/if}
