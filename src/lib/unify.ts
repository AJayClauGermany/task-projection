import type { AgentRun, Key, Person, Tables, WorkItem } from './model.ts';
import { mergePulls } from './pulls.ts';

export interface Unified {
	tables: Tables;
	/** From the key of a merged person or item to the one that stands for it now. */
	aliases: ReadonlyMap<Key, Key>;
	/** The hidden duplicates of an item. */
	copies: ReadonlyMap<Key, WorkItem[]>;
}

/**
 * Turns what the providers delivered into what the views show:
 *
 * - People and items that several providers know are merged, so that nobody shows up twice and no work
 *   is counted twice. Only the providers' own links count; nothing is guessed from names. The side
 *   that knows of the link wins. For issues synced between Linear and GitHub that is Linear, which
 *   also has the richer planning data. Agent runs and pull requests on the copy move to the item that
 *   stays.
 * - Accounts the team marked as bots become agents. Being assigned to one is then a delegation, and
 *   its pull requests count as agent runs.
 */
export function unify(tables: Tables, isBot: (person: Person) => boolean = () => false): Unified {
	const { aliases, copies } = findDuplicates(tables);
	const current = (key: Key) => aliases.get(key) ?? key;

	const agents = new Set<Key>();
	for (const person of tables.people.values()) {
		if (person.kind === 'agent' || isBot(person)) agents.add(current(person.key));
	}

	const people = new Map<Key, Person>();
	for (const [key, person] of tables.people) {
		if (aliases.has(key)) continue;
		people.set(key, agents.has(key) ? { ...person, kind: 'agent' } : person);
	}

	const items = new Map<Key, WorkItem>();
	for (const item of tables.items.values()) {
		if (aliases.has(item.key)) continue;
		const assignees = item.assignees.map(current);
		const all = [item, ...(copies.get(item.key) ?? [])];
		const delegates = all.flatMap((copy) => [
			...copy.delegates.map(current),
			...copy.assignees.map(current).filter((key) => agents.has(key))
		]);
		items.set(item.key, {
			...item,
			assignees: [...new Set(assignees)].filter((key) => !agents.has(key)),
			delegates: [...new Set(delegates)],
			// The copy is at GitHub, which knows more about its own pull requests.
			pullRequests: mergePulls(all.map((copy) => copy.pullRequests))
		});
	}

	const runs = new Map<Key, AgentRun>();
	for (const [key, run] of tables.runs) {
		// A bot's own account says more about who did the work than the tool it used.
		const account = run.account && current(run.account);
		const agent = account && agents.has(account) ? account : current(run.agent);
		if (people.get(agent)?.kind === 'human') continue;
		runs.set(key, { ...run, agent, item: run.item && current(run.item) });
	}
	return { tables: { ...tables, items, runs, people }, aliases, copies };
}

function findDuplicates(tables: Tables) {
	const aliases = new Map<Key, Key>();
	const copies = new Map<Key, WorkItem[]>();

	for (const person of tables.people.values()) {
		for (const link of person.links) if (tables.people.has(link)) aliases.set(link, person.key);
	}

	const isOwn = (item: WorkItem, link: Key) => link.startsWith(`${item.provider}:`);
	const byLink = new Map<Key, WorkItem>();
	for (const item of tables.items.values()) {
		for (const link of item.links) if (isOwn(item, link)) byLink.set(link, item);
	}
	for (const item of tables.items.values()) {
		for (const link of item.links) {
			if (isOwn(item, link)) continue;
			const copy = tables.items.get(link) ?? byLink.get(link);
			if (!copy || aliases.has(copy.key)) continue;
			aliases.set(copy.key, item.key);
			copies.set(item.key, [...(copies.get(item.key) ?? []), copy]);
		}
	}
	return { aliases, copies };
}
