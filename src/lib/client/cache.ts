import { deleteDB, openDB, type IDBPDatabase } from 'idb';
import { COLLECTIONS, type Collection, type Key } from '../model.ts';
import type { Batch } from '../sources/types.ts';

/** Raise this when the model changes. The cache is only a copy, so old data is dropped, not migrated. */
const VERSION = 1;
const PREFIX = 'task-projection/';

export interface CacheMeta {
	cursor: string;
	fullSyncAt: number;
	syncedAt: number;
}

export class Cache {
	#db: IDBPDatabase;

	private constructor(db: IDBPDatabase) {
		this.#db = db;
	}

	/** Null where IndexedDB is unavailable, such as some private windows. The app then runs uncached. */
	static async open(id: string): Promise<Cache | null> {
		try {
			const db = await openDB(PREFIX + id, VERSION, {
				upgrade(db) {
					for (const name of db.objectStoreNames) db.deleteObjectStore(name);
					for (const name of COLLECTIONS) db.createObjectStore(name, { keyPath: 'key' });
					db.createObjectStore('meta');
				},
				// Let another tab log out or upgrade instead of blocking it.
				blocking: (_current, _blocked, event) => (event.target as IDBDatabase).close()
			});
			return new Cache(db);
		} catch {
			return null;
		}
	}

	async read(): Promise<{ batch: Batch; meta: CacheMeta | null }> {
		const tx = this.#db.transaction([...COLLECTIONS, 'meta']);
		const [meta, ...rows] = await Promise.all([
			tx.objectStore('meta').get('sync'),
			...COLLECTIONS.map((name) => tx.objectStore(name).getAll())
		]);
		const batch = Object.fromEntries(COLLECTIONS.map((name, i) => [name, rows[i]])) as Batch;
		return { batch, meta: meta ?? null };
	}

	async apply(batch: Batch): Promise<void> {
		const tx = this.#db.transaction(COLLECTIONS, 'readwrite');
		for (const name of COLLECTIONS) {
			for (const row of batch[name] ?? []) void tx.objectStore(name).put(row);
		}
		for (const key of batch.removedItems ?? []) void tx.objectStore('items').delete(key);
		await tx.done;
	}

	async finish(meta: CacheMeta, stale: Partial<Record<Collection, Key[]>>): Promise<void> {
		const tx = this.#db.transaction([...COLLECTIONS, 'meta'], 'readwrite');
		for (const name of COLLECTIONS) {
			for (const key of stale[name] ?? []) void tx.objectStore(name).delete(key);
		}
		void tx.objectStore('meta').put(meta, 'sync');
		await tx.done;
	}

	close() {
		this.#db.close();
	}

	/** Removes a workspace's data from this device. */
	static async destroy(id: string): Promise<void> {
		await deleteDB(PREFIX + id).catch(() => {});
	}
}
