<script lang="ts">
	import { Button, MultiCombo, RichSelect, Segmented, Text } from '@svar-ui/svelte-core';
	import {
		NO_FILTERS,
		rangeLabel,
		RANGES,
		type Filters,
		type Involvement,
		type Range
	} from '../filters.ts';
	import {
		PROVIDERS,
		STATUSES,
		type Key,
		type Provider,
		type Status,
		type Tables
	} from '../model.ts';

	interface Props {
		filters: Filters;
		tables: Tables;
		providers: Provider[];
		onchange: (change: Partial<Filters>) => void;
	}
	let { filters, tables, providers, onchange }: Props = $props();

	const INVOLVEMENT = [
		{ id: 'all', label: 'All work' },
		{ id: 'agent', label: 'With agents' },
		{ id: 'human', label: 'People only' }
	];
	const RANGE_OPTIONS = RANGES.map((days) => ({
		id: days,
		label: `Last ${rangeLabel(days)}`
	}));

	const byLabel = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label);
	const options = (table: ReadonlyMap<Key, { key: Key; name: string }>) =>
		[...table.values()].map(({ key, name }) => ({ id: key, label: name })).sort(byLabel);

	const sources = $derived(providers.map((id) => ({ id, label: PROVIDERS[id].label })));
	const teamWords = $derived([
		...new Set(providers.map((id) => PROVIDERS[id].team.toLowerCase()))
	]);
	const teams = $derived(options(tables.teams));
	const projects = $derived(options(tables.projects));
	/** Only people with work: a workspace directory also lists leavers and integrations. */
	const people = $derived.by(() => {
		const involved = new Set<Key>(filters.people);
		for (const item of tables.items.values()) {
			for (const key of [...item.assignees, ...item.delegates]) involved.add(key);
		}
		for (const run of tables.runs.values()) involved.add(run.agent);
		return options(new Map([...tables.people].filter(([key]) => involved.has(key))));
	});
	const labels = $derived.by(() => {
		const names = new Set<string>(filters.labels);
		for (const item of tables.items.values()) for (const label of item.labels) names.add(label.name);
		return [...names].map((name) => ({ id: name, label: name })).sort(byLabel);
	});
	const statuses = STATUSES.map(({ id, label }) => ({ id, label }));

	const active = $derived(JSON.stringify(filters) !== JSON.stringify(NO_FILTERS));
	const strings = (value: (string | number)[]) => value.map(String);
</script>

<div class="filters" role="search">
	<div class="text">
		<Text
			value={filters.text}
			placeholder="Search title or ID"
			title="Search title or ID"
			clear
			onchange={({ value }) => onchange({ text: String(value ?? '') })}
		/>
	</div>
	{#if sources.length > 1}
		<div class="combo">
			<MultiCombo
				options={sources}
				value={filters.sources}
				placeholder={filters.sources.length ? '' : 'Any source'}
				title="Sources"
				checkboxes
				onchange={({ value }) => onchange({ sources: strings(value) as Provider[] })}
			/>
		</div>
	{/if}
	<div class="combo">
		<MultiCombo
			options={people}
			value={filters.people}
			placeholder={filters.people.length ? '' : 'Anyone'}
			title="People and agents"
			checkboxes
			onchange={({ value }) => onchange({ people: strings(value) })}
		/>
	</div>
	<div class="combo">
		<MultiCombo
			options={teams}
			value={filters.teams}
			placeholder={filters.teams.length ? '' : `Any ${teamWords[0]}`}
			title={`Filter by ${teamWords.join(' or ')}`}
			checkboxes
			onchange={({ value }) => onchange({ teams: strings(value) })}
		/>
	</div>
	<div class="combo">
		<MultiCombo
			options={projects}
			value={filters.projects}
			placeholder={filters.projects.length ? '' : 'Any project'}
			title="Projects"
			checkboxes
			onchange={({ value }) => onchange({ projects: strings(value) })}
		/>
	</div>
	<div class="combo">
		<MultiCombo
			options={statuses}
			value={filters.statuses}
			placeholder={filters.statuses.length ? '' : 'Any status'}
			title="Statuses"
			checkboxes
			onchange={({ value }) => onchange({ statuses: strings(value) as Status[] })}
		/>
	</div>
	<div class="combo">
		<MultiCombo
			options={labels}
			value={filters.labels}
			placeholder={filters.labels.length ? '' : 'Any label'}
			title="Labels"
			checkboxes
			onchange={({ value }) => onchange({ labels: strings(value) })}
		/>
	</div>
	<Segmented
		options={INVOLVEMENT}
		value={filters.involvement}
		onchange={({ value }) => onchange({ involvement: value as Involvement })}
	/>
	<div class="range">
		<RichSelect
			options={RANGE_OPTIONS}
			value={filters.days}
			title="Period for finished items and metrics"
			onchange={({ value }) => onchange({ days: value as Range })}
		/>
	</div>
	{#if active}
		<Button type="link" onclick={() => onchange(NO_FILTERS)}>Clear</Button>
	{/if}
</div>

<style>
	.filters {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: 8px;
		padding: 10px 20px 0;
	}
	.text {
		width: 170px;
	}
	.combo {
		width: 130px;
	}
	.range {
		width: 140px;
	}
</style>
