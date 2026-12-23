<script lang="ts">
	import type { BotAccounts } from '../client/preferences.svelte.ts';
	import type { Person } from '../model.ts';
	import MultiSelect from './MultiSelect.svelte';

	interface Props {
		bots: BotAccounts;
		/** Everyone, as the providers describe them. */
		people: Person[];
	}
	let { bots, people }: Props = $props();

	// The providers know about apps, and the server about the whole team's bots. The rest is up to us.
	const options = $derived(
		people
			.filter((person) => person.kind === 'human' && !bots.isShared(person))
			.map((person) => ({ id: person.key, label: person.name }))
			.sort((a, b) => a.label.localeCompare(b.label))
	);
	const shared = $derived(
		people.filter((person) => bots.isShared(person)).map((person) => person.name)
	);
</script>

<div class="picker">
	<div>
		<h2>Accounts that are bots</h2>
		<p>
			Mark the accounts your bots use. They get a “Bot” tag everywhere, and work assigned to them counts
			as work with agents.
			{#if shared.length}Set for the whole team: {shared.join(', ')}.{/if}
		</p>
	</div>
	<div class="combo">
		<MultiSelect
			{options}
			value={bots.keys}
			placeholder="Choose accounts"
			title="Accounts that are bots"
			onchange={(keys) => bots.set(keys)}
		/>
	</div>
</div>

<style>
	.picker {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 10px 24px;
	}
	.picker > div:first-child {
		flex: 1 1 320px;
	}
	.combo {
		width: 300px;
	}
	h2 {
		font-size: 15px;
	}
	p {
		color: var(--text-2);
		font-size: 13px;
	}
</style>
