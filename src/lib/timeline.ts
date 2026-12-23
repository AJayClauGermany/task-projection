import { hasAgent, type RunsByItem } from './filters.ts';
import { DAY_MS } from './metrics.ts';
import { isOpen, type Key, type Milestone, type Tables, type WorkItem } from './model.ts';

/** How something is doing against its plan. */
export type Pace = 'planned' | 'active' | 'risk' | 'late' | 'done';

export interface TimelineRow {
	/** The path down to the row, because an item can be in several projects. */
	id: string;
	parent: string | null;
	kind: 'project' | 'milestone' | 'item';
	name: string;
	/** For a milestone, both are its date. */
	from: number;
	to: number;
	pace: Pace;
	/** From 0 to 1. */
	progress: number;
	/** Counts of the items that match the filters, including those without a bar. */
	open: number;
	withAgent: number;
	/** The item behind the row, for items only. */
	item: Key | null;
}

/** A project, or what is left of a team outside of projects, that has no dates to draw. */
export interface Undated {
	kind: 'project' | 'team';
	key: Key;
	name: string;
	open: number;
}

export interface Timeline {
	rows: TimelineRow[];
	undated: Undated[];
}

interface Group extends Undated {
	items: WorkItem[];
}

/**
 * Projects, their milestones, and the items in them. `items` are those that match the filters;
 * progress is about the whole project, so it comes from the provider or from everything loaded.
 */
export function buildTimeline(
	items: WorkItem[],
	tables: Tables,
	runs: RunsByItem,
	now: number
): Timeline {
	const groups = new Map<Key, Group>();
	const add = (kind: Group['kind'], key: Key, name: string, item: WorkItem) => {
		let group = groups.get(key);
		if (!group) groups.set(key, (group = { kind, key, name, open: 0, items: [] }));
		group.items.push(item);
		if (isOpen(item.status)) group.open++;
	};
	for (const item of items) {
		const projects = item.projects.filter((key) => tables.projects.has(key));
		for (const key of projects) add('project', key, tables.projects.get(key)!.name, item);
		if (!projects.length) {
			const team = item.team ?? 'none';
			const name = tables.teams.get(team)?.name ?? 'No team';
			add('team', team, tables.projects.size ? `${name}, no project` : name, item);
		}
	}

	const finished = countFinished(tables);
	const rows: TimelineRow[] = [];
	const undated: Undated[] = [];
	for (const group of groups.values()) {
		const drawn = drawGroup(group, tables, runs, finished, now);
		if (drawn.length) rows.push(...drawn);
		else if (group.open) undated.push(group);
	}
	undated.sort((a, b) => b.open - a.open);
	return { rows: sortTree(rows), undated };
}

/** Everything loaded, by project, milestone and team: how much there is, and how much is done. */
function countFinished(tables: Tables): (key: Key) => number {
	const counts = new Map<Key, { all: number; done: number }>();
	for (const item of tables.items.values()) {
		if (item.status === 'canceled') continue;
		const parents = item.projects.length ? [...item.projects] : [item.team ?? 'none'];
		if (item.milestone) parents.push(item.milestone);
		for (const key of parents) {
			const count = counts.get(key) ?? { all: 0, done: 0 };
			count.all++;
			if (item.status === 'done') count.done++;
			counts.set(key, count);
		}
	}
	return (key) => {
		const count = counts.get(key);
		return count ? count.done / count.all : 0;
	};
}

