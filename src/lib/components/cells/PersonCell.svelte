<script lang="ts">
	import type { ICellProps } from '@svar-ui/svelte-grid';
	import PersonTag from '../PersonTag.svelte';

	/** Shows the person stored on the row as `<column id>Person`. */
	let { row, column }: ICellProps = $props();
</script>

<PersonTag person={row[`${column.id}Person`]} />
