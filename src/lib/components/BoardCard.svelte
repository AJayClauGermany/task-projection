<script lang="ts">
	import type { KanbanCard } from '@svar-ui/svelte-kanban';
	import type { AgentRun, Person, WorkItem } from '../model.ts';
	import { PRIORITY_LABEL } from '../model.ts';
	import PersonTag from './PersonTag.svelte';
	import RunBadge from './RunBadge.svelte';

	let { card }: { card: KanbanCard } = $props();

	const { item, run, assignee, agent } = $derived(
		card as unknown as { item: WorkItem; run?: AgentRun; assignee?: Person; agent?: Person }
	);
</script>

<div class="card" data-item={item.key}>
	<div class="top">
		<span>{item.identifier}</span>
		{#if item.priority}<span>{PRIORITY_LABEL[item.priority]}</span>{/if}
	</div>
	<div class="title">{item.title}</div>
	<PersonTag person={assignee} />
	{#if agent}<PersonTag person={agent} />{/if}
	{#if run}<RunBadge status={run.status} />{/if}
</div>

<style>
	.card {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 6px;
		min-width: 0;
		color: var(--text);
	}
	.top {
		display: flex;
		justify-content: space-between;
		width: 100%;
		color: var(--text-2);
		font-size: 12px;
	}
	.title {
		font-weight: 600;
		overflow-wrap: anywhere;
	}
</style>
