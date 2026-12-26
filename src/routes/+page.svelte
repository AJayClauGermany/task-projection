<script lang="ts">
	import { resolve } from '$app/paths';
	import AccountCard from '#lib/components/AccountCard.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const problem = $derived(form?.message ? form : data.error);
</script>

<svelte:head>
	<title>Task Projection</title>
	<meta name="description" content="See what people and agents are working on, in one place." />
</svelte:head>

<main>
	{#if data.connected}
		<h1>Accounts</h1>
		<p class="lead">
			Everything you connect is shown together. <a href={resolve('/app')}>Back to the dashboard</a>
		</p>
	{:else}
		<h1>Task Projection</h1>
		<p class="lead">See what your people and your agents are working on, side by side.</p>
	{/if}

	{#if !data.canStoreSession}
		<p class="error">
			Connecting a tool needs a <code>SESSION_SECRET</code> on the server. The README explains the setup.
		</p>
	{:else}
		{#each data.accounts as account (account.provider)}
			<AccountCard
				{...account}
				error={problem.provider === account.provider ? problem.message : null}
			/>
		{/each}
		<p class="hint">
			Logins are kept only in encrypted cookies in this browser. They are used to read, and to make
			the changes you ask for under your name.
		</p>
	{/if}

	{#if !data.connected}
		<p><a href={resolve('/demo')}>Look around with demo data</a></p>
	{/if}
</main>

<style>
	main {
		max-width: 460px;
		margin: 0 auto;
		padding: 10vh 20px 40px;
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	h1 {
		font-size: 28px;
		line-height: 1.2;
	}
	.lead {
		color: var(--text-2);
		font-size: 16px;
		margin-bottom: 8px;
	}
	.hint {
		color: var(--text-2);
		font-size: 13px;
	}
	.error {
		padding: 8px 12px;
		border-left: 3px solid var(--critical);
		background: var(--page);
	}
</style>
