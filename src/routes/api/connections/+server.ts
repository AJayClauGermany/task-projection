import type { Connection } from '#lib/model.ts';
import { readSession } from '#lib/server/linear/connection.ts';
import type { RequestHandler } from './$types';

/** The accounts this browser is logged in to. Each further provider adds its own entry here. */
export const GET: RequestHandler = async ({ cookies }) => {
	const connections: Connection[] = [];
	const linear = await readSession(cookies);
	if (linear) connections.push(linear.account);
	return Response.json(connections, { headers: { 'cache-control': 'no-store' } });
};
