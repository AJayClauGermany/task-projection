import { splitMentions } from '../../mentions.ts';
import type { Choices, Comment, Connection, Details, Key, Person } from '../../model.ts';
import {
	RateLimitError,
	SignedOutError,
	type Batch,
	type PullResult,
	type TaskSource
} from '../types.ts';
import {
	callProvider,
	change,
	COMMENTS,
	HISTORY_MS,
	nextPage,
	type Page
} from '../common.ts';
import { ISSUES_PER_PAGE } from './limits.ts';
import {
	linearKey,
	toAgentRun,
	toChoices,
	toComment,
	toMilestone,
	toPerson,
	toProject,
	toWorkItem,
	type LinearAgentSession,
	type LinearChoices,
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
	/** Everyone who can be mentioned, with the address of their profile. */
	#profiles = new Map<Key, { person: Person; url: string }>();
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

	async details(item: Key): Promise<Details> {
		const { data } = await callProvider<{
			issue: { description: string | null; comments: { nodes: LinearComment[] } };
		}>('linear', 'details', { id: toId(item), first: COMMENTS });
		const { description, comments } = data.issue;
		return {
			description: description ?? '',
			comments: comments.nodes.map(toComment).sort((a, b) => a.createdAt - b.createdAt)
		};
	}

	async choices(item: Key): Promise<Choices> {
		const { data } = await callProvider<LinearChoices>('linear', 'choices', { id: toId(item) });
		return toChoices(data);
	}

	async comment(item: Key, body: string): Promise<Comment> {
		const variables = { id: toId(item), body: this.#withMentions(body) };
		const { comment } = await change<{ comment: LinearComment }>('linear', 'comment', variables);
		return toComment(comment);
	}

	setStatus(item: Key, choice: string): Promise<Batch> {
		return this.#change('setStatus', { id: toId(item), state: choice });
	}

	setAssignees(item: Key, _before: string[], after: string[]): Promise<Batch> {
		return this.#change('assign', { id: toId(item), assignee: after[0] ?? null });
	}

	async linkPullRequest(item: Key, url: string): Promise<Batch> {
		const variables = { id: toId(item), url };
		const { attachment } = await change<{ attachment: { issue: LinearIssue } }>(
			'linear',
			'linkPullRequest',
			variables
		);
		return this.#toBatch([attachment.issue]);
	}

	createItem(team: Key, title: string, description: string): Promise<Batch> {
		return this.#change('create', {
			team: toId(team),
			title,
			description: this.#withMentions(description)
		});
	}

	/** From outside its own editor, Linear takes "@ada" for plain text and notifies nobody. */
	#withMentions(text: string): string {
		// Reading a text would turn addresses that are already there into names.
		if (/linear\.app\/[^/\s]+\/profiles\//.test(text)) return text;
		const people = [...this.#profiles.values()].map(({ person }) => person);
		return splitMentions(text, people)
			.map(({ text, person }) => (person && this.#profiles.get(person.key)?.url) || text)
			.join('');
	}

	async #change(operation: string, variables: object): Promise<Batch> {
		const { issue } = await change<{ issue: LinearIssue }>('linear', operation, variables);
		return this.#toBatch([issue]);
	}

	#toBatch(issues: LinearIssue[]) {
		const batch = { items: [], removedItems: [] } as Required<
			Pick<Batch, 'items' | 'removedItems'>
		>;
		for (const issue of issues) {
			const item = toWorkItem(issue, this.#states);
			if (item) batch.items.push(item);
			else batch.removedItems.push(linearKey(issue.id));
		}
		return batch;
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
		this.#profiles = new Map(
			users.map((user) => [linearKey(user.id), { person: toPerson(user), url: user.url }])
		);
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

	/**
	 * Newest first. An issue edited while we page moves to the front and is caught by the next pull.
	 * News about a linked pull request may leave the issue's own `updatedAt` alone, so ask for both.
	 */
	async #pullIssues(since: string | null, historyStart: string, emit: (batch: Batch) => void) {
		const filter = since
			? {
					or: [
						{ updatedAt: { gte: since } },
						{ attachments: { some: { updatedAt: { gte: since } } } }
					]
				}
			: {
					or: [
						{ completedAt: { null: true }, canceledAt: { null: true } },
						{ completedAt: { gte: historyStart } },
						{ canceledAt: { gte: historyStart } }
					]
				};
		let newest = since ?? historyStart;
		const variables = { first: since ? 50 : ISSUES_PER_PAGE, filter };
		for await (const nodes of pages<LinearIssue>('issues', 'issues', variables)) {
			for (const issue of nodes) if (issue.updatedAt > newest) newest = issue.updatedAt;
			emit(this.#toBatch(nodes));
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

const toId = (key: Key) => key.slice(linearKey('').length);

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
