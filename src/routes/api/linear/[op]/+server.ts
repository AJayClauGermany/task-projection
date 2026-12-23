import { clearSession, freshSession, linearFetch } from '#lib/server/linear/connection.ts';
import { OPERATIONS } from '#lib/server/linear/operations.ts';
import type { RequestHandler } from './$types';

const problem = (status: number, message: string) =>
	Response.json({ message }, { status, headers: { 'cache-control': 'no-store' } });

/**
 * Adds the credentials and pipes Linear's answer straight through. All parsing and shaping happens
 * in the browser, which keeps this function's CPU time near zero.
 */
export const POST: RequestHandler = async ({ params, request, cookies }) => {
	if (!Object.hasOwn(OPERATIONS, params.op)) return problem(404, 'Unknown operation');

	const variables: unknown = await request.json().catch(() => null);
	if (typeof variables !== 'object' || variables === null) return problem(400, 'Expected JSON');

	let session;
	let upstream;
	try {
		session = await freshSession(cookies);
		if (!session) return problem(401, 'Not connected to Linear');
		upstream = await linearFetch(session, OPERATIONS[params.op], variables);
	} catch {
		return problem(502, 'Could not reach Linear');
	}

	if (upstream.status === 401) {
		// Revoked in Linear. Drop the cookie so the start page offers a new login.
		clearSession(cookies);
		return problem(401, 'Linear no longer accepts this login');
	}

	const headers = new Headers({
		'content-type': upstream.headers.get('content-type') ?? 'application/json',
		'cache-control': 'no-store'
	});
	const retryAfter = upstream.headers.get('retry-after');
	if (retryAfter) headers.set('retry-after', retryAfter);
	return new Response(upstream.body, { status: upstream.status, headers });
};
