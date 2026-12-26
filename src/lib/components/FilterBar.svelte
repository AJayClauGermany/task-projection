<script lang="ts">
	import { Button, RichSelect, Segmented, Text } from '@svar-ui/svelte-core';
	import {
		NO_FILTERS,
		NOBODY,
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
	import MultiSelect from './MultiSelect.svelte';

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
	const options = (rows: Iterable<{ key: Key; name: string }>) =>
		[...rows].map(({ key, name }) => ({ id: key, label: name })).sort(byLabel);

	const sources = $derived(providers.map((id) => ({ id, label: PROVIDERS[id].label })));
	const teamWords = $derived([
		...new Set(providers.map((id) => PROVIDERS[id].team.toLowerCase()))
	]);
	const teams = $derived(options(tables.teams.values()));
	const projects = $derived.by(() => {
		// Milestones tend to have the same names everywhere, such as "v1.0".
		const milestones = [...tables.milestones.values()].map((milestone) => {
			const place =
				(milestone.project && tables.projects.get(milestone.project)) ||
				(milestone.team && tables.teams.get(milestone.team));
			return { ...milestone, name: `${milestone.name}${place ? ` (${place.name})` : ''}` };
		});
		return options([...tables.projects.values(), ...milestones]);
	});
	/** Only people with work: a workspace directory also lists leavers and integrations. */
	const people = $derived.by(() => {
		const involved = new Set<Key>(filters.people);
		for (const item of tables.items.values()) {
			for (const key of [...item.assignees, ...item.delegates]) involved.add(key);
		}
		for (const run of tables.runs.values()) involved.add(run.agent);
		return [
			{ id: NOBODY, label: 'Unassigned' },
			...options([...tables.people.values()].filter(({ key }) => involved.has(key)))
		];
	});
	const labels = $derived.by(() => {
		const names = new Set<string>(filters.labels);
		for (const item of tables.items.values()) for (const label of item.labels) names.add(label.name);
		return [...names].map((name) => ({ id: name, label: name })).sort(byLabel);
	});
	const statuses = STATUSES.map(({ id, label }) => ({ id, label }));

	const active = $derived(JSON.stringify(filters) !== JSON.stringify(NO_FILTERS));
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
			<MultiSelect
				options={sources}
				value={filters.sources}
				placeholder="Any source"
				title="Sources"
				onchange={(value) => onchange({ sources: value as Provider[] })}
			/>
		</div>
	{/if}
	<div class="combo">
		<MultiSelect
			options={people}
			value={filters.people}
			placeholder="Anyone"
			title="People and agents"
			onchange={(people) => onchange({ people })}
		/>
	</div>
	<div class="combo">
		<MultiSelect
			options={teams}
			value={filters.teams}
			placeholder={`Any ${teamWords[0]}`}
			title={`Filter by ${teamWords.join(' or ')}`}
			onchange={(teams) => onchange({ teams })}
		/>
	</div>
	<div class="combo">
		<MultiSelect
			options={projects}
			value={filters.projects}
			placeholder="Any project"
			title="Projects and milestones"
			onchange={(projects) => onchange({ projects })}
		/>
	</div>
	<div class="combo">
		<MultiSelect
			options={statuses}
			value={filters.statuses}
			placeholder="Any status"
			title="Statuses"
			onchange={(value) => onchange({ statuses: value as Status[] })}
		/>
	</div>
	<div class="combo">
		<MultiSelect
			options={labels}
			value={filters.labels}
			placeholder="Any label"
			title="Labels"
			onchange={(labels) => onchange({ labels })}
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
