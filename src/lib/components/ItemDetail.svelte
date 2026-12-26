<script lang="ts">
	import { untrack } from 'svelte';
	import { Button, RichSelect, SideArea } from '@svar-ui/svelte-core';
	import type { Workspace } from '../client/workspace.svelte.ts';
	import { dateTime, day, duration } from '../format.ts';
	import { isOverdue, runTime, timeInProgress } from '../metrics.ts';
	import {
		PRIORITY_LABEL,
		PROVIDERS,
		STATUS_LABEL,
		type AgentRun,
		type Choices,
		type Details,
		type Key,
		type Person,
		type Tables,
		type WorkItem
	} from '../model.ts';
	import type { Batch, TaskSource } from '../sources/types.ts';
	import Conversation from './Conversation.svelte';
	import MultiSelect from './MultiSelect.svelte';
	import PersonTag from './PersonTag.svelte';
	import Problem from './Problem.svelte';
	import PullRequests from './PullRequests.svelte';
	import RunBadge from './RunBadge.svelte';
	import StatusDot from './StatusDot.svelte';

	interface Props {
		item: WorkItem;
		runs: AgentRun[];
		/** The same item at other providers. */
		copies: WorkItem[];
		tables: Tables;
		workspace: Workspace;
		/** Everyone at every provider, not merged. */
		accounts: Person[];
		identify: (person: Person) => Person;
		now: number;
		onclose: () => void;
	}
	let {
		item,
		runs,
		copies,
		tables,
		workspace,
		accounts,
		identify,
		now,
		onclose
	}: Props = $props();

	/** Synced items share only some of their messages, so each side has its own conversation. */
	const places = $derived([item, ...copies]);
	let chosen = $state<Key | null>(null);
	const place = $derived(places.find(({ key }) => key === chosen) ?? item);
	const mentionable = $derived(
		accounts.filter((person) => person.key.startsWith(`${place.provider}:`))
	);

	/** What was loaded, with its key: the panel stays open when another item is picked. */
	let loaded = $state.raw<{ key: Key; details: Details | 'failed' } | null>(null);
	let offered = $state.raw<{ key: Key; choices: Choices } | null>(null);
	const details = $derived(loaded?.key === place.key ? loaded.details : 'loading');
	/** Null while unknown. The item is then only shown. */
	const choices = $derived(offered?.key === item.key ? offered.choices : null);

	// The item object changes with every sync. Only a real change is a reason to load again.
	let changes = $state(0);
	const version = $derived(`${item.key} ${item.updatedAt} ${changes}`);
	const placeVersion = $derived(`${place.key} ${place.updatedAt}`);
	$effect(() => {
		void placeVersion;
		const current = untrack(() => place);
		const { key } = current;
		let outdated = false;
		void workspace
			.details(current)
			.catch(() => 'failed' as const)
			.then((details) => {
				if (!outdated) loaded = { key, details };
			});
		return () => (outdated = true);
	});
	$effect(() => {
		void version;
		const current = untrack(() => item);
		const { key } = current;
		let outdated = false;
		void workspace
			.choices(current)
			.then((choices) => {
				if (!outdated) offered = { key, choices };
			})
			.catch(() => {});
		return () => (outdated = true);
	});

	let saving = $state(false);
	let failure = $state.raw<{ key: Key; error: unknown } | null>(null);

	async function change(run: (source: TaskSource, key: Key) => Promise<Batch>) {
		const current = item;
		saving = true;
		failure = null;
		try {
			await workspace.change(current, (source) => run(source, current.key));
		} catch (error) {
			failure = { key: current.key, error };
		}
		// Also after a failure, so that the controls go back to what is true.
		changes += 1;
		saving = false;
	}

	async function send(to: WorkItem, body: string) {
		const comment = await workspace.comment(to, body);
		// Shown right away. What the provider makes of it arrives with the next sync.
		if (loaded?.key === to.key && loaded.details !== 'failed') {
			const { key, details } = loaded;
			loaded = { key, details: { ...details, comments: [...details.comments, comment] } };
		}
	}

	const me = $derived(
		workspace.connections
			.filter(({ provider }) => provider === item.provider)
			.map(({ provider, viewerId }) => `${provider}:${viewerId}`)[0]
	);
	const myself = $derived(choices?.assignees.find(({ person }) => person.key === me)?.id);
	const assign = (after: string[]) => {
		if (choices) {
			const before = choices.assigned;
			void change((source, key) => source.setAssignees(key, before, after));
		}
	};
	const assignMe = () => {
		if (choices && myself) assign(choices.several ? [...choices.assigned, myself] : [myself]);
	};
	const assignable = $derived(
		(choices?.assignees ?? [])
			.map(({ id, person }) => ({ id, label: identify(person).name }))
			.sort((a, b) => a.label.localeCompare(b.label))
	);
	const NO_ONE = { id: '', label: 'Unassigned' };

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
	<!-- Escape closes the panel, but not from inside a control, where a draft would be lost. -->
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<div
		class="detail"
		role="region"
		aria-label={item.identifier}
		onkeydown={(event) => {
			const inControl = (event.target as Element).matches('input, textarea');
			if (event.key === 'Escape' && inControl) event.stopPropagation();
		}}
	>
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
			<dd>
				{#if choices?.statuses.length}
					<RichSelect
						options={choices.statuses.map(({ id, name }) => ({ id, label: name }))}
						value={choices.status}
						placeholder={item.statusName}
						title="Status"
						disabled={saving}
						onchange={({ value }) => {
							if (value !== choices.status)
								void change((source, key) => source.setStatus(key, String(value)));
						}}
					/>
				{:else}
					<StatusDot status={item.status} name={item.statusName} />
				{/if}
			</dd>
			<dt>{item.assignees.length > 1 ? 'Assignees' : 'Assignee'}</dt>
			<dd class="people">
				{#if choices?.assignees.length}
					{#if choices.several}
						<MultiSelect
							options={assignable}
							value={choices.assigned}
							placeholder={NO_ONE.label}
							title="Assignees"
							onchange={assign}
						/>
					{:else}
						<RichSelect
							options={[NO_ONE, ...assignable]}
							value={choices.assigned[0] ?? NO_ONE.id}
							title="Assignee"
							disabled={saving}
							onchange={({ value }) => {
								if (value !== (choices.assigned[0] ?? NO_ONE.id))
									assign(value ? [String(value)] : []);
							}}
						/>
					{/if}
					{#if myself && !choices.assigned.includes(myself)}
						<Button disabled={saving} onclick={assignMe}>
							{choices.assigned.length && !choices.several ? 'Take over' : 'Assign to me'}
						</Button>
					{/if}
				{:else}
					{#each people(item.assignees) as person (person.key)}
						<PersonTag people={[person]} />
					{:else}
						<PersonTag people={[]} />
					{/each}
				{/if}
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

		<Problem error={failure?.key === item.key ? failure.error : null} />

		{#if typeof details !== 'string' && details.description}
			<h3>Description</h3>
			<p class="description">{details.description}</p>
		{/if}

		{#key item.key}
			<PullRequests
				{item}
				{version}
				{saving}
				look={(url) => workspace.pullRequest(url)}
				link={(url) => change((source, key) => source.linkPullRequest(key, url))}
			/>
		{/key}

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

		{#key item.key}
			<Conversation
				{places}
				{place}
				onplace={(key) => (chosen = key)}
				comments={typeof details === 'string' ? details : details.comments}
				{send}
				{mentionable}
				{identify}
			/>
		{/key}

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
	.description {
		overflow-wrap: anywhere;
		white-space: pre-wrap;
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
