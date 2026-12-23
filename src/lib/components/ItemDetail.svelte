<script lang="ts">
	import { Button, SideArea } from '@svar-ui/svelte-core';
	import { dateTime, day, duration } from '../format.ts';
	import { isOverdue, runTime, timeInProgress } from '../metrics.ts';
	import {
		PRIORITY_LABEL,
		PROVIDERS,
		STATUS_LABEL,
		type AgentRun,
		type Comment,
		type Key,
		type Person,
		type Tables,
		type WorkItem
	} from '../model.ts';
	import Conversation from './Conversation.svelte';
	import PersonTag from './PersonTag.svelte';
	import RunBadge from './RunBadge.svelte';
	import StatusDot from './StatusDot.svelte';

	interface Props {
		item: WorkItem;
		runs: AgentRun[];
		/** The same item at other providers. */
		copies: WorkItem[];
		tables: Tables;
		loadComments: (item: WorkItem) => Promise<Comment[]>;
		mentionable: Person[];
		identify: (person: Person) => Person;
		now: number;
		onclose: () => void;
	}
	let {
		item,
		runs,
		copies,
		tables,
		loadComments,
		mentionable,
		identify,
		now,
		onclose
	}: Props = $props();


	const always = $derived({ from: 0, to: now });
	const team = $derived(item.team ? tables.teams.get(item.team)?.name : null);
	const projects = $derived(item.projects.flatMap((key) => tables.projects.get(key)?.name ?? []));
	const milestone = $derived(item.milestone ? tables.milestones.get(item.milestone)?.name : null);
	const people = (keys: Key[]) => keys.flatMap((key) => tables.people.get(key) ?? []);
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
			{#each [item, ...copies].filter((entry) => entry.url) as { key, url, provider } (key)}
				<a href={url} target="_blank" rel="noreferrer">Open in {PROVIDERS[provider].label}</a>
			{/each}
			<Button onclick={onclose}>Close</Button>
		</div>
		<h2>{item.title}</h2>

		<dl>
			<dt>Status</dt>
			<dd><StatusDot status={item.status} name={item.statusName} /></dd>
			<dt>{item.assignees.length > 1 ? 'Assignees' : 'Assignee'}</dt>
			<dd class="people">
				{#each people(item.assignees) as person (person.key)}
					<PersonTag people={[person]} />
				{:else}
					<PersonTag people={[]} />
				{/each}
			</dd>
			{#if item.delegates.length}
				<dt>Delegated to</dt>
				<dd class="people">
					{#each people(item.delegates) as person (person.key)}
						<PersonTag people={[person]} />
					{/each}
				</dd>
			{/if}
			<dt>Priority</dt>
			<dd>{PRIORITY_LABEL[item.priority]}</dd>
			{#if team}<dt>{PROVIDERS[item.provider].team}</dt><dd>{team}</dd>{/if}
			{#if projects.length}
				<dt>{projects.length > 1 ? 'Projects' : 'Project'}</dt>
				<dd>{projects.join(', ')}</dd>
			{/if}
			{#if milestone}<dt>Milestone</dt><dd>{milestone}</dd>{/if}
			{#if item.estimate !== null}<dt>Estimate</dt><dd>{item.estimate}</dd>{/if}
			{#if item.labels.length}
				<dt>Labels</dt>
				<dd>{item.labels.map((label) => label.name).join(', ')}</dd>
			{/if}
			{#if item.dueAt}
				<dt>Due</dt>
				<dd>{day(item.dueAt)}{isOverdue(item, now) ? ' (overdue)' : ''}</dd>
			{/if}
			{#if history.length}
				<dt>Time in progress</dt>
				<dd>{duration(timeInProgress(item, always))}</dd>
			{/if}
			{#if totalRunTime}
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
						{#if run.startedAt !== null}
							<span class="muted">{duration(runTime(run, always))}</span>
						{/if}
					</div>
					{#if run.summary}<p>{run.summary}</p>{/if}
					<p class="muted">
						{dateTime(run.startedAt ?? run.createdAt)}
						{#if run.url}· <a href={run.url} target="_blank" rel="noreferrer">Open</a>{/if}
					</p>
				</article>
			{/each}
		{/if}

		<Conversation {item} load={loadComments} {mentionable} {identify} />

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
	.people {
		display: flex;
		flex-direction: column;
		gap: 4px;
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
