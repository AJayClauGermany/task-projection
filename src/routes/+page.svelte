<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let checking = $state(false);
	const message = $derived(form?.message ?? data.error);
</script>

<svelte:head>
	<title>Task Projection</title>
	<meta name="description" content="See what people and agents are working on, in one place." />
</svelte:head>

<main>
	<h1>Task Projection</h1>
	<p class="lead">See what your people and your agents are working on, side by side.</p>

	{#if message}<p class="error" role="alert">{message}</p>{/if}

	{#if data.canUseOAuth}
		<a class="button primary" href={resolve('/auth/linear')} data-sveltekit-reload>
			Continue with Linear
		</a>
	{/if}

	{#if data.canStoreSession}
		{#if data.canUseOAuth}<p class="or">or</p>{/if}
		<form
			method="POST"
			action="?/key"
			{@attach enhance(() => {
				checking = true;
				return async ({ update }) => {
					await update();
					checking = false;
				};
			})}
		>
			<label for="apiKey">Linear API key</label>
			<input
				id="apiKey"
				name="apiKey"
				type="password"
				autocomplete="off"
				placeholder="lin_api_…"
				required
			/>
			<p class="hint">
				Create one under <a
					href="https://linear.app/settings/account/security"
					target="_blank"
					rel="noreferrer">Linear, Security &amp; access</a
				>. Read access is enough. It is kept only in an encrypted cookie in this browser.
			</p>
			<button class="button" disabled={checking}>{checking ? 'Checking…' : 'Connect'}</button>
		</form>
	{:else}
		<p class="hint">
			Connecting Linear needs a <code>SESSION_SECRET</code> on the server. The README explains the setup.
		</p>
	{/if}

	<p class="demo"><a href={resolve('/demo')}>Look around with demo data</a></p>
</main>

<style>
	main {
		max-width: 400px;
		margin: 0 auto;
		padding: 18vh 20px 40px;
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
	.button {
		display: block;
		width: 100%;
		padding: 10px 16px;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--text);
		font: inherit;
		font-weight: 600;
		text-align: center;
		text-decoration: none;
		cursor: pointer;
	}
	.button:disabled {
		opacity: 0.6;
		cursor: default;
	}
	.primary {
		background: #2370cd;
		border-color: #2370cd;
		color: #fff;
	}
	form {
		display: flex;
		flex-direction: column;
		gap: 8px;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: var(--surface);
		padding: 14px 16px;
	}
	input {
		padding: 9px 10px;
		border: 1px solid var(--line);
		border-radius: 6px;
		background: var(--page);
		color: inherit;
		font: inherit;
	}
	label {
		font-weight: 600;
	}
	.hint {
		color: var(--text-2);
		font-size: 13px;
	}
	.or {
		color: var(--text-2);
	}
	.error {
		padding: 10px 12px;
		border-left: 3px solid var(--critical);
		background: var(--surface);
	}
	.or,
	.demo {
		text-align: center;
	}
</style>
