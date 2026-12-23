<script lang="ts">
	import type { IColumnConfig } from '@svar-ui/svelte-grid';
	import { rangeLabel, type RunsByItem } from '../filters.ts';
	import { duration } from '../format.ts';
	import { personStats, type Period } from '../metrics.ts';
	import type { BotAccounts } from '../client/preferences.svelte.ts';
	import type { Key, Person, WorkItem } from '../model.ts';
	import BotPicker from './BotPicker.svelte';
	import PersonCell from './cells/PersonCell.svelte';
	import SortableGrid from './SortableGrid.svelte';

	interface Props {
		items: WorkItem[];
		runs: RunsByItem;
		period: Period;
		days: number;
		people: ReadonlyMap<Key, Person>;
		bots: BotAccounts;
		/** Everyone, before any account was marked as a bot. */
		accounts: Person[];
		onopen: (person: Key) => void;
	}
	let { items, runs, period, days, people, bots, accounts, onopen }: Props = $props();

	const count = (value: number) => (value ? String(value) : '–');
	const columns = $derived<IColumnConfig[]>([
		{ id: 'name', header: 'Name', flexgrow: 1, width: 220, sort: true, cell: PersonCell },
		{ id: 'open', header: 'Open', width: 80, sort: true, template: count },
		{ id: 'inProgress', header: 'In progress', width: 110, sort: true, template: count },
		{ id: 'inReview', header: 'In review', width: 100, sort: true, template: count },
		{ id: 'delegated', header: 'Handed to agents', width: 150, sort: true, template: count },
		{ id: 'done', header: `Done, ${rangeLabel(days)}`, width: 130, sort: true, template: count },
		{ id: 'timeInProgress', header: 'Time in progress', width: 150, sort: true, template: duration },
		{ id: 'runs', header: 'Agent sessions', width: 130, sort: true, template: count },
		{ id: 'runTime', header: 'Session time', width: 120, sort: true, template: duration },
		{ id: 'stuck', header: 'Stuck now', width: 100, sort: true, template: count }
	]);

	const rows = $derived(
		personStats(items, runs, period).map((stats) => ({
			...stats,
			id: stats.person,
			name: people.get(stats.person)?.name ?? 'Unknown',
			namePeople: [people.get(stats.person)].filter((person) => person !== undefined)
		}))
	);
</script>

<div class="people">
	<BotPicker {bots} people={accounts} />
	<div class="table"><SortableGrid {rows} {columns} sortBy="open" order="desc" {onopen} /></div>
	<p>
		Delegated items count for the agent that works on them, and items with several assignees for each
		of them. Time in progress is elapsed time in an "In
		progress" status, added up over items, so it includes nights and parallel work. It is not hours
		worked.
	</p>
</div>

<style>
	.people {
		display: flex;
		flex-direction: column;
		gap: 10px;
		height: 100%;
	}
	.table {
		flex: 1;
		min-height: 200px;
	}
	p {
		max-width: 80ch;
		color: var(--text-2);
		font-size: 13px;
	}
</style>
