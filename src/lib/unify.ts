import type { Key, Tables, WorkItem } from './model.ts';

export interface Unified {
	tables: Tables;
	/** From the key of a merged person or item to the one that stands for it now. */
	aliases: ReadonlyMap<Key, Key>;
	/** The hidden duplicates of an item. */
	copies: ReadonlyMap<Key, WorkItem[]>;
}

/**
 * Merges what several providers know about the same person or item, so that nobody shows up twice and
 * no work is counted twice. Only the providers' own links count; nothing is guessed from names.
 *
 * The side that knows of the link wins. For issues synced between Linear and GitHub that is Linear,
 * which also has the richer planning data. Agent runs on the copy move over to the item that stays.
 */
export function unify(tables: Tables): Unified {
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
	if (!aliases.size) return { tables, aliases, copies };

	const current = (key: Key) => aliases.get(key) ?? key;
	const rename = (keys: Key[]) =>
		keys.some((key) => aliases.has(key)) ? [...new Set(keys.map(current))] : keys;

	const items = new Map<Key, WorkItem>();
	for (const item of tables.items.values()) {
		if (aliases.has(item.key)) continue;
		const delegates = [item, ...(copies.get(item.key) ?? [])].flatMap((copy) => copy.delegates);
		items.set(item.key, {
			...item,
			assignees: rename(item.assignees),
			delegates: [...new Set(delegates.map(current))]
		});
	}
	const runs = new Map(
		[...tables.runs].map(([key, run]) => [
			key,
			{ ...run, agent: current(run.agent), item: run.item && current(run.item) }
		])
	);
	const people = new Map([...tables.people].filter(([key]) => !aliases.has(key)));
	return { tables: { ...tables, items, runs, people }, aliases, copies };
}
