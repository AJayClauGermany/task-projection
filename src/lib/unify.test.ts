import { expect, test } from 'vitest';
import type { Person, Tables } from './model.ts';
import { aRun, anItem } from './testing.ts';
import { unify } from './unify.ts';

const person = (key: string, links: string[] = []): Person => ({
	key,
	name: key,
	avatarUrl: null,
	kind: 'human',
	active: true,
	links
});
const byKey = <T extends { key: string }>(rows: T[]) => new Map(rows.map((row) => [row.key, row]));
const tables = (rows: Partial<{ [C in keyof Tables]: any[] }>): Tables => ({
	items: byKey(rows.items ?? []),
	runs: byKey(rows.runs ?? []),
	people: byKey(rows.people ?? []),
	teams: new Map(),
	projects: new Map()
});

test('the same person at two providers becomes one', () => {
	const { tables: merged, aliases } = unify(
		tables({
			people: [person('linear:ada', ['github:7']), person('github:7'), person('github:8')],
			items: [
				anItem({ key: 'linear:1', assignees: ['linear:ada'] }),
				anItem({ key: 'github:1', provider: 'github', assignees: ['github:7', 'github:8'] })
			]
		})
	);
	expect([...merged.people.keys()]).toEqual(['linear:ada', 'github:8']);
	expect(merged.items.get('github:1')?.assignees).toEqual(['linear:ada', 'github:8']);
	expect(aliases.get('github:7')).toBe('linear:ada');
});

test('a synced issue is shown once and keeps the agent work done on its copy', () => {
	const linear = anItem({ key: 'linear:1', links: ['github:LEGACY', 'github:acme/web#7'] });
	const github = anItem({
		key: 'github:I_1',
		provider: 'github',
		delegates: ['github:bot'],
		links: ['github:acme/web#7']
	});
	const other = anItem({ key: 'github:I_2', provider: 'github', links: ['github:acme/web#8'] });
	const { tables: merged, copies } = unify(
		tables({
			items: [github, linear, other],
			runs: [aRun({ key: 'github:r', item: 'github:I_1', agent: 'github:bot' })]
		})
	);
	expect([...merged.items.keys()].sort()).toEqual(['github:I_2', 'linear:1']);
	expect(merged.items.get('linear:1')?.delegates).toEqual(['github:bot']);
	expect(merged.runs.get('github:r')?.item).toBe('linear:1');
	expect(copies.get('linear:1')).toEqual([github]);
});

test('without links nothing is touched', () => {
	const input = tables({ items: [anItem()], people: [person('linear:ada', ['github:7'])] });
	expect(unify(input).tables).toBe(input);
});
