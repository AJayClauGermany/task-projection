import {
	isOpen,
	PROVIDERS,
	STATUSES,
	type AgentRun,
	type Key,
	type Provider,
	type Status,
	type WorkItem
} from './model.ts';

/** In days. The longest is a whole number of weeks, because it is charted by week. */
export const RANGES = [7, 14, 30, 84] as const;
export type Range = (typeof RANGES)[number];
export const rangeLabel = (days: number) => (days > 31 ? `${days / 7} weeks` : `${days} days`);
export type Involvement = 'all' | 'agent' | 'human';

/** Stands for a person in the filter: work that nobody has taken yet. */
export const NOBODY = 'nobody';

export interface Filters {
	text: string;
	sources: Provider[];
	teams: Key[];
	/** Projects and milestones. */
	projects: Key[];
	people: Key[];
	statuses: Status[];
	labels: string[];
	/** Whether an agent is, or was, working on the item. */
	involvement: Involvement;
	/** Finished items older than this many days are left out, and metrics cover this period. */
	days: Range;
}

export const NO_FILTERS: Readonly<Filters> = Object.freeze({
	text: '',
	sources: [],
	teams: [],
	projects: [],
	people: [],
	statuses: [],
	labels: [],
	involvement: 'all',
	days: 30
});

/** What both URLSearchParams and SvelteKit's read-only version offer. */
export type ReadableParams = Pick<URLSearchParams, 'get' | 'getAll'>;

/** Filters live in the URL, so a view can be bookmarked and shared as a link. */
export function readFilters(params: ReadableParams): Filters {
	const days = Number(params.get('days'));
	const who = params.get('who');
	return {
		text: params.get('q') ?? '',
		sources: params.getAll('source').filter((s): s is Provider => Object.hasOwn(PROVIDERS, s)),
		teams: params.getAll('team'),
		projects: params.getAll('project'),
		people: params.getAll('person'),
		statuses: params.getAll('status').filter((s): s is Status => STATUSES.some((x) => x.id === s)),
		labels: params.getAll('label'),
		involvement: who === 'agent' || who === 'human' ? who : 'all',
		days: RANGES.find((range) => range === days) ?? NO_FILTERS.days
	};
}

export function writeFilters(filters: Filters): URLSearchParams {
	const params = new URLSearchParams();
	if (filters.text) params.set('q', filters.text);
	for (const source of filters.sources) params.append('source', source);
	for (const team of filters.teams) params.append('team', team);
	for (const project of filters.projects) params.append('project', project);
	for (const person of filters.people) params.append('person', person);
	for (const status of filters.statuses) params.append('status', status);
	for (const label of filters.labels) params.append('label', label);
	if (filters.involvement !== 'all') params.set('who', filters.involvement);
	if (filters.days !== NO_FILTERS.days) params.set('days', String(filters.days));
	return params;
}

export type RunsByItem = ReadonlyMap<Key, AgentRun[]>;

/** Newest first within each item. */
export function groupRuns(runs: Iterable<AgentRun>): RunsByItem {
	const groups = new Map<Key, AgentRun[]>();
	for (const run of runs) {
		if (!run.item) continue;
		const group = groups.get(run.item);
		if (group) group.push(run);
		else groups.set(run.item, [run]);
	}
	for (const group of groups.values()) group.sort((a, b) => b.createdAt - a.createdAt);
	return groups;
}

export const hasAgent = (item: WorkItem, runs: RunsByItem) =>
	item.delegates.length > 0 || runs.has(item.key);

/** Open items, plus those finished since `from`, that match every filter. */
export function applyFilters(
	items: Iterable<WorkItem>,
	runs: RunsByItem,
	filters: Filters,
	from: number
): WorkItem[] {
	const sources = new Set(filters.sources);
	const teams = new Set(filters.teams);
	const projects = new Set(filters.projects);
	const people = new Set(filters.people);
	const statuses = new Set(filters.statuses);
	const labels = new Set(filters.labels);
	const words = filters.text.toLowerCase().split(/\s+/).filter(Boolean);

	const matches = (item: WorkItem) => {
		if (!isOpen(item.status) && (item.closedAt ?? 0) < from) return false;
		if (sources.size && !sources.has(item.provider)) return false;
		if (teams.size && !(item.team && teams.has(item.team))) return false;
		if (projects.size) {
			const inProject = item.projects.some((key) => projects.has(key));
			if (!inProject && !(item.milestone && projects.has(item.milestone))) return false;
		}
		if (statuses.size && !statuses.has(item.status)) return false;
		if (labels.size && !item.labels.some((label) => labels.has(label.name))) return false;
		if (filters.involvement !== 'all') {
			if (hasAgent(item, runs) !== (filters.involvement === 'agent')) return false;
		}
		if (people.size) {
			const involved =
				(people.has(NOBODY) && !item.assignees.length && !hasAgent(item, runs)) ||
				item.assignees.some((key) => people.has(key)) ||
				item.delegates.some((key) => people.has(key)) ||
				runs.get(item.key)?.some((run) => people.has(run.agent));
			if (!involved) return false;
		}
		if (words.length) {
			const haystack = `${item.identifier} ${item.title}`.toLowerCase();
			if (!words.every((word) => haystack.includes(word))) return false;
		}
		return true;
	};
	return Array.from(items).filter(matches);
}
