import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Batch } from '../types.ts';
import { ForbiddenError, RateLimitError, SignedOutError } from '../types.ts';
import { toStatus, toWorkItem, type LinearIssue } from './normalize.ts';
import { LinearSource } from './source.ts';

const STARTED = { id: 's1', name: 'In Progress', type: 'started' };
const REVIEW = { id: 's2', name: 'Code Review', type: 'started' };

const issue = (fields: Partial<LinearIssue> = {}): LinearIssue => ({
	id: 'i1',
	identifier: 'ENG-1',
	title: 'Title',
	url: 'https://linear.app/x/issue/ENG-1',
	branchName: 'ada/eng-1-title',
	priority: 2,
	estimate: null,
	dueDate: null,
	createdAt: '2026-01-01T00:00:00.000Z',
	updatedAt: '2026-01-02T00:00:00.000Z',
	startedAt: null,
	completedAt: null,
	canceledAt: null,
	archivedAt: null,
	trashed: null,
	state: REVIEW,
	team: { id: 't1' },
	project: null,
	projectMilestone: null,
	assignee: { id: 'u1' },
	delegate: { id: 'bot' },
	labels: { nodes: [{ name: 'Bug', color: '#f00' }] },
	stateHistory: { nodes: [] },
	attachments: { nodes: [] },
	syncedWith: null,
	...fields
});

describe('normalize', () => {
	test('maps workflow state types, and finds review states by name', () => {
		expect(toStatus(STARTED)).toBe('in_progress');
		expect(toStatus(REVIEW)).toBe('in_review');
		expect(toStatus({ name: 'Preview deploy', type: 'started' })).toBe('in_progress');
		expect(toStatus({ name: 'Todo', type: 'unstarted' })).toBe('todo');
		expect(toStatus({ name: 'Duplicate', type: 'duplicate' })).toBe('canceled');
	});

	test('builds a sorted history and skips states that no longer exist', () => {
		const item = toWorkItem(
			issue({
				stateHistory: {
					nodes: [
						{ stateId: 's2', startedAt: '2026-01-02T00:00:00Z', endedAt: null },
						{
							stateId: 'gone',
							startedAt: '2026-01-01T00:00:00Z',
							endedAt: '2026-01-01T01:00:00Z'
						},
						{
							stateId: 's1',
							startedAt: '2026-01-01T01:00:00Z',
							endedAt: '2026-01-02T00:00:00Z'
						}
					]
				}
			}),
			new Map([['s1', STARTED]])
		);
		expect(item?.history.map((span) => span.status)).toEqual(['in_progress', 'in_review']);
		expect(item).toMatchObject({
			key: 'linear:i1',
			assignees: ['linear:u1'],
			delegates: ['linear:bot']
		});
	});

	test('an item is due until the end of the local day', () => {
		const item = toWorkItem(issue({ dueDate: '2026-03-05' }), new Map());
		expect(item?.dueAt).toBe(new Date(2026, 2, 6).getTime() - 1);
	});

	test('knows its GitHub copy by node ID and by number', () => {
		const synced = {
			id: 'I_1',
			service: 'github',
			metadata: { owner: 'Acme', repo: 'Web', number: 7 }
		};
		const jira = { id: '10001', service: 'jira', metadata: null };
		const item = toWorkItem(issue({ syncedWith: [synced, jira] }), new Map());
		expect(item?.links).toEqual(['github:I_1', 'github:acme/web#7']);
	});

	test('finds pull requests among the attachments, with whatever is known about them', () => {
		const attachment = (url: string, metadata: Record<string, unknown> | null) => ({
			url,
			title: 'Fix it',
			metadata
		});
		const nodes = [
			attachment('https://github.com/Acme/web/pull/8', { status: 'inReview' }),
			attachment('https://github.com/Acme/web/pull/9', { status: 'open', draft: true }),
			attachment('https://gitlab.com/acme/apps/api/-/merge_requests/3', { state: 'merged' }),
			attachment('https://github.com/Acme/web/pull/10', null),
			attachment('https://example.com/design', { status: 'open' })
		];
		const item = toWorkItem(issue({ attachments: { nodes } }), new Map());
		expect(item?.pullRequests.map(({ label, state }) => [label, state])).toEqual([
			['web#8', 'open'],
			['web#9', 'draft'],
			['api#3', 'merged'],
			['web#10', null]
		]);
		expect(item?.autoLink).toBe('ada/eng-1-title');
	});

	test('drops deleted and abandoned issues but keeps archived finished ones', () => {
		const archivedAt = '2026-02-01T00:00:00Z';
		expect(toWorkItem(issue({ trashed: true }), new Map())).toBeNull();
		expect(toWorkItem(issue({ archivedAt }), new Map())).toBeNull();
		expect(toWorkItem(issue({ archivedAt, completedAt: archivedAt }), new Map())).not.toBeNull();
	});
});

