import { afterEach, describe, expect, test, vi } from 'vitest';
import { priorityFromName, statusFromName } from '../common.ts';
import { RateLimitError, SignedOutError, type Batch } from '../types.ts';
import {
	normalizeIssue,
	type GitHubActor,
	type GitHubEvent,
	type GitHubIssue,
	type GitHubPullRequest
} from './normalize.ts';
import { GitHubSource } from './source.ts';

const REPO = { id: 'R_1', name: 'web', nameWithOwner: 'Acme/web' };
const NOW = Date.parse('2026-03-10T00:00:00Z');
const on = (day: number) => `2026-03-${String(day).padStart(2, '0')}T00:00:00Z`;

const ada: GitHubActor = {
	__typename: 'User',
	databaseId: 7,
	login: 'ada',
	name: 'Ada'
};
const copilot: GitHubActor = {
	__typename: 'Bot',
	databaseId: 9,
	login: 'copilot-swe-agent'
};

const issue = (fields: Partial<GitHubIssue> = {}): GitHubIssue => ({
	id: 'I_1',
	number: 7,
	title: 'Title',
	url: 'https://github.com/Acme/web/issues/7',
	state: 'OPEN',
	stateReason: null,
	createdAt: on(1),
	updatedAt: on(9),
	closedAt: null,
	status: null,
	milestone: null,
	labels: { nodes: [] },
	assignedActors: { nodes: [] },
	issueFieldValues: { nodes: [] },
	projectItems: { nodes: [] },
	closedByPullRequestsReferences: { nodes: [] },
	timelineItems: { pageInfo: { hasPreviousPage: false }, nodes: [] },
	...fields
});
const pull = (fields: Partial<GitHubPullRequest> = {}): GitHubPullRequest => ({
	id: 'PR_1',
	number: 8,
	title: 'Fix it',
	url: '',
	state: 'OPEN',
	isDraft: false,
	headRefName: 'fix-it',
	createdAt: on(5),
	updatedAt: on(6),
	closedAt: null,
	author: ada,
	...fields
});
const board = (status: string | null, priority?: string) => ({
	nodes: [
		{
			project: { id: 'P_1', title: 'Roadmap', closed: false },
			status: status ? { name: status } : null,
			priority: priority ? { name: priority } : null,
			estimate: { number: 3 }
		}
	]
});
const move = (day: number, previousStatus: string, status: string): GitHubEvent => ({
	__typename: 'ProjectV2ItemStatusChangedEvent',
	createdAt: on(day),
	previousStatus,
	status,
	project: { id: 'P_1' }
});
const timeline = (...nodes: GitHubEvent[]) => ({
	pageInfo: { hasPreviousPage: false },
	nodes
});
const normalize = (fields: Partial<GitHubIssue>) => normalizeIssue(issue(fields), REPO, NOW);
const days = (fields: Partial<GitHubIssue>) =>
	normalize(fields).item.history.map((span) => [span.status, new Date(span.from).getUTCDate()]);

describe('status', () => {
	const status = (fields: Partial<GitHubIssue>) => {
		const { item } = normalize(fields);
		return [item.status, item.statusName];
	};

	test('comes from the issue, else its board, else its pull requests and assignees', () => {
		const pulls = { nodes: [pull()] };
		const own = { name: 'Building', category: { key: 'started' } };
		const everything = {
			status: own,
			projectItems: board('Ready'),
			closedByPullRequestsReferences: pulls
		};
		expect(status(everything)).toEqual(['in_progress', 'Building']);
		expect(status({ ...everything, status: null })).toEqual(['todo', 'Ready']);
		expect(status({ closedByPullRequestsReferences: pulls })).toEqual([
			'in_review',
			'Open pull request'
		]);
		expect(
			status({
				closedByPullRequestsReferences: { nodes: [pull({ isDraft: true })] }
			})
		).toEqual(['in_progress', 'Draft pull request']);
		expect(status({ assignedActors: { nodes: [ada] } })).toEqual(['todo', 'Open']);
		expect(status({})).toEqual(['backlog', 'Open']);
	});

	test('closed is final, whatever the board says', () => {
		const closed = {
			state: 'CLOSED' as const,
			closedAt: on(4),
			projectItems: board('In progress')
		};
		expect(status({ ...closed, stateReason: 'COMPLETED' })[0]).toBe('done');
		expect(status({ ...closed, stateReason: 'NOT_PLANNED' })[0]).toBe('canceled');
	});

	test('reads common names', () => {
		const names = ['Todo', 'To do', 'Not started', 'In progress', 'In review', 'Done', 'Q3 bets'];
		expect(names.map(statusFromName)).toEqual([
			'todo',
			'todo',
			'todo',
			'in_progress',
			'in_review',
			'done',
			null
		]);
		expect(['P0', 'priority: high', 'Medium', 'whatever'].map(priorityFromName)).toEqual([
			1, 2, 3, 0
		]);
	});
});

