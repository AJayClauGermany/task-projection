<script lang="ts">
	import { onMount } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { Button, Tabs } from '@svar-ui/svelte-core';
	import { BotAccounts, SavedViews, Theme } from '../client/preferences.svelte.ts';
	import { Workspace } from '../client/workspace.svelte.ts';
	import {
		applyFilters,
		groupRuns,
		readFilters,
		writeFilters,
		type Filters,
		type ReadableParams
	} from '../filters.ts';
	import { ago } from '../format.ts';
	import { lastDays } from '../metrics.ts';
	import type { Connection, Key, Person } from '../model.ts';
	import { unify } from '../unify.ts';
	import FilterBar from './FilterBar.svelte';
	import ItemBoard from './ItemBoard.svelte';
	import ItemDetail from './ItemDetail.svelte';
	import ItemList from './ItemList.svelte';
	import NewItem from './NewItem.svelte';
	import Overview from './Overview.svelte';
	import People from './People.svelte';
	import SavedViewBar from './SavedViewBar.svelte';
	import SvarTheme from './SvarTheme.svelte';
	import Timeline from './Timeline.svelte';

	const TABS = [
		{ id: 'timeline', label: 'Timeline' },
		{ id: 'overview', label: 'Overview' },
		{ id: 'list', label: 'List' },
		{ id: 'board', label: 'Board' },
		{ id: 'people', label: 'Team' }
	];

	interface Props {
		connections: Connection[];
		/** Handles of the accounts that are bots for the whole team. */
		bots: string[];
	}
	let { connections, bots: sharedBots }: Props = $props();

	// The parent recreates this component when the accounts change.
	// svelte-ignore state_referenced_locally
	const workspace = new Workspace(connections);
	const theme = new Theme();
	const demo = $derived(connections.every((connection) => connection.provider === 'demo'));
	// svelte-ignore state_referenced_locally
	const views = new SavedViews(demo ? 'demo' : 'app');
	// svelte-ignore state_referenced_locally
	const bots = new BotAccounts(demo ? 'demo' : 'app', sharedBots);
	onMount(() => workspace.start());

	const title = $derived(connections.map((connection) => connection.workspaceName).join(' + '));

	const readTab = (params: ReadableParams) =>
		TABS.find((option) => option.id === params.get('view'))?.id ?? TABS[0].id;

	let tab = $state(readTab(page.url.searchParams));
	let filters = $state.raw(readFilters(page.url.searchParams));
	let selected = $state<Key | null>(null);
	let creating = $state(false);

	const query = $derived.by(() => {
		const params = writeFilters(filters);
		if (tab !== TABS[0].id) params.set('view', tab);
		return params.toString();
	});

	// The component state leads and the URL follows, so typing never waits for a navigation.
	// Only Back and Forward go the other way.
	afterNavigate(({ type }) => {
		if (type === 'popstate') show(page.url.searchParams);
	});

	function show(params: ReadableParams) {
		tab = readTab(params);
		filters = readFilters(params);
	}

	function updateUrl(replace: boolean) {
		void goto(`${page.url.pathname}${query ? `?${query}` : ''}`, { replace, reset: false });
	}

	function changeFilters(change: Partial<Filters>) {
		filters = { ...filters, ...change };
		updateUrl(true);
	}

	function openTab(id: string) {
		tab = id;
		updateUrl(false);
	}

	function openView(viewQuery: string) {
		show(new URLSearchParams(viewQuery));
		updateUrl(false);
	}

	const unified = $derived(unify(workspace.tables, bots.has));
	const tables = $derived(unified.tables);
	const runs = $derived(groupRuns(tables.runs.values()));
	const period = $derived(lastDays(filters.days, workspace.now));
	// Filtering depends on the day, not the minute, so the clock does not refilter everything.
	const from = $derived(period.from);
	/** A shared link may name a person by a key that was merged into another one here. */
	const people = $derived(filters.people.map((key) => unified.aliases.get(key) ?? key));
	const items = $derived(applyFilters(tables.items.values(), runs, { ...filters, people }, from));
	const selectedItem = $derived(
		selected ? tables.items.get(unified.aliases.get(selected) ?? selected) : undefined
	);

	/** Bars need no more precision, and redrawing the chart every minute would be a waste. */
	const thisHour = $derived(Math.floor(workspace.now / 3_600_000) * 3_600_000);

	const identify = (person: Person): Person =>
		tables.people.get(unified.aliases.get(person.key) ?? person.key) ??
		(bots.has(person) ? { ...person, kind: 'agent' } : person);

	$effect(() => {
		// The start page no longer sees a login, so it offers new ones.
		if (workspace.signedOut) void goto(resolve('/'), { replace: true });
	});
</script>

<svelte:head><title>{title} · Task Projection</title></svelte:head>

