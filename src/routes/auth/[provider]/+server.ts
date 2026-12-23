import { redirect } from '@sveltejs/kit';
import { SESSION_SECRET } from '$app/env/private';
import { findProvider } from '#lib/server/providers.ts';
import { randomToken, seal, sha256Base64Url } from '#lib/server/seal.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, cookies, url }) => {
	const provider = findProvider(params.provider);
	if (!provider.canUseOAuth || !SESSION_SECRET) {
		redirect(303, `/?accounts&error=not_configured&provider=${provider.id}`);
	}

	const state = randomToken();
	const verifier = randomToken();
	const purpose = `tp_oauth:${provider.id}`;
	cookies.set('tp_oauth', await seal({ state, verifier }, SESSION_SECRET, purpose), {
		path: `/auth/${provider.id}`,
		httpOnly: true,
		sameSite: 'lax',
		maxAge: 600
	});

	const redirectUri = `${url.origin}/auth/${provider.id}/callback`;
	redirect(303, provider.authorizeUrl(redirectUri, state, await sha256Base64Url(verifier)), {
		external: true
	});
};
