<script lang="ts">
	import { STATUS_LABEL, type Status } from '../model.ts';

	let { status, name = STATUS_LABEL[status] }: { status: Status; name?: string } = $props();
</script>

<span class="status"><i class={status} aria-hidden="true"></i>{name}</span>

<style>
	.status {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		white-space: nowrap;
	}
	/* A circle that fills up as work advances: the shape carries the meaning, not the color. */
	i {
		--fill: 0%;
		--ink: var(--text-2);
		width: 12px;
		height: 12px;
		flex: none;
		border: 2px solid var(--ink);
		border-radius: 50%;
		background: conic-gradient(var(--ink) var(--fill), transparent 0);
	}
	.triage,
	.backlog {
		border-style: dotted;
	}
	.in_progress {
		--ink: var(--series-1);
		--fill: 50%;
	}
	.in_review {
		--ink: var(--series-1);
		--fill: 80%;
	}
	.done {
		--ink: var(--good);
		--fill: 100%;
	}
	.canceled {
		--fill: 100%;
	}
</style>
