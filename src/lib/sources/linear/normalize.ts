import type {
	AgentRun,
	Comment,
	Health,
	Milestone,
	Person,
	Project,
	RunStatus,
	Status,
	StatusSpan,
	WorkItem
} from '../../model.ts';
import { endOfDay, gitHubNumberKey, isReviewName, startOfDay } from '../common.ts';

export interface LinearState {
	id: string;
	name: string;
	type: string;
}

type Ref = { id: string } | null;

export interface LinearIssue {
	id: string;
	identifier: string;
	title: string;
	url: string;
	priority: number;
	estimate: number | null;
	dueDate: string | null;
	createdAt: string;
	updatedAt: string;
	startedAt: string | null;
	completedAt: string | null;
	canceledAt: string | null;
	archivedAt: string | null;
	trashed: boolean | null;
	state: LinearState;
	team: Ref;
	project: Ref;
	projectMilestone: Ref;
	assignee: Ref;
	delegate: Ref;
	labels: { nodes: { name: string; color: string }[] };
	stateHistory: {
		nodes: { stateId: string; startedAt: string; endedAt: string | null }[];
	};
	syncedWith:
		| {
				/** For GitHub, the issue's node ID. */
				id: string;
				service: string;
				metadata: {
					owner?: string | null;
					repo?: string | null;
					number?: number | null;
				} | null;
		  }[]
		| null;
}

export interface LinearUser {
	id: string;
	displayName: string;
	avatarUrl: string | null;
	app: boolean;
	active: boolean;
	gitHubUserId: string | null;
}

export interface LinearProject {
	id: string;
	name: string;
	url: string;
	startDate: string | null;
	targetDate: string | null;
	completedAt: string | null;
	canceledAt: string | null;
	progress: number;
	health: string | null;
}

export interface LinearMilestone {
	id: string;
	name: string;
	targetDate: string | null;
	status: string;
	progress: number;
	project: { id: string };
}

export interface LinearComment {
	id: string;
	body: string;
	url: string;
	createdAt: string;
	user: LinearUser | null;
	botActor: {
		id: string | null;
		name: string | null;
		avatarUrl: string | null;
	} | null;
	externalUser: {
		id: string;
		displayName: string;
		avatarUrl: string | null;
	} | null;
}

export interface LinearAgentSession {
	id: string;
	status: string;
	summary: string | null;
	url: string | null;
	createdAt: string;
	updatedAt: string;
	startedAt: string | null;
	endedAt: string | null;
	issue: Ref;
	appUser: { id: string };
}

export const linearKey = (id: string) => `linear:${id}`;

const refKey = (ref: Ref) => (ref ? linearKey(ref.id) : null);
const refKeys = (ref: Ref) => (ref ? [linearKey(ref.id)] : []);
const time = (iso: string | null) => (iso ? Date.parse(iso) : null);

export function toStatus(state: Pick<LinearState, 'name' | 'type'>): Status {
	switch (state.type) {
		case 'triage':
			return 'triage';
		case 'unstarted':
			return 'todo';
		case 'started':
			// Linear has no "in review" category: these are "started" states that teams name themselves.
			return isReviewName(state.name) ? 'in_review' : 'in_progress';
		case 'completed':
			return 'done';
		case 'canceled':
		case 'duplicate':
			return 'canceled';
		default:
			return 'backlog';
	}
}

