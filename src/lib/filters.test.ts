import { describe, expect, test } from 'vitest';
import { applyFilters, groupRuns, NO_FILTERS, readFilters, writeFilters } from './filters.ts';
import type { Filters } from './filters.ts';
import { aRun, anItem } from './testing.ts';

describe('URL', () => {
	test('round trips every filter', () => {
		const filters: Filters = {
			text: 'a & b',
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
		expect(readFilters(new URLSearchParams('days=5&who=x&status=nope'))).toEqual(NO_FILTERS);
	});
});

describe('applyFilters', () => {
	const items = [
		anItem({ key: 'mine', assignee: 'me', team: 't1', title: 'Fix login page' }),
		anItem({ key: 'delegated', assignee: 'me', delegate: 'bot', team: 't2' }),
		anItem({ key: 'ran', assignee: 'you', labels: [{ name: 'Bug', color: '' }] }),
		anItem({ key: 'old', status: 'done', closedAt: 10 }),
		anItem({ key: 'recent', status: 'done', closedAt: 100 })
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
	});
	test('splits by agent involvement', () => {
		expect(keys({ involvement: 'agent' })).toEqual(['delegated', 'ran']);
		expect(keys({ involvement: 'human' })).toEqual(['mine', 'recent']);
	});
	test('combines filters, and searches all words in any order', () => {
		expect(keys({ people: ['me'], teams: ['t2'] })).toEqual(['delegated']);
		expect(keys({ labels: ['Bug'] })).toEqual(['ran']);
		expect(keys({ text: 'LOGIN fix' })).toEqual(['mine']);
	});
});
