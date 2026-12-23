<script lang="ts">
	import type { ICellProps } from '@svar-ui/svelte-grid';
	import StatusDot from '../StatusDot.svelte';

	let { row }: ICellProps = $props();
</script>

<StatusDot status={row.item.status} name={row.item.statusName} />
