import { PROVIDERS, type AccountProvider, type Status } from '../model.ts';
import { ForbiddenError, RateLimitError, SignedOutError } from './types.ts';

/** How far back a full load goes for finished items and agent runs. */
export const HISTORY_MS = 90 * 24 * 60 * 60 * 1000;

export interface Page<T> {
	pageInfo: { hasNextPage: boolean; endCursor: string | null };
	nodes: T[];
}

export const nextPage = ({ pageInfo }: Page<unknown>) =>
	pageInfo.hasNextPage ? pageInfo.endCursor : null;

interface GraphQLError {
	message: string;
	/** GitHub. */
	type?: string;
	/** Linear. */
	extensions?: { code?: string };
}

/** Failed on the provider's side. A smaller request may work. */
export class ProviderDownError extends Error {}

/** Runs one of the operations the server knows. `errors` lists the parts of `data` left out. */
export async function callProvider<T>(
	provider: AccountProvider,
	operation: string,
	variables: object
): Promise<{ data: T; errors: GraphQLError[] }> {
	const { label } = PROVIDERS[provider];
	const response = await fetch(`/api/${provider}/${operation}`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(variables)
	});
	if (response.status === 401) throw new SignedOutError(`Not connected to ${label}`);

	const body = await response.json().catch(() => null);
	const errors: GraphQLError[] = body?.errors ?? [];
	const reason = errors[0]?.message ?? body?.message ?? `HTTP ${response.status}`;

	// The providers report limits with different statuses, GitHub even with 200.
	const limited =
		response.status === 429 ||
		errors.some((e) => e.type === 'RATE_LIMITED' || e.extensions?.code === 'RATELIMITED') ||
		(response.status === 403 && /rate limit/i.test(reason));
	if (limited) {
		const seconds = Number(response.headers.get('retry-after'));
		throw new RateLimitError((seconds > 0 ? seconds : 60) * 1000);
	}
	if (response.status >= 500) throw new ProviderDownError(`${label}: ${reason}`);
	if (!response.ok || !body?.data) throw failure(label, reason, errors, response.status);
	return { data: body.data, errors };
}

/** Linear answers missing scopes and GitHub missing permissions in several ways. */
function failure(label: string, reason: string, errors: GraphQLError[], status = 200) {
	const forbidden =
		status === 403 ||
		errors.some((e) => e.type === 'FORBIDDEN' || e.extensions?.code === 'FORBIDDEN') ||
		/\bscopes?\b|not accessible/i.test(reason);
	return new (forbidden ? ForbiddenError : Error)(`${label}: ${reason}`);
}

/**
 * Runs an operation that writes, and returns its payload. Errors next to a payload are only about
 * parts of the answer that this login may not read: the change itself was made.
 */
export async function change<T>(
	provider: AccountProvider,
	operation: string,
	variables: object
): Promise<T> {
	const { data, errors } = await callProvider<Record<string, (T & { success?: boolean }) | null>>(
		provider,
		operation,
		variables
	);
	const [payload] = Object.values(data);
	const made = payload?.success ?? Object.values(payload ?? {}).some((value) => value !== null);
	if (payload && made) return payload;
	const reason = errors[0]?.message ?? 'The change was not accepted';
	throw failure(PROVIDERS[provider].label, reason, errors);
}

export function startOfDay(date: string | null | undefined): number | null {
	if (!date) return null;
	const [year, month, day] = date.slice(0, 10).split('-').map(Number);
	return new Date(year, month - 1, day).getTime();
}

/** Due dates have no time or zone. An item is late once that day is over for the viewer. */
export function endOfDay(date: string | null | undefined): number | null {
	if (!date) return null;
	const [year, month, day] = date.slice(0, 10).split('-').map(Number);
	return new Date(year, month - 1, day + 1).getTime() - 1;
}

/** A second key for GitHub issues, which other providers may know when they lack the node ID. */
export const gitHubNumberKey = (repository: string, number: number) =>
	`github:${repository}#${number}`.toLowerCase();

/** How many messages of an item are loaded. */
export const COMMENTS = 50;

export const isReviewName = (name: string) => /\breview|\bqa\b|\bverif/i.test(name);

/** For providers where a status is only a name that a team made up. Null when it says nothing. */
export function statusFromName(name: string): Status | null {
	if (/\bnot started\b/i.test(name)) return 'todo';
	if (isReviewName(name) || /\btest(ing)?\b/i.test(name)) return 'in_review';
	if (/\b(not planned|won'?t|cancell?ed|duplicate|rejected)\b/i.test(name)) return 'canceled';
	if (/\b(done|completed?|shipped|released|closed)\b/i.test(name)) return 'done';
	if (/\b(progress|doing|started|active|develop(ing|ment)|building|working)\b/i.test(name))
		return 'in_progress';
	if (/\b(triage|inbox|new)\b/i.test(name)) return 'triage';
	if (/\b(backlog|icebox|later|someday|ideas?)\b/i.test(name)) return 'backlog';
	if (/\b(to-?\s?do|ready|planned|next|blocked|on hold)\b/i.test(name)) return 'todo';
	return null;
}

/** For providers without a priority of their own, where teams name the levels. 0 is none. */
export function priorityFromName(name: string): number {
	if (/\b(urgent|critical|p0)\b/i.test(name)) return 1;
	if (/\b(high|p1)\b/i.test(name)) return 2;
	if (/\b(medium|normal|p2)\b/i.test(name)) return 3;
	if (/\b(low|p3|p4)\b/i.test(name)) return 4;
	return 0;
}
