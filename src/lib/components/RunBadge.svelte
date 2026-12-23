<script lang="ts">
	import { RUN_STATUSES, type RunStatus } from '../model.ts';

	let { status }: { status: RunStatus } = $props();

	const ICON: Record<RunStatus, string> = {
		queued: '…',
		running: '▶',
		needs_input: '?',
		done: '✓',
		failed: '!',
		stale: '–'
	};
</script>

<span class="badge {status}"><b aria-hidden="true">{ICON[status]}</b>{RUN_STATUSES[status]}</span>

<style>
	.badge {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		font-size: 13px;
		white-space: nowrap;
	}
	b {
		display: grid;
		place-items: center;
		width: 16px;
		height: 16px;
		border-radius: 50%;
		background: var(--text-2);
		color: var(--surface);
		font-size: 10px;
		line-height: 1;
	}
	.running b {
		background: var(--series-1);
		color: #fff;
	}
	.needs_input b {
		background: var(--warning);
		color: #191919;
	}
	.failed b {
		background: var(--critical);
		color: #fff;
	}
	.done b {
		background: var(--good);
		color: #fff;
	}
</style>
