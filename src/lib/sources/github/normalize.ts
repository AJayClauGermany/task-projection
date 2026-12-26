import type {
	AgentRun,
	Choices,
	Comment,
	Health,
	Milestone,
	Person,
	Project,
	PullRequest,
	PullState,
	RunStatus,
	Status,
	StatusSpan,
	WorkItem
} from '../../model.ts';
import { parsePullUrl } from '../../pulls.ts';
import {
	endOfDay,
	gitHubNumberKey,
	isReviewName,
	priorityFromName,
	startOfDay,
	statusFromName
} from '../common.ts';

interface Nodes<T> {
	/** GitHub puts null where the login may not read something. */
	nodes: (T | null)[] | null;
}

export interface GitHubActor {
	__typename: string;
	databaseId?: number | null;
	login?: string;
	name?: string | null;
	avatarUrl?: string;
}

export interface GitHubPullRequest {
	id: string;
	number: number;
	title: string;
	url: string;
	state: 'OPEN' | 'CLOSED' | 'MERGED';
	isDraft: boolean;
	headRefName: string;
	createdAt: string;
	updatedAt: string;
	closedAt: string | null;
	reviewDecision: 'APPROVED' | 'CHANGES_REQUESTED' | 'REVIEW_REQUIRED' | null;
	/** Null when the account was deleted. */
	author: GitHubActor | null;
	/** Only asked for one pull request at a time, because it is slow. */
	statusCheckRollup?: { state: string } | null;
}

export type GitHubEvent =
	| {
			__typename: 'ProjectV2ItemStatusChangedEvent';
			createdAt: string;
			previousStatus: string;
			status: string;
			project: { id: string } | null;
	  }
	| { __typename: 'AssignedEvent' | 'ReopenedEvent'; createdAt: string }
	| {
			__typename: 'ClosedEvent';
			createdAt: string;
			stateReason: string | null;
	  };

export interface GitHubIssue {
	id: string;
	number: number;
	title: string;
	url: string;
	state: 'OPEN' | 'CLOSED';
	stateReason: string | null;
	createdAt: string;
	updatedAt: string;
	closedAt: string | null;
	status: { name: string; category: { key: string } } | null;
	milestone: {
		id: string;
		title: string;
		dueOn: string | null;
		closed: boolean;
		progressPercentage: number;
	} | null;
	labels: Nodes<{ name: string; color: string }> | null;
	assignedActors: Nodes<GitHubActor> | null;
	issueFieldValues: Nodes<{
		name?: string;
		value?: string;
		field?: { name?: string } | null;
	}> | null;
	projectItems: Nodes<{
		project: { id: string; title: string; closed: boolean } | null;
		status: { name?: string | null } | null;
		priority: { name?: string | null } | null;
		estimate: { number?: number | null } | null;
	}> | null;
	closedByPullRequestsReferences: Nodes<GitHubPullRequest> | null;
	timelineItems: (Nodes<GitHubEvent> & { pageInfo: { hasPreviousPage: boolean } }) | null;
}

/** What a change answers with. */
export interface GitHubChangedIssue extends GitHubIssue {
	repository: GitHubRepository;
}

type GitHubAssignee = GitHubActor & { id: string };

export interface GitHubChoices {
	state: 'OPEN' | 'CLOSED';
	stateReason: string | null;
	viewerCanClose: boolean;
	viewerCanReopen: boolean;
	viewerCanAssign: boolean;
	viewerCanSetStatus: boolean;
	status: { id: string } | null;
	assignedActors: Nodes<GitHubAssignee> | null;
	suggestedActors: Nodes<GitHubAssignee> | null;
	repository: {
		planningStatuses: Nodes<{
			id: string;
			name: string;
			category: { key: string; state: 'OPEN' | 'CLOSED' };
		}> | null;
	};
	projectItems: Nodes<{
		id: string;
		project: {
			id: string;
			closed: boolean;
			viewerCanUpdate: boolean;
			/** Null without such a field, and empty when it is not a list of options. */
			field: { id?: string; options?: { id: string; name: string }[] } | null;
		} | null;
		status: { name?: string | null; optionId?: string | null } | null;
	}> | null;
}

export interface GitHubRepository {
	id: string;
	name: string;
	nameWithOwner: string;
}

export interface Normalized {
	item: WorkItem;
	runs: AgentRun[];
	people: Person[];
	milestones: Milestone[];
}

