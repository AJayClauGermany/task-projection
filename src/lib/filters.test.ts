import { describe, expect, test } from 'vitest';
import { applyFilters, groupRuns, NO_FILTERS, NOBODY, readFilters, writeFilters } from './filters.ts';
import type { Filters } from './filters.ts';
import { aRun, anItem } from './testing.ts';

describe('URL', () => {
	test('round trips every filter', () => {
		const filters: Filters = {
			text: 'a & b',
			sources: ['github'],
			teams: ['linear:t1', 'linear:t2'],
			projects: ['linear:p'],
			people: ['linear:u'],
			statuses: ['in_review'],
			labels: ['Bug, urgent'],
			involvement: 'agent',
			days: 7
		};
		expect(readFilters(new URLSearchParams(writeFilters(filters).toString()))).toEqual(filters);
	});

	test('defaults leave no trace, and unknown values fall back', () => {
		expect(writeFilters({ ...NO_FILTERS }).toString()).toBe('');
		expect(readFilters(new URLSearchParams('days=5&who=x&status=nope&source=jira'))).toEqual(
			NO_FILTERS
		);
	});
});

describe('applyFilters', () => {
	const items = [
		anItem({
			key: 'mine',
			assignees: ['me'],
			team: 't1',
			title: 'Fix login page'
		}),
		anItem({
			key: 'delegated',
			assignees: ['me'],
			delegates: ['bot'],
			team: 't2'
		}),
		anItem({
			key: 'ran',
			assignees: ['you', 'us'],
			labels: [{ name: 'Bug', color: '' }]
		}),
		anItem({ key: 'old', status: 'done', closedAt: 10 }),
		anItem({
			key: 'recent',
			provider: 'github',
			status: 'done',
			closedAt: 100
		})
	];
	const runs = groupRuns([aRun({ item: 'ran', agent: 'helper' })]);
	const keys = (filters: Partial<Filters>) =>
		applyFilters(items, runs, { ...NO_FILTERS, ...filters }, 50).map((item) => item.key);

	test('keeps open items and recently finished ones', () => {
		expect(keys({})).toEqual(['mine', 'delegated', 'ran', 'recent']);
	});
	test('finds a person as assignee, delegate or through an agent session', () => {
		expect(keys({ people: ['me'] })).toEqual(['mine', 'delegated']);
		expect(keys({ people: ['bot'] })).toEqual(['delegated']);
		expect(keys({ people: ['helper'] })).toEqual(['ran']);
		expect(keys({ people: ['us'] })).toEqual(['ran']);
	});
	test('finds work that nobody has taken, not even an agent', () => {
		const free = anItem({ key: 'free' });
		const taken = anItem({ key: 'taken', assignees: ['p'] });
		const delegated = anItem({ key: 'delegated', delegates: ['bot'] });
		const running = anItem({ key: 'running' });
		const found = applyFilters(
			[free, taken, delegated, running],
			groupRuns([aRun({ item: 'running' })]),
			{ ...NO_FILTERS, people: [NOBODY] },
			0
		);
		expect(found).toEqual([free]);
	});

	test('splits by agent involvement', () => {
		expect(keys({ involvement: 'agent' })).toEqual(['delegated', 'ran']);
		expect(keys({ involvement: 'human' })).toEqual(['mine', 'recent']);
	});
	test('combines filters, and searches all words in any order', () => {
		expect(keys({ people: ['me'], teams: ['t2'] })).toEqual(['delegated']);
		expect(keys({ labels: ['Bug'] })).toEqual(['ran']);
		expect(keys({ text: 'LOGIN fix' })).toEqual(['mine']);
		expect(keys({ sources: ['github'] })).toEqual(['recent']);
	});
});
