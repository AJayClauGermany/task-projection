/**
 * The unified model. Every provider is mapped onto these shapes in the browser. Past `sources/`, a
 * provider only shows through the wording in PROVIDERS.
 */

/** Providers people log in to, in the order they are offered. */
export const ACCOUNT_PROVIDERS = ['linear', 'github'] as const;
export type AccountProvider = (typeof ACCOUNT_PROVIDERS)[number];
export type Provider = AccountProvider | 'demo';

/** What each provider calls itself, and what plays the part of a team there. */
export const PROVIDERS: Readonly<Record<Provider, { label: string; team: string }>> = {
	linear: { label: 'Linear', team: 'Team' },
	github: { label: 'GitHub', team: 'Repository' },
	demo: { label: 'Demo', team: 'Team' }
};

export interface Connection {
	provider: Provider;
	workspaceId: string;
	workspaceName: string;
	viewerId: string;
	viewerName: string;
}

/** What the browser needs to know before it can sync. */
export interface Accounts {
	connections: Connection[];
	/** Handles of the accounts that are bots, as set on the server for the whole team. */
	bots: string[];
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
	/** The people responsible. */
	assignees: Key[];
	/** Agents the item is delegated to, while the assignees stay responsible. */
	delegates: Key[];
	team: Key | null;
	projects: Key[];
	milestone: Key | null;
	labels: { name: string; color: string }[];
	createdAt: number;
	updatedAt: number;
	startedAt: number | null;
	/** Done or canceled at. */
	closedAt: number | null;
	/** End of the due day in the viewer's time zone. */
	dueAt: number | null;
	/** Empty when the provider does not tell. */
	history: StatusSpan[];
	/** Further keys this item goes by, at its own provider and at those it is synced with. */
	links: string[];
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
	/** The account the agent used, where that is not its own. */
	account: Key | null;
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
	/** What people type after the @ to reach them. */
	handle: string;
	avatarUrl: string | null;
	/** Agents include the accounts a team marked as bots. */
	kind: 'human' | 'agent';
	active: boolean;
	/** The same person at other providers. */
	links: Key[];
}

export interface Team {
	key: Key;
	name: string;
}

export type Health = 'on_track' | 'at_risk' | 'off_track';

export interface Project {
	key: Key;
	name: string;
	url: string | null;
	/** Planned dates, not what came of them. */
	startAt: number | null;
	dueAt: number | null;
	/** Done or canceled at. */
	closedAt: number | null;
	/** From 0 to 1, where the provider keeps count. */
	progress: number | null;
	/** What the team last reported. */
	health: Health | null;
}

export interface Milestone {
	key: Key;
	name: string;
	/** Linear's milestones belong to a project, GitHub's to a repository. */
	project: Key | null;
	team: Key | null;
	dueAt: number | null;
	done: boolean;
	progress: number | null;
}

/** A message on an item. Loaded when someone opens the item, and not cached. */
export interface Comment {
	key: Key;
	/** Null when the account was deleted. */
	author: Person | null;
	/** Markdown, as written. */
	body: string;
	url: string;
	createdAt: number;
}

export interface Entities {
	items: WorkItem;
	runs: AgentRun;
	people: Person;
	teams: Team;
	projects: Project;
	milestones: Milestone;
}

export type Collection = keyof Entities;

export type Tables = {
	readonly [C in Collection]: ReadonlyMap<Key, Entities[C]>;
};

export const COLLECTIONS: Collection[] = [
	'items',
	'runs',
	'people',
	'teams',
	'projects',
	'milestones'
];
