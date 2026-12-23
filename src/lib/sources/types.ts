import type { Collection, Connection, Entities, Key } from '../model.ts';

/** Entities to add or replace, plus items the provider deleted. */
export type Batch = { [C in Collection]?: Entities[C][] } & { removedItems?: Key[] };

export interface PullResult {
	/** Opaque to everyone but the source. Passed back on the next pull to fetch only changes. */
	cursor: string;
	/** Parts that could not be loaded, although the pull as a whole worked. */
	missing: { collection: Collection; message: string }[];
}

/**
 * A task provider. To add one: map its data onto the model in a class like LinearSource, give it a
 * read-only proxy route under `/api`, and list it in `openSource` and `/api/connections`.
 */
export interface TaskSource {
	readonly connection: Connection;
	/** False for data that is not worth caching between visits. */
	readonly persist: boolean;
	/** With a null cursor this is a full load, and whatever is not emitted no longer exists. */
	pull(cursor: string | null, emit: (batch: Batch) => void): Promise<PullResult>;
}

/** The login is gone; only the user can fix it. */
export class SignedOutError extends Error {}

/** The provider asked us to slow down. */
export class RateLimitError extends Error {
	constructor(readonly retryAfterMs: number) {
		super('Rate limited');
	}
}
