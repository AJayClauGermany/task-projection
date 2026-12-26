import { describe, expect, test } from 'vitest';
import type { Person, PullRequest, Tables } from './model.ts';
import { aPerson, aRun, anItem } from './testing.ts';
import { unify } from './unify.ts';

const person = (key: string, links: string[] = []): Person =>
	aPerson({ key, name: key, handle: key.split(':')[1], links });
const byKey = <T extends { key: string }>(rows: T[]) => new Map(rows.map((row) => [row.key, row]));
const tables = (rows: Partial<{ [C in keyof Tables]: any[] }>): Tables => ({
	items: byKey(rows.items ?? []),
	runs: byKey(rows.runs ?? []),
	people: byKey(rows.people ?? []),
	teams: new Map(),
	projects: new Map(),
	milestones: new Map()
});

test('the same person at two providers becomes one', () => {
	const { tables: merged, aliases } = unify(
		tables({
			people: [person('linear:ada', ['github:7']), person('github:7'), person('github:8')],
			items: [
				anItem({ key: 'linear:1', assignees: ['linear:ada'] }),
				anItem({
					key: 'github:1',
					provider: 'github',
					assignees: ['github:7', 'github:8']
				})
			]
		})
	);
	expect([...merged.people.keys()]).toEqual(['linear:ada', 'github:8']);
	expect(merged.items.get('github:1')?.assignees).toEqual(['linear:ada', 'github:8']);
	expect(aliases.get('github:7')).toBe('linear:ada');
});

test('a synced issue is shown once and keeps the agent work done on its copy', () => {
	const linear = anItem({
		key: 'linear:1',
		links: ['github:LEGACY', 'github:acme/web#7']
	});
	const github = anItem({
		key: 'github:I_1',
		provider: 'github',
		delegates: ['github:bot'],
		links: ['github:acme/web#7']
	});
	const other = anItem({
		key: 'github:I_2',
		provider: 'github',
		links: ['github:acme/web#8']
	});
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

test('pull requests known on both sides are listed once, as GitHub sees them', () => {
	const pull = (url: string, state: PullRequest['state']) => ({
		url,
		label: '',
		title: '',
		state,
		checks: null
	});
	const { tables: merged } = unify(
		tables({
			items: [
				anItem({
					key: 'linear:1',
					links: ['github:I_1'],
					pullRequests: [pull('https://github.com/Acme/web/pull/1', null), pull('b', 'open')]
				}),
				anItem({
					key: 'github:I_1',
					provider: 'github',
					pullRequests: [pull('https://github.com/acme/web/pull/1', 'approved')]
				})
			]
		})
	);
	const pulls = merged.items.get('linear:1')?.pullRequests;
	expect(pulls?.map(({ state }) => state)).toEqual(['approved', 'open']);
});

test('without links nothing is touched', () => {
	const input = tables({
		items: [anItem()],
		people: [person('linear:ada', ['github:7'])]
	});
	expect(unify(input).tables).toEqual(input);
});

describe('accounts marked as bots', () => {
	const isBot = ({ handle }: Person) => handle === 'acme-bot';
	const people = [person('github:7'), person('github:acme-bot'), person('github:agent-claude')];

	test('become agents, and being assigned to them is a delegation', () => {
		const { tables: result } = unify(
			tables({
				people,
				items: [anItem({ assignees: ['github:7', 'github:acme-bot'] })]
			}),
			isBot
		);
		expect(result.people.get('github:acme-bot')?.kind).toBe('agent');
		expect(result.people.get('github:7')?.kind).toBe('human');
		expect(result.items.get('linear:1')).toMatchObject({
			assignees: ['github:7'],
			delegates: ['github:acme-bot']
		});
	});

	test('are bots at every provider, whichever account was marked', () => {
		const accounts = [person('linear:bot', ['github:acme-bot']), person('github:acme-bot')];
		const { tables: result } = unify(
			tables({
				people: accounts,
				items: [anItem({ assignees: ['linear:bot'] })]
			}),
			isBot
		);
		expect(result.people.get('linear:bot')?.kind).toBe('agent');
		expect(result.items.get('linear:1')?.delegates).toEqual(['linear:bot']);
	});

	test('own the pull requests they open, while those of people are no agent runs', () => {
		const runs = [
			aRun({
				key: 'bot',
				agent: 'github:acme-bot',
				account: 'github:acme-bot'
			}),
			aRun({
				key: 'bot-branch',
				agent: 'github:agent-claude',
				account: 'github:acme-bot'
			}),
			aRun({ key: 'person', agent: 'github:7', account: 'github:7' }),
			aRun({
				key: 'person-branch',
				agent: 'github:agent-claude',
				account: 'github:7'
			})
		];
		const agents = people.map((p) =>
			p.key === 'github:agent-claude' ? { ...p, kind: 'agent' as const } : p
		);
		const { tables: result } = unify(tables({ people: agents, runs }), isBot);
		expect([...result.runs.values()].map(({ key, agent }) => [key, agent])).toEqual([
			['bot', 'github:acme-bot'],
			['bot-branch', 'github:acme-bot'],
			['person-branch', 'github:agent-claude']
		]);
	});
});
