<script lang="ts">
	import type { ICellProps } from '@svar-ui/svelte-grid';
	import PullBadge from '../PullBadge.svelte';

	let { row }: ICellProps = $props();
</script>

{#if row.pullRequest}<PullBadge pull={row.pullRequest} />{/if}
