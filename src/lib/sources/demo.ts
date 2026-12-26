import {
	STATUSES,
	type AgentRun,
	type Choices,
	type Comment,
	type Connection,
	type Details,
	type Health,
	type Key,
	type Milestone,
	type Person,
	type Project,
	type PullRequest,
	type RunStatus,
	type Status,
	type StatusSpan,
	type WorkItem
} from '../model.ts';
import { parsePullUrl } from '../pulls.ts';
import type { Batch, PullResult, TaskSource } from './types.ts';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export const DEMO_CONNECTION: Connection = {
	provider: 'demo',
	workspaceId: 'demo',
	workspaceName: 'Demo workspace',
	viewerId: 'Amara',
	viewerName: 'Amara'
};

/** An ordinary account, which the team uses for its bot. */
const BOT = 'Acme Bot';
export const DEMO_BOTS = ['acme-bot'];

const HUMANS = ['Amara', 'Bastian', 'Chiyo', 'Dario', 'Elif', 'Femi'];
const AGENTS = ['Coding agent', 'Triage agent', 'Docs agent'];
const TEAMS = [
	{ id: 'WEB', name: 'Web', projects: ['Checkout redesign', 'Accessibility'] },
	{
		id: 'API',
		name: 'Platform',
		projects: ['Public API v2', 'Cost reduction']
	},
	{ id: 'MOB', name: 'Mobile', projects: ['Offline mode'] }
];
/** In days from today. */
const PLANS: Record<
	string,
	{
		start?: number;
		due?: number;
		health?: Health;
		milestones: [string, number][];
	}
> = {
	'Checkout redesign': {
		start: -60,
		due: 24,
		health: 'on_track',
		milestones: [
			['Design approved', -35],
			['Beta', 6],
			['Launch', 24]
		]
	},
	Accessibility: {
		start: -30,
		due: 45,
		health: 'on_track',
		milestones: [['Audit passed', 40]]
	},
	'Public API v2': {
		start: -75,
		due: 12,
		health: 'at_risk',
		milestones: [
			['Feature complete', -4],
			['General availability', 12]
		]
	},
	'Cost reduction': {
		start: -50,
		due: -5,
		milestones: [['Move to spot instances', -12]]
	},
	'Offline mode': { milestones: [['Prototype', 18]] }
};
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

function demoPulls(i: number, repository: string, status: Status): PullRequest[] {
	const states: Partial<Record<Status, PullRequest['state'][]>> = {
		in_progress: ['draft', null],
		in_review: ['open', 'approved', 'changes_requested'],
		done: ['merged']
	};
	const options = states[status];
	const state = options?.[i % options.length];
	if (!state) return [];
	const link = parsePullUrl(
		`https://git.example.com/acme/${repository.toLowerCase()}/pull/${400 + i}`
	)!;
	return [{ ...link, title: 'The change for this item', state, checks: null }];
}

export function demoData(now: number, count = 180): Required<Omit<Batch, 'removedItems'>> {
	const next = random(7);
	const between = (min: number, max: number) => min + next() * (max - min);
	const pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)];
	const key = (id: string) => `demo:${id}`;

	const people: Person[] = [
		...[...HUMANS, BOT].map((name) => ({ name, kind: 'human' as const })),
		...AGENTS.map((name) => ({ name, kind: 'agent' as const }))
	].map(({ name, kind }) => ({
		key: key(name),
		name,
		handle: name.toLowerCase().replaceAll(' ', '-'),
		kind,
		avatarUrl: null,
		active: true,
		links: []
	}));

	const projects: Project[] = [];
	const milestones: Milestone[] = [];
	for (const [name, plan] of Object.entries(PLANS)) {
		projects.push({
			key: key(name),
			name,
			url: null,
			startAt: plan.start === undefined ? null : now + plan.start * DAY,
			dueAt: plan.due === undefined ? null : now + plan.due * DAY,
			closedAt: null,
			progress: null,
			health: plan.health ?? null
		});
		for (const [title, due] of plan.milestones) {
			milestones.push({
				key: key(`${name}/${title}`),
				name: title,
				project: key(name),
				team: null,
				dueAt: now + due * DAY,
				done: due < -20,
				progress: null
			});
		}
	}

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
		const agent = key(next() < 0.5 ? BOT : next() < 0.6 ? AGENTS[0] : pick(AGENTS));
		const project = next() < 0.8 ? key(pick(team.projects)) : null;
		// Finished work belongs to the milestones that are already over.
		const plan = milestones.filter(
			(m) => m.project === project && m.done === (closed && next() < 0.5)
		);
		const responsible = worked || next() < 0.6 ? [key(pick(HUMANS))] : [];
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
			// The provider does not know that the bot's account is one: it is just another assignee.
			assignees: delegated && agent === key(BOT) ? [...responsible, agent] : responsible,
			delegates: delegated && agent !== key(BOT) ? [agent] : [],
			team: key(team.id),
			projects: project ? [project] : [],
			milestone: plan.length ? pick(plan).key : null,
			labels: next() < 0.7 ? [pick(LABELS)] : [],
			pullRequests: demoPulls(i, team.name, status),
			autoLink: `${team.id}-${100 + i}`.toLowerCase(),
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
				account: null,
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
		projects,
		milestones
	};
}