export interface GitHubProject {
	id: string;
	title: string;
	url: string;
	closedAt: string | null;
	statusUpdates: Nodes<{
		status: string | null;
		startDate: string | null;
		targetDate: string | null;
	}>;
}

export interface GitHubComment {
	id: string;
	body: string;
	url: string;
	createdAt: string;
	author: GitHubActor | null;
}

export const gitHubKey = (id: string | number) => `github:${id}`;

const list = <T>(connection: Nodes<T> | null): T[] =>
	(connection?.nodes ?? []).filter((node): node is T & {} => node !== null);

const BOT_NAMES: Record<string, string> = { 'copilot-swe-agent': 'Copilot' };
/** Bots that follow fixed rules. They open pull requests too, but nobody delegates work to them. */
const AUTOMATIONS = /^(dependabot|renovate|github-actions)\b/;
/**
 * Coding agents that people run on their own machine push under that person's account. Their usual
 * branch prefix is then the only trace of them.
 */
const AGENT_BRANCHES: Record<string, string> = {
	claude: 'Claude Code',
	codex: 'Codex',
	cursor: 'Cursor',
	devin: 'Devin'
};

/** User IDs are plain numbers, which cannot be confused with the node IDs of issues. */
function toPerson(actor: GitHubActor): Person | null {
	if (!actor.databaseId || !actor.login) return null;
	return {
		key: gitHubKey(actor.databaseId),
		name: actor.name || BOT_NAMES[actor.login] || actor.login,
		// People write to Copilot as @copilot, whatever its account is called.
		handle: BOT_NAMES[actor.login]?.toLowerCase() ?? actor.login,
		avatarUrl: actor.avatarUrl ?? null,
		kind: actor.__typename === 'Bot' ? 'agent' : 'human',
		active: true,
		links: []
	};
}

function agentFromBranch(pull: GitHubPullRequest): Person | null {
	const prefix = pull.headRefName.split('/')[0].toLowerCase();
	if (!pull.headRefName.includes('/') || !Object.hasOwn(AGENT_BRANCHES, prefix)) return null;
	return {
		key: gitHubKey(`agent-${prefix}`),
		name: AGENT_BRANCHES[prefix],
		handle: prefix,
		avatarUrl: null,
		kind: 'agent',
		active: true,
		links: []
	};
}

/** A draft that got no push or comment for this long is not being worked on. */
const DRAFT_STALE_MS = 2 * 60 * 60 * 1000;

/**
 * GitHub does not record agent sessions in issues, so an agent's pull request stands in for one. It
 * shows what came of the work, but not how long it took: hence no start and end.
 */
function toAgentRun(
	pull: GitHubPullRequest,
	issue: string,
	agent: Person,
	account: Person | null,
	now: number
): AgentRun {
	const updatedAt = Date.parse(pull.updatedAt);
	const [status, outcome]: [RunStatus, string] =
		pull.state === 'MERGED'
			? ['done', 'merged']
			: pull.state === 'CLOSED'
				? ['failed', 'closed without merging']
				: !pull.isDraft
					? ['done', 'open for review']
					: [now - updatedAt > DRAFT_STALE_MS ? 'stale' : 'running', 'draft'];
	return {
		key: gitHubKey(`${pull.id}:${issue}`),
		item: gitHubKey(issue),
		agent: agent.key,
		account: account?.key ?? null,
		status,
		summary: `Pull request #${pull.number}, ${outcome}: ${pull.title}`,
		url: pull.url,
		createdAt: Date.parse(pull.createdAt),
		updatedAt,
		startedAt: null,
		endedAt: null
	};
}

const CHECKS: Record<string, PullRequest['checks']> = {
	SUCCESS: 'passing',
	FAILURE: 'failing',
	ERROR: 'failing',
	PENDING: 'running',
	EXPECTED: 'running'
};

export function toPullRequest(pull: GitHubPullRequest): PullRequest {
	const review: Record<string, PullState> = {
		APPROVED: 'approved',
		CHANGES_REQUESTED: 'changes_requested'
	};
	return {
		url: pull.url,
		label: parsePullUrl(pull.url)?.label ?? `#${pull.number}`,
		title: pull.title,
		state:
			pull.state === 'MERGED'
				? 'merged'
				: pull.state === 'CLOSED'
					? 'closed'
					: pull.isDraft
						? 'draft'
						: (review[pull.reviewDecision ?? ''] ?? 'open'),
		checks: CHECKS[pull.statusCheckRollup?.state ?? ''] ?? null
	};
}

