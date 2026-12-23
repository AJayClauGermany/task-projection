import { redirect } from '@sveltejs/kit';
import { findProvider } from '#lib/server/providers.ts';
import { clearSession, readSession } from '#lib/server/session.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, cookies }) => {
	const provider = findProvider((await request.formData()).get('provider'));
	const session = await readSession(cookies, provider);
	clearSession(cookies, provider);
	if (session?.kind === 'oauth') {
		// Best effort: the local logout must succeed even when the provider is down.
		await provider.revoke(session.tokens.accessToken).catch(() => {});
	}
	redirect(303, '/?accounts');
};
