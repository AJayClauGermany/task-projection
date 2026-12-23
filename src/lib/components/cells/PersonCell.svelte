<script lang="ts">
	import type { ICellProps } from '@svar-ui/svelte-grid';
	import PersonTag from '../PersonTag.svelte';

	/** Shows the people stored on the row as `<column id>People`. */
	let { row, column }: ICellProps = $props();
</script>

<PersonTag people={row[`${column.id}People`]} />
