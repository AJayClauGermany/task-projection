<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { forget } from '../client/accounts.ts';
	import { PROVIDERS, type AccountProvider, type Connection } from '../model.ts';

	interface Props {
		provider: AccountProvider;
		canUseOAuth: boolean;
		keyPrefix: string;
		connection: Connection | null;
		error: string | null;
	}
	let { provider, canUseOAuth, keyPrefix, connection, error }: Props = $props();

	const KEYS: Record<AccountProvider, { name: string; url: string; page: string; note: string }> = {
		linear: {
			name: 'API key',
			url: 'https://linear.app/settings/account/security',
			page: 'Security & access',
			note: 'Read access is enough to look around. Changing things needs write access.'
		},
		github: {
			name: 'access token',
			url: 'https://github.com/settings/personal-access-tokens/new',
			page: 'Fine-grained tokens',
			note: 'Give it access to Issues and Pull requests, and to Projects of your organization: read to look around, write to change things.'
		}
	};

	const key = $derived(KEYS[provider]);
	const label = $derived(PROVIDERS[provider].label);
	let checking = $state(false);
</script>

<section aria-labelledby="{provider}-title">
	<h2 id="{provider}-title">{label}</h2>
	{#if error}<p class="error" role="alert">{error}</p>{/if}

	{#if connection}
		<p>
			Connected as {connection.viewerName}{connection.workspaceName === label
				? ''
				: ` in ${connection.workspaceName}`}.
		</p>
		{#if canUseOAuth}
			<p class="hint">
				Can it not change things?
				<a href={resolve('/auth/[provider]', { provider })} data-sveltekit-reload>Log in again</a>
				to renew what it may do.
			</p>
		{/if}
		<form
			method="POST"
			action={resolve('/auth/logout')}
			onsubmit={async (event) => {
				// Delete the local copy first: afterwards nobody here knows whose it was.
				event.preventDefault();
				const { currentTarget } = event;
				await forget(connection);
				currentTarget.submit();
			}}
		>
			<input type="hidden" name="provider" value={provider} />
			<button class="button">Disconnect {label}</button>
		</form>
	{:else}
		{#if canUseOAuth}
			<a
				class="button primary"
				href={resolve('/auth/[provider]', { provider })}
				data-sveltekit-reload
			>
				Continue with {label}
			</a>
			<p class="hint">or</p>
		{/if}
		<form
			method="POST"
			action="?/key&accounts"
			{@attach enhance(() => {
				checking = true;
				return async ({ update }) => {
					await update();
					checking = false;
				};
			})}
		>
			<input type="hidden" name="provider" value={provider} />
			<label for="{provider}-key">{label} {key.name}</label>
			<div class="key">
				<input
					id="{provider}-key"
					name="apiKey"
					type="password"
					autocomplete="off"
					placeholder="{keyPrefix}…"
					required
				/>
				<button class="button" disabled={checking}>
					{checking ? 'Checking…' : 'Connect'}
				</button>
			</div>
			<p class="hint">
				Create one under <a href={key.url} target="_blank" rel="noreferrer">{key.page}</a>.
				{key.note}
			</p>
		</form>
	{/if}
</section>

<style>
	h2 {
		font-size: 16px;
	}
	section,
	form {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	section {
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: var(--surface);
		padding: 14px 16px 16px;
	}
	.button {
		display: block;
		padding: 9px 16px;
		border: 1px solid var(--line);
		border-radius: 6px;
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
	.key {
		display: flex;
		gap: 8px;
	}
	.key input {
		flex: 1;
		min-width: 0;
		padding: 9px 10px;
		border: 1px solid var(--line);
		border-radius: 6px;
		background: var(--page);
		color: inherit;
		font: inherit;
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
