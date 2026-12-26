import { findProvider } from '#lib/server/providers.ts';
import { clearSession, freshSession } from '#lib/server/session.ts';
import type { RequestHandler } from './$types';

const problem = (status: number, message: string) =>
	Response.json({ message }, { status, headers: { 'cache-control': 'no-store' } });

/**
 * Adds the credentials and pipes the provider's answer straight through. All parsing and shaping
 * happens in the browser, which keeps this function's CPU time near zero.
 *
 * Some operations write. Other sites cannot trigger them: the cookies are SameSite, and SvelteKit
 * refuses foreign requests of every type that browsers send without asking first.
 */
export const POST: RequestHandler = async ({ params, request, cookies }) => {
	const provider = findProvider(params.provider);
	if (!Object.hasOwn(provider.operations, params.op)) return problem(404, 'Unknown operation');

	const variables: unknown = await request.json().catch(() => null);
	if (typeof variables !== 'object' || variables === null) return problem(400, 'Expected JSON');

	let upstream;
	try {
		const session = await freshSession(cookies, provider, params.op);
		if (!session) return problem(401, 'Not connected');
		upstream = await provider.query(session, provider.operations[params.op], variables);

		// GitHub also answers 401 when only a permission is missing, so ask before ending the login.
		if (upstream.status === 401) {
			if (await provider.account(session)) return problem(403, 'This login may not do that');
			clearSession(cookies, provider);
			return problem(401, 'This login is no longer accepted');
		}
	} catch {
		return problem(502, 'The server could not reach it');
	}

	const headers = new Headers({
		'content-type': upstream.headers.get('content-type') ?? 'application/json',
		'cache-control': 'no-store'
	});
	const retryAfter = upstream.headers.get('retry-after');
	if (retryAfter) headers.set('retry-after', retryAfter);
	return new Response(upstream.body, { status: upstream.status, headers });
};
