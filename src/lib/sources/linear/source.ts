import type { Comment, Connection, Key } from '../../model.ts';
import {
	RateLimitError,
	SignedOutError,
	type Batch,
	type PullResult,
	type TaskSource
} from '../types.ts';
import { callProvider, COMMENTS, HISTORY_MS, nextPage, type Page } from '../common.ts';
import {
	linearKey,
	toAgentRun,
	toComment,
	toMilestone,
	toPerson,
	toProject,
	toWorkItem,
	type LinearAgentSession,
	type LinearComment,
	type LinearIssue,
	type LinearMilestone,
	type LinearProject,
	type LinearState,
	type LinearUser
} from './normalize.ts';

/** People, teams, states and projects change rarely, so not every pull fetches them. */
const DIRECTORY_TTL_MS = 10 * 60 * 1000;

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
		return {
			cursor: JSON.stringify({ issues, sessions } satisfies Cursor),
			missing
		};
	}

	async comments(item: Key): Promise<Comment[]> {
		const { data } = await callProvider<{
			issue: { comments: { nodes: LinearComment[] } };
		}>('linear', 'comments', {
			id: item.slice(linearKey('').length),
			first: COMMENTS
		});
		return data.issue.comments.nodes.map(toComment).sort((a, b) => a.createdAt - b.createdAt);
	}

	async #pullDirectory(emit: (batch: Batch) => void) {
		const [users, teams, states, projects, milestones] = await Promise.all([
			collect<LinearUser>('users', 'users'),
			collect<{ id: string; key: string; name: string }>('teams', 'teams'),
			collect<LinearState>('states', 'workflowStates'),
			collect<LinearProject>('projects', 'projects'),
			collect<LinearMilestone>('milestones', 'projectMilestones')
		]);
		this.#states = new Map(states.map((state) => [state.id, state]));
		this.#directoryAt = Date.now();
		emit({
			people: users.map(toPerson),
			teams: teams.map((team) => ({
				key: linearKey(team.id),
				name: team.name
			})),
			projects: projects.map(toProject),
			milestones: milestones.map(toMilestone)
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
			const batch = { items: [], removedItems: [] } as Required<
				Pick<Batch, 'items' | 'removedItems'>
			>;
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
		const { data } = await callProvider<Record<string, Page<T>>>('linear', operation, {
			...variables,
			after
		});
		yield data[field].nodes;
		after = nextPage(data[field]);
	} while (after);
}

async function collect<T>(operation: string, field: string): Promise<T[]> {
	const all: T[] = [];
	for await (const nodes of pages<T>(operation, field)) all.push(...nodes);
	return all;
}
