import { redirect } from '@sveltejs/kit';
import { LINEAR_CLIENT_ID, SESSION_SECRET } from '$app/env/private';
import { authorizeUrl } from '#lib/server/linear/oauth.ts';
import { randomToken, seal, sha256Base64Url } from '#lib/server/seal.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ cookies, url }) => {
	if (!LINEAR_CLIENT_ID || !SESSION_SECRET) redirect(303, '/?error=not_configured');

	const state = randomToken();
	const verifier = randomToken();
	cookies.set('tp_oauth', await seal({ state, verifier }, SESSION_SECRET, 'tp_oauth'), {
		path: '/auth/linear',
		httpOnly: true,
		sameSite: 'lax',
		maxAge: 600
	});

	const redirectUri = `${url.origin}/auth/linear/callback`;
	redirect(303, authorizeUrl(redirectUri, state, await sha256Base64Url(verifier)), {
		external: true
	});
};
