<script lang="ts">
	import { Segmented } from '@svar-ui/svelte-core';
	import { Gantt, type IApi, type IColumnConfig, type ITask } from '@svar-ui/svelte-gantt';
	import { MediaQuery } from 'svelte/reactivity';
	import type { RunsByItem } from '../filters.ts';
	import { day } from '../format.ts';
	import type { Key, Tables, WorkItem } from '../model.ts';
	import { buildTimeline, type Pace, type TimelineRow, type Undated } from '../timeline.ts';
	import TimelineBar from './cells/TimelineBar.svelte';
	import TimelineCell from './cells/TimelineCell.svelte';

	interface Props {
		items: WorkItem[];
		runs: RunsByItem;
		tables: Tables;
		now: number;
		onopen: (item: Key) => void;
		/** Shows the items of something that has no place on the timeline. */
		onlist: (group: Undated) => void;
	}
	let { items, runs, tables, now, onopen, onlist }: Props = $props();

	const DAY = 24 * 60 * 60 * 1000;
	const ZOOM = {
		year: {
			label: 'Year',
			cellWidth: 60,
			unit: DAY * 31,
			scales: [
				{ unit: 'year', step: 1, format: '%Y' },
				{ unit: 'month', step: 1, format: '%M' }
			]
		},
		months: {
			label: 'Months',
			cellWidth: 70,
			unit: DAY * 7,
			scales: [
				{ unit: 'month', step: 1, format: '%F %Y' },
				{ unit: 'week', step: 1, format: (date: Date) => day(date.getTime()) }
			]
		},
		weeks: {
			label: 'Weeks',
			cellWidth: 36,
			unit: DAY,
			scales: [
				{ unit: 'month', step: 1, format: '%F %Y' },
				{ unit: 'day', step: 1, format: '%j' }
			]
		}
	};
	type Zoom = keyof typeof ZOOM;

	const PACES: Pace[] = ['planned', 'active', 'risk', 'late', 'done'];
	const taskTypes = [
		{ id: 'milestone', label: '' },
		...PACES.flatMap((pace) => [
			{ id: pace, label: '' },
			{ id: `project-${pace}`, label: '' }
		])
	];
	const columns: IColumnConfig[] = [
		{ id: 'text', header: 'Project, milestone, item', flexgrow: 1, width: 260, sort: false },
		{ id: 'work', header: 'Work', width: 190, sort: false, cell: TimelineCell }
	];

	/** There, the chart shows either the names or the bars, so the bars need to carry the names. */
	const narrow = new MediaQuery('max-width: 700px');
	let zoom = $state<Zoom>('months');
	/** Not reactive: the chart knows it already, and only forgets it when it gets new data. */
	const opened = new Set<string>();

	const timeline = $derived(buildTimeline(items, tables, runs, now));
	const parents = $derived(new Set(timeline.rows.map((row) => row.parent)));
	const tasks = $derived(timeline.rows.map(toTask));

	function toTask(row: TimelineRow): ITask {
		const item = row.item && tables.items.get(row.item);
		return {
			id: row.id,
			parent: row.parent ?? 0,
			text: row.name,
			start: new Date(row.from),
			// The chart cannot draw a bar without a length.
			end: new Date(Math.max(row.to, row.from + DAY / 2)),
			progress: row.kind === 'milestone' ? 0 : Math.round(row.progress * 100),
			type:
				row.kind === 'milestone'
					? 'milestone'
					: row.kind === 'project'
						? `project-${row.pace}`
						: row.pace,
			open: parents.has(row.id) && opened.has(row.id),
			row,
			named: narrow.current,
			people: item
				? (item.delegates.length ? item.delegates : item.assignees).flatMap(
						(key) => tables.people.get(key) ?? []
					)
				: []
		};
	}

	const highlightTime = $derived.by(() => {
		const { unit } = ZOOM[zoom];
		return (date: Date) => {
			const passed = now - date.getTime();
			return passed >= 0 && passed < unit ? 'today' : '';
		};
	});

	let api: IApi | undefined;
	function init(chart: IApi) {
		api = chart;
		chart.on('open-task', ({ id, mode }) => {
			if (mode) opened.add(String(id));
			else opened.delete(String(id));
		});
		chart.on('select-task', ({ id }) => {
			const row: TimelineRow | undefined = chart.getTask(id)?.row;
			if (row?.item) onopen(row.item);
			else if (row && parents.has(row.id)) {
				chart.exec('open-task', { id, mode: !opened.has(row.id) });
			}
		});
		setTimeout(showToday);
	}

	/** With some of the past left in view. */
	function showToday() {
		api?.exec('scroll-chart', { date: new Date(now - ZOOM[zoom].unit * 4) });
	}