/** Null when the issue was deleted, or archived without being finished. */
export function toWorkItem(
	issue: LinearIssue,
	states: ReadonlyMap<string, LinearState>
): WorkItem | null {
	const status = toStatus(issue.state);
	const closedAt = time(issue.completedAt) ?? time(issue.canceledAt);
	if (issue.trashed || (issue.archivedAt && !closedAt)) return null;

	const history: StatusSpan[] = [];
	for (const span of issue.stateHistory.nodes) {
		// A state deleted from the workflow can no longer be classified.
		const state = span.stateId === issue.state.id ? issue.state : states.get(span.stateId);
		if (!state) continue;
		history.push({
			status: toStatus(state),
			from: Date.parse(span.startedAt),
			to: time(span.endedAt)
		});
	}
	history.sort((a, b) => a.from - b.from);

	return {
		key: linearKey(issue.id),
		provider: 'linear',
		identifier: issue.identifier,
		title: issue.title,
		url: issue.url,
		status,
		statusName: issue.state.name,
		priority: issue.priority,
		estimate: issue.estimate,
		assignees: refKeys(issue.assignee),
		delegates: refKeys(issue.delegate),
		team: refKey(issue.team),
		projects: refKeys(issue.project),
		milestone: refKey(issue.projectMilestone),
		labels: issue.labels.nodes,
		createdAt: Date.parse(issue.createdAt),
		updatedAt: Date.parse(issue.updatedAt),
		startedAt: time(issue.startedAt),
		closedAt,
		dueAt: endOfDay(issue.dueDate),
		history,
		links: gitHubLinks(issue)
	};
}

/** By number as well as by ID, because GitHub has two formats of node ID for the same issue. */
function gitHubLinks(issue: LinearIssue): string[] {
	return (issue.syncedWith ?? [])
		.filter((entity) => entity.service === 'github')
		.flatMap(({ id, metadata }) =>
			metadata?.owner && metadata.repo && metadata.number
				? [`github:${id}`, gitHubNumberKey(`${metadata.owner}/${metadata.repo}`, metadata.number)]
				: [`github:${id}`]
		);
}

export const toPerson = (user: LinearUser): Person => ({
	key: linearKey(user.id),
	name: user.displayName,
	handle: user.displayName,
	avatarUrl: user.avatarUrl,
	kind: user.app ? 'agent' : 'human',
	active: user.active,
	links: user.gitHubUserId ? [`github:${user.gitHubUserId}`] : []
});

const RUN_STATUS: Record<string, RunStatus> = {
	pending: 'queued',
	active: 'running',
	stopping: 'running',
	awaitingInput: 'needs_input',
	complete: 'done',
	error: 'failed',
	stale: 'stale'
};

export function toAgentRun(session: LinearAgentSession): AgentRun {
	return {
		key: linearKey(session.id),
		item: refKey(session.issue),
		agent: linearKey(session.appUser.id),
		account: null,
		status: RUN_STATUS[session.status] ?? 'stale',
		summary: session.summary,
		url: session.url,
		createdAt: Date.parse(session.createdAt),
		updatedAt: Date.parse(session.updatedAt),
		startedAt: time(session.startedAt),
		endedAt: time(session.endedAt)
	};
}

const HEALTH: Record<string, Health> = {
	onTrack: 'on_track',
	atRisk: 'at_risk',
	offTrack: 'off_track'
};

export const toProject = (project: LinearProject): Project => ({
	key: linearKey(project.id),
	name: project.name,
	url: project.url,
	startAt: startOfDay(project.startDate),
	dueAt: endOfDay(project.targetDate),
	closedAt: time(project.completedAt) ?? time(project.canceledAt),
	progress: project.progress,
	health: HEALTH[project.health ?? ''] ?? null
});

export const toMilestone = (milestone: LinearMilestone): Milestone => ({
	key: linearKey(milestone.id),
	name: milestone.name,
	project: linearKey(milestone.project.id),
	team: null,
	dueAt: endOfDay(milestone.targetDate),
	done: milestone.status === 'done',
	progress: milestone.progress
});

export function toComment(comment: LinearComment): Comment {
	const outsider = comment.externalUser;
	const bot = comment.botActor;
	const stranger = (id: string, name: string, avatarUrl: string | null, kind: Person['kind']) => ({
		key: linearKey(id),
		name,
		handle: name,
		avatarUrl,
		kind,
		active: true,
		links: []
	});
	return {
		key: linearKey(comment.id),
		// An agent that has an account is a user as well. Only other integrations are just a bot.
		author: comment.user
			? toPerson(comment.user)
			: bot
				? stranger(bot.id ?? 'bot', bot.name ?? 'Integration', bot.avatarUrl, 'agent')
				: outsider
					? stranger(outsider.id, outsider.displayName, outsider.avatarUrl, 'human')
					: null,
		body: comment.body,
		url: comment.url,
		createdAt: Date.parse(comment.createdAt)
	};
}
