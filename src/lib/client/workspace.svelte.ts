import {
	COLLECTIONS,
	connectionId,
	PROVIDERS,
	type Choices,
	type Collection,
	type Comment,
	type Connection,
	type Details,
	type Key,
	type PullRequest,
	type Tables,
	type WorkItem
} from '../model.ts';
import { openSource } from '../sources/index.ts';
import { RateLimitError, SignedOutError, type Batch, type TaskSource } from '../sources/types.ts';
import { Cache, type CacheMeta } from './cache.ts';

const POLL_MS = 60_000;
/** Changes alone never tell us about lost access or permanent deletion, so reload everything daily. */
const FULL_SYNC_MS = 24 * 60 * 60 * 1000;
/** During a long first load, redraw at most this often. */
const COMMIT_MS = 400;

interface Feed {
	source: TaskSource;
	cache: Cache | null;
	meta: CacheMeta | null;
	/** Not to be pulled before this time, because the provider asked for a pause. */
	pausedUntil: number;
	/** Changed here since the current pull began. What that pull says about them may be older. */
	changed: Set<Key>;
}

export interface Problem {
	connection: Connection;
	message: string;
	/** Only a new login helps. */
	signedOut?: boolean;
}

const emptyTables = (): Tables => ({
	items: new Map(),
	runs: new Map(),
	people: new Map(),
	teams: new Map(),
	projects: new Map(),
	milestones: new Map()
});

/** All connected providers merged into one in-memory copy, kept fresh in the background. */
export class Workspace {
	tables = $state.raw<Tables>(emptyTables());
	/** True once there is something to show, from the cache or the network. */
	ready = $state(false);
	syncing = $state(false);
	/** When the provider that is furthest behind was last read. */
	syncedAt = $state<number | null>(null);
	/** What went wrong in the last sync. One provider failing does not hold up the others. */
	problems = $state.raw<Problem[]>([]);
	/** Ticks once a minute so that running durations move. */
	now = $state(Date.now());

	#feeds: Feed[] = [];
	#pending: Batch[] = [];
	#committedAt = 0;
	#timer: ReturnType<typeof setTimeout> | undefined;
	#stopped = false;

	constructor(readonly connections: Connection[]) {}

	/** No provider accepts its login any more. */
	get signedOut() {
		return this.problems.filter((problem) => problem.signedOut).length === this.connections.length;
	}

	/** Shows cached data, then syncs. Returns a function that stops everything. */
	start(): () => void {
		const clock = setInterval(() => (this.now = Date.now()), 60_000);
		const onVisible = () => {
			if (document.visibilityState === 'visible') {
				this.now = Date.now();
				void this.sync();
			}
		};
		document.addEventListener('visibilitychange', onVisible);
		void this.#open().then(() => this.sync());

		return () => {
			this.#stopped = true;
			clearInterval(clock);
			clearTimeout(this.#timer);
			document.removeEventListener('visibilitychange', onVisible);
			for (const feed of this.#feeds) feed.cache?.close();
		};
	}

	#feedOf(key: Key): Feed {
		const feed = this.#feeds.find(({ source }) =>
			key.startsWith(`${source.connection.provider}:`)
		);
		if (!feed) throw new Error('The provider of this item is not connected.');
		return feed;
	}

	/** The text of an item. Straight from its provider, since only open items need it. */
	async details(item: WorkItem): Promise<Details> {
		return this.#feedOf(item.key).source.details(item.key);
	}

	async choices(item: WorkItem): Promise<Choices> {
		return this.#feedOf(item.key).source.choices(item.key);
	}

	/** Where a pull request stands right now. Null when no connected account can tell. */
	async pullRequest(url: string): Promise<PullRequest | null> {
		for (const { source } of this.#feeds) {
			const pull = await source.pullRequest?.(url);
			if (pull) return pull;
		}
		return null;
	}

	async comment(item: WorkItem, body: string): Promise<Comment> {
		return this.#feedOf(item.key).source.comment(item.key, body);
	}

	/** Writes to the provider first and then shows its answer, so the views never run ahead of it. */
	async change(item: WorkItem, run: (source: TaskSource) => Promise<Batch>): Promise<void> {
		const feed = this.#feedOf(item.key);
		this.#accept(feed, await run(feed.source));
	}

	async createItem(team: Key, title: string, description: string): Promise<Key | null> {
		const feed = this.#feedOf(team);
		const batch = await feed.source.createItem(team, title, description);
		this.#accept(feed, batch);
		return batch.items?.[0]?.key ?? null;
	}

	#accept(feed: Feed, batch: Batch) {
		if (this.#stopped) return;
		for (const { key } of batch.items ?? []) feed.changed.add(key);
		for (const key of batch.removedItems ?? []) feed.changed.add(key);
		this.#pending.push(batch);
		this.#commit();
		// Should storage fail, the next sync brings the change again.
		void feed.cache?.apply(batch).catch(() => {});
	}

	async #open() {
		const feeds: Feed[] = [];
		for (const connection of this.connections) {
			const source = openSource(connection);
			const cache = source.persist ? await Cache.open(connectionId(connection)) : null;
			const cached = await cache?.read().catch(() => null);
			if (cached) this.#pending.push(cached.batch);
			feeds.push({ source, cache, meta: cached?.meta ?? null, pausedUntil: 0, changed: new Set() });
		}
		if (this.#stopped) return;
		this.#feeds = feeds;
		this.#commit();
		if (feeds.some((feed) => feed.meta)) this.ready = true;
		this.#updateSyncedAt();
	}

