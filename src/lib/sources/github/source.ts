import type { Choices, Comment, Connection, Details, Key, PullRequest } from '../../model.ts';
import { isOnGitHub } from '../../pulls.ts';
import {
	callProvider,
	change,
	COMMENTS,
	HISTORY_MS,
	nextPage,
	ProviderDownError,
	type Page
} from '../common.ts';
import {
	RateLimitError,
	SignedOutError,
	type Batch,
	type PullResult,
	type TaskSource
} from '../types.ts';
import {
	gitHubKey,
	normalizeIssue,
	toChoices,
	toComment,
	toProject,
	toPullRequest,
	type GitHubChangedIssue,
	type GitHubChoices,
	type GitHubComment,
	type GitHubIssue,
	type GitHubProject,
	type GitHubPullRequest,
	type GitHubRepository,
	type StatusChange
} from './normalize.ts';

/**
 * Moving an issue on a project board or marking its pull request as ready may leave the issue's own
 * `updatedAt` alone, so changes alone miss that. Open issues are therefore read again this often.
 */
const SWEEP_MS = 15 * 60 * 1000;
/** GitHub asks for few requests at a time. */
const PARALLEL = 4;

interface ListedRepository extends GitHubRepository {
	open: { totalCount: number };
	latest: Page<{ updatedAt: string } | null>;
}

interface Cursor {
	sweptAt: number;
	/** The newest issue change loaded, by repository. */
	repositories: Record<string, string>;
}

export class GitHubSource implements TaskSource {
	readonly persist = true;

	constructor(readonly connection: Connection) {}

	async pull(cursor: string | null, emit: (batch: Batch) => void): Promise<PullResult> {
		const previous = cursor ? (JSON.parse(cursor) as Cursor) : null;
		const now = Date.now();
		const historyStart = new Date(now - HISTORY_MS).toISOString();
		const sweep = !previous || now - previous.sweptAt > SWEEP_MS;

		const repositories = (await listRepositories()).filter(
			(repository) => repository.open.totalCount > 0 || latestChange(repository) > historyStart
		);
		emit({ teams: toTeams(repositories) });

		const next: Cursor = {
			sweptAt: sweep ? now : previous.sweptAt,
			repositories: {}
		};
		const problems = new Set<string>();
		const failed: unknown[] = [];
		const projects = new Set<Key>();

		await parallel(repositories, async (repository) => {
			const { id } = repository;
			const known = previous?.repositories[id];
			const latest = latestChange(repository);
			const load = (filter: object) =>
				this.#pullIssues(repository, filter, emit, problems, projects);
			try {
				if (!known) await load({ states: ['CLOSED'], since: historyStart });
				else if (latest > known) await load({ since: known });
				if (!known || sweep) await load({ states: ['OPEN'] });
				next.repositories[id] = latest;
			} catch (cause) {
				if (cause instanceof SignedOutError || cause instanceof RateLimitError) throw cause;
				// Leaving the cursor where it was makes the next pull try this repository again.
				if (known) next.repositories[id] = known;
				failed.push(cause);
				problems.add(`${repository.nameWithOwner} could not be loaded.`);
			}
		});
		if (failed.length && failed.length === repositories.length) throw failed[0];

		try {
			await this.#pullProjects(projects, emit, problems);
		} catch (cause) {
			if (cause instanceof SignedOutError || cause instanceof RateLimitError) throw cause;
			problems.add('GitHub projects could not be loaded.');
		}

		const missing: PullResult['missing'] = [];
		if (problems.size) {
			const [first, ...others] = problems;
			const message = others.length ? `${first} (and ${others.length} more problems)` : first;
			// Anything tied to the unread issues may still exist.
			for (const collection of ['items', 'runs', 'people', 'projects', 'milestones'] as const) {
				missing.push({ collection, message });
			}
		}
		if (!repositories.length) {
			missing.push({
				collection: 'teams',
				message:
					'This login can read no repository with recent issues. Install the GitHub App on your repositories, or give the token access to them.'
			});
		}
		return { cursor: JSON.stringify(next), missing };
	}

	async details(item: Key): Promise<Details> {
		const { data } = await callProvider<{
			node: { body: string; comments: { nodes: (GitHubComment | null)[] } } | null;
		}>('github', 'details', { id: toId(item), last: COMMENTS });
		return {
			description: data.node?.body ?? '',
			comments: (data.node?.comments.nodes ?? []).flatMap((comment) =>
				comment ? [toComment(comment)] : []
			)
		};
	}

	async choices(item: Key): Promise<Choices> {
		const { data, errors } = await callProvider<{ node: GitHubChoices | null }>(
			'github',
			'choices',
			{ id: toId(item) }
		);
		if (!data.node) throw new Error(errors[0]?.message ?? 'Issue not found');
		return toChoices(data.node);
	}

	async comment(item: Key, body: string): Promise<Comment> {
		const { commentEdge } = await change<{ commentEdge: { node: GitHubComment } }>(
			'github',
			'comment',
			{ id: toId(item), body }
		);
		return toComment(commentEdge.node);
	}

	async setStatus(item: Key, choice: string): Promise<Batch> {
		const [operation, variables] = JSON.parse(choice) as StatusChange;
		if (operation !== 'moveOnBoard') {
			return this.#change(operation, { id: toId(item), ...variables });
		}
		// A move is about the entry on the board, which already stands for the issue.
		const { projectV2Item } = await change<{ projectV2Item: { content: GitHubChangedIssue } }>(
			'github',
			operation,
			variables
		);
		return toBatch(projectV2Item.content);
	}

