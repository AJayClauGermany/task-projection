import { providers } from '#lib/server/providers.ts';
import { readSession } from '#lib/server/session.ts';
import type { RequestHandler } from './$types';

/** The accounts this browser is logged in to. */
export const GET: RequestHandler = async ({ cookies }) => {
	const sessions = await Promise.all(
		Object.values(providers).map((provider) => readSession(cookies, provider))
	);
	const connections = sessions.flatMap((session) => (session ? [session.account] : []));
	return Response.json(connections, { headers: { 'cache-control': 'no-store' } });
};
