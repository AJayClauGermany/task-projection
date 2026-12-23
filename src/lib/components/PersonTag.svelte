<script lang="ts">
	import { Avatar } from '@svar-ui/svelte-core';
	import type { Person } from '../model.ts';

	/** Shows the first person and counts the others, to fit on one line. */
	let { people }: { people: Person[] } = $props();

	const person = $derived(people[0]);
	const others = $derived(people.slice(1).map(({ name }) => name));
</script>

{#if person}
	<span class="person">
		<Avatar
			value={{ id: person.key, name: person.name, avatar: person.avatarUrl ?? undefined }}
			size={20}
		/>
		<span class="name">{person.name}</span>
		{#if others.length}<span title={others.join(', ')}>+{others.length}</span>{/if}
		{#if person.kind === 'agent'}<span class="kind">Agent</span>{/if}
	</span>
{:else}
	<span class="none">Unassigned</span>
{/if}

<style>
	.person {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
		max-width: 100%;
	}
	.name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.kind {
		padding: 0 5px;
		border: 1px solid var(--line);
		border-radius: 4px;
		color: var(--text-2);
		font-size: 11px;
		line-height: 16px;
	}
	.none {
		color: var(--text-2);
	}
</style>