function demoComments({ items, runs, people }: ReturnType<typeof demoData>, key: Key): Comment[] {
	const item = items.find((candidate) => candidate.key === key);
	const run = runs.find((candidate) => candidate.item === key);
	const agent = people.find((person) => person.key === run?.agent);
	const owner = people.find((person) => person.key === item?.assignees[0]);
	if (!run || !agent || !owner) return [];
	const colleague = people.find((person) => person.kind === 'human' && person !== owner)!;

	const start = run.startedAt ?? run.createdAt;
	const say = (id: number, author: Person, body: string, at: number): Comment => ({
		key: `${key}/${id}`,
		author,
		body,
		url: '#',
		createdAt: at
	});
	const comments = [
		say(
			1,
			colleague,
			`@${owner.handle} do we still want this before the release?`,
			start - 3 * HOUR
		),
		say(2, owner, `Yes. @${agent.handle} please take this one and keep the change small.`, start)
	];
	if (run.status === 'needs_input') {
		comments.push(say(3, agent, `@${owner.handle} ${run.summary}`, run.updatedAt));
	} else if (run.status !== 'running' && run.summary) {
		comments.push(say(3, agent, run.summary, run.updatedAt));
	}
	return comments;
}

/** Made-up data, so the app can be tried without an account. */
export class DemoSource implements TaskSource {
	readonly connection = DEMO_CONNECTION;
	readonly persist = false;

	readonly #data = demoData(Date.now());
	readonly #items = new Map(this.#data.items.map((item) => [item.key, item]));
	readonly #people = this.#data.people.filter((person) => person.kind === 'human');
	/** What the visitor wrote. Gone with the next visit. */
	readonly #written = new Map<Key, { description?: string; comments: Comment[] }>();

	#writtenOn(key: Key) {
		const written = this.#written.get(key) ?? { comments: [] };
		this.#written.set(key, written);
		return written;
	}

	#change(key: Key, fields: Partial<WorkItem>): Batch {
		const item = { ...this.#items.get(key)!, ...fields, updatedAt: Date.now() };
		this.#items.set(key, item);
		return { items: [item] };
	}

	async details(key: Key): Promise<Details> {
		const { description, comments } = this.#writtenOn(key);
		return {
			description: description ?? 'This is where the description of the task goes.',
			comments: [...demoComments(this.#data, key), ...comments]
		};
	}

	async choices(key: Key): Promise<Choices> {
		const item = this.#items.get(key)!;
		return {
			statuses: STATUSES.map(({ id }) => ({ id, name: STATUS_NAMES[id], status: id })),
			status: item.status,
			assignees: this.#people.map((person) => ({ id: person.key, person })),
			assigned: item.assignees,
			several: true
		};
	}

	async comment(key: Key, body: string): Promise<Comment> {
		const me = `demo:${DEMO_CONNECTION.viewerId}`;
		const { comments } = this.#writtenOn(key);
		const comment: Comment = {
			key: `${key}/written-${comments.length}`,
			author: this.#people.find((person) => person.key === me)!,
			body,
			url: '#',
			createdAt: Date.now()
		};
		comments.push(comment);
		return comment;
	}

	async setStatus(key: Key, choice: string): Promise<Batch> {
		const status = choice as Status;
		const now = Date.now();
		const history = this.#items
			.get(key)!
			.history.map((span) => (span.to === null ? { ...span, to: now } : span));
		return this.#change(key, {
			status,
			statusName: STATUS_NAMES[status],
			history: [...history, { status, from: now, to: null }],
			closedAt: status === 'done' || status === 'canceled' ? now : null
		});
	}

	async setAssignees(key: Key, _before: Key[], after: Key[]): Promise<Batch> {
		return this.#change(key, { assignees: after });
	}

	async linkPullRequest(key: Key, url: string): Promise<Batch> {
		const link = { ...parsePullUrl(url)!, title: url, state: null, checks: null };
		return this.#change(key, {
			pullRequests: [...this.#items.get(key)!.pullRequests, link]
		});
	}

	async createItem(team: Key, title: string, description: string): Promise<Batch> {
		const now = Date.now();
		const identifier = `${team.slice('demo:'.length)}-${100 + this.#items.size}`;
		const key = `demo:${identifier}`;
		this.#writtenOn(key).description = description;
		return this.#change(key, {
			key,
			provider: 'demo',
			identifier,
			title,
			url: '',
			status: 'backlog',
			statusName: STATUS_NAMES.backlog,
			priority: 0,
			estimate: null,
			assignees: [],
			delegates: [],
			team,
			projects: [],
			milestone: null,
			labels: [],
			pullRequests: [],
			autoLink: identifier.toLowerCase(),
			createdAt: now,
			startedAt: null,
			closedAt: null,
			dueAt: null,
			history: [{ status: 'backlog', from: now, to: null }],
			links: []
		});
	}

	async pull(cursor: string | null, emit: (batch: Batch) => void): Promise<PullResult> {
		if (!cursor) emit(this.#data);
		return { cursor: 'done', missing: [] };
	}
}