<svelte:window onkeydown={(event) => event.key === 'Escape' && (selected = null)} />

<SvarTheme dark={theme.dark}>
	<div class="dashboard">
		<header>
			<h1>{title}</h1>
			<p class="sync" aria-live="polite">
				{#if workspace.syncing}
					Syncing…
				{:else if workspace.syncedAt}
					Updated {ago(workspace.syncedAt, Math.max(workspace.now, workspace.syncedAt))}
				{/if}
			</p>
			<div class="actions">
				<Button
					type="primary"
					disabled={!tables.teams.size}
					onclick={() => {
						selected = null;
						creating = true;
					}}
				>
					New item
				</Button>
				<Button onclick={() => workspace.sync({ full: true })} disabled={workspace.syncing}>
					Reload all
				</Button>
				<Button onclick={() => theme.toggle()}>{theme.dark ? 'Light' : 'Dark'} mode</Button>
				<a href="{resolve('/')}?accounts">{demo ? 'Connect your tools' : 'Accounts'}</a>
			</div>
		</header>

		{#each workspace.problems as { message, signedOut } (message)}
			<p class="banner" role="alert">
				{message}
				{#if signedOut}<a href="{resolve('/')}?accounts">Log in again</a>{/if}
			</p>
		{/each}

		<nav>
			<Tabs options={TABS} value={tab} onchange={({ value }) => openTab(String(value))} />
			<SavedViewBar {views} {query} {connections} {tables} onopen={openView} />
		</nav>
		<FilterBar
			filters={{ ...filters, people }}
			{tables}
			providers={connections.map((connection) => connection.provider)}
			onchange={changeFilters}
		/>

		<main>
			{#if !workspace.ready}
				<p class="empty">Loading your workspace. The first time can take a minute.</p>
			{:else if tab === 'timeline'}
				<Timeline
					{items}
					{runs}
					{tables}
					now={thisHour}
					onopen={(key) => (selected = key)}
					onlist={({ kind, key }) => {
						filters = { ...filters, ...(kind === 'team' ? { teams: [key] } : { projects: [key] }) };
						openTab('list');
					}}
				/>
			{:else if tab === 'overview'}
				<Overview
					{items}
					{runs}
					{period}
					days={filters.days}
					people={tables.people}
					onopen={(key) => (selected = key)}
				/>
			{:else if !items.length}
				<p class="empty">
					{tables.items.size
						? 'No items match these filters.'
						: 'This workspace has no items yet.'}
				</p>
			{:else if tab === 'list'}
				<ItemList {items} {runs} {tables} onopen={(key) => (selected = key)} />
			{:else if tab === 'board'}
				<ItemBoard
					{items}
					{runs}
					statuses={filters.statuses}
					people={tables.people}
					onopen={(key) => (selected = key)}
				/>
			{:else}
				<People
					{items}
					{runs}
					{period}
					days={filters.days}
					people={tables.people}
					{bots}
					accounts={[...workspace.tables.people.values()]}
					onopen={(person) => {
						filters = { ...filters, people: [person] };
						openTab('list');
					}}
				/>
			{/if}
		</main>

		{#if selectedItem}
			<ItemDetail
				item={selectedItem}
				runs={runs.get(selectedItem.key) ?? []}
				copies={unified.copies.get(selectedItem.key) ?? []}
				{tables}
				{workspace}
				accounts={[...workspace.tables.people.values()]}
				{identify}
				now={workspace.now}
				onclose={() => (selected = null)}
			/>
		{:else if creating}
			<NewItem
				{tables}
				team={filters.teams[0]}
				create={async (team, title, description) => {
					selected = await workspace.createItem(team, title, description);
					creating = false;
				}}
				onclose={() => (creating = false)}
			/>
		{/if}
	</div>
</SvarTheme>

<style>
	.dashboard {
		position: relative;
		height: 100dvh;
		display: flex;
		flex-direction: column;
		overflow: hidden;
		background: var(--page);
		color: var(--text);
	}
	header,
	nav {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 4px 16px;
		padding: 10px 20px 0;
	}
	h1 {
		font-size: 18px;
	}
	.sync {
		color: var(--text-2);
		font-size: 13px;
	}
	.actions {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-left: auto;
	}
	.banner {
		margin: 8px 20px 0;
		padding: 8px 12px;
		border-left: 3px solid var(--serious);
		background: var(--surface);
	}
	main {
		flex: 1;
		min-height: 0;
		padding: 12px 20px 20px;
		overflow: auto;
	}
	.empty {
		padding: 15vh 0;
		text-align: center;
		color: var(--text-2);
	}
	/* On a phone the controls fill the screen, so the page scrolls and the view gets its own height. */
	@media (max-width: 700px) {
		.dashboard {
			overflow: auto;
		}
		main {
			flex: none;
			height: 85dvh;
		}
	}
</style>