	/** Only adds and removes the difference, so someone assigned in the meantime stays. */
	async setAssignees(item: Key, before: string[], after: string[]): Promise<Batch> {
		const id = toId(item);
		const added = after.filter((person) => !before.includes(person));
		const removed = before.filter((person) => !after.includes(person));
		let batch: Batch = {};
		for (const [operation, people] of [
			['assign', added],
			['unassign', removed]
		] as const) {
			if (!people.length) continue;
			const { assignable } = await change<{ assignable: GitHubChangedIssue }>('github', operation, {
				id,
				people
			});
			batch = toBatch(assignable);
		}
		return batch;
	}

	async linkPullRequest(item: Key, url: string): Promise<Batch> {
		const pull = await findPullRequest(url);
		if (!pull) throw new Error('GitHub has no such pull request, or this login may not see it.');
		return this.#change('linkPullRequest', { id: toId(item), pull: pull.id });
	}

	createItem(team: Key, title: string, description: string): Promise<Batch> {
		return this.#change('create', { team: toId(team), title, description });
	}

	async pullRequest(url: string): Promise<PullRequest | null> {
		const pull = await findPullRequest(url);
		return pull && toPullRequest(pull);
	}

	async #change(operation: string, variables: object): Promise<Batch> {
		const { issue } = await change<{ issue: GitHubChangedIssue }>('github', operation, variables);
		return toBatch(issue);
	}

	/** Projects have no list of their own to ask for, so ask for those the loaded issues are in. */
	async #pullProjects(keys: Set<Key>, emit: (batch: Batch) => void, problems: Set<string>) {
		const ids = [...keys].map(toId);
		for (let start = 0; start < ids.length; start += 100) {
			const { data } = await callProvider<{ nodes: (GitHubProject | null)[] }>(
				'github',
				'projects',
				{ ids: ids.slice(start, start + 100) }
			);
			const projects = data.nodes.flatMap((project) => (project ? [toProject(project)] : []));
			emit({ projects });
			if (projects.length < data.nodes.length)
				problems.add('Some GitHub projects are not readable.');
		}
	}

	/** Newest first. An issue edited while we page moves to the front and is caught by the next pull. */
	async #pullIssues(
		repository: ListedRepository,
		filter: object,
		emit: (batch: Batch) => void,
		problems: Set<string>,
		projects: Set<Key>
	) {
		let first = 50;
		let after: string | null = null;
		let more = true;
		while (more) {
			const variables: object = {
				...filter,
				repository: repository.id,
				first,
				after
			};
			let result;
			try {
				result = await callProvider<{
					node: { issues: Page<GitHubIssue | null> } | null;
				}>('github', 'issues', variables);
			} catch (cause) {
				// GitHub gives up on queries that take it longer than about ten seconds.
				if (!(cause instanceof ProviderDownError) || first < 10) throw cause;
				first = Math.floor(first / 3);
				continue;
			}
			const issues = result.data.node?.issues;
			if (!issues) throw new Error(result.errors[0]?.message ?? 'Repository not found');
			// Typically a project or an organization this login may not read. The rest is still good.
			if (result.errors.length)
				problems.add(`GitHub left something out: ${result.errors[0].message}`);

			const batch = {
				items: [],
				runs: [],
				people: [],
				milestones: []
			} as Required<Pick<Batch, 'items' | 'runs' | 'people' | 'milestones'>>;
			for (const issue of issues.nodes) {
				if (!issue) continue;
				const { item, runs, people, milestones } = normalizeIssue(issue, repository, Date.now());
				batch.items.push(item);
				batch.runs.push(...runs);
				batch.people.push(...people);
				batch.milestones.push(...milestones);
				for (const project of item.projects) projects.add(project);
			}
			emit(batch);
			after = nextPage(issues);
			more = after !== null;
		}
	}
}

const toId = (key: Key) => key.slice(gitHubKey('').length);

function toBatch(issue: GitHubChangedIssue): Batch {
	const { item, ...rest } = normalizeIssue(issue, issue.repository, Date.now());
	return { items: [item], ...rest };
}

/** Null when it does not exist or this login may not read it. */
async function findPullRequest(url: string): Promise<GitHubPullRequest | null> {
	if (!isOnGitHub(url)) return null;
	const { data } = await callProvider<{ resource: Partial<GitHubPullRequest> | null }>(
		'github',
		'pullRequest',
		{ url }
	);
	return data.resource?.id ? (data.resource as GitHubPullRequest) : null;
}

const latestChange = (repository: ListedRepository) => repository.latest.nodes[0]?.updatedAt ?? '';

const toTeams = (repositories: GitHubRepository[]) => {
	const count = new Map<string, number>();
	for (const { name } of repositories) count.set(name, (count.get(name) ?? 0) + 1);
	return repositories.map(({ id, name, nameWithOwner }) => ({
		key: gitHubKey(id),
		name: count.get(name)! > 1 ? nameWithOwner : name
	}));
};

/**
 * The first call of every pull, and the only one that may renew the login. GitHub's refresh tokens
 * work once, so two tabs doing this at the same moment would sign the user out.
 */
function listRepositories(): Promise<ListedRepository[]> {
	const list = async () => {
		const all: ListedRepository[] = [];
		let after: string | null = null;
		do {
			const { data }: { data: { viewer: { repositories: Page<ListedRepository | null> } } } =
				await callProvider('github', 'repositories', { after });
			const { repositories } = data.viewer;
			all.push(...repositories.nodes.filter((repository) => repository !== null));
			after = nextPage(repositories);
		} while (after);
		return all;
	};
	return globalThis.navigator?.locks ? navigator.locks.request('tp:github', list) : list();
}

async function parallel<T>(list: T[], run: (entry: T) => Promise<void>) {
	const queue = [...list];
	const worker = async () => {
		for (let entry = queue.shift(); entry; entry = queue.shift()) await run(entry);
	};
	await Promise.all(Array.from({ length: PARALLEL }, worker));
}
