import type {
	AgentRun,
	Connection,
	Person,
	RunStatus,
	Status,
	StatusSpan,
	WorkItem
} from '../model.ts';
import type { Batch, PullResult, TaskSource } from './types.ts';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export const DEMO_CONNECTION: Connection = {
	provider: 'demo',
	workspaceId: 'demo',
	workspaceName: 'Demo workspace',
	viewerId: 'demo',
	viewerName: 'You'
};

const HUMANS = ['Amara', 'Bastian', 'Chiyo', 'Dario', 'Elif', 'Femi'];
const AGENTS = ['Coding agent', 'Triage agent', 'Docs agent'];
const TEAMS = [
	{ id: 'WEB', name: 'Web', projects: ['Checkout redesign', 'Accessibility'] },
	{ id: 'API', name: 'Platform', projects: ['Public API v2', 'Cost reduction'] },
	{ id: 'MOB', name: 'Mobile', projects: ['Offline mode'] }
];
const LABELS = [
	{ name: 'Bug', color: '#dc3c3d' },
	{ name: 'Feature', color: '#6a4ce2' },
	{ name: 'Improvement', color: '#257de0' },
	{ name: 'Tech debt', color: '#8a8a8a' }
];
const VERBS = ['Fix', 'Add', 'Refactor', 'Document', 'Speed up', 'Test', 'Migrate', 'Simplify'];
const THINGS = [
	'address autocomplete',
	'webhook retries',
	'session expiry',
	'invoice export',
	'search ranking',
	'image uploads',
	'push notification opt-in',
	'rate limit headers',
	'keyboard navigation',
	'audit log paging',
	'sync conflict handling',
	'error messages on payment',
	'database connection pooling',
	'onboarding checklist'
];

const STATUS_NAMES: Record<Status, string> = {
	triage: 'Triage',
	backlog: 'Backlog',
	todo: 'Todo',
	in_progress: 'In Progress',
	in_review: 'In Review',
	done: 'Done',
	canceled: 'Canceled'
};

/** Small seeded generator (mulberry32): the demo looks the same on every visit. */
function random(seed: number) {
	return () => {
		seed = (seed + 0x6d2b79f5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export function demoData(now: number, count = 180): Required<Omit<Batch, 'removedItems'>> {
	const next = random(7);
	const between = (min: number, max: number) => min + next() * (max - min);
	const pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)];
	const key = (id: string) => `demo:${id}`;

	const people: Person[] = [
		...HUMANS.map((name) => ({ name, kind: 'human' as const })),
		...AGENTS.map((name) => ({ name, kind: 'agent' as const }))
	].map(({ name, kind }) => ({ key: key(name), name, kind, avatarUrl: null, active: true, links: [] }));

	const items: WorkItem[] = [];
	const runs: AgentRun[] = [];

	for (let i = 0; i < count; i++) {
		const team = pick(TEAMS);
		const roll = next();
		const status: Status =
			roll < 0.5
				? 'done'
				: roll < 0.54
					? 'canceled'
					: roll < 0.66
						? 'in_progress'
						: roll < 0.74
							? 'in_review'
							: roll < 0.86
								? 'todo'
								: roll < 0.96
									? 'backlog'
									: 'triage';
		const closed = status === 'done' || status === 'canceled';
		const worked = status === 'done' || status === 'in_progress' || status === 'in_review';
		const delegated = worked && next() < 0.45;

		// Built backwards from its last change, so every item is consistent with its own history.
		const lastChange = now - (closed ? between(0.05, 60) * DAY : between(0.02, 7) * DAY);
		const history: StatusSpan[] = [{ status, from: lastChange, to: null }];
		const before = (previous: Status, length: number) => {
			const to = history[0].from;
			history.unshift({ status: previous, from: to - length, to });
		};
		if (status === 'done') before('in_review', between(1, 30) * HOUR);
		if (status === 'done' || status === 'in_review') {
			before('in_progress', delegated ? between(0.5, 10) * HOUR : between(4, 90) * HOUR);
		}
		if (status !== 'triage' && status !== 'backlog') before('backlog', between(1, 14) * DAY);

		const work = history.find((span) => span.status === 'in_progress');
		const agent = key(delegated ? (next() < 0.7 ? AGENTS[0] : pick(AGENTS)) : AGENTS[0]);
		const item: WorkItem = {
			key: key(`item-${i}`),
			provider: 'demo',
			identifier: `${team.id}-${100 + i}`,
			title: `${pick(VERBS)} ${pick(THINGS)}`,
			url: '',
			status,
			statusName: STATUS_NAMES[status],
			priority: Math.floor(between(0, 5)),
			estimate: pick([null, 1, 2, 3, 5]),
			assignees: worked || next() < 0.6 ? [key(pick(HUMANS))] : [],
			delegates: delegated ? [agent] : [],
			team: key(team.id),
			projects: next() < 0.8 ? [key(pick(team.projects))] : [],
			labels: next() < 0.7 ? [pick(LABELS)] : [],
			createdAt: history[0].from,
			updatedAt: lastChange,
			startedAt: work?.from ?? null,
			closedAt: closed ? lastChange : null,
			dueAt: next() < 0.25 ? now + between(-4, 14) * DAY : null,
			history,
			links: []
		};
		items.push(item);

		if (delegated && work) {
			const live: RunStatus = pick(['running', 'running', 'needs_input', 'failed']);
			const runStatus: RunStatus = status === 'in_progress' ? live : 'done';
			const startedAt =
				runStatus === 'running' ? now - between(0.1, 3) * HOUR : work.from + 2 * 60 * 1000;
			const endedAt =
				runStatus === 'running' || runStatus === 'needs_input'
					? null
					: Math.min(work.to ?? now, startedAt + between(0.2, 6) * HOUR);
			runs.push({
				key: key(`run-${i}`),
				item: item.key,
				agent,
				status: runStatus,
				summary: {
					queued: null,
					running: 'Writing the change and running the test suite.',
					needs_input: 'Two approaches are possible. Which one should I take?',
					done: 'Opened a pull request with tests.',
					failed: 'The build failed and I could not fix it.',
					stale: null
				}[runStatus],
				url: null,
				createdAt: startedAt,
				updatedAt: endedAt ?? (runStatus === 'running' ? now : startedAt + 20 * 60 * 1000),
				startedAt,
				endedAt
			});
		}
	}

	return {
		items,
		runs,
		people,
		teams: TEAMS.map((team) => ({ key: key(team.id), name: team.name })),
		projects: TEAMS.flatMap((team) => team.projects.map((name) => ({ key: key(name), name })))
	};
}

/** Made-up data, so the app can be tried without an account. */
export class DemoSource implements TaskSource {
	readonly connection = DEMO_CONNECTION;
	readonly persist = false;

	async pull(cursor: string | null, emit: (batch: Batch) => void): Promise<PullResult> {
		if (!cursor) emit(demoData(Date.now()));
		return { cursor: 'done', missing: [] };
	}
}
