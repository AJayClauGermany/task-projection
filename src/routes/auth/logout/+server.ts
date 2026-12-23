import { redirect } from '@sveltejs/kit';
import { clearSession, readSession } from '#lib/server/linear/connection.ts';
import { revokeToken } from '#lib/server/linear/oauth.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ cookies }) => {
	const session = await readSession(cookies);
	clearSession(cookies);
	if (session?.kind === 'oauth') {
		// Best effort: the local logout must succeed even when Linear is down.
		await revokeToken(session.tokens.accessToken).catch(() => {});
	}
	redirect(303, '/');
};
