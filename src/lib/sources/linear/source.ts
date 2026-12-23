import type { Connection } from '../../model.ts';
import { RateLimitError, SignedOutError, type Batch, type PullResult, type TaskSource } from '../types.ts';
import {
	linearKey,
	toAgentRun,
	toWorkItem,
	type LinearAgentSession,
	type LinearIssue,
	type LinearState
} from './normalize.ts';

/** How far back a full load goes for finished issues and agent sessions. */
const HISTORY_MS = 90 * 24 * 60 * 60 * 1000;
/** People, teams, states and projects change rarely, so not every pull fetches them. */
const DIRECTORY_TTL_MS = 10 * 60 * 1000;

interface Page<T> {
	pageInfo: { hasNextPage: boolean; endCursor: string | null };
	nodes: T[];
}

/** Newest `updatedAt` seen per stream. Taken from Linear's data, so clock skew cannot lose changes. */
interface Cursor {
	issues: string;
	sessions: string;
}

export class LinearSource implements TaskSource {
	readonly persist = true;
	#states = new Map<string, LinearState>();
	#directoryAt = 0;

	constructor(readonly connection: Connection) {}

	async pull(cursor: string | null, emit: (batch: Batch) => void): Promise<PullResult> {
		const previous = cursor ? (JSON.parse(cursor) as Cursor) : null;
		const historyStart = new Date(Date.now() - HISTORY_MS).toISOString();
		const missing: PullResult['missing'] = [];

		if (!previous || Date.now() - this.#directoryAt > DIRECTORY_TTL_MS) {
			await this.#pullDirectory(emit);
		}
		const issues = await this.#pullIssues(previous?.issues ?? null, historyStart, emit);

		let sessions = previous?.sessions ?? historyStart;
		try {
			sessions = await this.#pullSessions(sessions, emit);
		} catch (cause) {
			if (cause instanceof SignedOutError || cause instanceof RateLimitError) throw cause;
			missing.push({
				collection: 'runs',
				message: 'Agent sessions could not be loaded from Linear.'
			});
		}
		return { cursor: JSON.stringify({ issues, sessions } satisfies Cursor), missing };
	}

	async #pullDirectory(emit: (batch: Batch) => void) {
		const [users, teams, states, projects] = await Promise.all([
			collect<{
				id: string;
				displayName: string;
				avatarUrl: string | null;
				app: boolean;
				active: boolean;
			}>('users', 'users'),
			collect<{ id: string; key: string; name: string }>('teams', 'teams'),
			collect<LinearState>('states', 'workflowStates'),
			collect<{ id: string; name: string }>('projects', 'projects')
		]);
		this.#states = new Map(states.map((state) => [state.id, state]));
		this.#directoryAt = Date.now();
		emit({
			people: users.map((user) => ({
				key: linearKey(user.id),
				name: user.displayName,
				avatarUrl: user.avatarUrl,
				kind: user.app ? 'agent' : 'human',
				active: user.active
			})),
			teams: teams.map((team) => ({ key: linearKey(team.id), name: team.name })),
			projects: projects.map((project) => ({ key: linearKey(project.id), name: project.name }))
		});
	}

	/** Newest first. An issue edited while we page moves to the front and is caught by the next pull. */
	async #pullIssues(since: string | null, historyStart: string, emit: (batch: Batch) => void) {
		const filter = since
			? { updatedAt: { gte: since } }
			: {
					or: [
						{ completedAt: { null: true }, canceledAt: { null: true } },
						{ completedAt: { gte: historyStart } },
						{ canceledAt: { gte: historyStart } }
					]
				};
		let newest = since ?? historyStart;
		const variables = { first: since ? 50 : 100, filter };
		for await (const nodes of pages<LinearIssue>('issues', 'issues', variables)) {
			const batch = { items: [], removedItems: [] } as Required<Pick<Batch, 'items' | 'removedItems'>>;
			for (const issue of nodes) {
				if (issue.updatedAt > newest) newest = issue.updatedAt;
				const item = toWorkItem(issue, this.#states);
				if (item) batch.items.push(item);
				else batch.removedItems.push(linearKey(issue.id));
			}
			emit(batch);
		}
		return newest;
	}

	/** `agentSessions` takes no filter, so page newest first and stop at what we already have. */
	async #pullSessions(since: string, emit: (batch: Batch) => void) {
		let newest = since;
		for await (const nodes of pages<LinearAgentSession>('agentSessions', 'agentSessions', {
			first: 50
		})) {
			const fresh = nodes.filter((session) => session.updatedAt >= since);
			for (const session of fresh) if (session.updatedAt > newest) newest = session.updatedAt;
			emit({ runs: fresh.map(toAgentRun) });
			if (fresh.length < nodes.length) break;
		}
		return newest;
	}
}

async function* pages<T>(operation: string, field: string, variables: object = {}) {
	let after: string | null = null;
	do {
		const data: Record<string, Page<T>> = await request(operation, { ...variables, after });
		const page = data[field];
		yield page.nodes;
		after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
	} while (after);
}

async function collect<T>(operation: string, field: string): Promise<T[]> {
	const all: T[] = [];
	for await (const nodes of pages<T>(operation, field)) all.push(...nodes);
	return all;
}

async function request(operation: string, variables: object) {
	const response = await fetch(`/api/linear/${operation}`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(variables)
	});
	if (response.status === 401) throw new SignedOutError('Not connected to Linear');
	if (response.status === 429) {
		const seconds = Number(response.headers.get('retry-after'));
		throw new RateLimitError((seconds > 0 ? seconds : 60) * 1000);
	}
	const body = await response.json().catch(() => null);
	if (!response.ok || !body?.data) {
		const reason = body?.errors?.[0]?.message ?? body?.message ?? `HTTP ${response.status}`;
		throw new Error(`Linear: ${reason}`);
	}
	return body.data;
}
