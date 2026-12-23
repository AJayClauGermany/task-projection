<script lang="ts">
	import { rangeLabel, type RunsByItem } from '../filters.ts';
	import { ago, duration } from '../format.ts';
	import {
		needsAttention,
		runTime,
		summarize,
		throughput,
		type AttentionReason,
		type Period
	} from '../metrics.ts';
	import { RUN_STATUSES, type Key, type Person, type WorkItem } from '../model.ts';
	import RunBadge from './RunBadge.svelte';
	import ThroughputChart from './ThroughputChart.svelte';

	interface Props {
		items: WorkItem[];
		runs: RunsByItem;
		period: Period;
		days: number;
		people: ReadonlyMap<Key, Person>;
		onopen: (key: Key) => void;
	}
	let { items, runs, period, days, people, onopen }: Props = $props();

	const REASON: Record<AttentionReason, string> = {
		needs_input: 'Agent needs input',
		failed: 'Agent failed',
		stale: 'Agent stalled',
		overdue: 'Overdue',
		quiet: 'No activity'
	};
	const SHOWN = 8;

	const summary = $derived(summarize(items, runs, period));
	const attention = $derived(needsAttention(items, runs, period.to));
	const working = $derived(
		items
			.flatMap((item) => {
				const run = runs.get(item.key)?.find((r) => r.status === 'running' || r.status === 'queued');
				return run ? [{ item, run }] : [];
			})
			.sort((a, b) => (a.run.startedAt ?? 0) - (b.run.startedAt ?? 0))
	);
	const buckets = $derived(throughput(items, runs, days, period.to));
	const agentShare = $derived(
		summary.done ? Math.round((summary.doneWithAgent / summary.done) * 100) : 0
	);
	let showAll = $state(false);

	const nameOf = (key: Key) => people.get(key)?.name ?? 'Unknown';
</script>

<div class="overview">
	<dl class="tiles">
		<div><dt>Open</dt><dd>{summary.open}</dd></div>
		<div><dt>In progress</dt><dd>{summary.inProgress}</dd></div>
		<div><dt>In review</dt><dd>{summary.inReview}</dd></div>
		<div><dt>Overdue</dt><dd>{summary.overdue}</dd></div>
		<div><dt>Agents working now</dt><dd>{working.length}</dd></div>
		<div><dt>Done, last {rangeLabel(days)}</dt><dd>{summary.done}</dd></div>
		<div><dt>Done with an agent</dt><dd>{agentShare}%</dd></div>
	</dl>

	<section class="chart">
		<ThroughputChart {buckets} weekly={days > 31} />
	</section>

	<section>
		<h2>Needs attention <span>{attention.length}</span></h2>
		{#each showAll ? attention : attention.slice(0, SHOWN) as { item, reason, since, run } (item.key)}
			<button class="row" onclick={() => onopen(item.key)}>
				<span class="reason">
					{#if run}<RunBadge status={run.status} />{:else}{REASON[reason]}{/if}
				</span>
				<span class="title"><small>{item.identifier}</small> {item.title}</span>
				<span class="meta">{item.assignees.map(nameOf).join(', ') || 'Unassigned'} · {ago(since, period.to)}</span>
			</button>
		{:else}
			<p>Nothing is stuck, late or forgotten.</p>
		{/each}
		{#if attention.length > SHOWN}
			<button class="more" onclick={() => (showAll = !showAll)}>
				{showAll ? 'Show fewer' : `Show all ${attention.length}`}
			</button>
		{/if}
	</section>

	<section>
		<h2>Agents working now <span>{working.length}</span></h2>
		{#each working as { item, run } (run.key)}
			<button class="row" onclick={() => onopen(item.key)}>
				<span class="reason">{nameOf(run.agent)}</span>
				<span class="title"><small>{item.identifier}</small> {item.title}</span>
				<span class="meta">
					{run.startedAt
						? `for ${duration(runTime(run, { from: 0, to: period.to }))}`
						: RUN_STATUSES[run.status]}
				</span>
			</button>
		{:else}
			<p>No agent is running on these items.</p>
		{/each}
	</section>
</div>

<style>
	.overview {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(460px, 100%), 1fr));
		align-items: start;
		gap: 16px;
	}
	.tiles,
	.chart {
		grid-column: 1 / -1;
	}
	.tiles {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
		gap: 12px;
		margin: 0;
	}
	.tiles div,
	section {
		padding: 14px 16px;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: var(--surface);
	}
	dt {
		color: var(--text-2);
		font-size: 13px;
	}
	dd {
		margin: 0;
		font-size: 26px;
		font-weight: 600;
		line-height: 1.3;
	}
	h2 {
		margin-bottom: 8px;
		font-size: 15px;
	}
	h2 span,
	small,
	.meta,
	section > p {
		color: var(--text-2);
		font-weight: 400;
	}
	button {
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		cursor: pointer;
	}
	.row {
		display: grid;
		grid-template-columns: 130px minmax(0, 1fr) auto;
		align-items: center;
		gap: 12px;
		width: 100%;
		padding: 8px 0;
		border-top: 1px solid var(--line);
		text-align: left;
	}
	.row:hover .title {
		text-decoration: underline;
	}
	.title {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.meta {
		font-size: 13px;
	}
	.more {
		padding: 8px 0 0;
		color: var(--accent);
	}
	@media (max-width: 600px) {
		.row {
			grid-template-columns: 1fr auto;
		}
		.title {
			grid-column: 1 / -1;
			grid-row: 2;
		}
	}
</style>