	#updateSyncedAt() {
		this.syncedAt = Math.min(...this.#feeds.map((feed) => feed.meta?.syncedAt ?? 0)) || null;
	}

	async sync({ full = false } = {}): Promise<void> {
		if (this.syncing || this.#stopped || !this.#feeds.length) return;
		clearTimeout(this.#timer);
		this.syncing = true;
		const problems = await Promise.all(this.#feeds.map((feed) => this.#syncFeed(feed, full)));
		this.#commit();
		this.ready = true;
		this.problems = problems.flat();
		this.#updateSyncedAt();
		this.syncing = false;
		if (!this.#stopped && !this.signedOut) this.#schedule();
	}

	#schedule() {
		this.#timer = setTimeout(() => {
			// A hidden tab stops polling. Coming back to it syncs at once.
			if (document.visibilityState === 'visible') void this.sync();
		}, POLL_MS);
	}

	/** Never throws: whatever goes wrong with one provider becomes a problem to show. */
	async #syncFeed(feed: Feed, full: boolean): Promise<Problem[]> {
		const { connection } = feed.source;
		const { label } = PROVIDERS[connection.provider];
		const before = this.problems.filter((problem) => problem.connection === connection);
		if (before.some((problem) => problem.signedOut) || Date.now() < feed.pausedUntil) return before;
		try {
			return (await this.#pull(feed, full)).map((message) => ({
				connection,
				message
			}));
		} catch (cause) {
			if (cause instanceof SignedOutError) {
				return [
					{
						connection,
						message: `${label} needs a new login.`,
						signedOut: true
					}
				];
			}
			if (cause instanceof RateLimitError) {
				feed.pausedUntil = Date.now() + cause.retryAfterMs;
				const message = `${label} is limiting our requests. Its updates resume shortly.`;
				return [{ connection, message }];
			}
			return [
				{
					connection,
					message: cause instanceof Error ? cause.message : String(cause)
				}
			];
		}
	}

	async #pull(feed: Feed, forceFull: boolean): Promise<string[]> {
		const startedAt = Date.now();
		const full = forceFull || !feed.meta || startedAt - feed.meta.fullSyncAt > FULL_SYNC_MS;
		const seen = new Set<Key>();
		const writes: Promise<void>[] = [];
		feed.changed.clear();

		const { cursor, missing } = await feed.source.pull(full ? null : feed.meta!.cursor, (pulled) => {
			if (this.#stopped) return;
			const batch = {
				...pulled,
				items: pulled.items?.filter((item) => !feed.changed.has(item.key)),
				removedItems: pulled.removedItems?.filter((key) => !feed.changed.has(key))
			};
			if (full)
				for (const name of COLLECTIONS) for (const row of batch[name] ?? []) seen.add(row.key);
			this.#pending.push(batch);
			if (Date.now() - this.#committedAt > COMMIT_MS) this.#commit();
			if (feed.cache) writes.push(feed.cache.apply(batch));
		});
		if (this.#stopped) return [];
		this.#commit();
		for (const key of feed.changed) seen.add(key);

		// Where loading failed, a row we did not see may well still exist.
		const loaded = COLLECTIONS.filter((name) => !missing.some((part) => part.collection === name));
		const stale = full ? this.#dropUnseen(feed, seen, loaded) : {};
		feed.meta = {
			cursor,
			fullSyncAt: full ? startedAt : feed.meta!.fullSyncAt,
			syncedAt: Date.now()
		};
		try {
			await Promise.all(writes);
			await feed.cache?.finish(feed.meta, stale);
		} catch {
			// Storage is full or was closed. The data in memory is still right, so carry on uncached.
			feed.cache = null;
		}
		return [...new Set(missing.map((part) => part.message))];
	}

	#commit() {
		if (!this.#pending.length) return;
		const next = { ...this.tables } as Record<Collection, Map<Key, unknown>>;
		const copied = new Set<Collection>();
		const writable = (name: Collection) => {
			if (!copied.has(name)) {
				next[name] = new Map(next[name]);
				copied.add(name);
			}
			return next[name];
		};
		for (const batch of this.#pending) {
			for (const name of COLLECTIONS) {
				for (const row of batch[name] ?? []) {
					// Pulls overlap by design. Skipping rows that did not change avoids needless redraws.
					if (!sameVersion(next[name].get(row.key), row)) writable(name).set(row.key, row);
				}
			}
			for (const key of batch.removedItems ?? []) {
				if (next.items.has(key)) writable('items').delete(key);
			}
		}
		this.#pending = [];
		this.#committedAt = Date.now();
		if (copied.size) this.tables = next as unknown as Tables;
		if (this.tables.items.size) this.ready = true;
	}

	#dropUnseen(
		feed: Feed,
		seen: ReadonlySet<Key>,
		loaded: Collection[]
	): Partial<Record<Collection, Key[]>> {
		const prefix = `${feed.source.connection.provider}:`;
		const stale: Partial<Record<Collection, Key[]>> = {};
		const next = { ...this.tables } as Record<Collection, ReadonlyMap<Key, unknown>>;
		let changed = false;
		for (const name of loaded) {
			const keys = [...this.tables[name].keys()].filter(
				(k) => k.startsWith(prefix) && !seen.has(k)
			);
			if (!keys.length) continue;
			const table = new Map(next[name]);
			for (const key of keys) table.delete(key);
			next[name] = table;
			stale[name] = keys;
			changed = true;
		}
		if (changed) this.tables = next as unknown as Tables;
		return stale;
	}
}

function sameVersion(a: unknown, b: unknown): boolean {
	return a !== undefined && JSON.stringify(a) === JSON.stringify(b);
}
