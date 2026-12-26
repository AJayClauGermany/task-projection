<script lang="ts">
	import type { IColumnConfig } from '@svar-ui/svelte-grid';
	import type { RunsByItem } from '../filters.ts';
	import { day } from '../format.ts';
	import { mainPull } from '../pulls.ts';
	import {
		PRIORITY_LABEL,
		PULL_STATES,
		STATUSES,
		type Key,
		type Tables,
		type WorkItem
	} from '../model.ts';
	import AgentCell from './cells/AgentCell.svelte';
	import PersonCell from './cells/PersonCell.svelte';
	import PullCell from './cells/PullCell.svelte';
	import StatusCell from './cells/StatusCell.svelte';
	import SortableGrid from './SortableGrid.svelte';

	interface Props {
		items: WorkItem[];
		runs: RunsByItem;
		tables: Tables;
		onopen: (key: Key) => void;
	}
	let { items, runs, tables, onopen }: Props = $props();

	const PULL_ORDER = Object.keys(PULL_STATES);
	/** Undefined sorts last. */
	const names = (entries: { name: string }[]) =>
		entries.map(({ name }) => name).join(', ') || undefined;
	const date = (value: number | null) => (value ? day(value) : '');

	/** ENG-123 is short, but repository#123 is not. */
	const idWidth = $derived(
		Math.min(200, Math.max(90, 30 + 7 * Math.max(0, ...items.map((i) => i.identifier.length))))
	);
	const columns = $derived<IColumnConfig[]>([
		{ id: 'identifier', header: 'ID', width: idWidth, sort: true },
		{ id: 'title', header: 'Title', flexgrow: 1, width: 220, sort: true },
		{ id: 'status', header: 'Status', width: 160, sort: true, cell: StatusCell },
		{
			id: 'priority',
			header: 'Priority',
			width: 90,
			sort: true,
			template: (value: number | null) => PRIORITY_LABEL[value ?? 0]
		},
		{ id: 'assignee', header: 'Assignee', width: 140, sort: true, cell: PersonCell },
		{ id: 'agent', header: 'Agent', width: 200, sort: true, cell: AgentCell },
		{ id: 'pull', header: 'Pull request', width: 160, sort: true, cell: PullCell },
		{ id: 'team', header: 'Team', width: 110, sort: true },
		{ id: 'project', header: 'Project', width: 150, sort: true },
		{ id: 'dueAt', header: 'Due', width: 80, sort: true, template: date },
		{ id: 'updatedAt', header: 'Updated', width: 90, sort: true, template: date }
	]);

	const rows = $derived(
		items.map((item) => {
			const run = runs.get(item.key)?.[0];
			const people = (keys: Key[]) => keys.flatMap((key) => tables.people.get(key) ?? []);
			const assignees = people(item.assignees);
			const pullRequest = mainPull(item.pullRequests);
			return {
				id: item.key,
				item,
				run,
				identifier: item.identifier,
				title: item.title,
				status: STATUSES.findIndex((status) => status.id === item.status),
				// "No priority" sorts last, as an empty value.
				priority: item.priority || null,
				assignee: names(assignees),
				assigneePeople: assignees,
				agent: names(people(item.delegates.length ? item.delegates : run ? [run.agent] : [])),
				pull: pullRequest && PULL_ORDER.indexOf(pullRequest.state ?? 'open'),
				pullRequest,
				team: item.team ? tables.teams.get(item.team)?.name : undefined,
				project: names(item.projects.flatMap((key) => tables.projects.get(key) ?? [])),
				dueAt: item.dueAt,
				updatedAt: item.updatedAt
			};
		})
	);
</script>

<SortableGrid {rows} {columns} sortBy="updatedAt" order="desc" {onopen} />
