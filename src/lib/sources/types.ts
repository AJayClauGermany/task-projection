import type {
	Choices,
	Collection,
	Comment,
	Connection,
	Details,
	Entities,
	Key,
	PullRequest
} from '../model.ts';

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
	details(item: Key): Promise<Details>;

	/** What the item can be changed to. Asked right before, because workflows and teams change. */
	choices(item: Key): Promise<Choices>;
	comment(item: Key, body: string): Promise<Comment>;
	/** These resolve to the item as the provider now has it. */
	setStatus(item: Key, choice: string): Promise<Batch>;
	setAssignees(item: Key, before: string[], after: string[]): Promise<Batch>;
	linkPullRequest(item: Key, url: string): Promise<Batch>;
	createItem(team: Key, title: string, description: string): Promise<Batch>;

	/** Where a pull request stands right now. Only for providers that host them. */
	pullRequest?(url: string): Promise<PullRequest | null>;
}

/** The login is gone; only the user can fix it. */
export class SignedOutError extends Error {}

/** The login works, but its permissions do not cover this. */
export class ForbiddenError extends Error {}

/** The provider asked us to slow down. */
export class RateLimitError extends Error {
	constructor(readonly retryAfterMs: number) {
		super('Rate limited');
	}
}
