<script lang="ts">
	import { resolve } from '$app/paths';
	import { ForbiddenError, SignedOutError } from '../sources/types.ts';

	/** Why a change was not made. Shows nothing without an error. */
	let { error }: { error: unknown } = $props();
</script>

{#if error}
	<p role="alert">
		{error instanceof Error ? error.message : String(error)}
		{#if error instanceof ForbiddenError}
			<br />This login may not make that change. If it was made for reading only,
			<a href="{resolve('/')}?accounts">log in again</a>.
		{:else if error instanceof SignedOutError}
			<a href="{resolve('/')}?accounts">Log in again</a>
		{/if}
	</p>
{/if}

<style>
	p {
		margin-top: 10px;
		padding: 8px 12px;
		border-left: 3px solid var(--critical);
		background: var(--page);
		overflow-wrap: anywhere;
	}
</style>
