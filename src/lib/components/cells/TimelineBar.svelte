<script lang="ts">
	import type { ITaskTemplateProps } from '@svar-ui/svelte-gantt';
	import { day } from '../../format.ts';
	import type { TimelineRow } from '../../timeline.ts';

	let { data }: Pick<ITaskTemplateProps, 'data'> = $props();
	const row = $derived(data.row as TimelineRow);
	const dates = $derived(
		row.from === row.to ? day(row.to) : `${day(row.from)} to ${day(row.to)}`
	);
</script>

<!-- Projects say how they are doing in words, so that color is never the only sign. -->
{#if row.kind === 'milestone'}
	<div class="wx-text-out pace-{row.pace}">{row.name}, {day(row.to)}</div>
{:else if row.kind === 'project'}
	<div class="wx-content" title="{row.name}: {dates}">
		{data.named ? `${row.name} · ` : ''}{Math.round(row.progress * 100)}%{row.pace === 'late'
			? ' · late'
			: row.pace === 'risk'
				? ' · at risk'
				: ''}
	</div>
{:else if data.named}
	<div class="wx-text-out">{row.name}</div>
{:else}
	<div class="wx-content" title="{row.name}: {dates}">{row.pace === 'late' ? 'Late' : ''}</div>
{/if}
