<script lang="ts">
	import type { IColumnConfig } from '@svar-ui/svelte-grid';
	import type { RunsByItem } from '../filters.ts';
	import { day } from '../format.ts';
	import {
		PRIORITY_LABEL,
		STATUSES,
		type Entities,
		type Key,
		type WorkItem
	} from '../model.ts';
	import AgentCell from './cells/AgentCell.svelte';
	import PersonCell from './cells/PersonCell.svelte';
	import StatusCell from './cells/StatusCell.svelte';
	import SortableGrid from './SortableGrid.svelte';

	interface Props {
		items: WorkItem[];
		runs: RunsByItem;
		tables: {
			people: ReadonlyMap<Key, Entities['people']>;
			teams: ReadonlyMap<Key, Entities['teams']>;
			projects: ReadonlyMap<Key, Entities['projects']>;
		};
		onopen: (key: Key) => void;
	}
	let { items, runs, tables, onopen }: Props = $props();

	const date = (value: number | null) => (value ? day(value) : '');

	const columns: IColumnConfig[] = [
		{ id: 'identifier', header: 'ID', width: 90, sort: true },
		{ id: 'title', header: 'Title', flexgrow: 1, width: 220, sort: true },
		{ id: 'status', header: 'Status', width: 120, sort: true, cell: StatusCell },
		{
			id: 'priority',
			header: 'Priority',
			width: 90,
			sort: true,
			template: (value: number | null) => PRIORITY_LABEL[value ?? 0]
		},
		{ id: 'assignee', header: 'Assignee', width: 140, sort: true, cell: PersonCell },
		{ id: 'agent', header: 'Agent', width: 200, sort: true, cell: AgentCell },
		{ id: 'team', header: 'Team', width: 110, sort: true },
		{ id: 'project', header: 'Project', width: 150, sort: true },
		{ id: 'dueAt', header: 'Due', width: 80, sort: true, template: date },
		{ id: 'updatedAt', header: 'Updated', width: 90, sort: true, template: date }
	];

	const rows = $derived(
		items.map((item) => {
			const run = runs.get(item.key)?.[0];
			const person = (key: Key | null | undefined) => (key ? tables.people.get(key) : undefined);
			return {
				id: item.key,
				item,
				run,
				identifier: item.identifier,
				title: item.title,
				status: STATUSES.findIndex((status) => status.id === item.status),
				// "No priority" sorts last, as an empty value.
				priority: item.priority || null,
				assignee: person(item.assignee)?.name,
				assigneePerson: person(item.assignee),
				agent: person(item.delegate ?? run?.agent)?.name,
				team: item.team ? tables.teams.get(item.team)?.name : undefined,
				project: item.project ? tables.projects.get(item.project)?.name : undefined,
				dueAt: item.dueAt,
				updatedAt: item.updatedAt
			};
		})
	);
</script>

<SortableGrid {rows} {columns} sortBy="updatedAt" order="desc" {onopen} />