describe('history', () => {
	test('follows the board, and closing and reopening', () => {
		expect(
			days({
				state: 'CLOSED',
				stateReason: 'COMPLETED',
				closedAt: on(8),
				projectItems: board('Done'),
				timelineItems: timeline(
					move(2, 'Backlog', 'In progress'),
					move(3, 'In progress', 'In review'),
					{
						__typename: 'ClosedEvent',
						createdAt: on(4),
						stateReason: 'COMPLETED'
					},
					{ __typename: 'ReopenedEvent', createdAt: on(6) },
					{
						__typename: 'ClosedEvent',
						createdAt: on(8),
						stateReason: 'COMPLETED'
					},
					move(8, 'In review', 'Done')
				)
			})
		).toEqual([
			['backlog', 1],
			['in_progress', 2],
			['in_review', 3],
			['done', 4],
			['in_review', 6],
			['done', 8]
		]);
	});

	test('without a board, assignment and pull requests stand in', () => {
		expect(
			days({
				assignedActors: { nodes: [ada] },
				closedByPullRequestsReferences: { nodes: [pull()] },
				timelineItems: timeline(
					{ __typename: 'AssignedEvent', createdAt: on(3) },
					{ __typename: 'AssignedEvent', createdAt: on(7) }
				)
			})
		).toEqual([
			['backlog', 1],
			['todo', 3],
			['in_review', 5]
		]);
	});

	test('is left out when it contradicts the current status', () => {
		const status = { name: 'Doing', category: { key: 'started' } };
		expect(days({ status })).toEqual([]);
	});

	test('an open issue on "Done" was finished when it got there', () => {
		const { item } = normalize({
			projectItems: board('Done'),
			timelineItems: timeline(move(4, 'In progress', 'Done'))
		});
		expect(item).toMatchObject({ status: 'done', closedAt: Date.parse(on(4)) });
	});
});