function drawGroup(
	group: Group,
	tables: Tables,
	runs: RunsByItem,
	finished: (key: Key) => number,
	now: number
): TimelineRow[] {
	const project = group.kind === 'project' ? tables.projects.get(group.key) : undefined;
	const id = group.key;
	const count = (items: WorkItem[]) => ({
		open: items.filter((item) => isOpen(item.status)).length,
		withAgent: items.filter((item) => isOpen(item.status) && hasAgent(item, runs)).length
	});

	const milestones = new Map<Key, WorkItem[]>();
	for (const milestone of tables.milestones.values()) {
		// A project's plan is worth seeing even where no item matches yet.
		if (milestone.project === group.key && !milestone.done) milestones.set(milestone.key, []);
	}
	for (const item of group.items) {
		if (!item.milestone || !tables.milestones.has(item.milestone)) continue;
		const inside = milestones.get(item.milestone) ?? [];
		inside.push(item);
		milestones.set(item.milestone, inside);
	}

	const children: TimelineRow[] = [];
	const dated = new Set<Key>();
	for (const [key, inside] of milestones) {
		const milestone = tables.milestones.get(key)!;
		if (milestone.dueAt === null) continue;
		dated.add(key);
		children.push({
			id: `${id}/${key}`,
			parent: id,
			kind: 'milestone',
			name: milestone.name,
			from: milestone.dueAt,
			to: milestone.dueAt,
			pace: milestonePace(milestone, now),
			progress: milestone.progress ?? finished(key),
			...count(inside),
			item: null
		});
	}
	for (const item of group.items) {
		const span = itemSpan(item, now);
		if (!span) continue;
		const parent = item.milestone && dated.has(item.milestone) ? `${id}/${item.milestone}` : id;
		children.push({
			id: `${parent}/${item.key}`,
			parent,
			kind: 'item',
			name: `${item.identifier} ${item.title}`,
			...span,
			progress: item.status === 'done' ? 1 : 0,
			...count([item]),
			item: item.key
		});
	}

	const starts = children.map((row) => row.from);
	const ends = children.map((row) => row.to);
	if (project?.startAt) starts.push(project.startAt);
	const end = project?.closedAt ?? project?.dueAt;
	if (!starts.length && !end) return [];
	const from = project?.startAt ?? Math.min(...starts, end ?? Infinity);
	const to = Math.max(end ?? Math.max(...ends, from), from);

	const late = end !== null && end !== undefined && end < now && group.open > 0;
	const pace: Pace = project?.closedAt
		? 'done'
		: late || project?.health === 'off_track'
			? 'late'
			: project?.health === 'at_risk'
				? 'risk'
				: from > now
					? 'planned'
					: 'active';
	return [
		{
			id,
			parent: null,
			kind: 'project',
			name: group.name,
			from,
			to,
			pace,
			progress: project?.progress ?? finished(group.key),
			...count(group.items),
			item: null
		},
		...children
	];
}

const milestonePace = (milestone: Milestone, now: number): Pace =>
	milestone.done ? 'done' : milestone.dueAt! < now ? 'late' : 'active';

/** Null when there is nothing to draw: not started, and no due date either. */
function itemSpan(item: WorkItem, now: number): { from: number; to: number; pace: Pace } | null {
	if (item.status === 'canceled') return null;
	const workedFrom =
		item.startedAt ??
		item.history.find((span) => span.status === 'in_progress' || span.status === 'in_review')?.from;

	if (item.status === 'done') {
		const to = item.closedAt ?? item.updatedAt;
		return { from: Math.min(workedFrom ?? to - DAY_MS, to), to, pace: 'done' };
	}
	const late = item.dueAt !== null && item.dueAt < now;
	if (item.status === 'in_progress' || item.status === 'in_review') {
		// Unfinished work lasts at least until now, whatever the plan said.
		const from = workedFrom ?? item.history.at(-1)?.from ?? item.createdAt;
		return {
			from,
			to: Math.max(item.dueAt ?? now, now),
			pace: late ? 'late' : 'active'
		};
	}
	if (item.dueAt === null) return null;
	return {
		from: item.dueAt - DAY_MS,
		to: item.dueAt,
		pace: late ? 'late' : 'planned'
	};
}

/** Parents before their children. Within a parent: milestones, then items, then what is finished. */
function sortTree(rows: TimelineRow[]): TimelineRow[] {
	const children = new Map<string | null, TimelineRow[]>();
	for (const row of rows) {
		const siblings = children.get(row.parent);
		if (siblings) siblings.push(row);
		else children.set(row.parent, [row]);
	}
	const sorted: TimelineRow[] = [];
	const visit = (parent: string | null) => {
		const siblings = children.get(parent) ?? [];
		siblings.sort(
			(a, b) =>
				Number(a.pace === 'done') - Number(b.pace === 'done') ||
				Number(b.kind === 'milestone') - Number(a.kind === 'milestone') ||
				a.to - b.to ||
				a.name.localeCompare(b.name)
		);
		for (const row of siblings) {
			sorted.push(row);
			visit(row.id);
		}
	};
	visit(null);
	return sorted;
}
