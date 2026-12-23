<script lang="ts">
	import { day } from '../format.ts';
	import type { Bucket } from '../metrics.ts';

	let { buckets, weekly }: { buckets: Bucket[]; weekly: boolean } = $props();

	let hovered = $state<number | null>(null);

	/** The axis ends on a round number, with whole steps because these are counts of items. */
	const axis = $derived.by(() => {
		const max = Math.max(1, ...buckets.map((bucket) => bucket.people + bucket.agents));
		const step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find((s) => max / s <= 4) ?? max;
		const top = Math.ceil(max / step) * step;
		return { top, ticks: Array.from({ length: top / step + 1 }, (_, i) => i * step) };
	});
	/** About ten date labels at most. */
	const labelEvery = $derived(Math.ceil(buckets.length / 10));
	const label = (bucket: Bucket) =>
		weekly ? `${day(bucket.from)} – ${day(bucket.to - 1)}` : day(bucket.from);
	const percent = (value: number) => `${(value / axis.top) * 100}%`;
</script>

<div class="head">
	<h2>Finished per {weekly ? 'week' : 'day'}</h2>
	<ul>
		<li><i class="people"></i>People only</li>
		<li><i class="agents"></i>With an agent</li>
	</ul>
</div>

<div class="plot" aria-hidden="true">
	{#each axis.ticks as tick (tick)}
		<div class="line" style:bottom={percent(tick)}><span>{tick}</span></div>
	{/each}
	<div class="columns">
		{#each buckets as bucket, i (bucket.from)}
			<div
				class={['slot', hovered === i && 'hovered']}
				role="presentation"
				onpointerenter={() => (hovered = i)}
				onpointerleave={() => (hovered = null)}
			>
				<div class="stack">
					{#if bucket.agents}
						<div class="agents" style:height={percent(bucket.agents)}></div>
					{/if}
					{#if bucket.people}
						<div class="people" style:height={percent(bucket.people)}></div>
					{/if}
				</div>
				{#if (buckets.length - 1 - i) % labelEvery === 0}
					<span class="date">{day(bucket.from)}</span>
				{/if}
				{#if hovered === i}
					<div class={['tip', i > buckets.length / 2 && 'left']}>
						<strong>{label(bucket)}</strong>
						<span><i class="people"></i>People only: {bucket.people}</span>
						<span><i class="agents"></i>With an agent: {bucket.agents}</span>
					</div>
				{/if}
			</div>
		{/each}
	</div>
</div>

<details>
	<summary>Show as table</summary>
	<table>
		<thead><tr><th>{weekly ? 'Week' : 'Day'}</th><th>People only</th><th>With an agent</th></tr></thead>
		<tbody>
			{#each buckets as bucket (bucket.from)}
				<tr><td>{label(bucket)}</td><td>{bucket.people}</td><td>{bucket.agents}</td></tr>
			{/each}
		</tbody>
	</table>
</details>

<style>
	.head,
	ul {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 16px;
	}
	h2 {
		font-size: 15px;
	}
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
		color: var(--text-2);
		font-size: 13px;
	}
	i {
		display: inline-block;
		width: 10px;
		height: 10px;
		margin-right: 6px;
		border-radius: 2px;
	}
	.people {
		background: var(--series-1);
	}
	.agents {
		background: var(--series-2);
	}
	.plot {
		position: relative;
		height: 160px;
		margin: 18px 0 26px 28px;
	}
	.line {
		position: absolute;
		inset-inline: 0;
		border-top: 1px solid var(--line);
	}
	.line span {
		position: absolute;
		right: 100%;
		margin-right: 8px;
		transform: translateY(-50%);
		color: var(--text-2);
		font-size: 12px;
	}
	.columns {
		position: absolute;
		inset: 0;
		display: flex;
	}
	.slot {
		position: relative;
		flex: 1;
	}
	.hovered {
		background: color-mix(in srgb, var(--text-2) 12%, transparent);
	}
	.stack {
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		gap: 2px;
		width: min(24px, 70%);
		height: 100%;
		margin: 0 auto;
	}
	.stack div {
		flex-shrink: 1;
	}
	.stack div:first-child {
		border-radius: 4px 4px 0 0;
	}
	.date {
		position: absolute;
		top: 100%;
		left: 50%;
		padding-top: 6px;
		transform: translateX(-50%);
		color: var(--text-2);
		font-size: 12px;
		white-space: nowrap;
	}
	.tip {
		position: absolute;
		z-index: 2;
		top: 0;
		left: calc(100% + 6px);
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 8px 10px;
		border: 1px solid var(--line);
		border-radius: 6px;
		background: var(--surface);
		font-size: 13px;
		white-space: nowrap;
		pointer-events: none;
	}
	.tip.left {
		right: calc(100% + 6px);
		left: auto;
	}
	details {
		color: var(--text-2);
		font-size: 13px;
	}
	summary {
		cursor: pointer;
	}
	th,
	td {
		padding: 3px 20px 3px 0;
		text-align: left;
	}
</style>
