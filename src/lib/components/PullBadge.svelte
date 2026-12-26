<script lang="ts">
	import { PULL_STATES, type PullRequest } from '../model.ts';

	let { pull }: { pull: PullRequest } = $props();

	const CHECKS = {
		passing: 'checks pass',
		failing: 'checks fail',
		running: 'checks running'
	};
	const text = $derived(
		[pull.state && PULL_STATES[pull.state], pull.checks && CHECKS[pull.checks]]
			.filter(Boolean)
			.join(', ')
	);
</script>

<span class="pull {pull.state}" title="{pull.label}{text ? `: ${text}` : ''}">
	<i aria-hidden="true"></i>PR{text ? `: ${text}` : ' linked'}
</span>

<style>
	.pull {
		--ink: var(--text-2);
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 13px;
		white-space: nowrap;
	}
	/* Square, to tell it from the round marks of statuses and agent sessions. */
	i {
		width: 10px;
		height: 10px;
		flex: none;
		border: 2px solid var(--ink);
		border-radius: 3px;
	}
	.open {
		--ink: var(--series-1);
	}
	.changes_requested {
		--ink: var(--critical);
	}
	.approved,
	.merged {
		--ink: var(--good);
	}
	.merged i {
		background: var(--ink);
	}
</style>
