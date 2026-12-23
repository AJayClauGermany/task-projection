import { hasAgent, type RunsByItem } from './filters.ts';
import { isOpen, type AgentRun, type Key, type WorkItem } from './model.ts';

export const DAY_MS = 24 * 60 * 60 * 1000;
/** An item in progress that nobody touched for this long is worth a question. */
const QUIET_MS = 5 * DAY_MS;

export interface Period {
	from: number;
	to: number;
}

/** Going through the calendar keeps day edges at midnight across daylight saving changes. */
function midnight(now: number, offset: number): number {
	const today = new Date(now);
	return new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset).getTime();
}

/** The last `days` calendar days, today included. */
export const lastDays = (days: number, now: number): Period => ({
	from: midnight(now, 1 - days),
	to: now
});

const overlap = (from: number, to: number, period: Period) =>
	Math.max(0, Math.min(to, period.to) - Math.max(from, period.from));

/** Whoever does the work: the agents when the item is delegated, otherwise the assignees. */
export const workers = (item: WorkItem) =>
	item.delegates.length ? item.delegates : item.assignees;

/** Elapsed (not necessarily hands-on) time the item spent in progress during the period. */
export function timeInProgress(item: WorkItem, period: Period): number {
	let total = 0;
	for (const span of item.history) {
		if (span.status === 'in_progress') total += overlap(span.from, span.to ?? period.to, period);
	}
	return total;
}

/**
 * How long an agent session ran. Sessions waiting for a person have no end date, so only one that
 * is working right now is still counting.
 */
export function runTime(run: AgentRun, period: Period): number {
	if (run.startedAt === null) return 0;
	const end = run.endedAt ?? (run.status === 'running' ? period.to : run.updatedAt);
	return overlap(run.startedAt, end, period);
}

export const isOverdue = (item: WorkItem, now: number) =>
	isOpen(item.status) && item.dueAt !== null && item.dueAt < now;

export interface Summary {
	open: number;
	inProgress: number;
	inReview: number;
	done: number;
	doneWithAgent: number;
	overdue: number;
}

const doneIn = (item: WorkItem, period: Period) =>
	item.status === 'done' &&
	item.closedAt !== null &&
	item.closedAt >= period.from &&
	item.closedAt <= period.to;

export function summarize(items: WorkItem[], runs: RunsByItem, period: Period): Summary {
	const summary = {
		open: 0,
		inProgress: 0,
		inReview: 0,
		done: 0,
		doneWithAgent: 0,
		overdue: 0
	};
	for (const item of items) {
		if (isOpen(item.status)) summary.open++;
		if (item.status === 'in_progress') summary.inProgress++;
		if (item.status === 'in_review') summary.inReview++;
		if (isOverdue(item, period.to)) summary.overdue++;
		if (doneIn(item, period)) {
			summary.done++;
			if (hasAgent(item, runs)) summary.doneWithAgent++;
		}
	}
	return summary;
}

export interface Bucket {
	from: number;
	to: number;
	people: number;
	agents: number;
}

/** Items finished per day, or per week for periods longer than a month. */
export function throughput(
	items: WorkItem[],
	runs: RunsByItem,
	days: number,
	now: number
): Bucket[] {
	const size = days > 31 ? 7 : 1;
	const buckets: Bucket[] = [];
	for (let end = 1; end > 1 - days; end -= size) {
		buckets.unshift({
			from: midnight(now, end - size),
			to: midnight(now, end),
			people: 0,
			agents: 0
		});
	}
	for (const item of items) {
		if (item.status !== 'done' || item.closedAt === null) continue;
		const bucket = buckets.find((b) => item.closedAt! >= b.from && item.closedAt! < b.to);
		if (bucket) bucket[hasAgent(item, runs) ? 'agents' : 'people']++;
	}
	return buckets;
}

export interface PersonStats {
	person: Key;
	/** Open items this person or agent is working on, or will be. */
	open: number;
	inProgress: number;
	inReview: number;
	done: number;
	/** Open items they are responsible for but handed to an agent. */
	delegated: number;
	timeInProgress: number;
	runs: number;
	runTime: number;
	/** Sessions waiting for a person, failed or stalled right now. */
	stuck: number;
}

export function personStats(items: WorkItem[], runs: RunsByItem, period: Period): PersonStats[] {
	const stats = new Map<Key, PersonStats>();
	const of = (person: Key) => {
		let entry = stats.get(person);
		if (!entry) {
			entry = {
				person,
				open: 0,
				inProgress: 0,
				inReview: 0,
				done: 0,
				delegated: 0,
				timeInProgress: 0,
				runs: 0,
				runTime: 0,
				stuck: 0
			};
			stats.set(person, entry);
		}
		return entry;
	};

	for (const item of items) {
		for (const who of workers(item)) {
			const entry = of(who);
			if (isOpen(item.status)) entry.open++;
			if (item.status === 'in_progress') entry.inProgress++;
			if (item.status === 'in_review') entry.inReview++;
			if (doneIn(item, period)) entry.done++;
			entry.timeInProgress += timeInProgress(item, period);
		}
		if (item.delegates.length && isOpen(item.status)) {
			for (const person of item.assignees) of(person).delegated++;
		}

		for (const run of runs.get(item.key) ?? []) {
			if ((run.endedAt ?? run.updatedAt) < period.from && run.status !== 'running') continue;
			const entry = of(run.agent);
			entry.runs++;
			entry.runTime += runTime(run, period);
		}
		const latest = latestStuckRun(item, runs);
		if (latest) of(latest.agent).stuck++;
	}
	return [...stats.values()];
}

/** The newest session of an open item, if it cannot continue without someone stepping in. */
function latestStuckRun(item: WorkItem, runs: RunsByItem): AgentRun | null {
	const latest = runs.get(item.key)?.[0];
	if (!latest || !isOpen(item.status)) return null;
	const stuck =
		latest.status === 'needs_input' || latest.status === 'failed' || latest.status === 'stale';
	return stuck ? latest : null;
}

export type AttentionReason = 'needs_input' | 'failed' | 'stale' | 'overdue' | 'quiet';

export interface Attention {
	item: WorkItem;
	reason: AttentionReason;
	since: number;
	run: AgentRun | null;
}

const URGENCY: AttentionReason[] = ['needs_input', 'failed', 'stale', 'overdue', 'quiet'];

/** Items that need a person, most urgent reason first and longest waiting first within it. */
export function needsAttention(items: WorkItem[], runs: RunsByItem, now: number): Attention[] {
	const found: Attention[] = [];
	for (const item of items) {
		const run = latestStuckRun(item, runs);
		if (run) {
			found.push({
				item,
				run,
				reason: run.status as AttentionReason,
				since: run.updatedAt
			});
		} else if (isOverdue(item, now)) {
			found.push({ item, run: null, reason: 'overdue', since: item.dueAt! });
		} else if (item.status === 'in_progress') {
			const activeAt = Math.max(item.updatedAt, runs.get(item.key)?.[0]?.updatedAt ?? 0);
			if (now - activeAt > QUIET_MS) {
				found.push({ item, run: null, reason: 'quiet', since: activeAt });
			}
		}
	}
	return found.sort(
		(a, b) => URGENCY.indexOf(a.reason) - URGENCY.indexOf(b.reason) || a.since - b.since
	);
}