const closedStatus = (reason: string | null): Status =>
	reason === 'NOT_PLANNED' || reason === 'DUPLICATE' ? 'canceled' : 'done';

function fromCategory({ name, category }: { name: string; category: { key: string } }): Status {
	switch (category.key) {
		case 'planned':
			return 'todo';
		case 'started':
			return isReviewName(name) ? 'in_review' : 'in_progress';
		case 'backlog':
			return 'backlog';
		default:
			// GitHub announced that more categories will follow.
			return statusFromName(name) ?? 'backlog';
	}
}

/** What an open issue's pull requests say about it. */
function fromPullRequests(pulls: GitHubPullRequest[]): Status | null {
	const open = pulls.filter((pull) => pull.state === 'OPEN');
	if (!open.length) return null;
	return open.some((pull) => !pull.isDraft) ? 'in_review' : 'in_progress';
}

/** The project board that decides, for an issue that is on several. */
function pickBoard<T extends { project: { closed: boolean } | null; status: Board['status'] }>(
	items: Nodes<T> | null
) {
	const boards = list(items).flatMap(({ project, ...values }) =>
		project && !project.closed ? [{ project: project as NonNullable<T['project']>, ...values }] : []
	);
	return { boards, board: boards.find((candidate) => candidate.status?.name) ?? boards[0] };
}

type Board = {
	project: { id: string };
	status: { name?: string | null } | null;
};

/**
 * An issue itself is only open or closed. Where it stands comes from the most deliberate source
 * there is: its own status, then its status on a project board, then its pull requests and assignees.
 */
function currentStatus(
	issue: GitHubIssue,
	board: Board | undefined,
	pulls: GitHubPullRequest[]
): { status: Status; name: string } {
	const closed = issue.state === 'CLOSED';
	if (issue.status) {
		const status = closed ? closedStatus(issue.stateReason) : fromCategory(issue.status);
		return { status, name: issue.status.name };
	}
	if (closed) {
		const status = closedStatus(issue.stateReason);
		return {
			status,
			name: status === 'done' ? 'Closed' : 'Closed as not planned'
		};
	}
	const column = board?.status?.name;
	const fromBoard = column ? statusFromName(column) : null;
	if (column && fromBoard) return { status: fromBoard, name: column };

	const work = fromPullRequests(pulls);
	const workName = work === 'in_review' ? 'Open pull request' : 'Draft pull request';
	if (work) return { status: work, name: column ?? workName };
	const assigned = list(issue.assignedActors).length > 0;
	return { status: assigned ? 'todo' : 'backlog', name: column ?? 'Open' };
}

/** Replays what happened to the issue. Empty when that does not lead to where it stands today. */
function toHistory(
	issue: GitHubIssue,
	board: Board | undefined,
	pulls: GitHubPullRequest[],
	current: Status
): StatusSpan[] {
	const events = list(issue.timelineItems);
	const moves = events.flatMap((event) =>
		event.__typename === 'ProjectV2ItemStatusChangedEvent' &&
		event.project?.id === board?.project.id
			? [event]
			: []
	);

	const changes: { at: string; open?: Status; closed?: Status }[] = [];
	for (const event of events) {
		if (event.__typename === 'ClosedEvent') {
			changes.push({
				at: event.createdAt,
				closed: closedStatus(event.stateReason)
			});
		} else if (event.__typename === 'ReopenedEvent') {
			changes.push({ at: event.createdAt });
		} else if (event.__typename === 'AssignedEvent' && !moves.length) {
			changes.push({ at: event.createdAt, open: 'todo' });
		}
	}
	for (const move of moves) {
		changes.push({
			at: move.createdAt,
			open: statusFromName(move.status) ?? undefined
		});
	}
	if (!moves.length) {
		for (const pull of pulls) {
			changes.push({
				at: pull.createdAt,
				open: pull.isDraft ? 'in_progress' : 'in_review'
			});
		}
	}
	changes.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));

	const truncated = issue.timelineItems?.pageInfo.hasPreviousPage ?? false;
	const spans: StatusSpan[] = [];
	const enter = (status: Status, at: string) => {
		const from = Date.parse(at);
		const last = spans.at(-1);
		if (last?.status === status) return;
		if (last) last.to = from;
		spans.push({ status, from, to: null });
	};

	let open = (moves.length && statusFromName(moves[0].previousStatus)) || 'backlog';
	let isClosed = false;
	if (!truncated) enter(open, issue.createdAt);
	for (const change of changes) {
		if (change.closed) isClosed = true;
		else if (!change.open) isClosed = false;
		// Assigning someone does not take an issue back out of review.
		else if (change.open !== 'todo' || moves.length || open === 'backlog') open = change.open;
		// Boards often move an issue right after it was closed, which changes nothing here.
		if (change.closed) enter(change.closed, change.at);
		else if (!isClosed) enter(open, change.at);
	}
	return spans.at(-1)?.status === current ? spans : [];
}

