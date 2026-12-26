import type { AgentRun, Person, WorkItem } from './model.ts';

/** Builders for tests: a valid entity with only the interesting fields spelled out. */
export const anItem = (fields: Partial<WorkItem> = {}): WorkItem => ({
	key: 'linear:1',
	provider: 'linear',
	identifier: 'ENG-1',
	title: 'An item',
	url: '',
	status: 'in_progress',
	statusName: 'In Progress',
	priority: 0,
	estimate: null,
	assignees: [],
	delegates: [],
	team: null,
	projects: [],
	milestone: null,
	labels: [],
	pullRequests: [],
	autoLink: null,
	createdAt: 0,
	updatedAt: 0,
	startedAt: null,
	closedAt: null,
	dueAt: null,
	history: [],
	links: [],
	...fields
});

export const aRun = (fields: Partial<AgentRun> = {}): AgentRun => ({
	key: 'linear:r1',
	item: 'linear:1',
	agent: 'linear:agent',
	account: null,
	status: 'done',
	summary: null,
	url: null,
	createdAt: 0,
	updatedAt: 0,
	startedAt: 0,
	endedAt: null,
	...fields
});

export const aPerson = (fields: Partial<Person> = {}): Person => ({
	key: 'linear:ada',
	name: 'Ada',
	handle: 'ada',
	avatarUrl: null,
	kind: 'human',
	active: true,
	links: [],
	...fields
});