describe('people, agents and fields', () => {
	test('separates bots from people among the assignees', () => {
		const { item, people } = normalize({
			assignedActors: { nodes: [ada, copilot, null] }
		});
		expect(item).toMatchObject({
			assignees: ['github:7'],
			delegates: ['github:9']
		});
		expect(people.map(({ name, kind }) => [name, kind])).toEqual([
			['Ada', 'human'],
			['Copilot', 'agent']
		]);
	});

	test('sees agents in linked pull requests, by author or by branch', () => {
		const { runs, people } = normalize({
			closedByPullRequestsReferences: {
				nodes: [
					pull({
						id: 'a',
						author: copilot,
						isDraft: true,
						updatedAt: new Date(NOW).toISOString()
					}),
					pull({ id: 'b', author: copilot, isDraft: true }),
					pull({ id: 'c', headRefName: 'claude/fix-it', state: 'MERGED' }),
					pull({ id: 'd', headRefName: 'codex/fix-it', state: 'CLOSED' }),
					pull({ id: 'e', headRefName: 'claude' }),
					pull({ id: 'f', author: { ...copilot, login: 'dependabot' } }),
					pull({ id: 'g', author: null })
				]
			}
		});
		// Pull requests of people are only told apart once it is known whose account is a bot's.
		expect(runs.pop()).toMatchObject({
			agent: 'github:7',
			account: 'github:7'
		});
		expect(runs.map(({ agent, status }) => [agent, status])).toEqual([
			['github:9', 'running'],
			['github:9', 'stale'],
			['github:agent-claude', 'done'],
			['github:agent-codex', 'failed']
		]);
		expect(people.map(({ name }) => name)).toEqual(['Copilot', 'Claude Code', 'Ada', 'Codex']);
	});

	test('reads priority, estimate, projects and due date from where GitHub keeps them', () => {
		const milestone = {
			id: 'M_1',
			title: 'v1.0',
			dueOn: '2026-04-01T07:00:00Z',
			closed: false,
			progressPercentage: 40
		};
		const { item, milestones } = normalize({
			projectItems: board('Todo', 'P1'),
			milestone
		});
		expect(item).toMatchObject({
			identifier: 'web#7',
			team: 'github:R_1',
			priority: 2,
			estimate: 3,
			projects: ['github:P_1'],
			milestone: 'github:M_1',
			dueAt: new Date(2026, 3, 2).getTime() - 1,
			links: ['github:acme/web#7']
		});
		expect(milestones).toMatchObject([
			{
				name: 'v1.0',
				project: null,
				team: 'github:R_1',
				done: false,
				progress: 0.4
			}
		]);

		const labels = { nodes: [{ name: 'priority: low', color: 'aabbcc' }] };
		expect(normalize({ labels }).item).toMatchObject({
			priority: 4,
			labels: [{ name: 'priority: low', color: '#aabbcc' }]
		});
		const fields = {
			nodes: [
				{ name: 'Urgent', field: { name: 'Priority' } },
				{ value: '2026-03-20', field: { name: 'Target date' } }
			]
		};
		expect(normalize({ issueFieldValues: fields, labels, milestone }).item).toMatchObject({
			priority: 1,
			dueAt: new Date(2026, 2, 21).getTime() - 1
		});
	});
});

