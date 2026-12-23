<script lang="ts">
	import { Button, SideArea } from '@svar-ui/svelte-core';
	import { dateTime, day, duration } from '../format.ts';
	import { isOverdue, runTime, timeInProgress } from '../metrics.ts';
	import {
		PRIORITY_LABEL,
		STATUS_LABEL,
		type AgentRun,
		type Entities,
		type Key,
		type WorkItem
	} from '../model.ts';
	import PersonTag from './PersonTag.svelte';
	import RunBadge from './RunBadge.svelte';
	import StatusDot from './StatusDot.svelte';

	interface Props {
		item: WorkItem;
		runs: AgentRun[];
		tables: {
			people: ReadonlyMap<Key, Entities['people']>;
			teams: ReadonlyMap<Key, Entities['teams']>;
			projects: ReadonlyMap<Key, Entities['projects']>;
		};
		now: number;
		onclose: () => void;
	}
	let { item, runs, tables, now, onclose }: Props = $props();

	const always = $derived({ from: 0, to: now });
	const team = $derived(item.team ? tables.teams.get(item.team)?.name : null);
	const project = $derived(item.project ? tables.projects.get(item.project)?.name : null);
	const totalRunTime = $derived(runs.reduce((sum, run) => sum + runTime(run, always), 0));
	const history = $derived(
		[...item.history]
			.reverse()
			.map((span) => ({ ...span, open: span.to === null, length: (span.to ?? now) - span.from }))
	);
</script>

<SideArea>
	<div class="detail" role="region" aria-label={item.identifier}>
		<div class="top">
			<span>{item.identifier}</span>
			{#if item.url}
				<a href={item.url} target="_blank" rel="noreferrer">Open in Linear</a>
			{/if}
			<Button onclick={onclose}>Close</Button>
		</div>
		<h2>{item.title}</h2>

		<dl>
			<dt>Status</dt>
			<dd><StatusDot status={item.status} name={item.statusName} /></dd>
			<dt>Assignee</dt>
			<dd><PersonTag person={item.assignee ? tables.people.get(item.assignee) : undefined} /></dd>
			{#if item.delegate}
				<dt>Delegated to</dt>
				<dd><PersonTag person={tables.people.get(item.delegate)} /></dd>
			{/if}
			<dt>Priority</dt>
			<dd>{PRIORITY_LABEL[item.priority]}</dd>
			{#if team}<dt>Team</dt><dd>{team}</dd>{/if}
			{#if project}<dt>Project</dt><dd>{project}</dd>{/if}
			{#if item.estimate !== null}<dt>Estimate</dt><dd>{item.estimate}</dd>{/if}
			{#if item.labels.length}
				<dt>Labels</dt>
				<dd>{item.labels.map((label) => label.name).join(', ')}</dd>
			{/if}
			{#if item.dueAt}
				<dt>Due</dt>
				<dd>{day(item.dueAt)}{isOverdue(item, now) ? ' (overdue)' : ''}</dd>
			{/if}
			<dt>Time in progress</dt>
			<dd>{duration(timeInProgress(item, always))}</dd>
			{#if runs.length}
				<dt>Agent session time</dt>
				<dd>{duration(totalRunTime)}</dd>
			{/if}
		</dl>

		{#if runs.length}
			<h3>Agent sessions</h3>
			{#each runs as run (run.key)}
				<article>
					<div class="run">
						<RunBadge status={run.status} />
						<span>{tables.people.get(run.agent)?.name ?? 'Unknown agent'}</span>
						<span class="muted">{duration(runTime(run, always))}</span>
					</div>
					{#if run.summary}<p>{run.summary}</p>{/if}
					<p class="muted">
						{dateTime(run.startedAt ?? run.createdAt)}
						{#if run.url}· <a href={run.url} target="_blank" rel="noreferrer">Open session</a>{/if}
					</p>
				</article>
			{/each}
		{/if}

		{#if history.length}
			<h3>History</h3>
			<ol>
				{#each history as span (span.from)}
					<li>
						<StatusDot status={span.status} name={STATUS_LABEL[span.status]} />
						<span>{duration(span.length)}{span.open ? ' so far' : ''}</span>
						<span class="muted">{dateTime(span.from)}</span>
					</li>
				{/each}
			</ol>
		{/if}
	</div>
</SideArea>

<style>
	.detail {
		width: min(440px, 100vw);
		height: 100%;
		padding: 16px 20px;
		overflow: auto;
		border-left: 1px solid var(--line);
	}
	.top {
		display: flex;
		align-items: center;
		gap: 14px;
		color: var(--text-2);
	}
	.top span {
		margin-right: auto;
	}
	h2 {
		margin: 10px 0 14px;
		font-size: 18px;
		line-height: 1.35;
	}
	h3 {
		margin: 22px 0 6px;
		font-size: 14px;
	}
	dl {
		display: grid;
		grid-template-columns: 140px 1fr;
		gap: 8px;
		margin: 0;
	}
	dt,
	.muted {
		color: var(--text-2);
	}
	dd {
		margin: 0;
		min-width: 0;
	}
	article {
		padding: 10px 0;
		border-top: 1px solid var(--line);
	}
	.run {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.run .muted {
		margin-left: auto;
	}
	article p {
		margin-top: 4px;
	}
	ol {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	li {
		display: grid;
		grid-template-columns: 1fr auto 170px;
		gap: 12px;
		padding: 7px 0;
		border-top: 1px solid var(--line);
	}
	li .muted {
		text-align: right;
	}
</style>
