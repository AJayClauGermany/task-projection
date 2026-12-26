<script lang="ts">
	import { untrack } from 'svelte';
	import { Button, RichSelect, SideArea, Text, TextArea } from '@svar-ui/svelte-core';
	import { PROVIDERS, type Key, type Provider, type Tables } from '../model.ts';
	import Problem from './Problem.svelte';

	interface Props {
		tables: Tables;
		/** The one to start with. */
		team: Key | undefined;
		create: (team: Key, title: string, description: string) => Promise<void>;
		onclose: () => void;
	}
	let { tables, team: preferred, create, onclose }: Props = $props();

	const providerOf = (key: Key) => PROVIDERS[key.split(':')[0] as Provider];
	const several = $derived(new Set([...tables.teams.keys()].map(providerOf)).size > 1);
	const teams = $derived(
		[...tables.teams.values()]
			.map(({ key, name }) => ({
				id: key,
				label: several ? `${name} (${providerOf(key).label})` : name
			}))
			.sort((a, b) => a.label.localeCompare(b.label))
	);

	let team = $state(untrack(() => preferred ?? (teams.length === 1 ? teams[0].id : null)));
	let title = $state('');
	let description = $state('');
	let saving = $state(false);
	let problem = $state.raw<unknown>(null);
	const ready = $derived(Boolean(team && title.trim()));

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (!team || !ready || saving) return;
		saving = true;
		problem = null;
		try {
			await create(team, title.trim(), description.trim());
		} catch (cause) {
			problem = cause;
		}
		saving = false;
	}
</script>

<SideArea>
	<!-- SVAR's buttons all submit the form they are in, so this one has to stay outside. -->
	<div class="top">
		<h2>New item</h2>
		<Button onclick={onclose}>Close</Button>
	</div>
	<form onsubmit={submit} aria-label="New item">
		<RichSelect
			options={teams}
			bind:value={team}
			placeholder="Where does it belong?"
			title="Team or repository"
		/>
		<Text bind:value={title} placeholder="Title" title="Title" focus />
		<div class="description">
			<TextArea
				bind:value={description}
				placeholder="Description, in Markdown"
				title="Description"
			/>
		</div>
		<Problem error={problem} />
		<Button type="primary" disabled={!ready || saving}>
			{saving ? 'Creating…' : team ? `Create in ${providerOf(team).label}` : 'Create'}
		</Button>
	</form>
</SideArea>

<style>
	form {
		display: flex;
		flex-direction: column;
		gap: 12px;
		width: min(440px, 100vw);
		padding: 0 20px 16px;
	}
	.top {
		padding: 16px 20px 12px;
		display: flex;
		align-items: center;
		justify-content: space-between;
	}
	h2 {
		margin: 0;
		font-size: 18px;
	}
	.description :global(textarea) {
		min-height: 160px;
	}
</style>
