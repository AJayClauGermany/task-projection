import { BOT_ACCOUNTS } from '$app/env/private';
import type { Accounts } from '#lib/model.ts';
import { providers } from '#lib/server/providers.ts';
import { readSession } from '#lib/server/session.ts';
import type { RequestHandler } from './$types';

/** The accounts this browser is logged in to, and which accounts are bots for the whole team. */
export const GET: RequestHandler = async ({ cookies }) => {
	const sessions = await Promise.all(
		Object.values(providers).map((provider) => readSession(cookies, provider))
	);
	const connections = sessions.flatMap((session) => (session ? [session.account] : []));
	const bots = connections.length
		? (BOT_ACCOUNTS ?? '').split(',').flatMap((name) => name.trim() || [])
		: [];
	return Response.json({ connections, bots } satisfies Accounts, {
		headers: { 'cache-control': 'no-store' }
	});
};
