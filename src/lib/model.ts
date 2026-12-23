/**
 * The unified model. Every provider is mapped onto these shapes in the browser, and nothing past
 * `sources/` knows which provider an item came from.
 */

export type Provider = 'linear' | 'demo';

export interface Connection {
	provider: Provider;
	workspaceId: string;
	workspaceName: string;
	viewerId: string;
	viewerName: string;
}

export const connectionId = (c: Connection) => `${c.provider}:${c.workspaceId}:${c.viewerId}`;

/** Keys are `<provider>:<id>`, so entities from several providers can share one collection. */
export type Key = string;

export const STATUSES = [
	{ id: 'triage', label: 'Triage' },
	{ id: 'backlog', label: 'Backlog' },
	{ id: 'todo', label: 'To do' },
	{ id: 'in_progress', label: 'In progress' },
	{ id: 'in_review', label: 'In review' },
	{ id: 'done', label: 'Done' },
	{ id: 'canceled', label: 'Canceled' }
] as const;

export type Status = (typeof STATUSES)[number]['id'];

export const STATUS_LABEL = Object.fromEntries(STATUSES.map((s) => [s.id, s.label])) as Record<
	Status,
	string
>;

export const isOpen = (status: Status) => status !== 'done' && status !== 'canceled';

/** 0 is "no priority"; 1 is the most urgent. */
export const PRIORITY_LABEL = ['None', 'Urgent', 'High', 'Medium', 'Low'] as const;

/** One uninterrupted stay in a status. All timestamps in the model are epoch ms. */
export interface StatusSpan {
	status: Status;
	from: number;
	/** Null while the item is still in this status. */
	to: number | null;
}

export interface WorkItem {
	key: Key;
	provider: Provider;
	/** What people call it, such as ENG-123. */
	identifier: string;
	title: string;
	url: string;
	status: Status;
	/** The provider's own name for the status. */
	statusName: string;
	priority: number;
	estimate: number | null;
	assignee: Key | null;
	/** The agent the item is delegated to, while the assignee stays responsible. */
	delegate: Key | null;
	team: Key | null;
	project: Key | null;
	labels: { name: string; color: string }[];
	createdAt: number;
	updatedAt: number;
	startedAt: number | null;
	/** Done or canceled at. */
	closedAt: number | null;
	/** End of the due day in the viewer's time zone. */
	dueAt: number | null;
	history: StatusSpan[];
}

export const RUN_STATUSES = {
	queued: 'Queued',
	running: 'Working',
	needs_input: 'Needs input',
	done: 'Finished',
	failed: 'Failed',
	stale: 'Stalled'
} as const;

export type RunStatus = keyof typeof RUN_STATUSES;

/** One agent session on an item. */
export interface AgentRun {
	key: Key;
	item: Key | null;
	agent: Key;
	status: RunStatus;
	summary: string | null;
	url: string | null;
	createdAt: number;
	updatedAt: number;
	startedAt: number | null;
	endedAt: number | null;
}

export interface Person {
	key: Key;
	name: string;
	avatarUrl: string | null;
	kind: 'human' | 'agent';
	active: boolean;
}

export interface Team {
	key: Key;
	name: string;
}

export interface Project {
	key: Key;
	name: string;
}

export interface Entities {
	items: WorkItem;
	runs: AgentRun;
	people: Person;
	teams: Team;
	projects: Project;
}

export type Collection = keyof Entities;

export const COLLECTIONS: Collection[] = ['items', 'runs', 'people', 'teams', 'projects'];
