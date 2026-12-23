<script lang="ts">
	import type { ICellProps } from '@svar-ui/svelte-grid';
	import RunBadge from '../RunBadge.svelte';

	let { row }: ICellProps = $props();
</script>

{#if row.run}
	<span title={row.agent}>{row.agent} <RunBadge status={row.run.status} /></span>
{:else}
	{row.agent ?? ''}
{/if}
