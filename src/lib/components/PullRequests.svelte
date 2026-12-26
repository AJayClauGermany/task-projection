<script lang="ts">
	import { untrack } from 'svelte';
	import { Button, Text } from '@svar-ui/svelte-core';
	import { isOpen, PROVIDERS, type PullRequest, type WorkItem } from '../model.ts';
	import { isOnGitHub, parsePullUrl } from '../pulls.ts';
	import PullBadge from './PullBadge.svelte';

	interface Props {
		item: WorkItem;
		/** Changes when there may be news. */
		version: string;
		saving: boolean;
		/** Asks the host itself. Null when it cannot be reached with the connected accounts. */
		look: (url: string) => Promise<PullRequest | null>;
		link: (url: string) => Promise<void>;
	}
	let { item, version, saving, look, link }: Props = $props();

	/** The host knows about reviews and checks that the item's provider may not have heard of. */
	let live = $state.raw<ReadonlyMap<string, PullRequest>>(new Map());
	const urls = $derived(item.pullRequests.map(({ url }) => url).join(' '));
	$effect(() => {
		void version;
		void urls;
		let outdated = false;
		for (const { url } of untrack(() => item.pullRequests).filter(({ url }) => isOnGitHub(url))) {
			void look(url)
				.then((pull) => {
					if (pull && !outdated) live = new Map(untrack(() => live)).set(url, pull);
				})
				// What the item's provider said is still shown.
				.catch(() => {});
		}
		return () => (outdated = true);
	});

	const pulls = $derived(item.pullRequests.map((known) => live.get(known.url) ?? known));

	const { label, autoLink } = $derived(PROVIDERS[item.provider]);
	let address = $state('');
	const parsed = $derived(parsePullUrl(address));
	let copied = $state(false);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (!parsed || saving) return;
		await link(parsed.url);
		if (item.pullRequests.some(({ url }) => url.toLowerCase() === parsed?.url.toLowerCase())) address = '';
	}

	async function copy() {
		try {
			await navigator.clipboard.writeText(item.autoLink ?? '');
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch {
			// The text is on screen and can be selected.
		}
	}
</script>

<h3>Pull requests</h3>
{#each pulls as pull (pull.url)}
	<article>
		<a href={pull.url} target="_blank" rel="noreferrer">{pull.label}</a>
		<span class="title">{pull.title}</span>
		<PullBadge {pull} />
	</article>
{:else}
	<p class="muted">None linked yet.</p>
{/each}

{#if isOpen(item.status)}
	{#if item.autoLink}
		<p class="muted">
			{autoLink}:
			<code>{item.autoLink}</code>
			<button type="button" onclick={copy}>{copied ? 'Copied' : 'Copy'}</button>
		</p>
	{/if}
	<form onsubmit={submit}>
		<div class="address">
			<Text
				bind:value={address}
				placeholder="Address of a pull request"
				title="Address of a pull request"
				error={address !== '' && !parsed}
			/>
		</div>
		<Button disabled={!parsed || saving}>Link in {label}</Button>
	</form>
{/if}

<style>
	h3 {
		margin: 22px 0 6px;
		font-size: 14px;
	}
	article {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 8px 0;
		border-top: 1px solid var(--line);
	}
	.title {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.muted {
		color: var(--text-2);
		font-size: 13px;
	}
	code {
		color: var(--text);
		overflow-wrap: anywhere;
	}
	button {
		border: 0;
		padding: 0 4px;
		background: none;
		color: var(--accent);
		font: inherit;
		cursor: pointer;
	}
	form {
		display: flex;
		gap: 8px;
		margin-top: 8px;
	}
	.address {
		flex: 1;
	}
</style>
