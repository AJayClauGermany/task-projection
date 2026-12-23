import type { Collection, Comment, Connection, Entities, Key } from '../model.ts';

/** Entities to add or replace, plus items the provider deleted. */
export type Batch = { [C in Collection]?: Entities[C][] } & {
	removedItems?: Key[];
};

export interface PullResult {
	/** Opaque to everyone but the source. Passed back on the next pull to fetch only changes. */
	cursor: string;
	/** Parts that could not be loaded, although the pull as a whole worked. */
	missing: { collection: Collection; message: string }[];
}

/**
 * A task provider as the browser sees it: it maps the provider's data onto the model. Its server half
 * is a ServerProvider. The README lists the steps to add one.
 */
export interface TaskSource {
	readonly connection: Connection;
	/** False for data that is not worth caching between visits. */
	readonly persist: boolean;
	/** With a null cursor this is a full load, and whatever is not emitted no longer exists. */
	pull(cursor: string | null, emit: (batch: Batch) => void): Promise<PullResult>;
	/** The latest messages on an item, oldest first. */
	comments(item: Key): Promise<Comment[]>;
}

/** The login is gone; only the user can fix it. */
export class SignedOutError extends Error {}

/** The provider asked us to slow down. */
export class RateLimitError extends Error {
	constructor(readonly retryAfterMs: number) {
		super('Rate limited');
	}
}