export function normalizeIssue(
	issue: GitHubIssue,
	repository: GitHubRepository,
	now: number
): Normalized {
	const pulls = list(issue.closedByPullRequestsReferences);
	const { boards, board } = pickBoard(issue.projectItems);
	const { status, name } = currentStatus(issue, board, pulls);
	const history = toHistory(issue, board, pulls, status);

	const assigned = list(issue.assignedActors).flatMap((actor) => toPerson(actor) ?? []);
	const people = new Map(assigned.map((person) => [person.key, person]));
	const runs: AgentRun[] = [];
	for (const pull of pulls) {
		if (pull.author?.__typename === 'Bot' && AUTOMATIONS.test(pull.author.login ?? '')) continue;
		const author = pull.author && toPerson(pull.author);
		const isBot = author?.kind === 'agent';
		// Whether the author is an account the team uses for its bot is only known later, so people's
		// pull requests are included here. `unify` leaves them out again.
		const agent = isBot ? author : (agentFromBranch(pull) ?? author);
		if (!agent) continue;
		people.set(agent.key, agent);
		if (author) people.set(author.key, author);
		runs.push(toAgentRun(pull, issue.id, agent, author, now));
	}

	const fields = list(issue.issueFieldValues);
	const field = (wanted: RegExp) => fields.find((value) => wanted.test(value.field?.name ?? ''));
	const labels = list(issue.labels);
	const priorityName =
		field(/^priority$/i)?.name ??
		boards.find((candidate) => candidate.priority?.name)?.priority?.name ??
		labels.find((label) => /^(p[0-4]$|prio(rity)?\b)/i.test(label.name))?.name;

	// A board can call an issue done while it is still open. It was finished when that happened.
	const isFinished = status === 'done' || status === 'canceled';
	const closedAt = issue.closedAt
		? Date.parse(issue.closedAt)
		: isFinished
			? (history.at(-1)?.from ?? Date.parse(issue.updatedAt))
			: null;

	return {
		item: {
			key: gitHubKey(issue.id),
			provider: 'github',
			identifier: `${repository.name}#${issue.number}`,
			title: issue.title,
			url: issue.url,
			status,
			statusName: name,
			priority: priorityName ? priorityFromName(priorityName) : 0,
			estimate:
				boards.find((candidate) => candidate.estimate?.number != null)?.estimate?.number ?? null,
			assignees: assigned.filter(({ kind }) => kind === 'human').map(({ key }) => key),
			delegates: assigned.filter(({ kind }) => kind === 'agent').map(({ key }) => key),
			team: gitHubKey(repository.id),
			projects: boards.map(({ project }) => gitHubKey(project.id)),
			milestone: issue.milestone && gitHubKey(issue.milestone.id),
			labels: labels.map((label) => ({
				name: label.name,
				color: `#${label.color}`
			})),
			pullRequests: pulls.map(toPullRequest),
			autoLink: `Closes ${repository.nameWithOwner}#${issue.number}`,
			createdAt: Date.parse(issue.createdAt),
			updatedAt: Date.parse(issue.updatedAt),
			startedAt: history.find((span) => span.status === 'in_progress')?.from ?? null,
			closedAt,
			dueAt: endOfDay(field(/^(target|due) date$/i)?.value ?? issue.milestone?.dueOn),
			history,
			links: [gitHubNumberKey(repository.nameWithOwner, issue.number)]
		},
		runs,
		people: [...people.values()],
		milestones: issue.milestone
			? [
					{
						key: gitHubKey(issue.milestone.id),
						name: issue.milestone.title,
						project: null,
						team: gitHubKey(repository.id),
						dueAt: endOfDay(issue.milestone.dueOn),
						done: issue.milestone.closed,
						progress: issue.milestone.progressPercentage / 100
					}
				]
			: []
	};
}

