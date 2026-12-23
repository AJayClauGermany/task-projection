<script lang="ts">
	import { tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { remember, remembered } from '#lib/client/accounts.ts';
	import Dashboard from '#lib/components/Dashboard.svelte';
	import type { Connection } from '#lib/model.ts';

	let connections = $state.raw(remembered());
	let failed = $state(false);

	async function load() {
		failed = false;
		try {
			const response = await fetch(resolve('/api/connections'));
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			const current: Connection[] = await response.json();
			if (!current.length) {
				await remember([]);
				await goto(resolve('/'), { replace: true });
				return;
			}
			// First, so that the dashboard of an account that is gone closes its cache.
			if (JSON.stringify(current) !== JSON.stringify(connections)) connections = current;
			await tick();
			await remember(current);
		} catch {
			failed = true;
		}
	}
	void load();
</script>

{#if connections}
	{#key connections}
		<Dashboard {connections} />
	{/key}
{:else if failed}
	<p class="notice">Could not reach the server. <button onclick={load}>Try again</button></p>
{:else}
	<p class="notice">Loading…</p>
{/if}

<style>
	.notice {
		padding: 30vh 20px;
		text-align: center;
		color: var(--text-2);
	}
</style>
