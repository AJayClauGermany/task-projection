<script lang="ts">
	import type { SavedViews } from '../client/preferences.svelte.ts';
	import { writeFilters, NO_FILTERS, NOBODY, type Filters } from '../filters.ts';
	import type { Connection, Key, Person } from '../model.ts';

	interface Props {
		views: SavedViews;
		/** The query of what is on screen now. */
		query: string;
		connections: Connection[];
		tables: { people: ReadonlyMap<Key, Person> };
		onopen: (query: string) => void;
	}
	let { views, query, connections, tables, onopen }: Props = $props();

	let naming = $state(false);
	let name = $state('');

	const preset = (label: string, view: string, filters: Partial<Filters>) => {
		const params = writeFilters({ ...NO_FILTERS, ...filters });
		params.set('view', view);
		return { name: label, query: params.toString() };
	};
	const presets = $derived.by(() => {
		const me = connections
			.map((connection) => `${connection.provider}:${connection.viewerId}`)
			.filter((key) => tables.people.has(key));
		return [
			...(me.length ? [preset('My work', 'list', { people: me })] : []),
			preset('Up for grabs', 'list', {
				people: [NOBODY],
				statuses: ['triage', 'backlog', 'todo']
			}),
			preset('Agent work', 'board', { involvement: 'agent' }),
			preset('Waiting for review', 'list', { statuses: ['in_review'] })
		];
	});

	function save(event: SubmitEvent) {
		event.preventDefault();
		if (name.trim()) views.save({ name: name.trim(), query });
		naming = false;
		name = '';
	}
</script>

<div class="views">
	{#each presets as view (view.name)}
		<button class="chip" aria-pressed={view.query === query} onclick={() => onopen(view.query)}>
			{view.name}
		</button>
	{/each}
	{#each views.list as view (view.name)}
		<span class={['chip', view.query === query && 'current']}>
			<button aria-pressed={view.query === query} onclick={() => onopen(view.query)}>
				{view.name}
			</button>
			<button
				class="remove"
				aria-label="Delete view {view.name}"
				onclick={() => views.remove(view.name)}>×</button
			>
		</span>
	{/each}
	{#if naming}
		<form onsubmit={save}>
			<!-- svelte-ignore a11y_autofocus -->
			<input
				bind:value={name}
				aria-label="Name of the view"
				placeholder="Name this view"
				maxlength="40"
				autofocus
				onkeydown={(event) => event.key === 'Escape' && (naming = false)}
			/>
			<button class="chip">Save</button>
		</form>
	{:else}
		<button class="chip add" onclick={() => (naming = true)}>+ Save view</button>
	{/if}
</div>

<style>
	.views,
	form {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
	}
	button {
		border: 0;
		padding: 0;
		background: none;
		color: inherit;
		font: inherit;
		cursor: pointer;
	}
	.chip {
		padding: 3px 10px;
		border: 1px solid var(--line);
		border-radius: 99px;
		background: var(--surface);
		font-size: 13px;
	}
	.chip[aria-pressed='true'],
	.current {
		border-color: var(--accent);
	}
	.add {
		border-style: dashed;
		color: var(--text-2);
	}
	.remove {
		margin-left: 6px;
		color: var(--text-2);
	}
	input {
		width: 150px;
		padding: 3px 10px;
		border: 1px solid var(--line);
		border-radius: 99px;
		background: var(--surface);
		color: inherit;
		font: inherit;
		font-size: 13px;
	}
</style>
