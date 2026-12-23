<script lang="ts">
	import { onMount } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { Button, Tabs } from '@svar-ui/svelte-core';
	import { Cache } from '../client/cache.ts';
	import { SavedViews, Theme } from '../client/preferences.svelte.ts';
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
	import { connectionId, type Connection, type Key } from '../model.ts';
	import FilterBar from './FilterBar.svelte';
	import ItemBoard from './ItemBoard.svelte';
	import ItemDetail from './ItemDetail.svelte';
	import ItemList from './ItemList.svelte';
	import Overview from './Overview.svelte';
	import People from './People.svelte';
	import SavedViewBar from './SavedViewBar.svelte';
	import SvarTheme from './SvarTheme.svelte';

	const TABS = [
		{ id: 'overview', label: 'Overview' },
		{ id: 'list', label: 'List' },
		{ id: 'board', label: 'Board' },
		{ id: 'people', label: 'Team' }
	];

	let { connections }: { connections: Connection[] } = $props();

	// The parent recreates this component when the accounts change.
	// svelte-ignore state_referenced_locally
	const workspace = new Workspace(connections);
	// svelte-ignore state_referenced_locally
	const views = new SavedViews(connections.map(connectionId));
	const theme = new Theme();
	onMount(() => workspace.start());

	const readTab = (params: ReadableParams) =>
		TABS.find((option) => option.id === params.get('view'))?.id ?? 'overview';

	let tab = $state(readTab(page.url.searchParams));
	let filters = $state.raw(readFilters(page.url.searchParams));
	let selected = $state<Key | null>(null);
	const demo = $derived(connections.every((connection) => connection.provider === 'demo'));

	const query = $derived.by(() => {
		const params = writeFilters(filters);
		if (tab !== 'overview') params.set('view', tab);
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

	const runs = $derived(groupRuns(workspace.tables.runs.values()));
	const period = $derived(lastDays(filters.days, workspace.now));
	// Filtering depends on the day, not the minute, so the clock does not refilter everything.
	const from = $derived(period.from);
	const items = $derived(applyFilters(workspace.tables.items.values(), runs, filters, from));
	const selectedItem = $derived(selected ? workspace.tables.items.get(selected) : undefined);

	$effect(() => {
		// The start page no longer sees a cookie, so it offers a new login.
		if (workspace.signedOut) void goto(resolve('/'), { replace: true });
	});

	let logout = $state<HTMLFormElement>();

	async function disconnect() {
		localStorage.removeItem('tp:connections');
		await Promise.all(connections.map((connection) => Cache.destroy(connectionId(connection))));
		logout?.submit();
	}
</script>

<svelte:head><title>{connections[0].workspaceName} · Task Projection</title></svelte:head>

<svelte:window onkeydown={(event) => event.key === 'Escape' && (selected = null)} />

<SvarTheme dark={theme.dark}>
	<div class="dashboard">
		<header>
			<h1>{connections.map((connection) => connection.workspaceName).join(' + ')}</h1>
			<p class="sync" aria-live="polite">
				{#if workspace.syncing}
					Syncing…
				{:else if workspace.syncedAt}
					Updated {ago(workspace.syncedAt, Math.max(workspace.now, workspace.syncedAt))}
				{/if}
			</p>
			<div class="actions">
				<Button onclick={() => workspace.sync({ full: true })} disabled={workspace.syncing}>
					Reload all
				</Button>
				<Button onclick={() => theme.toggle()}>{theme.dark ? 'Light' : 'Dark'} mode</Button>
				{#if demo}
					<a href={resolve('/')}>Connect Linear</a>
				{:else}
					<Button onclick={disconnect}>Disconnect</Button>
					<form bind:this={logout} method="POST" action={resolve('/auth/logout')}></form>
				{/if}
			</div>
		</header>

		{#if workspace.error}
			<p class="banner" role="alert">{workspace.error}</p>
		{/if}
		{#each workspace.warnings as warning (warning)}
			<p class="banner">{warning}</p>
		{/each}

		<nav>
			<Tabs options={TABS} value={tab} onchange={({ value }) => openTab(String(value))} />
			<SavedViewBar {views} {query} {connections} tables={workspace.tables} onopen={openView} />
		</nav>
		<FilterBar {filters} tables={workspace.tables} onchange={changeFilters} />

		<main>
			{#if !workspace.ready}
				<p class="empty">Loading your workspace. The first time can take a minute.</p>
			{:else if tab === 'overview'}
				<Overview
					{items}
					{runs}
					{period}
					days={filters.days}
					people={workspace.tables.people}
					onopen={(key) => (selected = key)}
				/>
			{:else if !items.length}
				<p class="empty">
					{workspace.tables.items.size
						? 'No items match these filters.'
						: 'This workspace has no items yet.'}
				</p>
			{:else if tab === 'list'}
				<ItemList {items} {runs} tables={workspace.tables} onopen={(key) => (selected = key)} />
			{:else if tab === 'board'}
				<ItemBoard
					{items}
					{runs}
					statuses={filters.statuses}
					people={workspace.tables.people}
					onopen={(key) => (selected = key)}
				/>
			{:else}
				<People
					{items}
					{runs}
					{period}
					days={filters.days}
					people={workspace.tables.people}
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
				tables={workspace.tables}
				now={workspace.now}
				onclose={() => (selected = null)}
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