</script>

<div class="timeline">
	<div class="bar">
		<Segmented
			options={Object.entries(ZOOM).map(([id, { label }]) => ({ id, label }))}
			value={zoom}
			onchange={({ value }) => {
				zoom = value as Zoom;
				setTimeout(showToday);
			}}
		/>
		<button class="today" onclick={showToday}>Today</button>
		<ul class="legend" aria-label="Colors">
			<li class="active">On plan</li>
			<li class="risk">At risk</li>
			<li class="late">Late</li>
			<li class="done">Done</li>
			<li class="planned">Not started</li>
		</ul>
	</div>

	{#if tasks.length}
		<div class="chart">
			<Gantt
				{tasks}
				{columns}
				{taskTypes}
				{init}
				{highlightTime}
				readonly
				scales={ZOOM[zoom].scales}
				cellWidth={ZOOM[zoom].cellWidth}
				cellHeight={36}
				gridWidth={450}
				taskTemplate={TimelineBar}
			/>
		</div>
		<p>
			Select a project or milestone to see what is in it. The darker part of a bar and the percentage
			show how much is done. Items that have neither been started nor have a due date are only counted.
		</p>
	{:else}
		<p>
			Nothing here has a date yet. Projects, milestones and items appear once they have one, and items
			also once someone starts them.
		</p>
	{/if}

	{#if timeline.undated.length}
		<div class="undated">
			<h2>Without any dates</h2>
			{#each timeline.undated as group (group.key)}
				<button onclick={() => onlist(group)}>{group.name} <span>{group.open} open</span></button>
			{/each}
		</div>
	{/if}
</div>

<style>
	.timeline {
		height: 100%;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.bar,
	.undated,
	.legend {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 8px;
	}
	.today,
	.undated button {
		padding: 4px 12px;
		border: 1px solid var(--line);
		border-radius: 999px;
		background: var(--surface);
		color: inherit;
		font: inherit;
		font-size: 13px;
		cursor: pointer;
	}
	.legend {
		gap: 14px;
		margin: 0 0 0 auto;
		padding: 0;
		list-style: none;
		color: var(--text-2);
		font-size: 13px;
	}
	.legend li::before {
		content: '';
		display: inline-block;
		width: 10px;
		height: 10px;
		margin-right: 6px;
		border-radius: 3px;
		background: var(--pace);
	}
	.chart {
		flex: 1;
		min-height: 220px;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		overflow: hidden;
		background: var(--surface);
	}
	p,
	.undated span {
		color: var(--text-2);
		font-size: 13px;
	}
	h2 {
		font-size: 14px;
	}

	/* Late and at risk stand out; what is on plan stays calm. */
	.legend .planned,
	.timeline :global(.wx-bar.planned),
	.timeline :global(.wx-bar.project-planned) {
		--pace: var(--pace-planned);
	}
	.legend .active,
	.timeline :global(.wx-bar.active),
	.timeline :global(.wx-bar.project-active),
	.timeline :global(.wx-bar:has(.pace-active)) {
		--pace: var(--pace-active);
	}
	.legend .risk,
	.timeline :global(.wx-bar.project-risk) {
		--pace: var(--pace-risk);
	}
	.legend .late,
	.timeline :global(.wx-bar.late),
	.timeline :global(.wx-bar.project-late),
	.timeline :global(.wx-bar:has(.pace-late)) {
		--pace: var(--pace-late);
	}
	.legend .done,
	.timeline :global(.wx-bar.done),
	.timeline :global(.wx-bar.project-done),
	.timeline :global(.wx-bar:has(.pace-done)) {
		--pace: var(--pace-done);
	}
	.timeline :global(.wx-bar) {
		--wx-gantt-task-color: var(--pace);
		--wx-gantt-task-fill-color: color-mix(in srgb, var(--pace), #000 22%);
		--wx-gantt-milestone-color: var(--pace);
		box-shadow: none;
		cursor: pointer;
	}
	.timeline :global(.wx-gantt .today) {
		background: color-mix(in srgb, var(--accent), transparent 86%);
	}
	.timeline :global(.wx-gantt-holidays .today) {
		position: absolute;
		height: 100%;
	}
</style>
