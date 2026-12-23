import { describe, expect, test } from 'vitest';
import { groupRuns } from './filters.ts';
import { DAY_MS } from './metrics.ts';
import type { Milestone, Project, Tables, WorkItem } from './model.ts';
import { anItem } from './testing.ts';
import { buildTimeline } from './timeline.ts';

const NOW = 100 * DAY_MS;
const day = (n: number) => n * DAY_MS;

const aProject = (fields: Partial<Project> = {}): Project => ({
	key: 'p',
	name: 'Launch',
	url: null,
	startAt: null,
	dueAt: null,
	closedAt: null,
	progress: null,
	health: null,
	...fields
});
const aMilestone = (fields: Partial<Milestone> = {}): Milestone => ({
	key: 'm',
	name: 'Beta',
	project: 'p',
	team: null,
	dueAt: day(110),
	done: false,
	progress: null,
	...fields
});
const byKey = <T extends { key: string }>(rows: T[]) => new Map(rows.map((row) => [row.key, row]));

function build(
	all: WorkItem[],
	{ projects = [aProject()], milestones = [] as Milestone[], shown = all } = {}
) {
	const tables: Tables = {
		items: byKey(all),
		runs: new Map(),
		people: new Map(),
		teams: new Map([['t', { key: 't', name: 'Web' }]]),
		projects: byKey(projects),
		milestones: byKey(milestones)
	};
	return buildTimeline(shown, tables, groupRuns([]), NOW);
}
const started = (key: string, from: number, fields: Partial<WorkItem> = {}) =>
	anItem({ key, startedAt: day(from), team: 't', projects: ['p'], ...fields });
const done = (key: string, from: number, to: number, fields: Partial<WorkItem> = {}) =>
	started(key, from, { status: 'done', closedAt: day(to), ...fields });

describe('buildTimeline', () => {
	test('nests items in milestones in projects, then milestones first and finished rows last', () => {
		const items = [
			done('old', 80, 85),
			started('loose', 95),
			started('inside', 97, { milestone: 'm' })
		];
		const { rows } = build(items, { milestones: [aMilestone()] });
		expect(rows.map(({ id }) => id)).toEqual(['p', 'p/m', 'p/m/inside', 'p/loose', 'p/old']);
		expect(rows.map(({ parent }) => parent)).toEqual([null, 'p', 'p/m', 'p', 'p']);
	});

	test('takes the dates of a project from its plan, else from what is in it', () => {
		const items = [started('a', 90)];
		const [planned] = build(items, {
			projects: [aProject({ startAt: day(70), dueAt: day(130) })]
		}).rows;
		expect(planned).toMatchObject({
			from: day(70),
			to: day(130),
			pace: 'active'
		});

		const [derived] = build(items, { milestones: [aMilestone()] }).rows;
		expect(derived).toMatchObject({ from: day(90), to: day(110) });
	});

	test('counts what matches the filters, but measures progress over everything', () => {
		const items = [
			done('a', 80, 90),
			started('b', 90, { delegates: ['bot'] }),
			started('c', 91),
			started('d', 92, { status: 'canceled' })
		];
		const [project] = build(items, { shown: [items[1]] }).rows;
		expect(project).toMatchObject({ open: 1, withAgent: 1, progress: 1 / 3 });
		expect(build(items, { projects: [aProject({ progress: 0.8 })] }).rows[0].progress).toBe(0.8);
	});

	test('marks what is late or at risk', () => {
		const pace = (fields: Partial<Project>, items = [started('a', 90)]) =>
			build(items, { projects: [aProject(fields)] }).rows[0].pace;
		expect(pace({ dueAt: day(99) })).toBe('late');
		expect(pace({ dueAt: day(99) }, [done('a', 80, 90)])).toBe('active');
		expect(pace({ dueAt: day(120), health: 'at_risk' })).toBe('risk');
		expect(pace({ dueAt: day(120), health: 'off_track' })).toBe('late');
		expect(pace({ startAt: day(110), dueAt: day(120) })).toBe('planned');
		expect(pace({ dueAt: day(99), closedAt: day(98) })).toBe('done');

		const late = { dueAt: day(99) };
		const { rows } = build([started('a', 90, late)], {
			milestones: [aMilestone(late)]
		});
		expect(rows.slice(1).map((row) => row.pace)).toEqual(['late', 'late']);
	});

	test('unfinished work reaches until today', () => {
		const [, item] = build([started('a', 90, { dueAt: day(95) })]).rows;
		expect(item).toMatchObject({ from: day(90), to: NOW });
	});

	test('lists projects without any date apart, and work outside of projects by team', () => {
		const todo = anItem({ key: 'x', status: 'todo', projects: ['p'] });
		const { rows, undated } = build([todo, started('b', 95, { projects: [] })]);
		expect(undated).toMatchObject([{ kind: 'project', key: 'p', open: 1 }]);
		expect(rows.map(({ id, name }) => [id, name.split(',')[0]])).toMatchObject([
			['t', 'Web'],
			['t/b', 'ENG-1 An item']
		]);
	});

	test('shows an item in each of its projects', () => {
		const projects = [aProject(), aProject({ key: 'q', name: 'Other' })];
		const { rows } = build([started('a', 90, { projects: ['p', 'q'] })], {
			projects
		});
		expect(rows.map(({ id }) => id)).toEqual(['p', 'p/a', 'q', 'q/a']);
	});
});