describe('GitHubSource', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.useRealTimers();
	});

	const connection = {
		provider: 'github' as const,
		workspaceId: '7',
		workspaceName: 'GitHub',
		viewerId: '7',
		viewerName: 'Ada'
	};
	const page = <T>(nodes: T[], endCursor: string | null = null) => ({
		nodes,
		pageInfo: { hasNextPage: endCursor !== null, endCursor }
	});
	const repository = (id: string, updatedAt: string, open = 1, owner = 'Acme') => ({
		id,
		name: 'web',
		nameWithOwner: `${owner}/web`,
		open: { totalCount: open },
		latest: { nodes: [{ updatedAt }] }
	});

	type Call = Record<string, any>;
	function serve(repositories: object[], answer: (call: Call) => Response | object) {
		vi.useFakeTimers({ now: NOW });
		const calls: Call[] = [];
		vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
			if (url.endsWith('/repositories')) {
				return Response.json({
					data: { viewer: { repositories: page(repositories) } }
				});
			}
			const variables = JSON.parse(String(init.body));
			if (url.endsWith('/projects')) {
				const update = { status: 'OFF_TRACK', startDate: '2026-02-01', targetDate: '2026-05-01' };
				const nodes = variables.ids.map((id: string) => ({
					id,
					title: 'Roadmap',
					url: '',
					closedAt: null,
					statusUpdates: { nodes: [update] }
				}));
				return Response.json({ data: { nodes } });
			}
			calls.push(variables);
			const result = answer(variables);
			if (result instanceof Response) return result;
			return Response.json({ data: { node: { issues: result } } });
		});
		return calls;
	}
	const pullAll = async (cursor: string | null = null) => {
		const batches: Batch[] = [];
		const result = await new GitHubSource(connection).pull(cursor, (batch) => batches.push(batch));
		return {
			...result,
			projects: batches.flatMap((batch) => batch.projects ?? []),
			items: batches.flatMap((batch) => batch.items ?? []).map((item) => item.key),
			teams: batches.flatMap((batch) => batch.teams ?? []).map((team) => team.name)
		};
	};

	test('loads open and recently closed issues, page by page', async () => {
		const calls = serve([repository('R_1', on(9))], ({ states, after }) =>
			states[0] === 'CLOSED'
				? page([issue({ id: 'closed' })])
				: after
					? page([issue({ id: 'b' })])
					: page([issue({ id: 'a' }), null], 'next')
		);
		const { items, teams, missing } = await pullAll();
		expect(items).toEqual(['github:closed', 'github:a', 'github:b']);
		expect(teams).toEqual(['web']);
		expect(missing).toEqual([]);
		expect(calls.map((call) => call.since)).toEqual([
			'2025-12-10T00:00:00.000Z',
			undefined,
			undefined
		]);
	});

	test('loads the projects its issues are in, with the dates of their latest update', async () => {
		serve([repository('R_1', on(9))], () => page([issue({ projectItems: board('Todo') })]));
		expect((await pullAll()).projects).toMatchObject([
			{
				key: 'github:P_1',
				name: 'Roadmap',
				startAt: new Date(2026, 1, 1).getTime(),
				health: 'off_track'
			}
		]);
	});

	test('then asks only repositories that changed, and rereads open issues now and then', async () => {
		const repositories = [repository('R_1', on(8)), repository('R_2', on(8), 1, 'Other')];
		const calls = serve(repositories, () => page([]));
		const first = await pullAll();
		expect(first.teams).toEqual(['Acme/web', 'Other/web']);

		calls.length = 0;
		repositories[1] = repository('R_2', on(9), 1, 'Other');
		const second = await pullAll(first.cursor);
		expect(calls).toMatchObject([{ repository: 'R_2', since: on(8) }]);

		calls.length = 0;
		vi.setSystemTime(NOW + 16 * 60 * 1000);
		await pullAll(second.cursor);
		expect(calls.map((call) => [call.repository, call.states])).toEqual([
			['R_1', ['OPEN']],
			['R_2', ['OPEN']]
		]);
	});

	test('one unreadable repository does not stop the others and is tried again', async () => {
		const calls = serve([repository('R_1', on(9)), repository('R_2', on(9))], (call) =>
			call.repository === 'R_1'
				? Response.json({ message: 'Forbidden' }, { status: 403 })
				: page([issue()])
		);
		const { items, missing, cursor } = await pullAll();
		expect(items).toContain('github:I_1');
		expect(missing.map((part) => part.collection)).toContain('items');
		expect(missing[0].message).toBe('Acme/web could not be loaded.');

		calls.length = 0;
		await pullAll(cursor);
		expect(calls.map((call) => call.repository)).toEqual(['R_1']);
	});

	test('keeps what it got when GitHub leaves out a project', async () => {
		serve([repository('R_1', on(9))], () =>
			Response.json({
				data: { node: { issues: page([issue({ projectItems: null })]) } },
				errors: [{ type: 'FORBIDDEN', message: 'Resource not accessible' }]
			})
		);
		const { items, missing } = await pullAll();
		expect(items).toContain('github:I_1');
		expect(missing[0].message).toContain('Resource not accessible');
	});

	test('asks for less at a time when GitHub gives up on a query', async () => {
		const calls = serve([repository('R_1', on(9))], ({ first }) =>
			first > 20 ? new Response('', { status: 502 }) : page([issue()])
		);
		expect((await pullAll()).items).toHaveLength(2);
		expect(calls.map((call) => call.first)).toEqual([50, 16, 50, 16]);
	});

	test('reports a lost login, and limits that come with status 200', async () => {
		serve([repository('R_1', on(9))], () => new Response('', { status: 401 }));
		await expect(pullAll()).rejects.toBeInstanceOf(SignedOutError);
		const errors = [{ type: 'RATE_LIMITED', message: 'API rate limit exceeded' }];
		serve([repository('R_1', on(9))], () =>
			Response.json({ errors }, { headers: { 'retry-after': '600' } })
		);
		await expect(pullAll()).rejects.toMatchObject({ retryAfterMs: 600_000 });
		await expect(pullAll()).rejects.toBeInstanceOf(RateLimitError);
	});
});