const HEALTH: Record<string, Health> = {
	ON_TRACK: 'on_track',
	AT_RISK: 'at_risk',
	OFF_TRACK: 'off_track'
};

/** A project's dates and health are part of its latest status update. */
export function toProject(project: GitHubProject): Project {
	const [update] = list(project.statusUpdates);
	return {
		key: gitHubKey(project.id),
		name: project.title,
		url: project.url,
		startAt: startOfDay(update?.startDate),
		dueAt: endOfDay(update?.targetDate),
		closedAt: project.closedAt ? Date.parse(project.closedAt) : null,
		progress: null,
		health: HEALTH[update?.status ?? ''] ?? null
	};
}

export const toComment = (comment: GitHubComment): Comment => ({
	key: gitHubKey(comment.id),
	author: comment.author && toPerson(comment.author),
	body: comment.body,
	url: comment.url,
	createdAt: Date.parse(comment.createdAt)
});

/** One way to change the status: the operation to run, and what it needs besides the issue. */
export type StatusChange = [operation: string, variables: object];

type StatusChoice = Choices['statuses'][number];
const choice = (name: string, status: Status, change: StatusChange): StatusChoice => ({
	id: JSON.stringify(change),
	name,
	status
});

/** Offers what decides the status in `currentStatus`: anything else would seem to have no effect. */
function statusChoices(issue: GitHubChoices): Pick<Choices, 'statuses' | 'status'> {
	const pick = (statuses: StatusChoice[], isCurrent: (choice: StatusChoice) => boolean) => ({
		statuses: statuses.length > 1 ? statuses : [],
		status: statuses.find(isCurrent)?.id ?? null
	});

	if (issue.status) {
		const { id } = issue.status;
		const planning = issue.viewerCanSetStatus ? list(issue.repository.planningStatuses) : [];
		const statuses = planning
			// Being a duplicate needs to say of what.
			.filter((status) => status.category.key !== 'duplicate' || status.id === id)
			.map((status) => {
				const closed = status.category.key === 'completed' ? 'done' : 'canceled';
				return choice(
					status.name,
					status.category.state === 'CLOSED' ? closed : fromCategory(status),
					['setStatus', { status: status.id }]
				);
			});
		const current = JSON.stringify(['setStatus', { status: id }]);
		return pick(statuses, (candidate) => candidate.id === current);
	}

	const closing = [
		choice('Closed', 'done', ['close', { reason: 'COMPLETED' }]),
		choice('Closed as not planned', 'canceled', ['close', { reason: 'NOT_PLANNED' }])
	];
	if (issue.state === 'CLOSED') {
		// Where it lands on the board again is only known once it is open.
		const open = issue.viewerCanReopen ? [choice('Open', 'backlog', ['reopen', {}])] : [];
		const now = closedStatus(issue.stateReason);
		const current = closing.filter((candidate) => candidate.status === now);
		return pick([...open, ...current], (candidate) => candidate.status === now);
	}

	const { board } = pickBoard(issue.projectItems);
	const { id: field, options = [] } = board?.project.field ?? {};
	const columns =
		board && field && board.project.viewerCanUpdate
			? options.map((option) =>
					choice(option.name, statusFromName(option.name) ?? 'backlog', [
						'moveOnBoard',
						{ project: board.project.id, item: board.id, field, option: option.id }
					])
				)
			: [];
	const open = columns.length ? columns : [choice('Open', 'backlog', ['reopen', {}])];
	const column = options.findIndex((option) => option.id === board?.status?.optionId);
	const current = columns.length ? columns[column] : open[0];
	return pick(
		[...open, ...(issue.viewerCanClose ? closing : [])],
		(candidate) => candidate === current
	);
}

export function toChoices(issue: GitHubChoices): Choices {
	const toAssignees = (actors: Nodes<GitHubAssignee> | null) =>
		list(actors).flatMap((actor) => {
			const person = toPerson(actor);
			return person ? [{ id: actor.id, person }] : [];
		});
	const assigned = toAssignees(issue.assignedActors);
	const all = [...assigned, ...toAssignees(issue.suggestedActors)];
	return {
		...statusChoices(issue),
		assignees: issue.viewerCanAssign
			? [...new Map(all.map((entry) => [entry.person.key, entry])).values()]
			: [],
		assigned: assigned.map(({ id }) => id),
		several: true
	};
}
