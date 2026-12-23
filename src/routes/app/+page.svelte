<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Dashboard from '#lib/components/Dashboard.svelte';
	import type { Connection } from '#lib/model.ts';

	const REMEMBERED = 'tp:connections';

	let connections = $state.raw(remembered());
	let failed = $state(false);

	/** Opening with the accounts of the last visit shows cached data without waiting for the server. */
	function remembered(): Connection[] | null {
		try {
			return JSON.parse(localStorage.getItem(REMEMBERED) ?? 'null');
		} catch {
			return null;
		}
	}

	async function load() {
		failed = false;
		try {
			const response = await fetch(resolve('/api/connections'));
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			const current: Connection[] = await response.json();
			if (!current.length) {
				localStorage.removeItem(REMEMBERED);
				await goto(resolve('/'), { replace: true });
				return;
			}
			const text = JSON.stringify(current);
			if (text !== JSON.stringify(connections)) connections = current;
			localStorage.setItem(REMEMBERED, text);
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
