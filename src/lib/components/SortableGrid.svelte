<script lang="ts">
	import { Grid, type IApi, type IColumnConfig } from '@svar-ui/svelte-grid';

	type Row = { id: string } & Record<string, unknown>;

	interface Props {
		rows: Row[];
		columns: IColumnConfig[];
		/** Column to sort by until the user picks another. */
		sortBy: string;
		order?: 'asc' | 'desc';
		onopen: (id: string) => void;
	}
	let { rows, columns, sortBy, order = 'asc', onopen }: Props = $props();

	/**
	 * The grid forgets its sorting whenever it gets new data, which happens on every sync. So the
	 * sorting is kept here and the grid receives rows that are already in order.
	 */
	// svelte-ignore state_referenced_locally
	let sort = $state.raw({ key: sortBy, order });

	const sorted = $derived.by(() => {
		const direction = sort.order === 'asc' ? 1 : -1;
		return [...rows].sort((a, b) => {
			const x = a[sort.key];
			const y = b[sort.key];
			// Empty values go last either way.
			if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
			if (typeof x === 'string') {
				return direction * x.localeCompare(String(y), undefined, { numeric: true });
			}
			return direction * (Number(x) - Number(y));
		});
	});

	function init(api: IApi) {
		api.intercept('sort-rows', ({ key }: { key?: string | number }) => {
			if (key == null) return false;
			const flip = sort.key === key && sort.order === 'asc';
			sort = { key: String(key), order: flip ? 'desc' : 'asc' };
			return false;
		});
		api.on('select-row', ({ id }: { id: string | number }) => onopen(String(id)));
	}
</script>

<div class="grid">
	<Grid
		data={sorted}
		{columns}
		sortMarks={{ [sort.key]: { order: sort.order } }}
		sizes={{ rowHeight: 38, headerHeight: 36 }}
		{init}
	/>
</div>

<style>
	.grid {
		height: 100%;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		overflow: hidden;
		background: var(--surface);
	}
	.grid :global(.wx-row) {
		cursor: pointer;
	}
</style>