describe('LinearSource', () => {
	afterEach(() => vi.unstubAllGlobals());

	const connection = {
		provider: 'linear' as const,
		workspaceId: 'w',
		workspaceName: 'W',
		viewerId: 'u1',
		viewerName: 'U'
	};

	/** Answers each operation with its pages in turn, repeating the last one. */
	function serve(answers: Record<string, unknown[][]>) {
		const calls: { op: string; variables: Record<string, any> }[] = [];
		vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
			const op = url.split('/').pop()!;
			const variables = JSON.parse(String(init.body));
			calls.push({ op, variables });
			const pages = answers[op] ?? [[]];
			const index = Number(variables.after ?? 0);
			const fields: Record<string, string> = {
				states: 'workflowStates',
				milestones: 'projectMilestones'
			};
			const field = fields[op] ?? op;
			const hasNextPage = index + 1 < pages.length;
			return Response.json({
				data: {
					[field]: {
						nodes: pages[index],
						pageInfo: {
							hasNextPage,
							endCursor: hasNextPage ? String(index + 1) : null
						}
					}
				}
			});
		});
		return calls;
	}

	test('pages through a full load, then asks only for changes', async () => {
		const newest = '2026-12-20T00:00:00.000Z';
		const calls = serve({
			issues: [[issue({ updatedAt: newest })], [issue({ id: 'i2' })]]
		});
		const source = new LinearSource(connection);
		const batches: Batch[] = [];

		const first = await source.pull(null, (batch) => batches.push(batch));
		expect(batches.flatMap((b) => b.items ?? []).map((i) => i.key)).toEqual([
			'linear:i1',
			'linear:i2'
		]);
		expect(first.missing).toEqual([]);

		calls.length = 0;
		await source.pull(first.cursor, () => {});
		expect(calls.map((call) => call.op)).toEqual(['issues', 'issues', 'agentSessions']);
		expect(calls[0].variables.filter).toEqual({
			or: [
				{ updatedAt: { gte: newest } },
				{ attachments: { some: { updatedAt: { gte: newest } } } }
			]
		});
	});

	test('stops paging agent sessions at the ones it already has', async () => {
		const session = (id: string, updatedAt: string) => ({
			id,
			status: 'active',
			summary: null,
			url: null,
			createdAt: updatedAt,
			updatedAt,
			startedAt: updatedAt,
			endedAt: null,
			issue: { id: 'i1' },
			appUser: { id: 'bot' }
		});
		const calls = serve({
			agentSessions: [
				[session('new', '2026-12-02T00:00:00.000Z'), session('old', '2026-11-01T00:00:00.000Z')],
				[session('older', '2026-10-01T00:00:00.000Z')]
			]
		});
		const cursor = JSON.stringify({
			issues: '2026-12-01T00:00:00.000Z',
			sessions: '2026-12-01T00:00:00.000Z'
		});
		const runs: string[] = [];
		const result = await new LinearSource(connection).pull(cursor, (batch) =>
			runs.push(...(batch.runs ?? []).map((run) => run.key))
		);
		expect(runs).toEqual(['linear:new']);
		expect(calls.filter((call) => call.op === 'agentSessions')).toHaveLength(1);
		expect(JSON.parse(result.cursor).sessions).toBe('2026-12-02T00:00:00.000Z');
	});

	test('issues still load when agent sessions are not available', async () => {
		serve({ issues: [[issue()]] });
		const working = fetch;
		vi.stubGlobal('fetch', (url: string, init: RequestInit) =>
			url.endsWith('agentSessions')
				? Promise.resolve(Response.json({ errors: [{ message: 'Forbidden' }] }, { status: 400 }))
				: working(url, init)
		);
		const items: string[] = [];
		const result = await new LinearSource(connection).pull(null, (batch) =>
			items.push(...(batch.items ?? []).map((item) => item.key))
		);
		expect(items).toEqual(['linear:i1']);
		expect(result.missing.map((part) => part.collection)).toEqual(['runs']);
	});

	test('reads the plan of projects and milestones', async () => {
		serve({
			projects: [
				[
					{
						id: 'p1',
						name: 'Launch',
						url: '',
						startDate: '2026-03-01',
						targetDate: '2026-04-01',
						completedAt: null,
						canceledAt: null,
						progress: 0.5,
						health: 'atRisk'
					}
				]
			],
			milestones: [
				[
					{
						id: 'm1',
						name: 'Beta',
						targetDate: '2026-03-15',
						status: 'next',
						progress: 1,
						project: { id: 'p1' }
					}
				]
			]
		});
		const batches: Batch[] = [];
		await new LinearSource(connection).pull(null, (batch) => batches.push(batch));
		expect(batches.flatMap((batch) => batch.projects ?? [])).toMatchObject([
			{
				key: 'linear:p1',
				startAt: new Date(2026, 2, 1).getTime(),
				dueAt: new Date(2026, 3, 2).getTime() - 1,
				health: 'at_risk'
			}
		]);
		expect(batches.flatMap((batch) => batch.milestones ?? [])).toMatchObject([
			{ key: 'linear:m1', project: 'linear:p1', done: false }
		]);
	});

	test('tells who wrote a comment: people, apps, and integrations without an account', async () => {
		const user = {
			id: 'u1',
			displayName: 'ada',
			avatarUrl: null,
			app: false,
			active: true,
			gitHubUserId: null
		};
		const comment = (id: string, createdAt: string, fields: object) => ({
			id,
			body: id,
			url: '',
			createdAt,
			user: null,
			botActor: null,
			externalUser: null,
			...fields
		});
		vi.stubGlobal('fetch', async (_: string, init: RequestInit) => {
			expect(JSON.parse(String(init.body)).id).toBe('i1');
			const nodes = [
				comment('c', '2026-01-03T00:00:00.000Z', { botActor: { id: null, name: 'Slack' } }),
				comment('b', '2026-01-02T00:00:00.000Z', { user: { ...user, app: true } }),
				comment('a', '2026-01-01T00:00:00.000Z', { user })
			];
			return Response.json({ data: { issue: { description: null, comments: { nodes } } } });
		});
		const { comments, description } = await new LinearSource(connection).details('linear:i1');
		expect(description).toBe('');
		expect(comments.map(({ body, author }) => [body, author?.name, author?.kind])).toEqual([
			['a', 'ada', 'human'],
			['b', 'ada', 'agent'],
			['c', 'Slack', 'agent']
		]);
	});

	describe('changes', () => {
		/** Answers every operation the same way and records what was asked. */
		function answer(body: object, status = 200) {
			const calls: [string, object][] = [];
			vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
				calls.push([url, JSON.parse(String(init.body))]);
				return Response.json(body, { status });
			});
			return calls;
		}
		const source = () => new LinearSource(connection);

		test('send one named operation and return the item as it is now', async () => {
			const updated = issue({ state: STARTED, assignee: null });
			const calls = answer({ data: { issueUpdate: { success: true, issue: updated } } });
			const batch = await source().setStatus('linear:i1', 's1');
			expect(batch.items).toMatchObject([{ key: 'linear:i1', status: 'in_progress' }]);
			await source().setAssignees('linear:i1', ['u1'], []);
			await source().setAssignees('linear:i1', [], ['u2']);
			expect(calls).toEqual([
				['/api/linear/setStatus', { id: 'i1', state: 's1' }],
				['/api/linear/assign', { id: 'i1', assignee: null }],
				['/api/linear/assign', { id: 'i1', assignee: 'u2' }]
			]);
		});

		test('mention people the way Linear understands', async () => {
			const ada = { id: 'u1', url: 'https://linear.app/x/profiles/ada', displayName: 'ada' };
			const calls = serve({ users: [[ada]] });
			const linear = source();
			await linear.pull(null, () => {});
			const directory = fetch;
			vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
				if (!url.endsWith('/comment')) return directory(url, init);
				calls.push({ op: 'comment', variables: JSON.parse(String(init.body)) });
				const comment = { id: 'c', body: '', url: '', createdAt: '2026-01-01T00:00:00Z' };
				return Response.json({ data: { commentCreate: { success: true, comment } } });
			});
			await linear.comment('linear:i1', '@ada and @nobody, look at a@ada');
			expect(calls.at(-1)?.variables.body).toBe(
				'https://linear.app/x/profiles/ada and @nobody, look at a@ada'
			);
		});

		test('fail loudly when Linear did not make them', async () => {
			answer({ data: { issueUpdate: { success: false, issue: null } } });
			await expect(source().setStatus('linear:i1', 's1')).rejects.toThrow('not accepted');
			answer({ errors: [{ message: 'Invalid scope: `write` required' }] }, 400);
			await expect(source().setStatus('linear:i1', 's1')).rejects.toBeInstanceOf(ForbiddenError);
			answer({ errors: [{ message: 'Entity not found' }] }, 400);
			await expect(source().setStatus('linear:i1', 's1')).rejects.not.toBeInstanceOf(
				ForbiddenError
			);
		});

		test('offer the workflow in order, and people but not apps', async () => {
			const user = (id: string, fields: object = {}) => ({
				id,
				url: '',
				displayName: id,
				avatarUrl: null,
				app: false,
				active: true,
				gitHubUserId: null,
				...fields
			});
			const states = [
				{ id: 'dup', name: 'Duplicate', type: 'duplicate', position: 0 },
				{ id: 'done', name: 'Done', type: 'completed', position: 0 },
				{ ...REVIEW, position: 2 },
				{ ...STARTED, position: 1 }
			];
			const members = [user('u2'), user('u1'), user('bot', { app: true })];
			answer({
				data: {
					viewer: user('u1'),
					issue: {
						state: { id: 's2' },
						assignee: null,
						team: { states: { nodes: states }, members: { nodes: members } }
					}
				}
			});
			const choices = await source().choices('linear:i1');
			expect(choices.statuses.map(({ id }) => id)).toEqual(['s1', 's2', 'done']);
			expect(choices).toMatchObject({ status: 's2', assigned: [], several: false });
			expect(choices.assignees.map(({ id }) => id)).toEqual(['u1', 'u2']);
		});
	});

	test('reports a lost login and rate limits as such', async () => {
		const pull = () => new LinearSource(connection).pull(null, () => {});
		vi.stubGlobal('fetch', async () => Response.json({}, { status: 401 }));
		await expect(pull()).rejects.toBeInstanceOf(SignedOutError);
		vi.stubGlobal(
			'fetch',
			async () => new Response('', { status: 429, headers: { 'retry-after': '90' } })
		);
		await expect(pull()).rejects.toMatchObject({ retryAfterMs: 90_000 });
		await expect(pull()).rejects.toBeInstanceOf(RateLimitError);
		const limited = {
			errors: [{ message: 'Slow down', extensions: { code: 'RATELIMITED' } }]
		};
		vi.stubGlobal('fetch', async () => Response.json(limited, { status: 400 }));
		await expect(pull()).rejects.toBeInstanceOf(RateLimitError);
	});
});
