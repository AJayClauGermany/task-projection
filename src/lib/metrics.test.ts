import { describe, expect, test } from 'vitest';
import { groupRuns } from './filters.ts';
import {
	DAY_MS,
	lastDays,
	needsAttention,
	personStats,
	runTime,
	summarize,
	throughput,
	timeInProgress
} from './metrics.ts';
import { demoData } from './sources/demo.ts';
import { aRun, anItem } from './testing.ts';

const period = { from: 100, to: 200 };

test('time in progress is clipped to the period and ignores other statuses', () => {
	const item = anItem({
		history: [
			{ status: 'todo', from: 0, to: 50 },
			{ status: 'in_progress', from: 50, to: 120 },
			{ status: 'in_review', from: 120, to: 180 },
			{ status: 'in_progress', from: 180, to: null }
		]
	});
	expect(timeInProgress(item, period)).toBe(20 + 20);
});

test('only a working session keeps counting without an end', () => {
	const open = { startedAt: 110, updatedAt: 130 };
	expect(runTime(aRun({ ...open, status: 'running' }), period)).toBe(90);
	expect(runTime(aRun({ ...open, status: 'needs_input' }), period)).toBe(20);
	expect(runTime(aRun({ ...open, startedAt: null }), period)).toBe(0);
	expect(runTime(aRun({ startedAt: 0, endedAt: 50 }), period)).toBe(0);
});

test('delegated work is credited to the agent, responsibility to the assignee', () => {
	const history = [{ status: 'in_progress' as const, from: 150, to: null }];
	const items = [
		anItem({ key: 'a', assignees: ['me'], delegates: ['bot'], history }),
		anItem({ key: 'b', assignees: ['me'], history })
	];
	const runs = groupRuns([aRun({ item: 'a', agent: 'bot', status: 'failed', updatedAt: 160 })]);
	const stats = new Map(personStats(items, runs, period).map((s) => [s.person, s]));
	expect(stats.get('me')).toMatchObject({
		open: 1,
		delegated: 1,
		timeInProgress: 50,
		runs: 0
	});
	expect(stats.get('bot')).toMatchObject({
		open: 1,
		delegated: 0,
		timeInProgress: 50,
		runs: 1,
		stuck: 1
	});
});

describe('needsAttention', () => {
	const now = 100 * DAY_MS;

	test('orders by urgency and uses only the newest session', () => {
		const items = [
			anItem({ key: 'quiet', updatedAt: now - 6 * DAY_MS }),
			anItem({ key: 'late', updatedAt: now, dueAt: now - 1 }),
			anItem({ key: 'asks', updatedAt: now }),
			anItem({ key: 'recovered', updatedAt: now }),
			anItem({ key: 'closed', status: 'done', closedAt: now, dueAt: now - 1 })
		];
		const runs = groupRuns([
			aRun({ key: 'r1', item: 'asks', status: 'needs_input', createdAt: 5 }),
			aRun({ key: 'r2', item: 'recovered', status: 'failed', createdAt: 1 }),
			aRun({ key: 'r3', item: 'recovered', status: 'running', createdAt: 2 }),
			aRun({ key: 'r4', item: 'closed', status: 'failed', createdAt: 2 })
		]);
		expect(needsAttention(items, runs, now).map((a) => [a.item.key, a.reason])).toEqual([
			['asks', 'needs_input'],
			['late', 'overdue'],
			['quiet', 'quiet']
		]);
	});

	test('agent activity counts as activity', () => {
		const items = [anItem({ key: 'x', updatedAt: 0 })];
		const runs = groupRuns([aRun({ item: 'x', status: 'running', updatedAt: now })]);
		expect(needsAttention(items, runs, now)).toEqual([]);
	});
});

test('the chart adds up to the summary in every range', () => {
	const now = Date.UTC(2026, 10, 3, 15);
	const data = demoData(now);
	const runs = groupRuns(data.runs);
	for (const days of [7, 14, 30, 84]) {
		const buckets = throughput(data.items, runs, days, now);
		const summary = summarize(data.items, runs, lastDays(days, now));
		expect(buckets).toHaveLength(days === 84 ? 12 : days);
		expect(buckets[0].from).toBe(lastDays(days, now).from);
		expect(buckets.reduce((sum, b) => sum + b.agents, 0)).toBe(summary.doneWithAgent);
		expect(buckets.reduce((sum, b) => sum + b.agents + b.people, 0)).toBe(summary.done);
	}
});
