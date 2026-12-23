<script lang="ts">
	import { Kanban } from '@svar-ui/svelte-kanban';
	import type { RunsByItem } from '../filters.ts';
	import { STATUSES, type Key, type Person, type Status, type WorkItem } from '../model.ts';
	import BoardCard from './BoardCard.svelte';

	interface Props {
		items: WorkItem[];
		runs: RunsByItem;
		/** The status filter: with one, only its columns are shown. */
		statuses: Status[];
		people: ReadonlyMap<Key, Person>;
		onopen: (key: Key) => void;
	}
	let { items, runs, statuses, people, onopen }: Props = $props();

	const cards = $derived(
		[...items]
			.sort((a, b) => (a.priority || 9) - (b.priority || 9) || b.updatedAt - a.updatedAt)
			.map((item) => ({
				id: item.key,
				column: item.status,
				label: `${item.identifier} ${item.title}`,
				item,
				run: runs.get(item.key)?.[0],
				assignees: item.assignees.flatMap((key) => people.get(key) ?? []),
				agents: item.delegates.flatMap((key) => people.get(key) ?? [])
			}))
	);
	const columns = $derived.by(() => {
		const counts = new Map<Status, number>();
		for (const item of items) counts.set(item.status, (counts.get(item.status) ?? 0) + 1);
		return STATUSES.filter(({ id }) =>
			// Triage and Canceled are rarely used, so they only appear when they hold something.
			statuses.length
				? statuses.includes(id)
				: counts.has(id) || (id !== 'triage' && id !== 'canceled')
		).map(({ id, label }) => ({ id, label: `${label} (${counts.get(id) ?? 0})` }));
	});

	/** The board is read-only, and then the widget reports no clicks. So find the card ourselves. */
	function open(event: MouseEvent | KeyboardEvent) {
		if (event instanceof KeyboardEvent && event.key !== 'Enter') return;
		const card = (event.target as Element).closest('.wx-card');
		const key = card?.querySelector<HTMLElement>('[data-item]')?.dataset.item;
		if (key) onopen(key);
	}
</script>

<!-- The cards inside are focusable buttons; this only listens for them. -->
<div class="board" role="presentation" onclick={open} onkeydown={open}>
	<Kanban {cards} {columns} readonly cardContent={BoardCard} render={{ virtualizeCards: true }} />
</div>

<style>
	.board {
		height: 100%;
	}
</style>
